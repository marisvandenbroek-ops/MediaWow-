-- Update 61: controleronde
-- 1. Shiftleaders: per functie alleen uren; per dag een totaalbedrag, en pas vanaf 3 mensen met loon (anders is een loon af te leiden).
--    Inklokken tot 6 uur vóór of 3 uur na de dienst hoort ook bij die dienst (planning blijft leidend).
-- 2. Shiftleaders passen geen diensten uit het verleden aan, en de tijden van hun eigen dienst van vandaag ook niet.
-- 3. Ziekmelding: niet terugdateren (hooguit vanaf gisteren), tijdstip en status bepaalt de server.
-- 4. Een dienst die al geweest is kan niet meer worden overgenomen.

drop function if exists public.team_costs(date, date);
-- kind: 'plan' (geplande diensten) of 'work' (geklokte tijd, niet afgekeurd)
create or replace function public.team_costs(p_from date, p_to date)
returns table(date date, kind text, pos text, hours numeric, cost numeric, cost_hours numeric, no_wage int)
language plpgsql stable security definer set search_path = public as $$
declare st public.settings%rowtype; mgr boolean := public.is_manager(); tw jsonb; a1 int; a2 int; n1 int; n2 int; tz text := 'Europe/Amsterdam';
begin
  if not public.is_planner() then raise exception 'Alleen voor directie en shiftleaders'; end if;
  if p_to < p_from or p_to - p_from > 62 then raise exception 'Periode te lang'; end if;
  select * into st from public.settings where id = 1;
  tw := coalesce(st.toeslag_windows, '{}'::jsonb);
  a1 := hm_min(coalesce(tw->>'avondVan', '20:00')); a2 := hm_min(coalesce(tw->>'avondTot', '24:00'));
  n1 := hm_min(coalesce(tw->>'nachtVan', '00:00')); n2 := hm_min(coalesce(tw->>'nachtTot', '06:00'));
  return query
  with sh0 as (   -- geplande diensten in 'dienst-vorm'
    select 'plan'::text k, s.id::text sid, s.employee_id emp, s.date d, coalesce(nullif(s.position, ''), e.position, 'Overig') p,
      extract(epoch from s.start_time)::int / 60 st0, extract(epoch from s.end_time)::int / 60 en0, null::int brk, false fe
    from public.shifts s join public.employees e on e.id = s.employee_id
    where s.date between p_from and p_to
  ), ent as (     -- geklokte tijd: betaalde periode volgens de planning
    select t.id, t.employee_id emp, t.clock_in cin, t.clock_out cout, t.overtime_status = 'approved' ot,
      case when t.break_set or t.break_minutes > 0 then t.break_minutes end brk_given,
      (select s from public.shifts s
        where s.employee_id = t.employee_id and s.published
          and s.date in ((t.clock_in at time zone tz)::date, (t.clock_in at time zone tz)::date - 1, (t.clock_in at time zone tz)::date + 1)
          and t.clock_in >= ((s.date + s.start_time) at time zone tz) - interval '6 hours'
          and t.clock_in <= ((s.date + s.end_time + case when s.end_time <= s.start_time then interval '1 day' else interval '0' end) at time zone tz) + interval '3 hours'
        order by abs(extract(epoch from t.clock_in - ((s.date + s.start_time) at time zone tz))) limit 1) sh
    from public.time_entries t
    where t.clock_out is not null and t.status <> 'rejected'
      and (t.clock_in at time zone tz)::date between p_from and p_to
  ), ent2 as (
    select ent.*, coalesce(st.plan_leading, true) and (ent.sh).id is not null lead,
      ((ent.sh).date + (ent.sh).start_time) at time zone tz ps,
      ((ent.sh).date + (ent.sh).end_time + case when (ent.sh).end_time <= (ent.sh).start_time then interval '1 day' else interval '0' end) at time zone tz pe
    from ent
  ), ent3 as (
    select ent2.*, case when lead and cin < ps then ps else cin end s1,
      case when lead and cout > pe and not coalesce(ot, false) then pe
           when lead and cout > pe and coalesce(st.overtime_round, 30) > 0
             then pe + (floor(extract(epoch from cout - pe) / 60 / coalesce(st.overtime_round, 30)) * coalesce(st.overtime_round, 30)) * interval '1 minute'
           else cout end e1 from ent2
  ), ent4 as (
    select ent3.*, greatest(s1, e1) e2 from ent3
  ), sh1 as (
    select k, sid, emp, d, p, st0, en0, brk, fe from sh0
    union all
    select 'work', e.id::text, e.emp, (e.s1 at time zone tz)::date,
      coalesce(nullif((e.sh).position, ''), em.position, 'Overig'),
      hm_min(to_char(e.s1 at time zone tz, 'HH24:MI')), hm_min(to_char(e.e2 at time zone tz, 'HH24:MI')),
      coalesce(e.brk_given, case when extract(epoch from e.e2 - e.s1) / 3600 > 10 then 45 when extract(epoch from e.e2 - e.s1) / 3600 > 5.5 then 30 else 0 end),
      true
    from ent4 e join public.employees em on em.id = e.emp
  ), sh2 as (
    select sh1.*, ep.hourly_wage w,
      case when en0 - st0 < 0 or (en0 - st0 = 0 and not fe) then en0 - st0 + 1440 else en0 - st0 end len
    from sh1 left join public.employee_private ep on ep.employee_id = sh1.emp
  ), sh3 as (
    select sh2.*, coalesce(brk, case when len / 60.0 > 10 then 45 when len / 60.0 > 5.5 then 30 else 0 end) b from sh2
  ), fd as (
    select x.dd, (extract(dow from x.dd) = 0) sun,
      (public.nl_feestdag(x.dd) or exists (select 1 from jsonb_array_elements(coalesce(st.special_days, '[]'::jsonb)) j
        where j->>'kind' = 'feestdag' and j->>'date' = to_char(x.dd, 'YYYY-MM-DD'))) fd
    from generate_series(p_from - 1, p_to + 1, interval '1 day') g(t), lateral (select g.t::date dd) x
  ), mins as (
    select sh3.k, sh3.sid, sum(greatest(
      case when (case when a1 <= a2 then z.mm >= a1 and z.mm < a2 else z.mm >= a1 or z.mm < a2 end) then coalesce(st.pct_avond, 0) else 0 end,
      case when (case when n1 <= n2 then z.mm >= n1 and z.mm < n2 else z.mm >= n1 or z.mm < n2 end) then coalesce(st.pct_nacht, 0) else 0 end,
      case when f.sun then coalesce(st.pct_zondag, 0) else 0 end,
      case when f.fd then coalesce(st.pct_feestdag, 0) else 0 end)) pctsum
    from sh3, generate_series(0, sh3.len - 1) i,
      lateral (select (sh3.st0 + i) % 1440 mm, sh3.d + ((sh3.st0 + i) / 1440) dday) z
      join fd f on f.dd = z.dday
    where sh3.w > 0
    group by sh3.k, sh3.sid
  ), r as (
    select sh3.d, sh3.k, sh3.p, sh3.emp, greatest(0, sh3.len - sh3.b) pm, coalesce(sh3.w > 0, false) paid,
      case when sh3.w > 0 then
        (sh3.w * greatest(0, sh3.len - sh3.b) / 60.0
         + case when sh3.len > 0 then sh3.w * (coalesce(m.pctsum, 0) / 100.0) / 60.0 * (greatest(0, sh3.len - sh3.b)::numeric / sh3.len) else 0 end)
        * (1 + coalesce(st.pct_vakantiegeld, 8) / 100.0) * (1 + coalesce(st.pct_werkgever, 25) / 100.0) else 0 end c
    from sh3 left join mins m on m.k = sh3.k and m.sid = sh3.sid
  )
  -- directie: per dag en functie
  select r.d, r.k, r.p, round(sum(r.pm) / 60.0, 2), round(sum(r.c), 2),
    round(sum(case when r.paid then r.pm else 0 end) / 60.0, 2), (count(*) filter (where not r.paid))::int
  from r where mgr group by r.d, r.k, r.p
  union all
  -- shiftleader: per functie alleen uren
  select r.d, r.k, r.p, round(sum(r.pm) / 60.0, 2), 0::numeric, 0::numeric, 0
  from r where not mgr group by r.d, r.k, r.p
  union all
  -- shiftleader: dagtotaal (functie '*'); bij minder dan 3 mensen met loon geen bedrag, anders is iemands loon af te leiden
  select r.d, r.k, '*', 0::numeric,
    case when count(distinct r.emp) filter (where r.paid) >= 3 then round(sum(r.c), 2) end,
    case when count(distinct r.emp) filter (where r.paid) >= 3 then round(sum(case when r.paid then r.pm else 0 end) / 60.0, 2) else 0 end, 0
  from r where not mgr group by r.d, r.k;
