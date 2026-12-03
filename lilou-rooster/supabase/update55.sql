-- Update 55: (1) melding bij automatisch uitklokken verwijst naar Mijn uren > 'Tijd klopt niet' (run_jobs verder ongewijzigd t.o.v. update 53).
-- (2) zet de directie de pauze terug op automatisch, dan is een openstaande doorgegeven tijd ook afgehandeld.
create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  if not pg_try_advisory_xact_lock(4711) then return 0; end if;   -- draait al (cron of een ander toestel)

  -- 1. Vergeten uit te klokken: herinnering na 15 min; pas 4 uur na de geplande eindtijd automatisch uitklokken (doorwerken blijft dus gewoon mogelijk)
  for e in select * from public.time_entries where clock_out is null loop
    begin
      x := public.entry_shift(e);
      if x.id is not null then
        pe := public.shift_end_ts(x);
        hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
        if now() > pe + interval '4 hours' then
          update public.time_entries set
            clock_out = greatest(pe, clock_in + interval '1 minute'),
            break_minutes = break_minutes + case when break_started_at is null then 0
                              else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
            break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
          where id = e.id and clock_out is null;
          if found then
            perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
              'Je stond 4 uur na het einde van je dienst nog ingeklokt en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt of klopt de eindtijd niet? Geef het door bij Mijn uren via ''Tijd klopt niet''.', 'mijn');
            perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' was vergeten uit te klokken en is automatisch uitgeklokt op ' || hhmm || '.', 'klokken');
            n := n + 1;
          end if;
        elsif now() > pe + interval '15 minutes' then
          insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
          if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '. Werk je langer door? Prima, klok uit zodra je klaar bent.', 'mijn'); end if;
        end if;
      elsif now() > e.clock_in + interval '16 hours' then
        update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
               flags = flags || array['auto_uit'], status = 'pending' where id = e.id and clock_out is null;
        if found then
          perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
          n := n + 1;
        end if;
      end if;
    exception when others then
      raise warning 'run_jobs uitklokken %: %', e.id, sqlerrm;
    end;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur (niet bij verlof of ziek)
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and (r.status = 'approved' or (r.type = 'ziek' and r.status <> 'rejected'))
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date
                                and public.leave_hits(r.from_time, r.to_time, y.start_time, y.end_time)) loop
    begin
      insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
      if found then
        perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
          public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
      end if;
    exception when others then
      raise warning 'run_jobs herinnering %: %', x.id, sqlerrm;
    end;
  end loop;

  -- Ziek zonder einddatum: loopt elke dag door tot 'Ik ben weer beter'
  begin
    update public.requests set end_date = public.today_nl()
     where type = 'ziek' and open_end and status <> 'rejected' and end_date < public.today_nl();
  exception when others then
    raise warning 'run_jobs ziek: %', sqlerrm;
  end;

  -- Lijsten nog niet af: herinnering aan de shiftleader van dienst
  begin
    perform public.lists_reminders();
  exception when others then
    raise warning 'run_jobs lijsten: %', sqlerrm;
  end;

  -- Niet ingeklokt 10 minuten na het begin van de dienst
  begin
    perform public.late_reminders();
  exception when others then
    raise warning 'run_jobs te laat: %', sqlerrm;
  end;

  -- Diploma's die bijna verlopen
  begin
    perform public.cert_reminders();
  exception when others then
    raise warning 'run_jobs diploma: %', sqlerrm;
  end;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  begin
    perform set_config('rooster.via_clock', '1', true);   -- locaties wissen zonder ze in het logboek te zetten
    update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
     where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
    perform set_config('rooster.via_clock', '', true);
    delete from public.audit_log where at < now() - interval '7 years';
    delete from public.notifications where created_at < now() - interval '180 days';
    delete from public.reminder_log where at < now() - interval '30 days';
    -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
    if to_regclass('public.checklist_ticks') is not null then
      delete from public.checklist_ticks where at < now() - interval '2 years';
      delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
      delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
    end if;
    if to_regclass('public.day_reports') is not null then
      delete from public.day_reports where date < public.today_nl() - interval '2 years';
    end if;
  exception when others then
    raise warning 'run_jobs opruimen: %', sqlerrm;
  end;
  return n;
end $$;

create or replace function public.trg_corr_close() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.corr_status = 'requested' and new.corr_status = 'requested'
     and (new.status is distinct from old.status or new.clock_in is distinct from old.clock_in
          or new.clock_out is distinct from old.clock_out or new.break_minutes is distinct from old.break_minutes
          or new.break_set is distinct from old.break_set) then
    new.corr_status := 'closed';
  end if;
  return new;
end $$;
