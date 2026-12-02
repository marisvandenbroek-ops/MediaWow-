-- Update 53: (1) niet meer na 60 minuten automatisch uitklokken; wie doorwerkt blijft ingeklokt, pas 4 uur na de
-- geplande eindtijd volgt automatisch uitklokken (met melding aan de directie). (2) Medewerkers kunnen een verkeerde of
-- vergeten kloktijd doorgeven; de directie neemt die over of niet.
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
              'Je stond 4 uur na het einde van je dienst nog ingeklokt en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt? Laat het de directie weten.', 'mijn');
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

-- ===== Tijd aanpassen door de medewerker (met goedkeuring van de directie) =====
-- Een medewerker past zijn eigen tijden NIET rechtstreeks aan: hij geeft een aanpassing door
-- (request_correction), de directie neemt die over of niet (decide_correction). Alles staat in het logboek.
alter table public.time_entries add column if not exists corr_in timestamptz;
alter table public.time_entries add column if not exists corr_out timestamptz;
alter table public.time_entries add column if not exists corr_break int;
alter table public.time_entries add column if not exists corr_reason text;
alter table public.time_entries add column if not exists corr_status text;
alter table public.time_entries add column if not exists corr_at timestamptz;
alter table public.time_entries drop constraint if exists time_entries_corr_status_chk;
alter table public.time_entries add constraint time_entries_corr_status_chk check (corr_status in ('requested', 'approved', 'rejected', 'closed'));

-- Past de directie een registratie zelf aan (status, tijden of pauze) terwijl er een doorgegeven tijd openstaat,
-- dan is die aanvraag afgehandeld ('closed'), zodat er later niet alsnog oude tijden worden overgenomen
create or replace function public.trg_corr_close() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.corr_status = 'requested' and new.corr_status = 'requested'
     and (new.status is distinct from old.status or new.clock_in is distinct from old.clock_in
          or new.clock_out is distinct from old.clock_out or new.break_minutes is distinct from old.break_minutes) then
    new.corr_status := 'closed';
  end if;
  return new;
end $$;
revoke execute on function public.trg_corr_close() from public, anon, authenticated;
drop trigger if exists time_entries_corr_close on public.time_entries;
create trigger time_entries_corr_close before update on public.time_entries for each row execute function public.trg_corr_close();

