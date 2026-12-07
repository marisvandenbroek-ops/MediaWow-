-- Update 65: controleronde beveiliging
-- 1. Shiftleaders: kosten zonder conceptdiensten (uren tellen wel) en afgerond op € 25 per dag (anders is via een proefdienst iemands loon af te leiden).
-- 2. Eigen dienst van vandaag: ook niet via 'overnemen en terugzetten' (trigger kijkt nu naar oud én nieuw).
-- 3. Open dienst toewijzen en ruil goedkeuren: shiftleaders niet voor diensten die al begonnen/geweest zijn of hun eigen dienst van vandaag.
-- 4. Ruil accepteren: beide diensten moeten nog moeten beginnen (tijdstip, niet alleen de datum).

-- 1. team_costs
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  n := replace(d, 'coalesce(sh3.w > 0, false) paid,
      case when sh3.w > 0 then',
    'coalesce(sh3.w > 0 and (mgr or sh3.k = ''work'' or exists (select 1 from public.shifts q where q.id::text = sh3.sid and q.published)), false) paid,   -- shiftleader: conceptdiensten zonder bedrag
      case when sh3.w > 0 and (mgr or sh3.k = ''work'' or exists (select 1 from public.shifts q where q.id::text = sh3.sid and q.published)) then');
  n := replace(n, 'case when count(distinct r.emp) filter (where r.paid) >= 3 then round(sum(r.c), 2) end,',
                  'case when count(distinct r.emp) filter (where r.paid) >= 3 then round(sum(r.c) / 25) * 25 end,');
  if n = d or position('q.published)), false) paid' in n) = 0 or position('round(sum(r.c) / 25) * 25' in n) = 0 then
    raise exception 'team_costs: tekst niet gevonden';
  end if;
  execute n;
end $$;

-- 2. shiftleader: eigen dienst van vandaag nooit aanpassen, ook niet via een omweg
create or replace function public.trg_shift_lead_guard() returns trigger
language plpgsql set search_path = public as $$
declare t date := (now() at time zone 'Europe/Amsterdam')::date; me uuid;
begin
  if current_user <> 'authenticated' or not public.is_planner() or public.is_manager() then return coalesce(new, old); end if;
  me := public.my_employee_id();
  if (tg_op <> 'INSERT' and old.date < t) or (tg_op <> 'DELETE' and new.date < t) then
    raise exception 'Diensten in het verleden past de directie aan.';
  end if;
  if (tg_op = 'INSERT' and new.employee_id = me and new.date = t)
     or (tg_op = 'UPDATE' and (old.employee_id = me or new.employee_id = me) and (old.date = t or new.date = t)
         and (new.employee_id, new.start_time, new.end_time, new.date, new.break_minutes)
             is distinct from (old.employee_id, old.start_time, old.end_time, old.date, old.break_minutes))
     or (tg_op = 'DELETE' and old.employee_id = me and old.date = t) then
    raise exception 'Je eigen dienst van vandaag past de directie aan.';
  end if;
  return coalesce(new, old);
end $$;

-- 3a. open dienst toewijzen
create or replace function public.open_assign(p_shift uuid, p_emp uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.shifts; r record;
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan toewijzen.'; end if;
  if not exists (select 1 from public.employees where id = p_emp and active) then raise exception 'Deze medewerker is niet (meer) actief.'; end if;
  if not public.is_manager() then
    select * into s from public.shifts where id = p_shift;
    if found and (public.shift_start_ts(s) <= now() or s.date < public.today_nl()) then raise exception 'Deze dienst is al begonnen of geweest. Dat past de directie aan.'; end if;
    if found and p_emp = public.my_employee_id() and s.date = public.today_nl() then raise exception 'Je eigen dienst van vandaag past de directie aan.'; end if;
  end if;
  perform set_config('rooster.skip_notify', '1', true);
  update public.shifts set employee_id = p_emp where id = p_shift and employee_id is null returning * into s;
  if not found then raise exception 'Deze dienst is al toegewezen.'; end if;
  update public.shift_applications set status = case when employee_id = p_emp then 'accepted' else 'rejected' end where shift_id = p_shift;
  perform public.notify(p_emp, 'Open dienst is van jou', public.shift_label(s.date, s.start_time, s.end_time), 'mijn');
  for r in select employee_id from public.shift_applications where shift_id = p_shift and employee_id <> p_emp loop
    perform public.notify(r.employee_id, 'Open dienst vergeven', public.shift_label(s.date, s.start_time, s.end_time) || ' is aan een collega gegeven.', 'diensten');
  end loop;
end $$;

-- 3b. ruil goedkeuren
create or replace function public.swap_decide(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare w public.swaps; s public.shifts; s2 public.shifts; lbl text; me uuid := public.my_employee_id();
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan ruilen goedkeuren.'; end if;
  select * into w from public.swaps where id = p_id for update;
  if not found or w.status <> 'accepted' then raise exception 'Dit verzoek wacht niet op goedkeuring.'; end if;
  if not public.is_manager() and me in (w.from_employee, w.taken_by) then raise exception 'Je eigen ruil wordt door iemand anders goedgekeurd.'; end if;
  select * into s from public.shifts where id = w.shift_id;
  if p_approve and not public.is_manager() then
    if public.shift_start_ts(s) <= now() then raise exception 'Deze dienst is al begonnen of geweest. Dat past de directie aan.'; end if;
    if w.swap_shift_id is not null then
      select * into s2 from public.shifts where id = w.swap_shift_id;
      if found and public.shift_start_ts(s2) <= now() then raise exception 'De dienst waartegen geruild wordt is al begonnen of geweest. Dat past de directie aan.'; end if;
    end if;
  end if;
  lbl := public.shift_label(s.date, s.start_time, s.end_time);
  if p_approve then
    perform public.swap_execute(p_id);
    update public.swaps set manager_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
    perform public.notify(w.from_employee, 'Ruil goedgekeurd', lbl || ' is overgenomen door ' || public.first_name(w.taken_by), 'mijn');
    perform public.notify(w.taken_by, 'Ruil goedgekeurd', lbl || ' staat nu in jouw rooster', 'mijn');
  else
    update public.swaps set status = 'rejected', decided_at = now(), manager_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
    perform public.notify(w.from_employee, 'Ruil afgewezen', lbl || coalesce(' — ' || nullif(trim(p_note), ''), ''), 'diensten');
    perform public.notify(w.taken_by, 'Ruil afgewezen', lbl || coalesce(' — ' || nullif(trim(p_note), ''), ''), 'diensten');
  end if;
end $$;
revoke execute on function public.swap_decide(uuid, boolean, text) from public, anon;
grant execute on function public.swap_decide(uuid, boolean, text) to authenticated;
revoke execute on function public.open_assign(uuid, uuid) from public, anon;
grant execute on function public.open_assign(uuid, uuid) to authenticated;

-- 4. ruil accepteren: op tijdstip, en ook de dienst waartegen geruild wordt
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.swap_respond(uuid, boolean)'::regprocedure) into d;
  n := replace(d, $x$if p_accept and s.date < (now() at time zone 'Europe/Amsterdam')::date then raise exception 'Deze dienst is al geweest.'; end if;$x$,
    $x$if p_accept and public.shift_start_ts(s) <= now() then raise exception 'Deze dienst is al begonnen of geweest.'; end if;
  if p_accept and w.swap_shift_id is not null and exists (select 1 from public.shifts x where x.id = w.swap_shift_id and public.shift_start_ts(x) <= now()) then
    raise exception 'De dienst waartegen geruild wordt is al begonnen of geweest.';
  end if;$x$);
  if n = d then raise exception 'swap_respond: tekst niet gevonden'; end if;
  execute n;
end $$;
