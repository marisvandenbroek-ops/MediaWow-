-- Update 60: shiftleader ziet per dag het percentage personeelskosten van de verwachte omzet.
-- De server rekent het uit; lonen en bedragen verlaten de database niet. Afgerond op hele procenten.
-- Rekent hetzelfde als de app (costOf + loonkosten): standaardpauze, avond/nacht/zondag/feestdag-toeslag
-- (hoogste telt), vakantiegeld en werkgeverslasten. Diensten zonder uurloon tellen niet mee.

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

create or replace function public.plan_labor_pct(p_from date, p_to date)
returns table(date date, pct int, goal numeric)
language plpgsql stable security definer set search_path = public as $$
declare st public.settings%rowtype; tw jsonb; a1 int; a2 int; n1 int; n2 int;
begin
  if not public.is_planner() then raise exception 'Alleen voor directie en shiftleaders'; end if;
  if p_to < p_from or p_to - p_from > 62 then raise exception 'Periode te lang'; end if;
  select * into st from public.settings where id = 1;
  tw := coalesce(st.toeslag_windows, '{}'::jsonb);
  a1 := (select case when v = '24:00' then 1440 else extract(epoch from v::time)::int / 60 end from (select coalesce(tw->>'avondVan', '20:00') v) x);
  a2 := (select case when v = '24:00' then 1440 else extract(epoch from v::time)::int / 60 end from (select coalesce(tw->>'avondTot', '24:00') v) x);
  n1 := (select case when v = '24:00' then 1440 else extract(epoch from v::time)::int / 60 end from (select coalesce(tw->>'nachtVan', '00:00') v) x);
  n2 := (select case when v = '24:00' then 1440 else extract(epoch from v::time)::int / 60 end from (select coalesce(tw->>'nachtTot', '06:00') v) x);
  return query
  with sh as (
    select s.id, s.date d, ep.hourly_wage w, extract(epoch from s.start_time)::int / 60 st0,
      case when (extract(epoch from s.end_time)::int - extract(epoch from s.start_time)::int) / 60 <= 0
           then (extract(epoch from s.end_time)::int - extract(epoch from s.start_time)::int) / 60 + 1440
           else (extract(epoch from s.end_time)::int - extract(epoch from s.start_time)::int) / 60 end len
    from public.shifts s join public.employee_private ep on ep.employee_id = s.employee_id
    where s.date between p_from and p_to and ep.hourly_wage > 0
  ), sh2 as (
    select sh.*, greatest(0, len - case when len / 60.0 > 10 then 45 when len / 60.0 > 5.5 then 30 else 0 end) net from sh
  ), fd as (
    select x.dd, (extract(dow from x.dd) = 0) sun,
      (public.nl_feestdag(x.dd) or exists (select 1 from jsonb_array_elements(coalesce(st.special_days, '[]'::jsonb)) j
        where j->>'kind' = 'feestdag' and j->>'date' = to_char(x.dd, 'YYYY-MM-DD'))) fd
    from generate_series(p_from, p_to + 1, interval '1 day') g(t), lateral (select g.t::date dd) x
  ), mins as (
    select sh2.id, sum(greatest(
      case when (case when a1 <= a2 then mm >= a1 and mm < a2 else mm >= a1 or mm < a2 end) then coalesce(st.pct_avond, 0) else 0 end,
      case when (case when n1 <= n2 then mm >= n1 and mm < n2 else mm >= n1 or mm < n2 end) then coalesce(st.pct_nacht, 0) else 0 end,
      case when f.sun then coalesce(st.pct_zondag, 0) else 0 end,
      case when f.fd then coalesce(st.pct_feestdag, 0) else 0 end)) pctsum
    from sh2, generate_series(0, sh2.len - 1) i,
      lateral (select (sh2.st0 + i) % 1440 mm, sh2.d + ((sh2.st0 + i) / 1440) dday) z
      join fd f on f.dd = z.dday
    group by sh2.id
  ), cost as (
    select sh2.d, sum(
      (sh2.w * sh2.net / 60.0 + case when sh2.len > 0 then sh2.w * (coalesce(m.pctsum, 0) / 100.0) / 60.0 * (sh2.net::numeric / sh2.len) else 0 end)
      * (1 + coalesce(st.pct_vakantiegeld, 8) / 100.0) * (1 + coalesce(st.pct_werkgever, 25) / 100.0)) k
    from sh2 left join mins m on m.id = sh2.id group by sh2.d
  )
  select r.date, case when r.forecast > 0 then round(coalesce(c.k, 0) / r.forecast * 100)::int end, st.goal_labor_pct
  from public.revenue r left join cost c on c.d = r.date
  where r.date between p_from and p_to and r.forecast > 0;
end $$;

revoke all on function public.plan_labor_pct(date, date) from public, anon;
grant execute on function public.plan_labor_pct(date, date) to authenticated;