end $$;

revoke all on function public.team_costs(date, date) from public, anon;
grant execute on function public.team_costs(date, date) to authenticated;

-- (een trigger i.p.v. RLS: zo krijgt de app een duidelijke foutmelding, en het geldt ook voor shifts_bulk)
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
     or (tg_op = 'UPDATE' and old.employee_id = me and old.date = t
         and (new.start_time, new.end_time, new.date) is distinct from (old.start_time, old.end_time, old.date))
     or (tg_op = 'DELETE' and old.employee_id = me and old.date = t) then
    raise exception 'Je eigen dienst van vandaag past de directie aan.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists shifts_lead_guard on public.shifts;
create trigger shifts_lead_guard before insert or update or delete on public.shifts for each row execute function public.trg_shift_lead_guard();

create or replace function public.trg_request_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_manager() or current_user <> 'authenticated' then return new; end if;   -- directie en de server zelf
  new.created_at := now(); new.decided_at := null; new.recovered_at := null;
  if new.type = 'ziek' and new.start_date < (now() at time zone 'Europe/Amsterdam')::date - 1 then
    raise exception 'Je kunt je niet met terugwerkende kracht ziek melden. Neem contact op met de leiding.';
  end if;
  return new;
end $$;
drop trigger if exists requests_insert_guard on public.requests;
create trigger requests_insert_guard before insert on public.requests for each row execute function public.trg_request_insert();

