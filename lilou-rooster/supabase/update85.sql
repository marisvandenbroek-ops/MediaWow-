-- Update 85: kloktijden tellen in hele blokken, altijd naar beneden (bijv. per 10 minuten: 22:13 wordt 22:10).
-- De echte kloktijd blijft bewaard; alleen wat meetelt wordt afgerond. 0 = niet afronden.
alter table public.settings add column if not exists clock_round int not null default 0;
alter table public.settings drop constraint if exists settings_clock_round_check;
alter table public.settings add constraint settings_clock_round_check check (clock_round in (0, 5, 10, 15));

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  if position('st.clock_round' in d) > 0 then return; end if;
  n := replace(d, $x$select t.id, t.employee_id emp, t.clock_in cin, t.clock_out cout,$x$,
    $x$select t.id, t.employee_id emp,
      case when coalesce(st.clock_round, 0) > 0 then to_timestamp(floor(extract(epoch from t.clock_in) / (st.clock_round * 60)) * st.clock_round * 60) else t.clock_in end cin,
      case when coalesce(st.clock_round, 0) > 0 then to_timestamp(floor(extract(epoch from t.clock_out) / (st.clock_round * 60)) * st.clock_round * 60) else t.clock_out end cout, t.clock_out rcout,$x$);
  -- na het einde van de dienst uitgeklokt: afronden gaat nooit onder het geplande einde
  n := replace(n, $x$else cout end e1 from ent2$x$, $x$else case when lead and rcout >= pe and cout < pe then pe else cout end end e1 from ent2$x$);
  if position('st.clock_round' in n) = 0 or position('rcout >= pe' in n) = 0 then raise exception 'team_costs: tekst niet gevonden'; end if;
  execute n;
end $$;
