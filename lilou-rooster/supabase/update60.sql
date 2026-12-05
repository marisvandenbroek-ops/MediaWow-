-- Update 60: shiftleaders zien dezelfde cijfers als de directie, maar geen lonen.
-- team_costs() rekent op de server de personeelskosten uit, per dag en per functie, gepland en gewerkt.
-- Uurlonen verlaten de database niet; alleen totalen. Zelfde regels als de app (costOf, loonkosten, paidSpan):
-- standaardpauze, avond/nacht/zondag/feestdag-toeslag (hoogste telt), vakantiegeld, werkgeverslasten,
-- planning is leidend (vroeg inklokken telt nooit, laat uitklokken alleen met goedgekeurde overuren,
-- naar beneden afgerond op hele halve uren of kwartieren).
-- Shiftleaders mogen ook de omzet zien en invullen.

drop function if exists public.plan_labor_pct(date, date);

-- goedgekeurde overuren naar beneden afronden op hele blokken (0 = niet afronden)
alter table public.settings add column if not exists overtime_round int not null default 30;
alter table public.settings drop constraint if exists settings_overtime_round_check;
alter table public.settings add constraint settings_overtime_round_check check (overtime_round in (0, 15, 30));


create or replace function public.nl_feestdag(d date)
returns boolean language plpgsql immutable as $$
declare y int := extract(year from d); a int; b int; c int; dd int; e int; f int; g int; h int; i int; k int; l int; m int; n int; ea date; kd date;
begin
  a := y % 19; b := y / 100; c := y % 100; dd := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - dd - g + 15) % 30; i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7;
  m := (a + 11 * h + 22 * l) / 451; n := h + l - 7 * m + 114;
  ea := make_date(y, n / 31, n % 31 + 1);
  kd := make_date(y, 4, 27); if extract(dow from kd) = 0 then kd := make_date(y, 4, 26); end if;
  return d in (make_date(y, 1, 1), ea, ea + 1, kd, make_date(y, 5, 5), ea + 39, ea + 49, ea + 50, make_date(y, 12, 25), make_date(y, 12, 26));
end $$;

create or replace function public.hm_min(t text)
returns int language sql immutable as $$
  select case when t = '24:00' then 1440 else split_part(t, ':', 1)::int * 60 + split_part(t, ':', 2)::int end
$$;

drop function if exists public.team_costs(date, date);
-- kind: 'plan' (geplande diensten) of 'work' (geklokte tijd, niet afgekeurd)
create or replace function public.team_costs(p_from date, p_to date)
returns table(date date, kind text, pos text, hours numeric, cost numeric, cost_hours numeric, no_wage int)
language plpgsql stable security definer set search_path = public as $$
declare st public.settings%rowtype; tw jsonb; a1 int; a2 int; n1 int; n2 int; tz text := 'Europe/Amsterdam';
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
          and t.clock_in >= ((s.date + s.start_time) at time zone tz) - interval '3 hours'
          and t.clock_in <= ((s.date + s.end_time + case when s.end_time <= s.start_time then interval '1 day' else interval '0' end) at time zone tz)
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
  )
  select sh3.d, sh3.k, sh3.p,
    round(sum(greatest(0, sh3.len - sh3.b)) / 60.0, 2),
    round(sum(case when sh3.w > 0 then
      (sh3.w * greatest(0, sh3.len - sh3.b) / 60.0
       + case when sh3.len > 0 then sh3.w * (coalesce(m.pctsum, 0) / 100.0) / 60.0 * (greatest(0, sh3.len - sh3.b)::numeric / sh3.len) else 0 end)
      * (1 + coalesce(st.pct_vakantiegeld, 8) / 100.0) * (1 + coalesce(st.pct_werkgever, 25) / 100.0) else 0 end), 2),
    round(sum(case when sh3.w > 0 then greatest(0, sh3.len - sh3.b) else 0 end) / 60.0, 2),
    count(*) filter (where not coalesce(sh3.w > 0, false))::int
  from sh3 left join mins m on m.k = sh3.k and m.sid = sh3.sid
  group by sh3.d, sh3.k, sh3.p;
end $$;

revoke all on function public.team_costs(date, date) from public, anon;
grant execute on function public.team_costs(date, date) to authenticated;

-- koppeling aan de dienst: ook een dienst die net na middernacht begint (ingeklokt vóór 0:00)
create or replace function public.entry_shift(e public.time_entries) returns public.shifts
language sql stable security definer set search_path = public as $$
  select x.* from public.shifts x
   where x.employee_id = e.employee_id and x.published
     and x.date between (e.clock_in at time zone 'Europe/Amsterdam')::date - 1 and (e.clock_in at time zone 'Europe/Amsterdam')::date + 1
     and e.clock_in between public.shift_start_ts(x) - interval '3 hours' and public.shift_end_ts(x)
   order by abs(extract(epoch from (public.shift_start_ts(x) - e.clock_in))) limit 1
$$;
revoke execute on function public.entry_shift(public.time_entries) from public, anon, authenticated;

-- omzet: directie en shiftleaders
drop policy if exists revenue_mgr on public.revenue;
drop policy if exists revenue_plan on public.revenue;
create policy revenue_plan on public.revenue for all to authenticated
  using (public.is_planner()) with check (public.is_planner());
