-- Update 66: tweede controleronde beveiliging
-- 1. Shiftleaders: kosten met één gemiddeld uurloon van het team. Zo valt er uit geen enkele dienst een persoonlijk loon af te leiden.
-- 2. Shiftleader: eigen dienst van vandaag ook niet via publiceren/concept; diensten die al afgelopen zijn past de directie aan.
-- 3. Publiceren door een shiftleader: alleen vanaf vandaag, niet de eigen dienst van vandaag.
-- 4. Geboortedatum: zelf invullen kan één keer; wijzigen doet de directie (leeftijdsregels en jeugdloon hangen ervan af).

-- 1. team_costs
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  if position('avgw numeric' in d) > 0 then return; end if;
  n := replace(d, $x$tz text := 'Europe/Amsterdam';$x$, $x$tz text := 'Europe/Amsterdam'; avgw numeric;$x$);
  n := replace(n, $x$  select * into st from public.settings where id = 1;$x$,
    $x$  select * into st from public.settings where id = 1;
  -- shiftleader: één gemiddeld uurloon (van minstens 3 mensen), nooit een persoonlijk loon
  select case when count(*) >= 3 then avg(p.hourly_wage) end into avgw
    from public.employee_private p join public.employees e on e.id = p.employee_id where e.active and p.hourly_wage > 0;$x$);
  n := replace(n, 'select sh1.*, ep.hourly_wage w,', 'select sh1.*, case when mgr then ep.hourly_wage when ep.hourly_wage > 0 then avgw end w,');
  if position('avgw numeric' in n) = 0 or position('into avgw' in n) = 0 or position('then avgw end w' in n) = 0 then
    raise exception 'team_costs: tekst niet gevonden';
  end if;
  execute n;
end $$;

-- 2. shiftleader-slot op diensten
create or replace function public.trg_shift_lead_guard() returns trigger
language plpgsql set search_path = public as $$
declare t date := (now() at time zone 'Europe/Amsterdam')::date; me uuid; chg boolean;
begin
  if current_user <> 'authenticated' or not public.is_planner() or public.is_manager() then return coalesce(new, old); end if;
  me := public.my_employee_id();
  if (tg_op <> 'INSERT' and old.date < t) or (tg_op <> 'DELETE' and new.date < t) then
    raise exception 'Diensten in het verleden past de directie aan.';
  end if;
  -- wat voor de uren telt: wie, wanneer, pauze en of de dienst gepubliceerd is (een notitie mag altijd)
  chg := tg_op <> 'UPDATE' or (new.employee_id, new.start_time, new.end_time, new.date, new.break_minutes, new.published)
           is distinct from (old.employee_id, old.start_time, old.end_time, old.date, old.break_minutes, old.published);
  if chg and ((tg_op <> 'INSERT' and (((old.date + old.end_time) + case when old.end_time <= old.start_time then interval '1 day' else interval '0' end) at time zone 'Europe/Amsterdam') <= now()) or (tg_op <> 'DELETE' and (((new.date + new.end_time) + case when new.end_time <= new.start_time then interval '1 day' else interval '0' end) at time zone 'Europe/Amsterdam') <= now())) then
    raise exception 'Deze dienst is al afgelopen. Dat past de directie aan.';
  end if;
  if tg_op = 'UPDATE' and ((old.date + old.start_time) at time zone 'Europe/Amsterdam') <= now() and (new.employee_id, new.start_time, new.date) is distinct from (old.employee_id, old.start_time, old.date) then
    raise exception 'Deze dienst is al begonnen. Alleen de eindtijd kun je nog aanpassen.';
  end if;
  if (tg_op = 'INSERT' and new.employee_id = me and new.date = t)
     or (tg_op = 'UPDATE' and chg and (old.employee_id = me or new.employee_id = me) and (old.date = t or new.date = t))
     or (tg_op = 'DELETE' and old.employee_id = me and old.date = t) then
    raise exception 'Je eigen dienst van vandaag past de directie aan.';
  end if;
  return coalesce(new, old);
end $$;

-- 3. publiceren
create or replace function public.publish_week(p_from date, p_to date) returns int
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; r record; n_open int; mgr boolean := public.is_manager(); me uuid := public.my_employee_id();
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan publiceren.'; end if;
  perform set_config('rooster.skip_notify', '1', true);
  with upd as (update public.shifts set published = true
                where date between p_from and p_to and not published
                  and (mgr or (date >= public.today_nl() and not (date = public.today_nl() and employee_id is not distinct from me)))   -- shiftleader: niet het verleden, niet de eigen dienst van vandaag
                returning id)
  select array_agg(id) into ids from upd;
  if ids is null then return 0; end if;
  for r in select employee_id, count(*) n from public.shifts where id = any(ids) and employee_id is not null group by employee_id loop
    perform public.notify(r.employee_id, 'Je rooster voor week ' || extract(week from p_from)::int || ' staat klaar',
      'Je hebt ' || r.n || ' nieuwe dienst' || case when r.n > 1 then 'en' else '' end || '. Tik om je rooster te bekijken.', 'mijn');
  end loop;
  select count(*) into n_open from public.shifts where id = any(ids) and employee_id is null;
  if n_open > 0 then
    perform public.notify_team('Open dienst' || case when n_open > 1 then 'en' else '' end || ' beschikbaar',
      n_open || ' open dienst' || case when n_open > 1 then 'en' else '' end || ' in week ' || extract(week from p_from)::int || '. Meld je aan!', 'diensten');
  end if;
  return array_length(ids, 1);
end $$;
revoke execute on function public.publish_week(date, date) from public, anon;
grant execute on function public.publish_week(date, date) to authenticated;

-- 4. geboortedatum: één keer zelf invullen
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.save_my_profile(text, date, jsonb, text, boolean)'::regprocedure) into d;
  if position('wijzigt de directie' in d) > 0 then return; end if;
  n := replace(d, $x$  if p_shirt is not null and p_shirt not in$x$,
    $x$  if exists (select 1 from public.employee_private where employee_id = me and birth_date is not null and birth_date <> p_birth) then
    raise exception 'Je geboortedatum wijzigt de directie. Klopt hij niet? Geef het door.';
  end if;
  if p_shirt is not null and p_shirt not in$x$);
  if n = d then raise exception 'save_my_profile: tekst niet gevonden'; end if;
  execute n;
end $$;
