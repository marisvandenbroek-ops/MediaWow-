-- Update 84: "loon is inclusief vakantiegeld" telt alleen voor de directie mee in de kosten.
-- De shiftleader krijgt altijd het standaardpercentage, zodat uit het dagtotaal niet af te leiden is wie een all-in loon heeft.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  if position('(mgr and coalesce(ep.no_holiday_pay, false)) nvg' in d) > 0 then return; end if;
  n := replace(d, $x$coalesce(ep.no_holiday_pay, false) nvg,$x$, $x$(mgr and coalesce(ep.no_holiday_pay, false)) nvg,$x$);
  if position('(mgr and coalesce(ep.no_holiday_pay, false)) nvg' in n) = 0 then
    raise exception 'team_costs: tekst niet gevonden';
  end if;
  execute n;
end $$;
