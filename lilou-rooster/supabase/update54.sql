
-- ===== Update 54: pauze opgeven (ook 'geen pauze') =====
-- break_set = de pauze is echt opgegeven (door de directie of via een doorgegeven tijd), ook als die 0 is.
-- Zonder opgegeven pauze rekent de app de geplande pauze, maar alleen bij meer dan 5,5 uur werken.
alter table public.time_entries add column if not exists break_set boolean not null default false;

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
    insert into public.time_entries (employee_id, clock_in, clock_out, break_minutes, break_set, flags, reason, status, edited)
    values (me, p_in, p_out, b, true, array['zelf_ingevoerd'], r, 'pending', true)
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
    perform public.notify(e.employee_id, 'Werktijd niet aangepast', coalesce(n, 'De directie heeft je doorgegeven tijd niet overgenomen.'), 'mijn');
  end if;
end $$;
revoke execute on function public.decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.decide_correction(uuid, boolean, text) to authenticated;
