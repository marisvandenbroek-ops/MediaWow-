-- Update 83: "loon is inclusief vakantiegeld" geldt ook voor een uurloon (all-in): dan geen vakantiegeld erbovenop in de kosten
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  if position('ep.no_holiday_pay' in d) > 0 then return; end if;
  n := replace(d, $x$when ep.hourly_wage > 0 then avgw end w,$x$, $x$when ep.hourly_wage > 0 then avgw end w, coalesce(ep.no_holiday_pay, false) nvg,$x$);
  n := replace(n, $x$* (1 + coalesce(st.pct_vakantiegeld, 8) / 100.0) * (1 + coalesce(st.pct_werkgever, 25) / 100.0) else 0 end c$x$,
    $x$* (1 + case when sh3.nvg then 0 else coalesce(st.pct_vakantiegeld, 8) end / 100.0) * (1 + coalesce(st.pct_werkgever, 25) / 100.0) else 0 end c$x$);
  if position('ep.no_holiday_pay' in n) = 0 or position('when sh3.nvg then 0' in n) = 0 then
    raise exception 'team_costs: tekst niet gevonden';
  end if;
  execute n;
end $$;
