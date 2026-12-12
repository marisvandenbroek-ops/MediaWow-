-- Update 67: eerder begonnen telt mee na bevestiging door de leiding
-- Tot nu toe telde inklokken vóór het begin van de dienst nooit mee. Begint iemand op verzoek eerder,
-- dan bevestigt de leiding dat bij het goedkeuren ("Klopt het dat ... eerder is begonnen?").
-- De eerdere tijd wordt naar beneden afgerond, net als overuren (settings.overtime_round).

alter table public.time_entries add column if not exists early_ok boolean not null default false;

-- 1. Goedkeuren door de leiding: extra keuze p_early
drop function if exists public.lead_decide_entry(uuid, text, text, text);
create or replace function public.lead_decide_entry(p_entry uuid, p_status text, p_note text default null, p_ot text default null, p_early boolean default null)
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
  if not public.is_manager() and exists (select 1 from public.employees m where m.id = e.employee_id and m.role = 'manager') then
    raise exception 'Uren van de directie keurt de directie goed.';
  end if;
  if e.clock_out is null then raise exception 'Deze medewerker is nog ingeklokt.'; end if;
  if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld.'; end if;
  if p_status = 'approved' and e.corr_status = 'requested' then raise exception 'Beslis eerst over de doorgegeven tijd.'; end if;
  if p_status = 'approved' and e.overtime_status = 'requested' and p_ot is null then raise exception 'Kies met of zonder overuren.'; end if;
  update public.time_entries
     set status = p_status,
         manager_note = coalesce(n, manager_note),
         overtime_status = case when p_ot is not null and e.overtime_status = 'requested' then p_ot else overtime_status end,
         early_ok = case when p_early is not null and p_status = 'approved' then p_early else early_ok end
   where id = e.id;
end $$;
revoke execute on function public.lead_decide_entry(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.lead_decide_entry(uuid, text, text, text, boolean) to authenticated;

-- 2. team_costs: bevestigd eerder begin telt mee in de kosten
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  if position('t.early_ok early' in d) > 0 then return; end if;
  n := replace(d, $x$t.overtime_status = 'approved' ot,$x$, $x$t.overtime_status = 'approved' ot, t.early_ok early,$x$);
  n := replace(n, $x$case when lead and cin < ps then ps else cin end s1,$x$,
    $x$case when lead and cin < ps and not coalesce(early, false) then ps
           when lead and cin < ps and coalesce(st.overtime_round, 30) > 0
             then ps - (floor(floor(extract(epoch from ps - cin) / 60) / coalesce(st.overtime_round, 30)) * coalesce(st.overtime_round, 30)) * interval '1 minute'
           else cin end s1,$x$);
  if position('t.early_ok early' in n) = 0 or position('not coalesce(early, false) then ps' in n) = 0 then
    raise exception 'team_costs: tekst niet gevonden';
  end if;
  execute n;
end $$;
