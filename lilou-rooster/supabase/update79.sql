-- Update 79: planningsregels voor de zaal (vaste bezetting, parttimers, wie niet in de bediening, aparte bar).
-- De directie stelt ze in bij Instellingen; shiftleaders lezen ze voor de waarschuwing in de planning; medewerkers krijgen ze niet.
alter table public.settings add column if not exists plan_rules jsonb;
create or replace function public.staff_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.my_employee_id() is null then null else
    to_jsonb(s) - 'wifi_ips' - 'goal_labor_pct' - 'goal_productivity' - 'goal_cost_hour'
               - 'pct_avond' - 'pct_nacht' - 'pct_zondag' - 'pct_feestdag' - 'pct_vakantiegeld' - 'pct_werkgever'
               - 'staffing' - 'guest_ratios' - 'mail_on_publish' - 'plan_rules'
    || jsonb_build_object('has_wifi', coalesce(array_length(s.wifi_ips, 1), 0) > 0) end
  from public.settings s where s.id = 1
$$;
revoke execute on function public.staff_settings() from public, anon;
grant execute on function public.staff_settings() to authenticated;
