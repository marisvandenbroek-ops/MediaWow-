-- Update 56: shiftleaders keuren gewerkte tijden goed of af (niet hun eigen), en nemen doorgegeven tijden over.
-- Ze zien daarvoor de kloktijden van de week, zonder exacte locatie. Lonen en kosten blijven alleen voor de directie.
-- Veilig om vaker uit te voeren.

-- 1. Kloktijden van een week voor directie en shiftleaders (zonder coördinaten)
create or replace function public.lead_entries(p_from date, p_to date) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(t) - 'in_lat' - 'in_lng' - 'in_accuracy' - 'out_lat' - 'out_lng' - 'out_accuracy'
    from public.time_entries t
   where public.is_planner()
     and t.clock_in >= (p_from::timestamp at time zone 'Europe/Amsterdam')
     and t.clock_in < ((p_to + 1)::timestamp at time zone 'Europe/Amsterdam')
   order by t.clock_in
$$;
revoke execute on function public.lead_entries(date, date) from public, anon;
grant execute on function public.lead_entries(date, date) to authenticated;

-- 2. Goedkeuren / afkeuren door een shiftleader (alleen registraties die nog gecontroleerd moeten worden)
create or replace function public.lead_decide_entry(p_entry uuid, p_status text, p_note text default null, p_ot text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.time_entries; n text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_planner() then raise exception 'Geen rechten.'; end if;
  if p_status is null or p_status not in ('approved', 'rejected') or (p_ot is not null and p_ot not in ('approved', 'rejected')) then
    raise exception 'Ongeldige keuze.';
  end if;
  if n is not null and length(n) > 300 then raise exception 'De notitie is te lang.'; end if;
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null then raise exception 'Registratie niet gevonden.'; end if;
  if e.employee_id = public.my_employee_id() and not public.is_manager() then
    raise exception 'Je eigen uren keurt de directie goed.';
  end if;
  if e.clock_out is null then raise exception 'Deze medewerker is nog ingeklokt.'; end if;
  if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld.'; end if;
  if p_status = 'approved' and e.corr_status = 'requested' then raise exception 'Beslis eerst over de doorgegeven tijd.'; end if;
  if p_status = 'approved' and e.overtime_status = 'requested' and p_ot is null then raise exception 'Kies met of zonder overuren.'; end if;
  update public.time_entries
     set status = p_status,
         manager_note = coalesce(n, manager_note),
         overtime_status = case when p_ot is not null and e.overtime_status = 'requested' then p_ot else overtime_status end
   where id = e.id;
end $$;
revoke execute on function public.lead_decide_entry(uuid, text, text, text) from public, anon;
grant execute on function public.lead_decide_entry(uuid, text, text, text) to authenticated;

-- 3. Doorgegeven tijden overnemen: ook shiftleaders (niet voor zichzelf)
create or replace function public.decide_correction(p_entry uuid, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; n text := nullif(trim(coalesce(p_note, '')), '');
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan dit.'; end if;
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or e.corr_status is distinct from 'requested' then raise exception 'Er staat geen doorgegeven tijd open.'; end if;
  if e.employee_id = public.my_employee_id() and not public.is_manager() then raise exception 'Je eigen uren keurt de directie goed.'; end if;
  if p_ok then
    if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = e.employee_id and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < e.corr_out and coalesce(t.clock_out, now()) > e.corr_in) then
      raise exception 'Deze tijden overlappen met een andere registratie.';
    end if;
    update public.time_entries set clock_in = corr_in, clock_out = corr_out, break_minutes = corr_break, break_set = true, break_started_at = null,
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
    perform public.notify(e.employee_id, 'Werktijd niet aangepast', coalesce(n, 'Je doorgegeven tijd is niet overgenomen.'), 'mijn');
  end if;
end $$;
revoke execute on function public.decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.decide_correction(uuid, boolean, text) to authenticated;

-- 4. Shiftleaders krijgen ook een melding als iemand werktijden doorgeeft (niet over zichzelf)
create or replace function public.trg_notify_leads() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' and 'zelf_ingevoerd' = any(coalesce(new.flags, '{}')))
     or (tg_op = 'UPDATE' and new.corr_status = 'requested' and old.corr_status is distinct from 'requested') then
    insert into public.notifications (employee_id, title, body, view)
    select p.id, 'Werktijd doorgegeven',
           public.first_name(new.employee_id) || ' geeft werktijden door voor '
             || to_char(coalesce(new.corr_in, new.clock_in) at time zone 'Europe/Amsterdam', 'DD-MM') || ': '
             || to_char(coalesce(new.corr_in, new.clock_in) at time zone 'Europe/Amsterdam', 'HH24:MI') || '–'
             || to_char(coalesce(new.corr_out, new.clock_out) at time zone 'Europe/Amsterdam', 'HH24:MI') || '. Bekijk het bij Klokken.',
           'klokken'
      from public.employees p
     where p.role = 'planner' and p.active and p.id <> new.employee_id;
  end if;
  return null;
end $$;
drop trigger if exists time_entries_notify_leads on public.time_entries;
create trigger time_entries_notify_leads after insert or update of corr_status on public.time_entries
  for each row execute function public.trg_notify_leads();