-- Werktijd doorgeven: p_entry = bestaande registratie aanpassen, of p_shift = dienst waarvoor je vergat te klokken
create or replace function public.request_correction(p_entry uuid, p_shift uuid, p_in timestamptz, p_out timestamptz, p_break int, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); e public.time_entries; s public.shifts; x public.shifts;
        r text := nullif(trim(coalesce(p_reason, '')), ''); b int := greatest(0, coalesce(p_break, 0)); nid uuid;
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if me is null then raise exception 'Je bent niet ingelogd.'; end if;
  perform pg_advisory_xact_lock(hashtext('corr' || me::text));   -- één aanvraag tegelijk per medewerker
  if r is null or length(r) < 3 then raise exception 'Schrijf kort op waarom de tijd niet klopt.'; end if;
  if length(r) > 300 then raise exception 'De reden is te lang (maximaal 300 tekens).'; end if;
  if p_in is null or p_out is null or p_out <= p_in then raise exception 'De eindtijd moet na de begintijd liggen.'; end if;
  if p_out - p_in > interval '16 hours' then raise exception 'Een werkdag kan niet langer dan 16 uur zijn.'; end if;
  if p_out > now() + interval '5 minutes' then raise exception 'Je kunt geen tijd in de toekomst doorgeven.'; end if;
  if p_in < now() - interval '8 days' then raise exception 'Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.'; end if;
  if b > 180 or b * interval '1 minute' >= p_out - p_in then raise exception 'De pauze klopt niet.'; end if;

  if p_entry is not null then
    select * into e from public.time_entries where id = p_entry for update;
    if e.id is null or e.employee_id <> me then raise exception 'Registratie niet gevonden.'; end if;
    if e.clock_out is null then raise exception 'Je bent nog ingeklokt. Klok eerst uit.'; end if;
    if e.status <> 'pending' then raise exception 'Deze uren zijn al beoordeeld. Vraag het de directie.'; end if;
    if e.corr_status = 'requested' then raise exception 'Je hebt voor deze registratie al een tijd doorgegeven. Wacht op de directie.'; end if;
    if e.clock_in < now() - interval '8 days' then raise exception 'Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.'; end if;
    if abs(extract(epoch from (p_in - e.clock_in))) > 12 * 3600 then raise exception 'De nieuwe tijden horen niet bij deze registratie.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = me and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < p_out and coalesce(t.clock_out, now()) > p_in) then
      raise exception 'Deze tijden overlappen met een andere registratie van je.';
    end if;
    update public.time_entries set corr_in = p_in, corr_out = p_out, corr_break = b, corr_reason = r, corr_status = 'requested', corr_at = now()
     where id = e.id;
    nid := e.id;
  else
    select * into s from public.shifts where id = p_shift;
    if s.id is null or s.employee_id is distinct from me or not s.published then raise exception 'Dienst niet gevonden.'; end if;
    if s.date < public.today_nl() - 7 or public.shift_start_ts(s) > now() then raise exception 'Dit kan alleen voor diensten van de afgelopen 7 dagen.'; end if;
    -- de tijden moeten bij de geplande dienst horen
    if p_in < public.shift_start_ts(s) - interval '3 hours' or p_in >= public.shift_end_ts(s) or p_out <= public.shift_start_ts(s) then
      raise exception 'Deze tijden horen niet bij die dienst (%–%).', to_char(s.start_time, 'HH24:MI'), to_char(s.end_time, 'HH24:MI');
    end if;
    -- per dienst één keer: heb je al een registratie voor deze dienst (ook een afgekeurde), dan loopt het via de directie
    if exists (select 1 from public.time_entries t where t.employee_id = me and (public.entry_shift(t)).id = s.id) then
      raise exception 'Voor deze dienst is al een registratie. Pas die aan met "Tijd klopt niet" of vraag het de directie.';
    end if;
    if exists (select 1 from public.time_entries t where t.employee_id = me and t.status <> 'rejected'
                 and t.clock_in < p_out and coalesce(t.clock_out, now()) > p_in) then
      raise exception 'Je hebt voor deze tijd al een registratie. Pas die aan met "Tijd klopt niet".';
    end if;
    insert into public.time_entries (employee_id, clock_in, clock_out, break_minutes, flags, reason, status, edited)
    values (me, p_in, p_out, b, array['zelf_ingevoerd'], r, 'pending', true)
    returning * into e;
    x := public.entry_shift(e);
    if x.id is distinct from s.id then raise exception 'Deze tijden horen niet bij die dienst.'; end if;
    if e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      update public.time_entries set overtime_status = 'requested', overtime_reason = r where id = e.id;
    end if;
    nid := e.id;
  end if;

  perform public.notify_managers('Werktijd doorgegeven',
    public.first_name(me) || ' geeft werktijden door voor ' || to_char(p_in at time zone 'Europe/Amsterdam', 'DD-MM') || ': '
      || to_char(p_in at time zone 'Europe/Amsterdam', 'HH24:MI') || '–' || to_char(p_out at time zone 'Europe/Amsterdam', 'HH24:MI')
      || '. Bekijk het bij Klokken.', 'klokken');
  return nid;
end $$;
revoke execute on function public.request_correction(uuid, uuid, timestamptz, timestamptz, int, text) from public, anon;
grant execute on function public.request_correction(uuid, uuid, timestamptz, timestamptz, int, text) to authenticated;

-- Directie: doorgegeven tijden overnemen of niet
create or replace function public.decide_correction(p_entry uuid, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; n text := nullif(trim(coalesce(p_note, '')), '');
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan dit.'; end if;
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or e.corr_status is distinct from 'requested' then raise exception 'Er staat geen doorgegeven tijd open.'; end if;
  if p_ok then
    if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = e.employee_id and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < e.corr_out and coalesce(t.clock_out, now()) > e.corr_in) then
      raise exception 'Deze tijden overlappen met een andere registratie.';
    end if;
    update public.time_entries set clock_in = corr_in, clock_out = corr_out, break_minutes = corr_break, break_started_at = null,
           corr_status = 'approved', edited = true
     where id = e.id returning * into e;
    x := public.entry_shift(e);
    if x.id is not null and e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      if e.overtime_status is distinct from 'approved' then
        update public.time_entries set overtime_status = 'requested', overtime_reason = coalesce(overtime_reason, corr_reason) where id = e.id;
      end if;
    elsif e.overtime_status = 'requested' then
      update public.time_entries set overtime_status = null, overtime_reason = null where id = e.id;   -- geen overuren meer
    end if;
    perform public.notify(e.employee_id, 'Werktijd aangepast',
      'Je doorgegeven tijd is overgenomen: ' || to_char(e.clock_in at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') || '–'
        || to_char(e.clock_out at time zone 'Europe/Amsterdam', 'HH24:MI') || '.', 'mijn');
  else
    update public.time_entries set corr_status = 'rejected', manager_note = coalesce(n, manager_note) where id = e.id;
    perform public.notify(e.employee_id, 'Werktijd niet aangepast', coalesce(n, 'De directie heeft je doorgegeven tijd niet overgenomen.'), 'mijn');
  end if;
end $$;
revoke execute on function public.decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.decide_correction(uuid, boolean, text) to authenticated;