create or replace function public.swap_respond(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); w public.swaps; s public.shifts; need boolean;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  select * into w from public.swaps where id = p_id for update;
  if not found or w.status <> 'open' then raise exception 'Dit verzoek is niet meer open.'; end if;
  if w.from_employee = me or (w.to_employee is not null and w.to_employee <> me) then raise exception 'Dit verzoek is niet voor jou.'; end if;
  select * into s from public.shifts where id = w.shift_id;
  if p_accept and s.date < (now() at time zone 'Europe/Amsterdam')::date then raise exception 'Deze dienst is al geweest.'; end if;
  if not p_accept then
    if w.to_employee is null then return; end if;   -- aanbod aan iedereen: niets doen
    update public.swaps set status = 'rejected', decided_at = now() where id = p_id;
    perform public.notify(w.from_employee, 'Verzoek geweigerd', public.first_name(me) || ' kan ' || public.shift_label(s.date, s.start_time, s.end_time) || ' niet overnemen', 'diensten');
    return;
  end if;
  update public.swaps set status = 'accepted', taken_by = me where id = p_id;
  select swap_needs_approval into need from public.settings where id = 1;
  if coalesce(need, true) then
    perform public.notify(w.from_employee, 'Collega gevonden', public.first_name(me) || ' neemt ' || public.shift_label(s.date, s.start_time, s.end_time) || ' over. Wacht op goedkeuring van de leiding.', 'diensten');
    perform public.notify_managers('Ruil ter goedkeuring', public.first_name(w.from_employee) || ' → ' || public.first_name(me) || ': '
      || public.shift_label(s.date, s.start_time, s.end_time), 'aanvragen:ruilen');
    perform public.notify_planners('Ruil ter goedkeuring', public.first_name(w.from_employee) || ' → ' || public.first_name(me) || ': '
      || public.shift_label(s.date, s.start_time, s.end_time), 'diensten', array[me, w.from_employee]);
  else
    perform public.swap_execute(p_id);
    perform public.notify(w.from_employee, 'Ruil geregeld', public.first_name(me) || ' neemt ' || public.shift_label(s.date, s.start_time, s.end_time) || ' over.', 'mijn');
    perform public.notify_managers('Dienst geruild', public.first_name(w.from_employee) || ' → ' || public.first_name(me) || ': ' || public.shift_label(s.date, s.start_time, s.end_time), 'planning');
  end if;
end $$;

-- ook bij meerdere diensten tegelijk (shifts_bulk draait als eigenaar, dus de trigger ziet het niet)
create or replace function public.shifts_bulk(p_ids uuid[], p_action text) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int; n_open int := 0; v_except uuid;
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan diensten aanpassen.'; end if;
  if p_action not in ('delete', 'open') then raise exception 'Onbekende actie.'; end if;
  if not public.is_manager() and exists (select 1 from public.shifts where id = any(p_ids)
       and (date < public.today_nl() or (employee_id = public.my_employee_id() and date = public.today_nl()))) then
    raise exception 'Diensten in het verleden en je eigen dienst van vandaag past de directie aan.';
  end if;
  if p_ids is null or array_length(p_ids, 1) is null then return 0; end if;
  -- eerst de meldingen bepalen (één per actieve medewerker, alleen gepubliceerde komende diensten)
  for r in select s.employee_id, count(*) c, min(public.shift_label(s.date, s.start_time, s.end_time)) one
             from public.shifts s join public.employees e on e.id = s.employee_id and e.active
            where s.id = any(p_ids) and s.published and s.date >= public.today_nl() group by s.employee_id loop
    perform public.notify(r.employee_id, case when r.c = 1 then 'Dienst vervallen' else r.c || ' diensten vervallen' end,
      case when r.c = 1 then r.one else 'Er zijn ' || r.c || ' diensten van je uit het rooster gehaald. Tik om je rooster te bekijken.' end, 'mijn');
  end loop;
  -- open diensten tellen ook als de medewerker al uit dienst is (juist dan moeten collega's het weten)
  select count(*) into n_open from public.shifts where id = any(p_ids) and employee_id is not null and published and date >= public.today_nl();
  -- gaat het om één medewerker, dan krijgt die zelf geen 'open diensten'-melding over zijn eigen diensten
  select case when count(distinct employee_id) = 1 then (array_agg(employee_id))[1] end into v_except
    from public.shifts where id = any(p_ids) and employee_id is not null;
  perform set_config('rooster.skip_notify', '1', true);
  if p_action = 'delete' then
    delete from public.shifts where id = any(p_ids);
  else
    update public.shifts set employee_id = null where id = any(p_ids) and employee_id is not null;
  end if;
  get diagnostics n = row_count;
  if p_action = 'open' and n_open > 0 then
    perform public.notify_team('Open dienst' || case when n_open > 1 then 'en' else '' end || ' beschikbaar',
      n_open || ' open dienst' || case when n_open > 1 then 'en' else '' end || ' in het rooster. Meld je aan!', 'diensten', v_except);
  end if;
  return n;
end $$;
