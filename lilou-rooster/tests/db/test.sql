-- Databasetests voor de rooster-app. Draai met: tests/db/run.sh
-- Elke controle stopt het script met een duidelijke melding als hij faalt.
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
set client_min_messages = warning;

-- ---------- hulpmiddelen ----------
create or replace function t_ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'MISLUKT: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;
create or replace function t_fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'ok  % (%)', msg, sqlerrm; return; end;
  raise exception 'MISLUKT (had moeten falen): %', msg;
end $$;
create or replace function t_count(q text) returns bigint language plpgsql as $$
declare n bigint; begin execute 'select count(*) from (' || q || ') t' into n; return n; end $$;
create or replace function as_user(n int, ip text default '84.12.34.56') returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || n, false),
         set_config('request.headers', json_build_object('x-forwarded-for', ip || ', 10.0.0.1')::text, false)
$$;
grant execute on function t_ok(boolean, text), t_fails(text, text), t_count(text), as_user(int, text) to authenticated;
set client_min_messages = notice;

-- ---------- testdata ----------
insert into employees (id, name, email, role, contract_hours) values
  ('a0000000-0000-0000-0000-000000000001', 'Mark Minkman', 'mark@x.nl', 'manager', 38),
  ('a0000000-0000-0000-0000-000000000002', 'Sanne Bakker', 'sanne@x.nl', 'staff', 24),
  ('a0000000-0000-0000-0000-000000000003', 'Daan Jansen', 'daan@x.nl', 'staff', 20),
  ('a0000000-0000-0000-0000-000000000004', 'Eva Smit', 'eva@x.nl', 'staff', 12);
insert into auth.users (id, email, email_confirmed_at) values
  ('10000000-0000-0000-0000-000000000001', 'mark@x.nl', now()),
  ('10000000-0000-0000-0000-000000000002', 'SANNE@x.nl', null),
  ('10000000-0000-0000-0000-000000000003', 'daan@x.nl', now()),
  ('10000000-0000-0000-0000-000000000004', 'eva@x.nl', now());

\echo '== Accounts koppelen'
select t_ok((select user_id is null from employees where name = 'Sanne Bakker'), 'onbevestigd e-mailadres wordt niet gekoppeld');
update auth.users set email_confirmed_at = now() where email = 'SANNE@x.nl';
select t_ok((select user_id is not null from employees where name = 'Sanne Bakker'), 'na bevestiging gekoppeld (hoofdletterongevoelig)');

insert into shifts (id, employee_id, date, start_time, end_time) values
  ('50000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', today_nl() + 2, '17:00', '23:00'),
  ('50000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', today_nl() + 3, '12:00', '18:00'),
  ('50000000-0000-0000-0000-000000000003', null, today_nl() + 4, '17:00', '23:00');

\echo '== Rechten medewerker'
set role authenticated; select as_user(2);
select t_ok(t_count('select * from shifts') = 0, 'medewerker ziet geen conceptdiensten');
select t_fails($q$insert into shifts (employee_id, date, start_time, end_time) values ('a0000000-0000-0000-0000-000000000002', today_nl(), '08:00', '09:00')$q$, 'medewerker kan geen dienst maken');
update employees set role = 'manager' where email = 'sanne@x.nl';
select t_ok((select role from employees where email = 'sanne@x.nl') = 'staff', 'medewerker kan zichzelf geen directie maken');
select t_fails($q$select publish_week(today_nl(), today_nl() + 6)$q$, 'medewerker kan niet publiceren');
select t_fails($q$select * from app_secrets$q$, 'medewerker kan interne sleutels niet lezen');
select t_fails($q$insert into requests (employee_id, type, start_date, end_date) values ('a0000000-0000-0000-0000-000000000001', 'vrij', today_nl(), today_nl())$q$, 'geen aanvraag namens een ander');
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, status) values ('a0000000-0000-0000-0000-000000000002', 'vrij', today_nl(), today_nl(), 'approved')$q$, 'aanvraag niet zelf goedkeuren');
insert into requests (employee_id, type, start_date, end_date) values ('a0000000-0000-0000-0000-000000000002', 'vakantie', today_nl() + 20, today_nl() + 24);
select t_fails($q$insert into notifications (employee_id, title) values ('a0000000-0000-0000-0000-000000000003', 'spam')$q$, 'geen nep-meldingen');
select t_fails($q$select notify('a0000000-0000-0000-0000-000000000003', 'spam', null, null)$q$, 'notify() niet aanroepbaar');
select t_ok(t_count('select * from audit_log') = 0, 'logboek leeg voor medewerker (RLS)');
select t_fails($q$insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000002', 99)$q$, 'medewerker kan eigen loon niet zetten');
reset role;

\echo '== Toegang per tabel'
set role authenticated; select as_user(2);
select t_fails($q$truncate shifts$q$, 'medewerker kan geen tabel leegmaken');
select t_fails($q$select * from reminder_log$q$, 'interne tabel niet leesbaar');
reset role; set role anon;
select t_fails($q$select * from employees$q$, 'niet ingelogd: geen toegang tot medewerkers');
select t_fails($q$select * from shifts$q$, 'niet ingelogd: geen toegang tot diensten');
reset role;
set role authenticated; select as_user(1);
select t_fails($q$truncate time_entries$q$, 'ook directie kan geen tabel leegmaken (gebruik verwijderen per regel)');
reset role;

\echo '== Publiceren en meldingen'
set role authenticated; select as_user(1);
select t_ok(publish_week(today_nl(), today_nl() + 6) = 3, 'directie publiceert 3 diensten');
reset role;
select t_ok(t_count($q$select * from notifications where title like 'Je rooster voor week % staat klaar'$q$) = 2, 'melding nieuw rooster voor 2 medewerkers');
select t_ok(t_count($q$select * from notifications where title like 'Open dienst%'$q$) = 4, 'open dienst gemeld aan heel team');
select t_ok(t_count($q$select * from notifications where title = 'Nieuwe aanvraag'$q$) = 1, 'directie krijgt melding van verlofaanvraag');

\echo '== Open diensten'
set role authenticated; select as_user(4); select open_apply('50000000-0000-0000-0000-000000000003');
select as_user(3); select open_apply('50000000-0000-0000-0000-000000000003');
select t_ok(t_count('select * from shift_applications') = 1, 'medewerker ziet alleen eigen aanmelding');
select t_fails($q$select open_assign('50000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003')$q$, 'medewerker kan niet toewijzen');
select as_user(1); select open_assign('50000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004');
select t_fails($q$select open_assign('50000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003')$q$, 'niet dubbel toewijzen');
reset role;
select t_ok((select employee_id from shifts where id = '50000000-0000-0000-0000-000000000003') = 'a0000000-0000-0000-0000-000000000004', 'open dienst is van Eva');

\echo '== Ruilen'
set role authenticated; select as_user(3);
select swap_offer('50000000-0000-0000-0000-000000000001', null, null, 'Verjaardag');
select t_fails($q$select swap_offer('50000000-0000-0000-0000-000000000001', null, null, null)$q$, 'geen tweede verzoek voor dezelfde dienst');
select t_fails($q$select swap_offer('50000000-0000-0000-0000-000000000002', null, null, null)$q$, 'geen dienst van een ander aanbieden');
select as_user(2); select swap_respond((select id from swaps limit 1), true);
reset role;
select t_ok((select employee_id from shifts where id = '50000000-0000-0000-0000-000000000001') = 'a0000000-0000-0000-0000-000000000003', 'rooster pas na goedkeuring gewijzigd');
set role authenticated; select as_user(3);
select t_fails($q$select swap_decide((select id from swaps limit 1), true)$q$, 'medewerker kan ruil niet goedkeuren');
select as_user(1); select swap_decide((select id from swaps limit 1), true, null);
reset role;
select t_ok((select employee_id from shifts where id = '50000000-0000-0000-0000-000000000001') = 'a0000000-0000-0000-0000-000000000002', 'na goedkeuring van Sanne');
set role authenticated; select as_user(2);
select swap_offer('50000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', '50000000-0000-0000-0000-000000000003', '');
select as_user(4); select swap_respond((select id from swaps where status = 'open'), true);
select as_user(1); select swap_decide((select id from swaps where status = 'accepted'), true, null);
reset role;
select t_ok((select employee_id from shifts where id = '50000000-0000-0000-0000-000000000002') = 'a0000000-0000-0000-0000-000000000004'
        and (select employee_id from shifts where id = '50000000-0000-0000-0000-000000000003') = 'a0000000-0000-0000-0000-000000000002', 'echte ruil wisselt beide diensten');

\echo '== Klokken'
set role authenticated; select as_user(2);
select t_fails($q$select clock('in', null, null, null)$q$, 'klokken zonder ingestelde locatie faalt');
reset role; update settings set lat = 52.3702, lng = 4.8952, radius_m = 150, allow_override = true; set role authenticated;
select t_fails($q$select clock('in', 52.39, 4.89, 10)$q$, '2 km weg zonder reden faalt');
select t_ok((select in_distance_m < 50 from clock('in', 52.3703, 4.8953, 15)), 'op locatie inklokken');
select t_fails($q$select clock('in', 52.3703, 4.8953, 15)$q$, 'niet dubbel inklokken');
update time_entries set clock_in = now() - interval '10 hours';
select t_ok((select clock_in > now() - interval '1 minute' from time_entries), 'medewerker kan eigen tijden niet wijzigen');
select t_fails($q$insert into time_entries (employee_id, clock_in) values ('a0000000-0000-0000-0000-000000000002', now())$q$, 'geen rechtstreekse registratie');
select t_ok((select 'uit_buiten_locatie' = any(flags) and overtime_status = 'requested' from clock('uit', 52.39, 4.89, 10, 'Groothandel', 'Laatste tafel')), 'uitklokken buiten locatie met reden + overuren-aanvraag');
update time_entries set overtime_status = 'approved';
select t_ok((select overtime_status = 'requested' from time_entries limit 1), 'medewerker kan eigen overuren niet goedkeuren');
reset role;

\echo '== Wifi'
set role authenticated; select as_user(2);
select t_fails($q$select register_wifi()$q$, 'medewerker kan wifi niet registreren');
select as_user(1); select register_wifi();
select as_user(2, '84.12.34.56');
select t_ok((select in_method = 'wifi' from clock('in', null, null, null)), 'op de wifi inklokken zonder gps');
select as_user(2, '31.20.99.1');
select t_fails($q$select clock('uit', null, null, null)$q$, 'thuis zonder gps faalt');
select as_user(2, '84.12.34.56'); select clock('uit', null, null, null);
reset role;

\echo '== Logboek'
set role authenticated; select as_user(1);
update time_entries set break_minutes = 45, manager_note = 'gecorrigeerd' where overtime_reason is not null;
select t_ok(t_count($q$select * from audit_log where tbl = 'time_entries' and actor = 'a0000000-0000-0000-0000-000000000001' and new ? 'break_minutes'$q$) = 1, 'aanpassing directie vastgelegd met naam');
select t_ok(t_count($q$select * from audit_log where tbl = 'time_entries' and action = 'insert'$q$) = 0, 'eigen klokacties niet in logboek');
insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000002', 14.50);
update employee_private set hourly_wage = 15.00 where employee_id = 'a0000000-0000-0000-0000-000000000002';
select t_ok(t_count($q$select * from audit_log where tbl = 'employee_private' and action = 'update' and (old->>'hourly_wage')::numeric = 14.50$q$) = 1, 'loonwijziging vastgelegd');
select as_user(2);
select t_ok((select hourly_wage from employee_private) = 15.00, 'medewerker ziet eigen loon');
select as_user(3);
select t_ok(t_count('select * from employee_private') = 0, 'medewerker ziet loon van ander niet');
select t_ok(t_count('select * from employees') = 1, 'medewerker ziet van de medewerkerstabel alleen zichzelf');
select t_ok(t_count('select * from team()') > 1, 'medewerker ziet collega''s via team() (alleen naam, functie, kleur)');
select t_ok(t_count('select * from time_entries where employee_id <> my_employee_id()') = 0, 'medewerker ziet geen kloktijden van collega''s');
select t_ok(t_count('select * from requests where employee_id <> my_employee_id()') = 0, 'medewerker ziet geen verlof van collega''s');
reset role;

\echo '== Automatische taken'
-- Dienst die 5 uur geleden eindigde, medewerker nog ingeklokt (vergeten)
insert into shifts (id, employee_id, date, start_time, end_time, published)
select '50000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000003', (now() at time zone 'Europe/Amsterdam')::date,
       ((now() - interval '8 hours') at time zone 'Europe/Amsterdam')::time, ((now() - interval '5 hours') at time zone 'Europe/Amsterdam')::time, true
 where ((now() - interval '8 hours') at time zone 'Europe/Amsterdam')::date = (now() at time zone 'Europe/Amsterdam')::date;
insert into time_entries (employee_id, clock_in) select 'a0000000-0000-0000-0000-000000000003', now() - interval '8 hours'
 where exists (select 1 from shifts where id = '50000000-0000-0000-0000-000000000009');
-- Dienst die 2 uur geleden eindigde, medewerker werkt nog door: blijft ingeklokt
insert into employees (id, name, email, role, contract_hours) values ('a0000000-0000-0000-0000-000000000005', 'Joël Door', 'joel@x.nl', 'staff', 20);
insert into shifts (id, employee_id, date, start_time, end_time, published)
select '50000000-0000-0000-0000-000000000019', 'a0000000-0000-0000-0000-000000000005', (now() at time zone 'Europe/Amsterdam')::date,
       ((now() - interval '5 hours') at time zone 'Europe/Amsterdam')::time, ((now() - interval '2 hours') at time zone 'Europe/Amsterdam')::time, true
 where ((now() - interval '5 hours') at time zone 'Europe/Amsterdam')::date = (now() at time zone 'Europe/Amsterdam')::date;
insert into time_entries (employee_id, clock_in) select 'a0000000-0000-0000-0000-000000000005', now() - interval '5 hours'
 where exists (select 1 from shifts where id = '50000000-0000-0000-0000-000000000019');
-- Dienst die over een uur begint
insert into shifts (id, employee_id, date, start_time, end_time, published)
select '50000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000004', ((now() + interval '1 hour') at time zone 'Europe/Amsterdam')::date,
       ((now() + interval '1 hour') at time zone 'Europe/Amsterdam')::time, ((now() + interval '4 hours') at time zone 'Europe/Amsterdam')::time, true;
-- Oude registratie met locatie
insert into time_entries (employee_id, clock_in, clock_out, in_lat, in_lng, in_distance_m, status)
values ('a0000000-0000-0000-0000-000000000004', now() - interval '100 days', now() - interval '100 days' + interval '4 hours', 52.37, 4.89, 12, 'approved');
set role authenticated; select as_user(2); select run_jobs(); select run_jobs(); reset role;
select t_ok(not exists (select 1 from shifts where id = '50000000-0000-0000-0000-000000000009')
         or (select 'auto_uit' = any(flags) and clock_out is not null from time_entries where employee_id = 'a0000000-0000-0000-0000-000000000003' order by clock_in desc limit 1),
         'vergeten uit te klokken: automatisch uitgeklokt op geplande eindtijd (na 4 uur)');
select t_ok(not exists (select 1 from shifts where id = '50000000-0000-0000-0000-000000000019')
         or (select clock_out is null and not ('auto_uit' = any(flags)) from time_entries where employee_id = 'a0000000-0000-0000-0000-000000000005'),
         'doorwerken: 2 uur na einde dienst nog gewoon ingeklokt');
select t_ok(not exists (select 1 from shifts where id = '50000000-0000-0000-0000-000000000019')
         or exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000005' and title = 'Vergeet niet uit te klokken'),
         'doorwerken: wel een herinnering om straks uit te klokken');
select t_ok(t_count($q$select * from notifications where title like 'Je dienst begint om%'$q$) = 1, 'herinnering dienst begint (één keer, ook bij 2x draaien)');
select t_ok((select in_lat is null and in_distance_m = 12 from time_entries where clock_in < now() - interval '90 days'), 'locatie na 90 dagen gewist, afstand bewaard');
select t_ok(today_nl() = (now() at time zone 'Europe/Amsterdam')::date, 'today_nl() is Nederlandse datum');

select t_ok(has_table_privilege('service_role', 'public.employees', 'select') and has_table_privilege('service_role', 'public.employees', 'update'),
            'server-functies (service_role) mogen medewerkers lezen en bijwerken (nodig voor uitnodigen)');
\echo '== Shiftleader (planner)'
update employees set role = 'planner' where id = 'a0000000-0000-0000-0000-000000000004';
insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000003', 13.00) on conflict (employee_id) do update set hourly_wage = 13.00;
set role authenticated; select as_user(4);
select t_ok(is_planner() and not is_manager(), 'shiftleader mag plannen, is geen directie');
insert into shifts (id, employee_id, date, start_time, end_time) values ('50000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000002', today_nl() + 20, '12:00', '18:00');
select t_ok(t_count($q$select * from shifts where id = '50000000-0000-0000-0000-0000000000a1' and not published$q$) = 1, 'shiftleader maakt een conceptdienst en ziet die');
select publish_week(today_nl() + 20, today_nl() + 20);
select t_ok(t_count($q$select * from shifts where id = '50000000-0000-0000-0000-0000000000a1' and published$q$) = 1, 'shiftleader kan publiceren');
select t_ok(t_count('select * from employee_private where employee_id <> my_employee_id()') = 0, 'shiftleader ziet geen lonen van anderen');
select t_ok(t_count('select * from employees') = 1, 'shiftleader ziet geen persoonsgegevens van collega''s');
update settings set pct_avond = 99 where id = 1;   -- mag niets doen (beveiligingsregel)
select t_ok((select pct_avond from settings) is distinct from 99, 'shiftleader kan instellingen niet wijzigen');
insert into day_info (date, guests) values (today_nl() + 20, 80);
select t_ok(t_count('select * from day_info') = 1, 'shiftleader kan verwachte gasten invullen');
select as_user(2);
select t_ok(t_count('select * from day_info') = 0, 'medewerker ziet geen gastenaantallen');
reset role;
select t_fails($q$update employees set contract_type = 'freelance' where id = 'a0000000-0000-0000-0000-000000000002'$q$, 'onbekend contracttype geweigerd');
update employees set contract_type = 'minmax', contract_min_hours = 12, contract_end = today_nl() + 90 where id = 'a0000000-0000-0000-0000-000000000002';
select t_ok((select contract_type = 'minmax' from employees where id = 'a0000000-0000-0000-0000-000000000002'), 'contracttype min-max opgeslagen');

\echo '== Opruimen bij wijzigingen'
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('50000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-000000000003', today_nl() + 30, '12:00', '18:00', true),
  ('50000000-0000-0000-0000-0000000000b2', null, today_nl() + 31, '12:00', '18:00', true);
insert into swaps (id, shift_id, from_employee, status) values ('70000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-000000000003', 'open');
update shifts set employee_id = null where id = '50000000-0000-0000-0000-0000000000b1';
select t_ok((select status from swaps where id = '70000000-0000-0000-0000-0000000000b1') = 'cancelled', 'ruilverzoek vervalt als de dienst open wordt gemaakt');
select t_ok(t_count($q$select * from notifications where title = 'Open dienst beschikbaar'$q$) > 0, 'team krijgt melding van nieuwe open dienst');
insert into shift_applications (shift_id, employee_id) values ('50000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-000000000003');
update employees set active = false where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select status from shift_applications where shift_id = '50000000-0000-0000-0000-0000000000b2' and employee_id = 'a0000000-0000-0000-0000-000000000003') = 'rejected', 'uit dienst: aanmelding open dienst vervalt');
set role authenticated; select as_user(1);
select t_fails($q$select open_assign('50000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-000000000003')$q$, 'open dienst kan niet naar iemand die uit dienst is');
reset role;
insert into time_entries (employee_id, clock_in, clock_out, status) values ('a0000000-0000-0000-0000-000000000003', now() - interval '2 days', now() - interval '2 days' + interval '3 hours', 'approved');
select t_fails($q$delete from employees where id = 'a0000000-0000-0000-0000-000000000003'$q$, 'medewerker met kloktijden kan niet verwijderd worden');
update employees set active = true where id = 'a0000000-0000-0000-0000-000000000003';
insert into requests (id, employee_id, type, start_date, end_date, status) values ('60000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 40, today_nl() + 40, 'approved');
update requests set status = 'pending' where id = '60000000-0000-0000-0000-0000000000b1';
select t_ok(t_count($q$select * from notifications where title = 'Aanvraag weer in behandeling'$q$) = 1, 'melding als verlof weer in behandeling gaat');
set role authenticated; select as_user(4);
select t_ok((select contract_type from team() where id = 'a0000000-0000-0000-0000-000000000002') is not null, 'shiftleader ziet contracttype (voor waarschuwingen)');
select as_user(2);
select t_ok((select contract_type from team() where id = 'a0000000-0000-0000-0000-000000000003') is null, 'medewerker ziet geen contract van collega''s');
reset role;

\echo '== Omzet'
set role authenticated; select as_user(1);
insert into revenue (date, forecast) values (today_nl(), 2500);
select t_ok(t_count('select * from revenue') = 1, 'directie kan omzet invullen');
select as_user(4);
select t_ok(t_count('select * from revenue') = 1, 'shiftleader ziet de omzet (update 60)');
select as_user(2);
select t_ok(t_count('select * from revenue') = 0, 'medewerker ziet geen omzet');
select t_fails($q$insert into revenue (date, forecast) values (today_nl() + 1, 100)$q$, 'medewerker kan geen omzet invullen');
reset role;

\echo '== Agendalink'
set role authenticated; select as_user(2);
select t_ok((select calendar_token is not null from employees where id = my_employee_id()), 'medewerker heeft een eigen agendalink');
create temporary table _tok as select calendar_token from employees where id = 'a0000000-0000-0000-0000-000000000002';
select reset_calendar_token();
select t_ok((select e.calendar_token <> t.calendar_token from employees e, _tok t where e.id = 'a0000000-0000-0000-0000-000000000002'), 'nieuwe agendalink maakt de oude ongeldig');
select t_ok(t_count($q$select calendar_token from employees where id <> my_employee_id()$q$) = 0, 'medewerker ziet geen agendalinks van anderen');
reset role;

\echo '== Afscherming functies'
select t_ok(not has_function_privilege('anon', 'public.is_manager()', 'execute'), 'anoniem kan is_manager niet aanroepen');
select t_ok(not has_function_privilege('authenticated', 'public.first_name(uuid)', 'execute'), 'interne hulpfunctie first_name niet via internet aan te roepen');
select t_ok(not has_function_privilege('authenticated', 'public.trg_shift_notify()', 'execute'), 'triggerfunctie niet via internet aan te roepen');
select t_ok(has_function_privilege('authenticated', 'public.is_planner()', 'execute'), 'ingelogde gebruiker kan is_planner gebruiken (beveiligingsregels)');
select t_ok((select proconfig::text like '%search_path%' from pg_proc where proname = 'shift_label'), 'shift_label heeft een vast zoekpad');

\echo '== Prikbord'
set role authenticated; select as_user(1);
insert into announcements (id, title, body, created_by) values ('80000000-0000-0000-0000-000000000001', 'Nieuwe menukaart', 'Vanaf vrijdag het najaarsmenu', 'a0000000-0000-0000-0000-000000000001');
reset role;
select t_ok(t_count($q$select * from notifications where title = '📣 Nieuwe menukaart'$q$) >= 2, 'team krijgt melding van nieuwe mededeling');
set role authenticated; select as_user(2);
select t_ok(t_count('select * from announcements') = 1, 'medewerker ziet de mededeling');
select t_fails($q$insert into announcements (title) values ('nep')$q$, 'medewerker kan geen mededeling plaatsen');
insert into announcement_reads (announcement_id, employee_id) values ('80000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002');
select t_fails($q$insert into announcement_reads (announcement_id, employee_id) values ('80000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003')$q$, 'medewerker kan niet namens een ander "gelezen" zetten');
select t_fails($q$insert into storage.objects (bucket_id, name) values ('mededelingen', 'nep.pdf')$q$, 'medewerker kan geen bijlage uploaden');
select as_user(1);
select t_ok(t_count('select * from announcement_reads') = 1, 'directie ziet wie het gelezen heeft');
select renotify_announcement('80000000-0000-0000-0000-000000000001');
select t_ok(t_count('select * from announcement_reads') = 0, 'opnieuw melden: iedereen leest hem opnieuw');
select as_user(2);
select t_fails($q$select renotify_announcement('80000000-0000-0000-0000-000000000001')$q$, 'medewerker kan niet opnieuw melden');
select as_user(1);
insert into storage.objects (bucket_id, name) values ('mededelingen', 'menu.pdf');
select t_ok(t_count($q$select * from storage.objects where bucket_id = 'mededelingen'$q$) = 1, 'directie kan een bijlage uploaden');
reset role;

\echo '== Veel diensten tegelijk (shifts_bulk)'
reset role;
delete from notifications;
insert into shifts (id, employee_id, date, start_time, end_time, published)
  select ('51000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'a0000000-0000-0000-0000-000000000004', today_nl() + g, '12:00', '18:00', true
    from generate_series(1, 40) g;
set role authenticated; select as_user(2);
select t_fails($q$select shifts_bulk(array['51000000-0000-0000-0000-000000000001']::uuid[], 'delete')$q$, 'medewerker kan niet in bulk verwijderen');
select as_user(1);
select t_ok(shifts_bulk((select array_agg(id) from shifts where id::text like '51000000%' and date <= today_nl() + 20), 'open') = 20, '20 diensten open gezet');
reset role;
select t_ok(t_count($q$select * from shifts where id::text like '51000000%' and employee_id is null$q$) = 20, 'diensten zijn echt open');
select t_ok(t_count($q$select * from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004'$q$) = 1, 'medewerker krijgt één melding, niet twintig');
select t_ok(t_count($q$select * from notifications where title like 'Open dienst%' and employee_id = 'a0000000-0000-0000-0000-000000000002'$q$) = 1, 'collega krijgt één melding over de open diensten');
delete from notifications;
set role authenticated; select as_user(1);
select t_ok(shifts_bulk((select array_agg(id) from shifts where id::text like '51000000%' and employee_id is not null), 'delete') = 20, '20 diensten in één keer verwijderd');
select t_fails($q$select shifts_bulk(array[]::uuid[], 'iets')$q$, 'onbekende actie wordt geweigerd');
reset role;
select t_ok(t_count($q$select * from notifications$q$) = 1, 'bij verwijderen: één melding in totaal');
select t_ok((select title from notifications limit 1) = '20 diensten vervallen', 'melding noemt het aantal');

\echo '== Ziekmelding en open diensten van iemand die uit dienst is'
reset role; delete from notifications;
set role authenticated; select as_user(2);
insert into requests (employee_id, type, start_date, end_date) values ('a0000000-0000-0000-0000-000000000002', 'ziek', today_nl(), today_nl());
reset role;
select t_ok(t_count($q$select * from notifications where title = '🤒 Ziekmelding' and employee_id = 'a0000000-0000-0000-0000-000000000001'$q$) = 1, 'directie krijgt een duidelijke ziekmelding');
delete from notifications;
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('52000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', today_nl() + 5, '12:00', '18:00', true),
  ('52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', today_nl() + 6, '12:00', '18:00', true);
update employees set active = false where id = 'a0000000-0000-0000-0000-000000000004';
delete from notifications;
set role authenticated; select as_user(1);
select shifts_bulk(array['52000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002']::uuid[], 'open');
reset role;
select t_ok(t_count($q$select * from notifications where title = 'Open diensten beschikbaar' and employee_id = 'a0000000-0000-0000-0000-000000000002'$q$) = 1, 'collega hoort van open diensten, ook als de medewerker uit dienst is');
update employees set active = true where id = 'a0000000-0000-0000-0000-000000000004';

\echo '== Weer beter melden'
reset role; delete from notifications;
insert into requests (id, employee_id, type, start_date, end_date) values ('60000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'ziek', today_nl() - 1, today_nl() + 5);
set role authenticated; select as_user(2);
select t_fails($q$select sick_recover('60000000-0000-0000-0000-000000000001')$q$, 'je kunt niet namens een ander beter melden');
select as_user(3);
select sick_recover('60000000-0000-0000-0000-000000000001');
reset role;
select t_ok((select end_date from requests where id = '60000000-0000-0000-0000-000000000001') = today_nl(), 'ziekmelding stopt vandaag');
select t_ok(t_count($q$select * from notifications where title = '💪 Weer beter'$q$) >= 1, 'directie hoort dat iemand weer beter is');

\echo '== Lijsten: afvinken met naam en tijd'
reset role; delete from notifications;
select t_ok(t_count('select * from checklists') >= 8, 'startlijsten aangemaakt');
set role authenticated; select as_user(2);
insert into checklist_ticks (checklist_id, period, item_id, employee_id, at)
  select id, today_nl()::text, 'i1', 'a0000000-0000-0000-0000-000000000003', now() - interval '3 days' from checklists where name = 'Opening bediening';
reset role;
select t_ok((select employee_id from checklist_ticks where item_id = 'i1' limit 1) = 'a0000000-0000-0000-0000-000000000002', 'vinkje staat altijd op naam van wie het zet');
select t_ok((select at > now() - interval '1 minute' from checklist_ticks where item_id = 'i1' limit 1), 'tijdstip zet de server (niet achteraf invullen)');
set role authenticated; select as_user(3);
select t_ok(t_count('select * from checklist_ticks') = 1, 'collega ziet wat er al is afgevinkt');
select t_fails($q$select untick((select id from checklist_ticks limit 1))$q$, 'collega kan andermans vinkje niet weghalen');
select t_fails($q$delete from checklist_ticks$q$, 'vinkjes kun je niet echt verwijderen');
reset role;
select t_ok((select period from checklist_ticks where item_id = 'i1' limit 1) = business_day()::text, 'periode bepaalt de server (niet terugdateren)');
set role authenticated; select as_user(2);
select untick((select id from checklist_ticks where item_id = 'i1' limit 1));
insert into checklist_ticks (checklist_id, period, item_id, employee_id) select id, '2020-01-01', 'i1', 'a0000000-0000-0000-0000-000000000002' from checklists where name = 'Opening bediening';
reset role;
select t_ok(t_count('select * from checklist_ticks where removed_at is not null and removed_by is not null') = 1, 'ongedaan maken laat een spoor achter');
select t_ok(t_count('select * from checklist_ticks where removed_at is null') = 1, 'na ongedaan maken opnieuw afvinken kan');
set role authenticated; select as_user(2);
update checklists set name = 'x';
reset role;
select t_ok(t_count($q$select * from checklists where name = 'x'$q$) = 0, 'medewerker kan lijsten niet aanpassen');
set role authenticated; select as_user(2);
select t_fails($q$insert into checklist_ticks (checklist_id, period, item_id, employee_id) select id, today_nl()::text, 'i1', 'a0000000-0000-0000-0000-000000000002' from checklists where name = 'Temperaturen opening'$q$, 'temperatuur is verplicht');
insert into checklist_ticks (checklist_id, period, item_id, employee_id, value)
  select id, today_nl()::text, 'i1', 'a0000000-0000-0000-0000-000000000002', 9.5 from checklists where name = 'Temperaturen opening';
select t_fails($q$select untick((select id from checklist_ticks where value = 9.5))$q$, 'afwijkende meting kan de medewerker niet zelf weghalen');
reset role;
select t_ok((select flagged from checklist_ticks where value = 9.5), 'te warme koeling wordt gemarkeerd');
select t_ok(t_count($q$select * from notifications where title like '%Temperatuur te hoog%' and employee_id = 'a0000000-0000-0000-0000-000000000001'$q$) = 1, 'directie krijgt melding bij te hoge temperatuur');

\echo '== Registraties en meldingen'
delete from notifications;
set role authenticated; select as_user(2);
insert into log_entries (kind, employee_id, data) values ('melding', 'a0000000-0000-0000-0000-000000000002', '{"soort":"gebrek","tekst":"Vaatwasser lekt"}');
insert into log_entries (kind, employee_id, data) values ('kern', 'a0000000-0000-0000-0000-000000000002', '{"product":"Kip","temp":"68"}');
select as_user(3);
select t_ok(t_count('select * from log_entries') = 0, 'medewerker ziet geen registraties van een ander');
update log_entries set resolved_at = now();
reset role;
select t_ok(t_count('select * from log_entries where resolved_at is not null') = 0, 'medewerker kan niets afhandelen');
select t_ok(t_count($q$select * from notifications where title like '%Gebrek gemeld%' and employee_id = 'a0000000-0000-0000-0000-000000000001'$q$) = 1, 'directie krijgt melding van een gebrek');
select t_ok((select flagged from log_entries where kind = 'kern'), 'te lage kerntemperatuur wordt gemarkeerd');
set role authenticated; select as_user(1);
update log_entries set resolved_at = now(), resolution = 'Monteur gebeld', data = '{}' where kind = 'melding';
reset role;
select t_ok((select resolved_by = 'a0000000-0000-0000-0000-000000000001' and data->>'tekst' = 'Vaatwasser lekt' from log_entries where kind = 'melding'), 'afgehandeld met naam; de melding zelf blijft ongewijzigd');

\echo '== Afspraken gelezen en akkoord'
delete from notifications;
set role authenticated; select as_user(2);
select ack_rules(); select ack_rules();
select t_fails($q$insert into rules_acks (employee_id, version) values ('a0000000-0000-0000-0000-000000000003', 1)$q$, 'niet tekenen namens een ander');
select as_user(3);
select t_ok(t_count('select * from rules_acks') = 0, 'medewerker ziet niet wie er getekend heeft');
update settings set rules_version = 5;
select as_user(1);
select t_ok(t_count('select * from rules_acks where version = 1') = 1, 'directie ziet wie getekend heeft (één keer per versie)');
update settings set rules_version = rules_version + 1;
reset role;
select t_ok((select rules_version from settings) = 2, 'alleen de directie verhoogt de versie');
select t_ok(t_count($q$select * from notifications where title like '%Afspraken bijgewerkt%'$q$) > 0
  and t_count($q$select * from notifications n join employees e on e.id = n.employee_id where n.title like '%Afspraken bijgewerkt%' and e.role = 'manager'$q$) = 0, 'team krijgt melding bij nieuwe afspraken, directie niet');
set role authenticated; select as_user(2); select ack_rules(); reset role;
select t_ok(t_count('select * from rules_acks where version = 2') = 1, 'na wijziging opnieuw tekenen voor de nieuwe versie');

\echo '== Controleronde: klokken, verlofuren, afspraken'
-- Avonddienst zonder planning na een middagdienst: niet direct automatisch uitklokken
insert into shifts (id, employee_id, date, start_time, end_time, published)
select '50000000-0000-0000-0000-000000000031', 'a0000000-0000-0000-0000-000000000004', (now() at time zone 'Europe/Amsterdam')::date,
       ((now() - interval '10 hours') at time zone 'Europe/Amsterdam')::time, ((now() - interval '7 hours') at time zone 'Europe/Amsterdam')::time, true
 where ((now() - interval '10 hours') at time zone 'Europe/Amsterdam')::date = (now() at time zone 'Europe/Amsterdam')::date;
delete from time_entries where employee_id = 'a0000000-0000-0000-0000-000000000004' and clock_out is null;
insert into time_entries (id, employee_id, clock_in) values ('70000000-0000-0000-0000-000000000031', 'a0000000-0000-0000-0000-000000000004', now() - interval '1 hour');
set role authenticated; select as_user(2); select run_jobs(); reset role;
select t_ok((select clock_out is null from time_entries where id = '70000000-0000-0000-0000-000000000031'), 'inklokken na een eerdere dienst wordt niet aan die dienst gekoppeld en niet automatisch uitgeklokt');
delete from time_entries where id = '70000000-0000-0000-0000-000000000031';
delete from shifts where id = '50000000-0000-0000-0000-000000000031';
set role authenticated; select as_user(2);
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, status, leave_hours) values ('a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 30, today_nl() + 30, 'pending', -40)$q$, 'medewerker kan zelf geen verlofuren meesturen');
select t_fails('select bump_rules()', 'medewerker kan afspraken niet opnieuw laten tekenen');
select as_user(1);
select bump_rules();
select t_ok((select rules_version from settings) = 3, 'directie verhoogt de versie via de server');
select t_fails('update settings set rules_version = 1', 'versie van de afspraken kan niet omlaag');
reset role;

\echo '== Update 28: instellingen afgeschermd, ingeklokt-overzicht'
update settings set wifi_ips = '{1.2.3.4}', goal_labor_pct = 30 where id = 1;
set role authenticated; select as_user(2);
select t_ok(t_count('select * from settings') = 0, 'medewerker leest de instellingentabel niet rechtstreeks');
select t_ok(staff_settings() ? 'special_days' and not (staff_settings() ? 'wifi_ips') and not (staff_settings() ? 'goal_labor_pct') and not (staff_settings() ? 'pct_werkgever'), 'medewerker krijgt alleen de nodige instellingen');
select t_ok(not (staff_settings() ? 'plan_rules'), 'update 79: medewerker krijgt de planningsregels niet');
select t_ok(t_count('select * from clocked_today()') = 0, 'medewerker ziet niet wie er ingeklokt is');
reset role;
insert into time_entries (employee_id, clock_in) values ('a0000000-0000-0000-0000-000000000003', now() - interval '30 minutes');
update employees set role = 'planner' where id = 'a0000000-0000-0000-0000-000000000004';
set role authenticated; select as_user(4);
select t_ok(t_count('select * from clocked_today()') >= 1, 'shiftleader ziet wie er vandaag is ingeklokt');
select t_ok(t_count('select * from settings') = 1, 'shiftleader leest de instellingen voor de planning');
reset role;

\echo '== Update 30: ziek tot beter gemeld'
reset role;   -- (terugdateren mag alleen de directie, update 61)
insert into requests (employee_id, type, start_date, end_date, status, open_end) values ('a0000000-0000-0000-0000-000000000003', 'ziek', today_nl() - 2, today_nl() - 2, 'pending', true);
select run_jobs();
reset role;
select t_ok((select end_date = today_nl() from requests where employee_id = 'a0000000-0000-0000-0000-000000000003' and type = 'ziek' and open_end), 'open ziekmelding loopt elke dag door tot vandaag');
set role authenticated; select as_user(3);
select sick_recover((select id from requests where employee_id = 'a0000000-0000-0000-0000-000000000003' and type = 'ziek' and open_end));
reset role;
select t_ok((select not open_end and end_date = today_nl() from requests where employee_id = 'a0000000-0000-0000-0000-000000000003' and type = 'ziek' and start_date = today_nl() - 2), 'weer beter: open einde stopt vandaag');

\echo '== Update 31: gerechten op de kaart aanpassen'
set role authenticated; select as_user(3);
update menu_cards set items = '[{"name":"x"}]'::jsonb;
reset role;
select t_ok((select count(*) = 0 from menu_cards where items = '[{"name":"x"}]'::jsonb), 'medewerker kan de gerechten niet aanpassen');
set role authenticated; select as_user(1);
update menu_cards set items = '[{"group":"","section":"Hoofd","name":"Testgerecht","tag":"","lines":[],"price":"€ 28","allergens":""}]'::jsonb where title = 'Menukaart';
reset role;
select t_ok((select items->0->>'name' = 'Testgerecht' from menu_cards where title = 'Menukaart'), 'directie past de gerechten aan');
select t_fails($$update menu_cards set items = '{"a":1}'::jsonb$$, 'gerechtenlijst moet een lijst zijn');

\echo '== Update 32: herinnering lijsten voor de shiftleader'
update shifts set date = business_day() + 7 where date = business_day();   -- alleen de dienst hieronder telt vandaag
insert into shifts (employee_id, date, start_time, end_time, position, published)
values ('a0000000-0000-0000-0000-000000000004', business_day(),
        ((now() at time zone 'Europe/Amsterdam') - interval '2 hours')::time,
        ((now() at time zone 'Europe/Amsterdam') + interval '20 minutes')::time, 'Bediening', true);
select lists_reminders();
select t_ok((select count(*) = 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004' and title = 'Sluitingslijsten nog niet af' and body like 'Nog open: %Sluiting bediening%'), 'shiftleader krijgt herinnering: sluitingslijst niet af');
select t_ok((select count(*) = 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004' and title = 'Openingslijsten nog niet af'), 'shiftleader krijgt herinnering: openingslijst niet af');
select t_ok((select count(*) = 0 from notifications where title like '%lijsten nog niet af' and body like '%Sluiting keuken%'), 'geen herinnering voor afdelingen die vandaag niet werken');
select lists_reminders(); select run_jobs();
select t_ok((select count(*) = 2 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004' and title like '%lijsten nog niet af'), 'herinnering maar één keer per dag');
select t_ok((select count(*) = 0 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000003' and title like '%lijsten nog niet af'), 'medewerker zonder leidinggevende rol krijgt geen herinnering');
set role authenticated; select as_user(3);
select t_fails('select lists_reminders()', 'medewerker kan de herinnering niet zelf starten');
reset role;

\echo '== Update 39: profiel, noodcontact, telefoonlijst'
set role authenticated; select as_user(3);
select t_fails($$select save_my_profile('abc', '2000-01-01', '[]', 'M', false)$$, 'ongeldig telefoonnummer geweigerd');
select t_fails($$select save_my_profile('0612345678', '2020-01-01', '[]', 'M', false)$$, 'te jonge geboortedatum geweigerd');
select t_fails($$select save_my_profile('0612345678', '2000-01-01', '[{"name":"Ma","phone":"x"}]', 'M', false)$$, 'noodcontact zonder geldig nummer geweigerd');
select save_my_profile('06 1234 5678', '2000-05-01', '[{"name":"Anna","relation":"moeder","phone":"0611111111"}]', 'M', true);
select t_ok((my_profile()->>'shirt_size') = 'M' and (my_profile()->'emergency'->0->>'name') = 'Anna' and (my_profile()->>'done_at') is not null, 'eigen profiel opgeslagen en terug te lezen');
select t_ok(t_count('select * from emergency_contacts()') = 0, 'medewerker ziet geen noodcontacten');
select t_ok(t_count('select * from team_phones()') >= 1, 'collega ziet gedeeld nummer');
select t_ok(t_count('select * from employee_profile') = 1, 'medewerker ziet alleen het eigen profiel');
update employee_profile set shirt_size = 'XL';   -- RLS: wijzigt niets
reset role;
select t_ok((select shirt_size from employee_profile where employee_id = 'a0000000-0000-0000-0000-000000000003') = 'M', 'maat ongewijzigd na directe poging');
set role authenticated; select as_user(4);
select t_ok(t_count('select * from emergency_contacts()') >= 1, 'shiftleader ziet noodcontacten');
reset role;
update employees set active = false where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select emergency = '[]'::jsonb and not share_phone from employee_profile where employee_id = 'a0000000-0000-0000-0000-000000000003'), 'uit dienst: noodcontact en delen vervallen');
update employees set active = true where id = 'a0000000-0000-0000-0000-000000000003';

\echo '== Update 41: rechten per functie'
-- medewerker 3 (staff) heeft functie; geef die functie planrechten
update employees set position = 'Bar', plan_mode = 'functie' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'staff', 'zonder functierecht: medewerker');
update settings set position_rights = '{"Bar": {"plan": true, "lists": ["Keuken"]}}' where id = 1;
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'planner', 'functie met planrecht maakt shiftleader');
set role authenticated; select as_user(3);
select t_ok(public.is_planner(), 'is_planner werkt via de functie');
select t_ok((staff_settings()->'position_rights'->'Bar'->>'plan') = 'true', 'medewerker leest de rechten van functies');
update employees set plan_mode = 'nee', extra_lists = '{Keuken}' where id = public.my_employee_id();   -- RLS: wijzigt niets
reset role;
select t_ok((select plan_mode = 'functie' and extra_lists = '{}' from employees where id = 'a0000000-0000-0000-0000-000000000003'), 'medewerker past eigen rechten niet aan');
update employees set plan_mode = 'nee' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'staff', 'uitzondering nee wint van de functie');
update employees set plan_mode = 'functie', position = 'Bediening' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'staff', 'andere functie zonder planrecht: medewerker');
update employees set role = 'planner' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role = 'planner' and plan_mode = 'ja' from employees where id = 'a0000000-0000-0000-0000-000000000003'), 'oude app: rol planner wordt uitzondering ja');
update employees set plan_mode = 'functie' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000001') = 'manager', 'directie blijft directie');
update settings set position_rights = '{}' where id = 1;

\echo '== Update 42: toegang per functie (directie), altijd een directielid'
update settings set position_rights = '{"Manager": {"level": "directie"}, "Shiftleader": {"level": "shiftleader"}}' where id = 1;
update employees set position = 'Manager', plan_mode = 'functie' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'manager', 'functie Manager geeft directierechten');
update employees set position = 'Shiftleader' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'planner', 'functie Shiftleader geeft shiftleader-rechten');
update employees set position = 'Bediening' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'staff', 'andere functie: medewerker');
select t_ok((select plan_mode from employees where id = 'a0000000-0000-0000-0000-000000000001') = 'directie', 'bestaande directie blijft directie (uitzondering)');
-- laatste directielid kan niet worden weggehaald
update employees set plan_mode = 'nee' where role = 'manager' and id <> 'a0000000-0000-0000-0000-000000000001';
select t_fails($$update employees set plan_mode = 'nee' where id = 'a0000000-0000-0000-0000-000000000001'$$, 'laatste directielid blijft directie');
update settings set position_rights = '{}' where id = 1;

\echo '== Controle: functie terug van directie, laatste directielid uit dienst'
update employees set position = 'Manager', plan_mode = 'functie' where id = 'a0000000-0000-0000-0000-000000000003';
update settings set position_rights = '{"Manager": {"level": "directie"}}' where id = 1;
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'manager', 'Manager is directie');
update settings set position_rights = '{"Manager": {"level": "medewerker"}}' where id = 1;
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000003') = 'staff', 'functie terug naar medewerker haalt directierechten weg');
select t_fails($$update employees set active = false where id = 'a0000000-0000-0000-0000-000000000001'$$, 'laatste directielid niet uit dienst');
select t_fails($$delete from employees where id = 'a0000000-0000-0000-0000-000000000001'$$, 'laatste directielid niet verwijderen');
update settings set position_rights = '{}' where id = 1;
update employees set position = 'Bediening' where id = 'a0000000-0000-0000-0000-000000000003';

\echo '== Update 43: weer beter op de dag zelf'
set role authenticated; select as_user(3);
insert into requests (employee_id, type, start_date, end_date, status, open_end) values ('a0000000-0000-0000-0000-000000000003', 'ziek', today_nl(), today_nl(), 'pending', false);
select sick_recover((select id from requests where employee_id = 'a0000000-0000-0000-0000-000000000003' and type = 'ziek' and start_date = today_nl() and not open_end order by created_at desc limit 1));
reset role;
select t_ok((select recovered_at is not null and end_date = today_nl() from requests where employee_id = 'a0000000-0000-0000-0000-000000000003' and type = 'ziek' and start_date = today_nl() order by created_at desc limit 1), 'weer beter op de dag zelf: tijdstip bewaard');

\echo '== Update 44: diplomas, dagrapport, niet ingeklokt'
reset role;
update employees set plan_mode = 'ja', position = null where id = 'a0000000-0000-0000-0000-000000000004';
update employees set plan_mode = 'nee', position = null where id = 'a0000000-0000-0000-0000-000000000002';
select t_ok((select role from employees where id = 'a0000000-0000-0000-0000-000000000004') = 'planner', 'testopzet: Eva is shiftleader');
-- diploma's
set role authenticated; select as_user(1);
insert into employee_certs (employee_id, kind, expires) values ('a0000000-0000-0000-0000-000000000002', 'svh', today_nl() + 30), ('a0000000-0000-0000-0000-000000000003', 'bhv', today_nl() + 400);
select as_user(2);
select t_ok(t_count('select * from employee_certs') = 1, 'medewerker ziet alleen zijn eigen diploma');
select t_fails($$insert into employee_certs (employee_id, kind, expires) values ('a0000000-0000-0000-0000-000000000002', 'bhv', today_nl() + 999)$$, 'medewerker kan zelf geen diploma toevoegen (fout)');
reset role;
select t_ok((select count(*) from employee_certs where employee_id = 'a0000000-0000-0000-0000-000000000002') = 1, 'medewerker kan zelf geen diploma toevoegen');
set role authenticated; select as_user(4);
select t_ok(t_count('select * from employee_certs') = 2, 'shiftleader ziet alle diploma''s voor de planning');
reset role;
select cert_reminders();
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000002' and title like '%verloopt binnenkort'), 'medewerker krijgt melding: diploma verloopt binnenkort');
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000001' and title like 'Diploma verloopt%'), 'directie krijgt melding over het diploma');
select t_ok(cert_reminders() = 0, 'diplomamelding niet dubbel');
select t_ok(not exists (select 1 from notifications where body like '%Daan Jansen is geldig%'), 'geen melding voor diploma dat nog lang geldig is');
-- dagrapport
set role authenticated; select as_user(4);
select save_day_report(business_day(), 'druk', 'Goede avond, terras vol.', 'Tarte tatin', 'Sanne top');
select t_ok(t_count('select * from day_reports') = 1, 'shiftleader kan een dagrapport maken en lezen');
select t_fails($$select save_day_report(business_day() - 5, 'rustig', 'x', null, null)$$, 'shiftleader kan geen oud dagrapport aanpassen');
select as_user(2);
select save_day_report(business_day(), 'rustig', 'Mijn kant van de avond', null, null);
select t_ok(t_count('select * from day_reports') = 1, 'medewerker maakt een eigen dagrapport en ziet alleen dat');
select t_fails($$select save_day_report(business_day() - 5, 'rustig', 'x', null, null)$$, 'medewerker kan geen oud dagrapport maken');
reset role;
select t_ok((select count(*) from notifications where employee_id = 'a0000000-0000-0000-0000-000000000001' and title like 'Dagrapport%') = 2, 'directie krijgt een melding per dagrapport');
set role authenticated; select as_user(4);
select save_day_report(business_day(), 'heel druk', 'Aangepast', null, null);
reset role;
select t_ok((select count(*) from notifications where employee_id = 'a0000000-0000-0000-0000-000000000001' and title like 'Dagrapport%') = 2 and (select notes from day_reports where date = business_day() and employee_id = 'a0000000-0000-0000-0000-000000000004') = 'Aangepast', 'aanpassen geeft geen tweede melding');
set role authenticated; select as_user(4);
select t_ok(t_count('select * from day_reports') = 2, 'shiftleader leest alle dagrapporten');
reset role;
-- niet ingeklokt
delete from time_entries where employee_id = 'a0000000-0000-0000-0000-000000000002';
delete from requests where employee_id = 'a0000000-0000-0000-0000-000000000002';
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('50000000-0000-0000-0000-000000000044', 'a0000000-0000-0000-0000-000000000002',
   ((now() - interval '20 minutes') at time zone 'Europe/Amsterdam')::date, (((now() - interval '20 minutes') at time zone 'Europe/Amsterdam')::time(0)), (((now() + interval '3 hours') at time zone 'Europe/Amsterdam')::time(0)), true);
select late_reminders();
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000002' and title = 'Je bent nog niet ingeklokt'), 'medewerker krijgt melding: nog niet ingeklokt');
select t_ok(exists (select 1 from notifications where title = 'Sanne is nog niet ingeklokt'), 'leiding krijgt melding: Sanne is nog niet ingeklokt');
select t_ok(late_reminders() = 0, 'niet-ingeklokt-melding niet dubbel');
select t_ok(not has_function_privilege('authenticated', 'public.late_reminders()', 'execute') and not has_function_privilege('authenticated', 'public.cert_reminders()', 'execute'), 'herinneringen alleen via run_jobs');
-- verlengd diploma: geen melding voor het oude
insert into employee_certs (id, employee_id, kind, expires) values
  ('c4400000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'svh', today_nl() - 1),
  ('c4400000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'svh', today_nl() + 1800);
select cert_reminders();
select t_ok(not exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000003' and title like 'Sociale Hygiëne%verlopen'), 'geen melding voor een diploma dat al verlengd is');
-- gesplitste dienst: eerder uitgeklokt telt niet als aanwezig
delete from notifications where title like '%niet ingeklokt%';
insert into time_entries (employee_id, clock_in, clock_out) values ('a0000000-0000-0000-0000-000000000004', now() - interval '3 hours', now() - interval '90 minutes');
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('50000000-0000-0000-0000-000000000045', 'a0000000-0000-0000-0000-000000000004',
   ((now() - interval '20 minutes') at time zone 'Europe/Amsterdam')::date, (((now() - interval '20 minutes') at time zone 'Europe/Amsterdam')::time(0)), (((now() + interval '3 hours') at time zone 'Europe/Amsterdam')::time(0)), true);
select late_reminders();
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004' and title = 'Je bent nog niet ingeklokt'), 'gesplitste dienst: melding ook als je eerder die dag al werkte');
-- dagrapport: schrijver blijft staan, link naar de juiste dag
select t_ok((select view from notifications where title like 'Dagrapport%' limit 1) = 'overzicht:rapport:' || business_day()::text, 'melding verwijst naar het rapport van die dag');
set role authenticated; select as_user(1);
select save_day_report(business_day(), 'rustig', 'Door directie aangepast', null, null);
reset role;
select t_ok((select count(*) from day_reports where date = business_day()) = 3 and (select notes from day_reports where date = business_day() and employee_id = 'a0000000-0000-0000-0000-000000000004') = 'Aangepast', 'ieder een eigen rapport: niemand overschrijft een ander');
select t_ok(run_jobs() >= 0, 'run_jobs draait met de nieuwe stappen');

\echo '== Update 46: beschikbaarheid met eigen tijden'
insert into availability (employee_id, date, kind, from_time, to_time) values ('a0000000-0000-0000-0000-000000000004', today_nl() + 30, 'tijden', '18:00', '23:30');
select t_ok((select to_time from availability where employee_id = 'a0000000-0000-0000-0000-000000000004' and date = today_nl() + 30) = '23:30', 'beschikbaar op eigen tijden wordt bewaard');
do $$ begin
  insert into availability (employee_id, date, kind) values ('a0000000-0000-0000-0000-000000000004', today_nl() + 31, 'tijden');
  raise exception 'FOUT: tijden zonder begin- en eindtijd werd geaccepteerd';
exception when check_violation then null; end $$;
select t_ok(true, 'tijden zonder begin- en eindtijd wordt geweigerd');

\echo '== Update 47: allergenen op de menukaart'
insert into menu_cards (id, title, file_path) values ('d4700000-0000-0000-0000-000000000001', 'Testkaart', 'static:kaarten/x.pdf');
set role authenticated; select as_user(1);
select set_menu_allergens('d4700000-0000-0000-0000-000000000001', '01 Steak Tartare', array['ei','gluten','onzin'], true);
reset role;
select t_ok((select allergens->'01 steak tartare'->'codes' from menu_cards where id = 'd4700000-0000-0000-0000-000000000001') = '["ei", "gluten"]'::jsonb
  and (select (allergens->'01 steak tartare'->>'ok')::boolean from menu_cards where id = 'd4700000-0000-0000-0000-000000000001'), 'directie legt allergenen vast; onbekende codes vallen weg');

\echo '== Update 48: shiftleader maakt en wijzigt lijsten'
update employees set role = 'planner' where id = 'a0000000-0000-0000-0000-000000000004';
set role authenticated; select as_user(4);
insert into checklists (id, name, department, moment) values ('c4800000-0000-0000-0000-000000000001', 'Sluiting bar (test)', 'Bar', 'sluiting');
update checklists set name = 'Sluiting bar' where id = 'c4800000-0000-0000-0000-000000000001';
reset role;
select t_ok((select name from checklists where id = 'c4800000-0000-0000-0000-000000000001') = 'Sluiting bar', 'shiftleader maakt en wijzigt een lijst');
set role authenticated; select as_user(3);
select t_fails($q$insert into checklists (name) values ('mag niet')$q$, 'medewerker kan geen lijst maken');
reset role;

\echo '== Update 49: shiftleader keurt ruilen goed'
-- Sanne (2) biedt een dienst aan, Eva (4) is shiftleader, Daan (3) neemt over
update employees set role = 'planner', active = true where id = 'a0000000-0000-0000-0000-000000000004';
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('50000000-0000-0000-0000-000000000049', 'a0000000-0000-0000-0000-000000000002', today_nl() + 40, '11:00', '20:00', true);
insert into swaps (id, shift_id, from_employee, taken_by, status) values
  ('54900000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000049', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'accepted');
set role authenticated; select as_user(3);
select t_fails($q$select swap_decide('54900000-0000-0000-0000-000000000001', true)$q$, 'medewerker kan geen ruil goedkeuren');
select as_user(4);
select t_ok(t_count($q$select * from swaps where id = '54900000-0000-0000-0000-000000000001'$q$) = 1, 'shiftleader ziet het ruilverzoek');
select swap_decide('54900000-0000-0000-0000-000000000001', true);
reset role;
select t_ok((select employee_id from shifts where id = '50000000-0000-0000-0000-000000000049') = 'a0000000-0000-0000-0000-000000000003', 'shiftleader keurt goed: dienst staat bij de collega');
select t_ok(not has_function_privilege('authenticated', 'public.notify_planners(text, text, text, uuid[])', 'execute'), 'notify_planners niet direct aan te roepen');

\echo '== Update 50: verlof intrekken'
insert into requests (id, employee_id, type, start_date, end_date, status, leave_hours) values
  ('55000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'vakantie', today_nl() + 30, today_nl() + 34, 'approved', 20),
  ('55000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'vakantie', today_nl() + 60, today_nl() + 61, 'approved', 8);
set role authenticated; select as_user(3);
select t_fails($q$select request_cancel_ask('55000000-0000-0000-0000-000000000001')$q$, 'collega kan andermans verlof niet laten intrekken');
select t_fails($q$select request_withdraw('55000000-0000-0000-0000-000000000001')$q$, 'medewerker kan geen verlof intrekken');
select as_user(2);
select request_cancel_ask('55000000-0000-0000-0000-000000000001');
select t_fails($q$select request_cancel_ask('55000000-0000-0000-0000-000000000001')$q$, 'twee keer vragen kan niet');
reset role;
select t_ok((select cancel_asked_at is not null from requests where id = '55000000-0000-0000-0000-000000000001'), 'verzoek tot intrekken vastgelegd');
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000001' and title = 'Verlof intrekken?'), 'directie krijgt melding');
set role authenticated; select as_user(1);
select request_withdraw('55000000-0000-0000-0000-000000000001');
select request_withdraw('55000000-0000-0000-0000-000000000002', true);
reset role;
select t_ok(not exists (select 1 from requests where id = '55000000-0000-0000-0000-000000000001'), 'directie trekt verlof in: aanvraag weg, uren terug');
select t_ok(exists (select 1 from requests where id = '55000000-0000-0000-0000-000000000002' and status = 'approved'), 'laten staan houdt het verlof');
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000002' and title = 'Verlof ingetrokken'), 'medewerker krijgt melding bij intrekken');
-- lopend verlof: alleen het deel vanaf vandaag vervalt; voorbij verlof kan niet
insert into requests (id, employee_id, type, start_date, end_date, status, leave_hours) values
  ('55000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002', 'vakantie', today_nl() - 5, today_nl() + 4, 'approved', 40),
  ('55000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000002', 'vakantie', today_nl() - 40, today_nl() - 35, 'approved', 24);
set role authenticated; select as_user(1);
select request_withdraw('55000000-0000-0000-0000-000000000003');
select t_fails($q$select request_withdraw('55000000-0000-0000-0000-000000000004')$q$, 'voorbij verlof kan niet worden ingetrokken');
reset role;
select t_ok((select end_date = today_nl() - 1 and leave_hours = 20 from requests where id = '55000000-0000-0000-0000-000000000003'), 'lopend verlof: opgenomen dagen blijven staan, uren naar rato');
-- statuswijziging wist een oud intrekverzoek; medewerker kan geen intrekverzoek of uren meesturen
update requests set cancel_asked_at = now() where id = '55000000-0000-0000-0000-000000000002';
update requests set status = 'pending' where id = '55000000-0000-0000-0000-000000000002';
select t_ok((select cancel_asked_at is null from requests where id = '55000000-0000-0000-0000-000000000002'), 'terugzetten wist het intrekverzoek');
set role authenticated; select as_user(2);
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, cancel_asked_at) values ('a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 9, today_nl() + 9, now())$q$, 'nieuwe aanvraag met intrekverzoek geweigerd');
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, leave_hours) values ('a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 9, today_nl() + 9, 1)$q$, 'nieuwe aanvraag met verlofuren geweigerd');
reset role;

\echo '== Update 51: verlof voor een deel van de dag'
set role authenticated; select as_user(2);
insert into requests (id, employee_id, type, start_date, end_date, from_time, to_time) values
  ('55100000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 12, today_nl() + 12, '14:00', '16:00');
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, from_time, to_time) values ('a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 12, today_nl() + 13, '14:00', '16:00')$q$, 'deel van de dag alleen bij één dag');
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, from_time) values ('a0000000-0000-0000-0000-000000000002', 'vrij', today_nl() + 14, today_nl() + 14, '14:00')$q$, 'alleen begintijd kan niet');
reset role;
select t_ok((select req_label(r) like '%14:00–16:00' from requests r where id = '55100000-0000-0000-0000-000000000001'), 'label met tijden');
select t_ok(leave_hits('14:00','16:00','11:00','17:00') and not leave_hits('09:00','10:00','17:00','23:00') and leave_hits(null,null,'17:00','23:00')
  and leave_hits('23:30','00:30','17:00','01:00') and not leave_hits('01:00','02:00','17:00','23:00'), 'deel van de dag raakt alleen overlappende diensten');

\echo '== Update 52: privacy en beveiliging'
insert into time_entries (employee_id, clock_in, clock_out, in_lat, in_lng, out_lat, out_lng, status)
values ('a0000000-0000-0000-0000-000000000002', now() - interval '100 days', now() - interval '100 days' + interval '5 hours', 52.04, 5.66, 52.04, 5.66, 'approved');
select run_jobs();
select t_ok(not exists (select 1 from audit_log where tbl = 'time_entries' and (old ?| array['in_lat','out_lat'] or new ?| array['in_lat','out_lat'])), 'geen kloklocaties in het logboek');
insert into requests (id, employee_id, type, start_date, end_date) values ('55200000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'ziek', today_nl(), today_nl());
set role authenticated; select as_user(3);
delete from requests where id = '55200000-0000-0000-0000-000000000001';
reset role;
select t_ok(exists (select 1 from requests where id = '55200000-0000-0000-0000-000000000001'), 'medewerker kan ziekmelding niet verwijderen');
update employees set role = 'planner' where id = 'a0000000-0000-0000-0000-000000000004';
set role authenticated; select as_user(4);
select t_ok(t_count($q$select * from requests where employee_id <> my_employee_id()$q$) = 0, 'shiftleader leest geen aanvragen van collega''s rechtstreeks');
select t_ok(t_count($q$select * from team_leave()$q$) > 0, 'shiftleader ziet via team_leave wie wanneer weg is');
select as_user(3);
select t_ok(t_count($q$select * from team_leave()$q$) = 0, 'medewerker ziet team_leave niet');
reset role;

insert into requests (id, employee_id, type, start_date, end_date, status, leave_hours) values
  ('55200000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'vakantie', today_nl() - 3, today_nl() + 3, 'approved', 22);
set role authenticated; select as_user(1);
select request_withdraw('55200000-0000-0000-0000-000000000002', false, 11);
reset role;
select t_ok((select leave_hours = 11 and end_date = today_nl() - 1 from requests where id = '55200000-0000-0000-0000-000000000002'), 'rest intrekken met uren uit de planning');
insert into employee_private (employee_id, birth_date) values ('a0000000-0000-0000-0000-000000000003', today_nl() - interval '17 years')
  on conflict (employee_id) do update set birth_date = excluded.birth_date;
set role authenticated; select as_user(4);
select t_ok((select cls from team_age_class() where employee_id = 'a0000000-0000-0000-0000-000000000003') = '16-17', 'shiftleader ziet leeftijdsklasse');
select as_user(2);
select t_ok(t_count($q$select * from team_age_class()$q$) = 0, 'medewerker ziet geen leeftijden');
reset role;

\echo '== Update 53: werktijd doorgeven en overnemen'
-- Sanne: dienst eergisteren 16-20, automatisch uitgeklokt op 20:00 terwijl ze tot 21:30 werkte
insert into shifts (id, employee_id, date, start_time, end_time, published)
values ('50000000-0000-0000-0000-000000000031', 'a0000000-0000-0000-0000-000000000002', today_nl() - 2, '16:00', '20:00', true),
       ('50000000-0000-0000-0000-000000000032', 'a0000000-0000-0000-0000-000000000002', today_nl() - 1, '12:00', '16:00', true),
       ('50000000-0000-0000-0000-000000000033', 'a0000000-0000-0000-0000-000000000002', today_nl() - 12, '12:00', '16:00', true);
insert into time_entries (id, employee_id, clock_in, clock_out, flags, status)
values ('60000000-0000-0000-0000-000000000031', 'a0000000-0000-0000-0000-000000000002',
        ((today_nl() - 2) + time '16:00') at time zone 'Europe/Amsterdam', ((today_nl() - 2) + time '20:00') at time zone 'Europe/Amsterdam', array['auto_uit'], 'pending');
set role authenticated; select as_user(2);
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000031', null, ((today_nl() - 2) + time '16:00') at time zone 'Europe/Amsterdam', ((today_nl() - 2) + time '21:30') at time zone 'Europe/Amsterdam', 30, ' ')$q$,
  'doorgeven zonder reden kan niet');
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000031', null, now() - interval '1 hour', now() + interval '2 hours', 0, 'later')$q$,
  'tijd in de toekomst kan niet');
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000031', null, ((today_nl() - 2) + time '21:00') at time zone 'Europe/Amsterdam', ((today_nl() - 2) + time '20:00') at time zone 'Europe/Amsterdam', 0, 'omgedraaid')$q$,
  'eindtijd voor begintijd kan niet');
select request_correction('60000000-0000-0000-0000-000000000031', null, ((today_nl() - 2) + time '16:00') at time zone 'Europe/Amsterdam', ((today_nl() - 2) + time '21:30') at time zone 'Europe/Amsterdam', 30, 'Doorgewerkt, vergeten uit te klokken');
select t_ok((select corr_status = 'requested' and clock_out = ((today_nl() - 2) + time '20:00') at time zone 'Europe/Amsterdam'
               from time_entries where id = '60000000-0000-0000-0000-000000000031'), 'doorgegeven tijd telt nog niet mee vóór goedkeuring');
select t_fails($q$select decide_correction('60000000-0000-0000-0000-000000000031', true)$q$, 'medewerker kan eigen aanpassing niet goedkeuren');
do $$ begin update time_entries set clock_out = clock_out + interval '3 hours' where id = '60000000-0000-0000-0000-000000000031'; exception when others then null; end $$;
select t_ok((select clock_out = ((today_nl() - 2) + time '20:00') at time zone 'Europe/Amsterdam' from time_entries where id = '60000000-0000-0000-0000-000000000031'),
  'medewerker kan kloktijd niet rechtstreeks wijzigen');
-- vergeten te klokken voor gisteren 12-16
select request_correction(null, '50000000-0000-0000-0000-000000000032', ((today_nl() - 1) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 1) + time '16:00') at time zone 'Europe/Amsterdam', 0, 'Telefoon was leeg');
select t_ok((select 'zelf_ingevoerd' = any(flags) and status = 'pending' from time_entries where employee_id = 'a0000000-0000-0000-0000-000000000002' and clock_in = ((today_nl() - 1) + time '12:00') at time zone 'Europe/Amsterdam'),
  'vergeten te klokken: registratie aangemaakt, wacht op goedkeuring');
select t_fails($q$select request_correction(null, '50000000-0000-0000-0000-000000000032', ((today_nl() - 1) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 1) + time '16:00') at time zone 'Europe/Amsterdam', 0, 'nog een keer')$q$,
  'zelfde tijd twee keer doorgeven kan niet');
select t_fails($q$select request_correction(null, '50000000-0000-0000-0000-000000000033', ((today_nl() - 12) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 12) + time '16:00') at time zone 'Europe/Amsterdam', 0, 'lang geleden')$q$,
  'ouder dan 7 dagen kan niet');
select as_user(3);
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000031', null, ((today_nl() - 2) + time '16:00') at time zone 'Europe/Amsterdam', ((today_nl() - 2) + time '23:00') at time zone 'Europe/Amsterdam', 0, 'niet van mij')$q$,
  'tijd van een collega doorgeven kan niet');
select t_fails($q$select decide_correction('60000000-0000-0000-0000-000000000031', true)$q$, 'gewone medewerker kan aanpassing van een collega niet goedkeuren');
select as_user(1);
select t_ok(t_count($q$select * from notifications where title = 'Werktijd doorgegeven'$q$) >= 1, 'directie krijgt melding van doorgegeven tijd');
select decide_correction('60000000-0000-0000-0000-000000000031', true);
select t_ok((select clock_out = ((today_nl() - 2) + time '21:30') at time zone 'Europe/Amsterdam' and break_minutes = 30 and corr_status = 'approved'
                    and overtime_status = 'requested' and status = 'pending' and edited
               from time_entries where id = '60000000-0000-0000-0000-000000000031'), 'overgenomen: nieuwe eindtijd, overuren ter goedkeuring');
select t_ok(t_count($q$select * from audit_log where row_id = '60000000-0000-0000-0000-000000000031'$q$) >= 2, 'aanpassing staat in het logboek');
select t_fails($q$select decide_correction('60000000-0000-0000-0000-000000000031', true)$q$, 'twee keer overnemen kan niet');
-- afwijzen
select as_user(2);
select request_correction(e.id, null, e.clock_in, e.clock_out + interval '2 hours', 0, 'Toch langer')
  from time_entries e where employee_id = 'a0000000-0000-0000-0000-000000000002' and clock_in = ((today_nl() - 1) + time '12:00') at time zone 'Europe/Amsterdam';
select as_user(1);
select decide_correction(id, false, 'Klopt niet, je ging om 16:00 weg') from time_entries
 where employee_id = 'a0000000-0000-0000-0000-000000000002' and clock_in = ((today_nl() - 1) + time '12:00') at time zone 'Europe/Amsterdam';
select t_ok((select corr_status = 'rejected' and clock_out = ((today_nl() - 1) + time '16:00') at time zone 'Europe/Amsterdam' from time_entries
              where employee_id = 'a0000000-0000-0000-0000-000000000002' and clock_in = ((today_nl() - 1) + time '12:00') at time zone 'Europe/Amsterdam'),
  'afgewezen: tijden blijven ongewijzigd');
select as_user(2);
select t_ok(t_count($q$select * from notifications where title = 'Werktijd niet aangepast'$q$) = 1, 'medewerker hoort dat het is afgewezen');
reset role;

\echo '== Update 53: controleur-gevallen'
-- Daan (3): dienst eergisteren 17-23, geklokt 17:00-23:00
insert into shifts (id, employee_id, date, start_time, end_time, published)
values ('50000000-0000-0000-0000-000000000041', 'a0000000-0000-0000-0000-000000000003', today_nl() - 5, '17:00', '23:00', true),
       ('50000000-0000-0000-0000-000000000042', 'a0000000-0000-0000-0000-000000000003', today_nl() - 6, '12:00', '16:00', true),
       ('50000000-0000-0000-0000-000000000043', 'a0000000-0000-0000-0000-000000000003', today_nl() - 4, '12:00', '18:00', true);
insert into time_entries (id, employee_id, clock_in, clock_out, status, overtime_status, overtime_reason)
values ('60000000-0000-0000-0000-000000000041', 'a0000000-0000-0000-0000-000000000003',
        ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '23:00') at time zone 'Europe/Amsterdam', 'pending', null, null),
       ('60000000-0000-0000-0000-000000000043', 'a0000000-0000-0000-0000-000000000003',
        ((today_nl() - 4) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 4) + time '20:00') at time zone 'Europe/Amsterdam', 'pending', 'requested', 'Lang gebleven');
set role authenticated; select as_user(3);
-- 3. losse uren via een al geklokte dienst of tijden die niet bij de dienst horen
select t_fails($q$select request_correction(null, '50000000-0000-0000-0000-000000000041', ((today_nl() - 5) + time '08:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '16:00') at time zone 'Europe/Amsterdam', 0, 'extra uren')$q$,
  'geen losse uren bij een dienst die al geklokt is');
select t_fails($q$select request_correction(null, '50000000-0000-0000-0000-000000000042', ((today_nl() - 5) + time '08:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '16:00') at time zone 'Europe/Amsterdam', 0, 'andere dag')$q$,
  'tijden op een andere dag dan de dienst kunnen niet');
select t_fails($q$select request_correction(null, '50000000-0000-0000-0000-000000000042', ((today_nl() - 6) + time '04:00') at time zone 'Europe/Amsterdam', ((today_nl() - 6) + time '08:00') at time zone 'Europe/Amsterdam', 0, 'voor de dienst')$q$,
  'tijden die niet overlappen met de dienst kunnen niet');
-- 2. niet stilletjes overschrijven
select request_correction('60000000-0000-0000-0000-000000000041', null, ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '23:30') at time zone 'Europe/Amsterdam', 0, 'Tot half 12');
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000041', null, ((today_nl() - 5) + time '16:30') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '23:59') at time zone 'Europe/Amsterdam', 0, 'nog later')$q$,
  'een openstaande doorgegeven tijd kan niet stilletjes worden overschreven');
-- 5. tijden ver van de registratie
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000043', null, ((today_nl() - 5) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '18:00') at time zone 'Europe/Amsterdam', 0, 'andere dag')$q$,
  'doorgegeven tijd moet bij dezelfde registratie horen (niet een dag ervoor)');
-- 4. overuren vervallen als de eindtijd vroeger wordt
select request_correction('60000000-0000-0000-0000-000000000043', null, ((today_nl() - 4) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 4) + time '18:00') at time zone 'Europe/Amsterdam', 0, 'Toch om 18:00 weg');
select as_user(1);
select decide_correction('60000000-0000-0000-0000-000000000043', true);
select t_ok((select overtime_status is null and clock_out = ((today_nl() - 4) + time '18:00') at time zone 'Europe/Amsterdam' from time_entries where id = '60000000-0000-0000-0000-000000000043'),
  'overuren vervallen als de nieuwe eindtijd niet later is dan gepland');
-- 1. directie keurt af of past zelf aan terwijl er een doorgegeven tijd openstaat
update time_entries set status = 'rejected' where id = '60000000-0000-0000-0000-000000000041';
select t_ok((select corr_status = 'closed' from time_entries where id = '60000000-0000-0000-0000-000000000041'), 'afkeuren sluit de openstaande doorgegeven tijd');
select t_fails($q$select decide_correction('60000000-0000-0000-0000-000000000041', true)$q$, 'afgekeurde registratie wordt niet alsnog overgenomen');
select t_ok((select status = 'rejected' from time_entries where id = '60000000-0000-0000-0000-000000000041'), 'afgekeurde registratie blijft afgekeurd');
reset role;
-- na afkeuren niet opnieuw dezelfde dienst indienen
set role authenticated; select as_user(3);
select t_fails($q$select request_correction(null, '50000000-0000-0000-0000-000000000041', ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '23:00') at time zone 'Europe/Amsterdam', 0, 'nog eens')$q$,
  'na afkeuren dezelfde dienst niet opnieuw indienen');
reset role;

\echo '== Update 54: pauze opgeven'
select t_ok((select break_set and break_minutes = 0 from time_entries where id = '60000000-0000-0000-0000-000000000043'),
  'overgenomen tijd met 0 min pauze telt als opgegeven pauze (geen geplande pauze meer)');
select t_ok((select not break_set from time_entries where id = '60000000-0000-0000-0000-000000000041'), 'nieuwe registratie heeft geen opgegeven pauze');
set role authenticated; select as_user(1);
update time_entries set break_minutes = 0, break_set = true where id = '60000000-0000-0000-0000-000000000041';
reset role;
select t_ok((select break_set from time_entries where id = '60000000-0000-0000-0000-000000000041'), 'directie kan geen pauze vastleggen');
set role authenticated; select as_user(3);
do $$ begin update time_entries set break_set = false where id = '60000000-0000-0000-0000-000000000041'; exception when others then null; end $$;
reset role;
select t_ok((select break_set from time_entries where id = '60000000-0000-0000-0000-000000000041'), 'medewerker kan pauze niet zelf aanpassen');

\echo '== Update 55: melding automatisch uitklokken'
insert into shifts (id, employee_id, date, start_time, end_time, published)
values ('50000000-0000-0000-0000-000000000055', 'a0000000-0000-0000-0000-000000000003', today_nl() - 3, '10:00', '12:00', true);
update time_entries set clock_out = clock_in + interval '1 hour' where employee_id = 'a0000000-0000-0000-0000-000000000003' and clock_out is null;
insert into time_entries (id, employee_id, clock_in, status)
values ('60000000-0000-0000-0000-000000000055', 'a0000000-0000-0000-0000-000000000003', ((today_nl() - 3) + time '10:00') at time zone 'Europe/Amsterdam', 'open');
select run_jobs();
select t_ok((select clock_out is not null from time_entries where id = '60000000-0000-0000-0000-000000000055'), 'vergeten uit te klokken: automatisch uitgeklokt');
select t_ok(exists (select 1 from notifications where title = 'Automatisch uitgeklokt' and body like '%Mijn uren via ''Tijd klopt niet''%')
  and not exists (select 1 from notifications where title = 'Automatisch uitgeklokt' and body like '%Laat het de directie weten%'), 'melding automatisch uitklokken wijst naar Tijd klopt niet');

-- pauze terug naar automatisch sluit een openstaande doorgegeven tijd
update time_entries set break_minutes = 0, break_set = true, corr_status = null where id = '60000000-0000-0000-0000-000000000055';
update time_entries set corr_status = 'requested', corr_in = clock_in, corr_out = clock_out, corr_break = 0, corr_reason = 'test' where id = '60000000-0000-0000-0000-000000000055';
update time_entries set break_set = false where id = '60000000-0000-0000-0000-000000000055';
select t_ok((select corr_status = 'closed' from time_entries where id = '60000000-0000-0000-0000-000000000055'), 'pauze terug op automatisch sluit de doorgegeven tijd');

\echo '== Update 56: shiftleaders keuren uren goed'
reset role;
update employees set role = 'planner', active = true where id = 'a0000000-0000-0000-0000-000000000004';
update time_entries set clock_out = clock_in + interval '1 hour' where employee_id in ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004') and clock_out is null;
insert into time_entries (id, employee_id, clock_in, clock_out, status, in_lat, in_lng) values
  ('60000000-0000-0000-0000-000000000561', 'a0000000-0000-0000-0000-000000000003', now() - interval '30 hours', now() - interval '25 hours', 'pending', 52.03, 5.66),
  ('60000000-0000-0000-0000-000000000562', 'a0000000-0000-0000-0000-000000000004', now() - interval '50 hours', now() - interval '45 hours', 'pending', null, null),
  ('60000000-0000-0000-0000-000000000563', 'a0000000-0000-0000-0000-000000000003', now() - interval '80 hours', now() - interval '75 hours', 'pending', null, null);
update time_entries set overtime_status = 'requested' where id = '60000000-0000-0000-0000-000000000563';
set role authenticated; select as_user(4);
select t_ok(t_count($q$select * from lead_entries(today_nl() - 7, today_nl()) v where (v->>'id') = '60000000-0000-0000-0000-000000000561'$q$) = 1, 'shiftleader ziet kloktijden van collega''s');
select t_ok(not exists (select 1 from lead_entries(today_nl() - 7, today_nl()) v where v ? 'in_lat'), 'shiftleader ziet geen locatie');
select t_ok(t_count($q$select * from time_entries where employee_id <> my_employee_id()$q$) = 0, 'shiftleader leest de tabel zelf nog steeds niet');
select lead_decide_entry('60000000-0000-0000-0000-000000000561', 'approved');
select t_fails($q$select lead_decide_entry('60000000-0000-0000-0000-000000000562', 'approved')$q$, 'shiftleader keurt eigen uren niet goed');
select t_fails($q$select lead_decide_entry('60000000-0000-0000-0000-000000000561', 'rejected')$q$, 'al beoordeelde uren kan een shiftleader niet terugdraaien');
select t_fails($q$select lead_decide_entry('60000000-0000-0000-0000-000000000563', 'approved')$q$, 'overuren: eerst kiezen met of zonder');
select lead_decide_entry('60000000-0000-0000-0000-000000000563', 'approved', null, 'rejected');
reset role;
select t_ok((select status = 'approved' from time_entries where id = '60000000-0000-0000-0000-000000000561'), 'shiftleader keurt uren van een collega goed');
select t_ok((select status = 'pending' from time_entries where id = '60000000-0000-0000-0000-000000000562'), 'eigen uren blijven open voor de directie');
select t_ok((select status = 'approved' and overtime_status = 'rejected' from time_entries where id = '60000000-0000-0000-0000-000000000563'), 'goedgekeurd zonder overuren');
-- doorgegeven tijd: melding voor shiftleader, en shiftleader neemt hem over
update time_entries set status = 'pending' where id = '60000000-0000-0000-0000-000000000561';
update time_entries set corr_status = 'requested', corr_in = clock_in, corr_out = clock_out - interval '30 minutes', corr_break = 0, corr_reason = 'eerder weg' where id = '60000000-0000-0000-0000-000000000561';
select t_ok(exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004' and title = 'Werktijd doorgegeven'), 'shiftleader krijgt melding van doorgegeven tijd');
update time_entries set corr_status = 'requested', corr_in = clock_in, corr_out = clock_out, corr_break = 0, corr_reason = 'zelf' where id = '60000000-0000-0000-0000-000000000562';
select t_ok(not exists (select 1 from notifications where employee_id = 'a0000000-0000-0000-0000-000000000004' and title = 'Werktijd doorgegeven' and body like 'Eva%'), 'geen melding over je eigen doorgegeven tijd');
set role authenticated; select as_user(4);
select decide_correction('60000000-0000-0000-0000-000000000561', true);
select t_fails($q$select decide_correction('60000000-0000-0000-0000-000000000562', true)$q$, 'shiftleader neemt eigen doorgegeven tijd niet over');
select as_user(3);
select t_fails($q$select lead_decide_entry('60000000-0000-0000-0000-000000000561', 'approved')$q$, 'medewerker kan geen uren goedkeuren');
select t_ok(t_count('select * from lead_entries(today_nl() - 7, today_nl())') = 0, 'medewerker ziet via lead_entries niets');
reset role;
select t_ok((select corr_status = 'approved' from time_entries where id = '60000000-0000-0000-0000-000000000561'), 'shiftleader neemt doorgegeven tijd over');

\echo '== Update 57: geen afstand, geen directie-uren voor shiftleaders'
reset role;
update time_entries set clock_out = clock_in + interval '1 hour' where employee_id = 'a0000000-0000-0000-0000-000000000001' and clock_out is null;
insert into time_entries (id, employee_id, clock_in, clock_out, status, in_distance_m) values
  ('60000000-0000-0000-0000-000000000571', 'a0000000-0000-0000-0000-000000000001', now() - interval '100 hours', now() - interval '96 hours', 'pending', 12);
set role authenticated; select as_user(4);
select t_ok(not exists (select 1 from lead_entries(today_nl() - 7, today_nl()) v where v ? 'in_distance_m' or v ? 'in_lat'), 'shiftleader ziet geen afstand of locatie');
select t_fails($q$select lead_decide_entry('60000000-0000-0000-0000-000000000571', 'approved')$q$, 'shiftleader keurt uren van de directie niet goed');
reset role;
select t_ok((select status = 'pending' from time_entries where id = '60000000-0000-0000-0000-000000000571'), 'uren directie blijven open');

\echo '== Update 58: checklists in het Engels'
reset role;
select t_ok((select name_en = 'Opening – floor' from checklists where name = 'Opening bediening'), 'standaardlijst heeft Engelse naam');
select t_ok((select bool_and(it ? 'label_en') from checklists c, jsonb_array_elements(c.items) it where c.name = 'Opening bediening'), 'alle onderdelen hebben Engelse tekst');
select t_ok((select bool_and(it ? 'id' and it ? 'label') from checklists c, jsonb_array_elements(c.items) it), 'id en Nederlandse tekst blijven staan');
select t_fails($q$update checklists set name_en = '' where name = 'Opening bediening'$q$, 'lege Engelse naam wordt geweigerd');
set role authenticated; select as_user(3);
update checklists set name_en = 'hack' where name = 'Opening bediening';
reset role;
select t_ok((select name_en = 'Opening – floor' from checklists where name = 'Opening bediening'), 'medewerker kan Engelse naam niet wijzigen');


\echo '== Update 59: kaart met pdf eronder'
select t_ok((select column_default = 'false' and is_nullable = 'NO' from information_schema.columns where table_name = 'menu_cards' and column_name = 'show_pdf'), 'kolom show_pdf ontbreekt');
select t_ok((select count(*) = 1 and bool_and(show_pdf) and min(jsonb_array_length(items)) = 14 from menu_cards where file_path = 'static:kaarten/Lilou-kaasplateau-team.pdf'), 'kaasplateau-kaart ontbreekt of staat er dubbel');

\echo '== Update 60: cijfers voor shiftleaders zonder lonen'
reset role;
update settings set pct_avond = 0, pct_nacht = 25, pct_zondag = 0, pct_feestdag = 50, pct_vakantiegeld = 8, pct_werkgever = 25, goal_labor_pct = 30, toeslag_windows = null, plan_leading = true where id = 1;
update employees set role = 'planner', active = true where id = 'a0000000-0000-0000-0000-000000000004';
update employees set role = 'staff' where id = 'a0000000-0000-0000-0000-000000000003';
insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000003', 20) on conflict (employee_id) do update set hourly_wage = 20;
insert into shifts (employee_id, date, start_time, end_time, position, published) values
  ('a0000000-0000-0000-0000-000000000003', '2027-03-03', '12:00', '18:00', 'Bediening', true),
  ('a0000000-0000-0000-0000-000000000003', '2027-03-29', '18:00', '22:00', 'Bediening', false);
insert into time_entries (employee_id, clock_in, clock_out, status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-03-03 11:50 Europe/Amsterdam', timestamptz '2027-03-03 18:20 Europe/Amsterdam', 'approved'),
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-03-04 12:00 Europe/Amsterdam', timestamptz '2027-03-04 15:00 Europe/Amsterdam', 'pending'),
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-03-05 12:00 Europe/Amsterdam', timestamptz '2027-03-05 15:00 Europe/Amsterdam', 'rejected');
set role authenticated; select as_user(1);
-- 6 uur met 30 min pauze: 20 × 5,5 = 110 × 1,08 × 1,25 = 148,50
select t_ok((select hours = 5.5 and cost = 148.50 from team_costs('2027-03-01', '2027-03-07') where date = '2027-03-03' and kind = 'plan' and pos = 'Bediening'), 'geplande kosten kloppen');
-- update 83: loon inclusief vakantiegeld: 110 × 1,25 = 137,50
update employee_private set no_holiday_pay = true where employee_id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select cost = 137.50 from team_costs('2027-03-01', '2027-03-07') where date = '2027-03-03' and kind = 'plan' and pos = 'Bediening'), 'update 83: all-in uurloon zonder vakantiegeld erbovenop');
update employee_private set no_holiday_pay = false where employee_id = 'a0000000-0000-0000-0000-000000000003';
-- 2e Paasdag: 4 uur + 50% toeslag = 120 × 1,35 = 162
select t_ok((select cost = 162.00 from team_costs('2027-03-29', '2027-03-29') where kind = 'plan'), 'feestdagtoeslag telt mee');
-- 11:50–18:20 ingeklokt, planning leidend → 12:00–18:00 betaald
select t_ok((select hours = 5.5 and cost = 148.50 from team_costs('2027-03-01', '2027-03-07') where date = '2027-03-03' and kind = 'work'), 'gewerkt: planning is leidend');
select t_ok((select hours = 3 and cost = 81.00 from team_costs('2027-03-01', '2027-03-07') where date = '2027-03-04' and kind = 'work'), 'gewerkt zonder dienst: geklokte tijd');
select t_ok(not exists (select 1 from team_costs('2027-03-01', '2027-03-07') where date = '2027-03-05'), 'afgekeurde tijd telt niet');
reset role;
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000003', '2027-03-10', '14:00', '22:00', 'Bediening', true);
insert into time_entries (employee_id, clock_in, clock_out, status, overtime_status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-03-10 13:48 Europe/Amsterdam', timestamptz '2027-03-10 23:40 Europe/Amsterdam', 'approved', 'approved');
set role authenticated; select as_user(1);
-- overuren goedgekeurd: te vroeg inklokken telt toch niet → 14:00–23:30 = 9,5 u − 30 min = 9 u × 20 × 1,35 = 243
select t_ok((select hours = 9 and cost = 243.00 from team_costs('2027-03-08', '2027-03-14') where date = '2027-03-10' and kind = 'work'), 'te vroeg inklokken telt niet, uitklokken 23:40 telt als 23:30');
reset role; update settings set overtime_round = 15 where id = 1; set role authenticated; select as_user(1);
select t_ok((select hours = 9 from team_costs('2027-03-08', '2027-03-14') where date = '2027-03-10' and kind = 'work'), 'per kwartier: 23:40 telt als 23:30');
reset role; update settings set overtime_round = 5 where id = 1; set role authenticated; select as_user(1);
select t_ok((select hours = 9.17 from team_costs('2027-03-08', '2027-03-14') where date = '2027-03-10' and kind = 'work'), 'op 5 minuten: 23:40 blijft 23:40');
reset role; update settings set overtime_round = 0 where id = 1; set role authenticated; select as_user(1);
select t_ok((select hours = 9.17 from team_costs('2027-03-08', '2027-03-14') where date = '2027-03-10' and kind = 'work'), 'niet afronden: 23:40 telt mee');
reset role; update settings set overtime_round = 30 where id = 1; set role authenticated; select as_user(1);
reset role;
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000003', '2027-03-12', '00:00', '06:00', 'Keuken', true);
insert into time_entries (employee_id, clock_in, clock_out, status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-03-11 23:50 Europe/Amsterdam', timestamptz '2027-03-12 06:00 Europe/Amsterdam', 'approved');
set role authenticated; select as_user(4);
-- dienst begint om 00:00, ingeklokt 23:50 de avond ervoor → 00:00–06:00 = 6 u − 30 min, op de dag van de dienst
select t_ok((select hours = 5.5 from team_costs('2027-03-08', '2027-03-14') where date = '2027-03-12' and kind = 'work' and pos = 'Keuken'), 'dienst na middernacht: te vroeg inklokken telt niet');
select t_ok(not exists (select 1 from team_costs('2027-03-08', '2027-03-14') where date = '2027-03-11' and kind = 'work'), 'dienst na middernacht: niets op de dag ervoor');
update settings set overtime_round = 15 where id = 1;
reset role;
select t_ok((select overtime_round = 30 from settings where id = 1), 'shiftleader wijzigt de afronding niet');
select t_fails($q$update settings set overtime_round = 7 where id = 1$q$, 'alleen 0, 15 of 30 minuten');
set role authenticated; select as_user(4);
select t_fails($q$select * from team_costs('2027-01-01', '2027-12-31')$q$, 'periode van een jaar wordt geweigerd');
select t_ok((select count(*) = 0 from employee_private where employee_id <> 'a0000000-0000-0000-0000-000000000004'), 'shiftleader ziet geen lonen van anderen');
insert into revenue (date, forecast) values ('2027-03-03', 500) on conflict (date) do update set forecast = excluded.forecast;
select t_ok((select forecast = 500 from revenue where date = '2027-03-03'), 'shiftleader vult omzet in en ziet hem');
select as_user(3);
select t_fails($q$select * from team_costs('2027-03-01', '2027-03-07')$q$, 'medewerker ziet geen personeelskosten');
select t_ok((select count(*) = 0 from revenue), 'medewerker ziet geen omzet');
reset role;

\echo '== Update 61: controleronde'
reset role;
update employees set role = 'planner', active = true where id = 'a0000000-0000-0000-0000-000000000004';
update employees set role = 'staff', active = true where id in ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002');
insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000002', 30) on conflict (employee_id) do update set hourly_wage = 30;
insert into shifts (employee_id, date, start_time, end_time, position, published) values
  ('a0000000-0000-0000-0000-000000000003', '2027-05-03', '12:00', '18:00', 'Bediening', true),
  ('a0000000-0000-0000-0000-000000000002', '2027-05-03', '12:00', '18:00', 'Keuken', true);
set role authenticated; select as_user(4);
select t_ok((select bool_and(cost = 0) from team_costs('2027-05-03', '2027-05-03') where pos <> '*'), 'shiftleader: geen bedrag per functie');
select t_ok((select cost is null from team_costs('2027-05-03', '2027-05-03') where pos = '*' and kind = 'plan'), 'shiftleader: geen dagbedrag bij minder dan 3 mensen met loon');
select t_ok((select sum(hours) = 11 from team_costs('2027-05-03', '2027-05-03') where kind = 'plan'), 'shiftleader: uren kloppen wel');
reset role;
insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000004', 25) on conflict (employee_id) do update set hourly_wage = 25;
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000004', '2027-05-03', '12:00', '18:00', 'Bediening', true);
set role authenticated; select as_user(4);
select t_ok((select cost > 0 from team_costs('2027-05-03', '2027-05-03') where pos = '*' and kind = 'plan'), 'shiftleader: dagbedrag vanaf 3 mensen');
reset role; set role authenticated; select as_user(1);
select t_ok((select count(*) = 0 from team_costs('2027-05-03', '2027-05-03') where pos = '*'), 'directie: per functie, geen sterregel');
select t_ok((select sum(cost) > 0 from team_costs('2027-05-03', '2027-05-03') where kind = 'plan'), 'directie ziet bedragen per functie');
reset role;
-- tweede keer inklokken na de dienst telt niet zonder overuren
insert into time_entries (employee_id, clock_in, clock_out, status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-05-03 18:01 Europe/Amsterdam', timestamptz '2027-05-03 19:59 Europe/Amsterdam', 'approved'),
  ('a0000000-0000-0000-0000-000000000002', timestamptz '2027-05-03 07:30 Europe/Amsterdam', timestamptz '2027-05-03 18:00 Europe/Amsterdam', 'approved');
set role authenticated; select as_user(1);
select t_ok((select hours = 0 from team_costs('2027-05-03', '2027-05-03') where kind = 'work' and pos = 'Bediening'), 'na de dienst opnieuw inklokken telt niet zonder overuren');
select t_ok((select hours = 5.5 from team_costs('2027-05-03', '2027-05-03') where kind = 'work' and pos = 'Keuken'), '4,5 uur te vroeg inklokken telt ook niet');
reset role;
-- shiftleader: geen diensten in het verleden, eigen dienst van vandaag niet
set role authenticated; select as_user(4);
select t_fails($q$insert into shifts (employee_id, date, start_time, end_time, published) values ('a0000000-0000-0000-0000-000000000003', today_nl() - 1, '12:00', '18:00', true)$q$, 'shiftleader plant niet in het verleden');
select t_fails($q$insert into shifts (employee_id, date, start_time, end_time, published) values ('a0000000-0000-0000-0000-000000000004', today_nl(), '12:00', '18:00', true)$q$, 'shiftleader plant zichzelf niet voor vandaag');
reset role;
insert into shifts (employee_id, date, start_time, end_time, published) values ('a0000000-0000-0000-0000-000000000004', today_nl(), '19:00', '22:00', true);
set role authenticated; select as_user(4);
select t_fails($q$update shifts set end_time = '23:59' where employee_id = 'a0000000-0000-0000-0000-000000000004' and date = today_nl()$q$, 'eigen dienst van vandaag: foutmelding');
reset role;
select t_ok((select count(*) = 0 from shifts where employee_id = 'a0000000-0000-0000-0000-000000000004' and date = today_nl() and end_time = '23:59'), 'shiftleader verlengt eigen dienst van vandaag niet');
set role authenticated; select as_user(4);
insert into shifts (employee_id, date, start_time, end_time, published) values ('a0000000-0000-0000-0000-000000000003', today_nl() + 3, '12:00', '18:00', true);
reset role;
select t_ok((select count(*) = 1 from shifts where employee_id = 'a0000000-0000-0000-0000-000000000003' and date = today_nl() + 3 and start_time = '12:00'), 'shiftleader plant gewoon vooruit');
-- ziek melden: niet terugdateren, tijdstip door de server
set role authenticated; select as_user(3);
select t_fails($q$insert into requests (employee_id, type, start_date, end_date, status) values ('a0000000-0000-0000-0000-000000000003', 'ziek', today_nl() - 10, today_nl() - 9, 'pending')$q$, 'ziekmelding niet terugdateren');
insert into requests (employee_id, type, start_date, end_date, status, created_at, recovered_at) values ('a0000000-0000-0000-0000-000000000003', 'ziek', today_nl(), today_nl(), 'pending', now() - interval '40 days', now());
reset role;
select t_ok((select created_at > now() - interval '1 minute' and recovered_at is null from requests where employee_id = 'a0000000-0000-0000-0000-000000000003' and type = 'ziek' and start_date = today_nl() order by created_at desc limit 1), 'tijdstip ziekmelding bepaalt de server');
reset role;
insert into shifts (id, employee_id, date, start_time, end_time, published) values ('50000000-0000-0000-0000-000000000061', 'a0000000-0000-0000-0000-000000000003', today_nl() - 2, '12:00', '18:00', true);
set role authenticated; select as_user(4);
select t_fails($q$select shifts_bulk(array['50000000-0000-0000-0000-000000000061']::uuid[], 'delete')$q$, 'shiftleader verwijdert geen diensten uit het verleden (ook niet in één keer)');
reset role;
\echo '== Update 62: vast maandloon'
set role authenticated; select as_user(2);
update employee_private set monthly_salary = 5000 where employee_id = 'a0000000-0000-0000-0000-000000000002';
reset role;
select t_ok((select monthly_salary from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000002') is null, 'maandloon niet gewijzigd door medewerker');
set role authenticated; select as_user(4);
select t_ok(t_count($q$select * from employee_private where monthly_salary is not null or employee_id <> my_employee_id()$q$) = 0, 'shiftleader ziet geen maandlonen van anderen');
reset role;
\echo '== Update 63/64: afronden per 5 minuten, naar beneden'
reset role;
update settings set overtime_round = 5 where id = 1;
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000003', '2027-04-14', '17:00', '23:00', 'Bediening', true);
insert into time_entries (employee_id, clock_in, clock_out, status, overtime_status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-04-14 17:00 Europe/Amsterdam', timestamptz '2027-04-14 23:42 Europe/Amsterdam', 'approved', 'approved'),
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-04-15 17:00 Europe/Amsterdam', timestamptz '2027-04-15 23:43 Europe/Amsterdam', 'approved', 'approved');
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000003', '2027-04-15', '17:00', '23:00', 'Bediening', true);
set role authenticated; select as_user(1);
-- 17:00–23:40 = 6 u 40 min − 30 min pauze = 6 u 10 min; 23:43 → 23:45 = 6 u 15 min
select t_ok((select round(hours, 2) = 6.17 from team_costs('2027-04-14', '2027-04-14') where kind = 'work'), '23:42 telt als 23:40');
select t_ok((select round(hours, 2) = 6.17 from team_costs('2027-04-15', '2027-04-15') where kind = 'work'), '23:43 telt als 23:40 (naar beneden, wachten loont niet)');
reset role; update settings set overtime_round = 30 where id = 1;
\echo '== Update 64: beschikbaarheid alleen voor oproep en nuluren'
reset role;
update employees set contract_type = 'vast' where id = 'a0000000-0000-0000-0000-000000000002';
set role authenticated; select as_user(2);
select t_fails($q$insert into availability (employee_id, date, kind) values ('a0000000-0000-0000-0000-000000000002', '2027-05-03', 'niet')$q$, 'vaste medewerker zet zich niet op niet beschikbaar');
reset role; update employees set contract_type = 'oproep' where id = 'a0000000-0000-0000-0000-000000000002';
set role authenticated; select as_user(2);
insert into availability (employee_id, date, kind) values ('a0000000-0000-0000-0000-000000000002', '2027-05-03', 'niet');
select t_ok(t_count($q$select * from availability where date = '2027-05-03'$q$) = 1, 'oproepkracht geeft wel beschikbaarheid door');
reset role;
\echo '== Update 65: controleronde beveiliging'
reset role;
set role authenticated; select as_user(4);
create temp table t65 as select cost from team_costs('2027-05-03', '2027-05-03') where pos = '*' and kind = 'plan';
reset role;
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000003', '2027-05-03', '18:00', '23:00', 'Bediening', false);
set role authenticated; select as_user(4);
select t_ok((select cost from team_costs('2027-05-03', '2027-05-03') where pos = '*' and kind = 'plan') = (select cost from t65), 'shiftleader: conceptdienst verandert het dagbedrag niet (geen loon afleiden)');
select t_ok((select sum(hours) = 21.5 from team_costs('2027-05-03', '2027-05-03') where kind = 'plan' and pos <> '*'), 'shiftleader: uren van conceptdiensten tellen wel');
select t_ok((select cost % 25 = 0 from team_costs('2027-05-03', '2027-05-03') where pos = '*' and kind = 'plan'), 'shiftleader: dagbedrag afgerond op 25 euro');
select t_fails($q$update shifts set employee_id = 'a0000000-0000-0000-0000-000000000003' where employee_id = 'a0000000-0000-0000-0000-000000000004' and date = today_nl()$q$, 'shiftleader geeft eigen dienst van vandaag niet weg (omweg)');
reset role;
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('50000000-0000-0000-0000-000000000065', null, today_nl() - 1, '12:00', '18:00', true),
  ('50000000-0000-0000-0000-000000000066', null, today_nl(), '23:58', '23:59', true),
  ('50000000-0000-0000-0000-000000000067', 'a0000000-0000-0000-0000-000000000003', today_nl() - 1, '12:00', '18:00', true),
  ('50000000-0000-0000-0000-000000000068', 'a0000000-0000-0000-0000-000000000003', today_nl() + 2, '12:00', '18:00', true),
  ('50000000-0000-0000-0000-000000000069', 'a0000000-0000-0000-0000-000000000002', today_nl() - 1, '12:00', '18:00', true);
set role authenticated; select as_user(4);
select t_fails($q$select open_assign('50000000-0000-0000-0000-000000000065', 'a0000000-0000-0000-0000-000000000003')$q$, 'shiftleader wijst geen open dienst uit het verleden toe');
select t_fails($q$select open_assign('50000000-0000-0000-0000-000000000066', 'a0000000-0000-0000-0000-000000000004')$q$, 'shiftleader wijst zichzelf geen open dienst van vandaag toe');
reset role;
insert into swaps (id, shift_id, from_employee, taken_by, status) values ('60000000-0000-0000-0000-000000000065', '50000000-0000-0000-0000-000000000067', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002', 'accepted');
insert into swaps (id, shift_id, from_employee, swap_shift_id, status) values ('60000000-0000-0000-0000-000000000066', '50000000-0000-0000-0000-000000000068', 'a0000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000069', 'open');
set role authenticated; select as_user(4);
select t_fails($q$select swap_decide('60000000-0000-0000-0000-000000000065', true)$q$, 'shiftleader keurt geen ruil van een geweest dienst goed');
reset role; set role authenticated; select as_user(2);
select t_fails($q$select swap_respond('60000000-0000-0000-0000-000000000066', true)$q$, 'ruil tegen een dienst die al geweest is: niet accepteren');
reset role;
\echo '== Update 66: tweede controleronde beveiliging'
reset role;
insert into employee_private (employee_id, hourly_wage) values ('a0000000-0000-0000-0000-000000000002', 14), ('a0000000-0000-0000-0000-000000000003', 20), ('a0000000-0000-0000-0000-000000000004', 25)
  on conflict (employee_id) do update set hourly_wage = excluded.hourly_wage;
insert into shifts (employee_id, date, start_time, end_time, position, published) values
  ('a0000000-0000-0000-0000-000000000002', '2027-06-07', '10:00', '18:00', 'Keuken', true),
  ('a0000000-0000-0000-0000-000000000003', '2027-06-07', '10:00', '12:00', 'Bediening', true),
  ('a0000000-0000-0000-0000-000000000004', '2027-06-07', '10:00', '12:00', 'Bediening', true);
set role authenticated; select as_user(4);
create temp table t66 as select cost from team_costs('2027-06-07', '2027-06-07') where pos = '*' and kind = 'plan';
reset role; set role authenticated; select as_user(1);
create temp table t66m as select sum(cost) cost from team_costs('2027-06-07', '2027-06-07') where kind = 'plan';
reset role;
-- lonen omwisselen: het gemiddelde blijft gelijk, de echte kosten niet
update employee_private set hourly_wage = 20 where employee_id = 'a0000000-0000-0000-0000-000000000002';
update employee_private set hourly_wage = 14 where employee_id = 'a0000000-0000-0000-0000-000000000003';
set role authenticated; select as_user(1);
select t_ok((select sum(cost) from team_costs('2027-06-07', '2027-06-07') where kind = 'plan') <> (select cost from t66m), 'directie: echte kosten volgen het persoonlijke loon');
reset role; set role authenticated; select as_user(4);
select t_ok((select cost from team_costs('2027-06-07', '2027-06-07') where pos = '*' and kind = 'plan') = (select cost from t66) and (select cost > 0 from t66), 'shiftleader: kosten met gemiddeld uurloon, geen persoonlijk loon af te leiden');
-- update 84: all-in loon van collega's verandert het dagbedrag van de shiftleader niet
reset role;
update employee_private set no_holiday_pay = true where employee_id in ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004');
set role authenticated; select as_user(1);
select t_ok((select sum(cost) from team_costs('2027-06-07', '2027-06-07') where kind = 'plan') < (select sum(cost) from (select cost from team_costs('2027-06-07', '2027-06-07') where kind = 'plan') q) + 0.001 and (select sum(cost) from team_costs('2027-06-07', '2027-06-07') where kind = 'plan' and pos <> '*') > 0, 'update 84: directie ziet kosten met all-in loon');
create temp table t84m as select sum(cost) cost from team_costs('2027-06-07', '2027-06-07') where kind = 'plan';
reset role; set role authenticated; select as_user(4);
select t_ok((select cost from team_costs('2027-06-07', '2027-06-07') where pos = '*' and kind = 'plan') = (select cost from t66), 'update 84: shiftleader: all-in loon van collega is niet af te leiden uit het dagbedrag');
reset role;
update employee_private set no_holiday_pay = false where employee_id in ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004');
set role authenticated; select as_user(1);
select t_ok((select sum(cost) from team_costs('2027-06-07', '2027-06-07') where kind = 'plan') > (select cost from t84m), 'update 84: zonder all-in zijn de kosten voor de directie hoger');
reset role; set role authenticated; select as_user(4);
-- eigen dienst van vandaag: ook niet via concept/publiceren
select t_fails($q$update shifts set published = false where employee_id = 'a0000000-0000-0000-0000-000000000004' and date = today_nl()$q$, 'shiftleader zet eigen dienst van vandaag niet op concept');
reset role;
insert into shifts (id, employee_id, date, start_time, end_time, published) values
  ('50000000-0000-0000-0000-000000000070', 'a0000000-0000-0000-0000-000000000003', today_nl() - 1, '10:00', '23:59', false),
  ('50000000-0000-0000-0000-000000000071', 'a0000000-0000-0000-0000-000000000003', today_nl(), '00:00', '00:01', true),
  ('50000000-0000-0000-0000-000000000072', 'a0000000-0000-0000-0000-000000000004', today_nl(), '00:02', '23:59', false);
set role authenticated; select as_user(4);
select publish_week(today_nl() - 1, today_nl());
reset role;
select t_ok((select not published from shifts where id = '50000000-0000-0000-0000-000000000070'), 'shiftleader publiceert geen concept uit het verleden');
select t_ok((select not published from shifts where id = '50000000-0000-0000-0000-000000000072'), 'shiftleader publiceert niet de eigen conceptdienst van vandaag');
set role authenticated; select as_user(4);
select t_fails($q$update shifts set end_time = '23:59' where id = '50000000-0000-0000-0000-000000000071'$q$, 'shiftleader verlengt geen dienst die al afgelopen is');
update shifts set note = 'bedankt' where id = '50000000-0000-0000-0000-000000000071';
reset role;
select t_ok((select note = 'bedankt' from shifts where id = '50000000-0000-0000-0000-000000000071'), 'notitie bij een afgelopen dienst mag wel');
-- geboortedatum
insert into employee_private (employee_id, birth_date) values ('a0000000-0000-0000-0000-000000000002', '2011-03-01') on conflict (employee_id) do update set birth_date = '2011-03-01';
set role authenticated; select as_user(2);
select t_fails($q$select save_my_profile('0612345678', '2000-01-01', '[]'::jsonb, null, false)$q$, 'medewerker wijzigt eigen geboortedatum niet (jeugdregels)');
select save_my_profile('0612345678', '2011-03-01', '[]'::jsonb, null, false);
reset role;
select t_ok((select birth_date = '2011-03-01' from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000002'), 'profiel opslaan met dezelfde geboortedatum werkt');
\echo '== Update 67: eerder begonnen telt mee na bevestiging'
reset role;
insert into shifts (id, employee_id, date, start_time, end_time, break_minutes, published) values
  ('50000000-0000-0000-0000-000000000080', 'a0000000-0000-0000-0000-000000000003', '2027-06-16', '17:00', '22:00', 0, true);
insert into time_entries (id, employee_id, clock_in, clock_out, status, break_minutes, break_set) values
  ('60000000-0000-0000-0000-000000000580', 'a0000000-0000-0000-0000-000000000003', timestamp '2027-06-16 15:58' at time zone 'Europe/Amsterdam', timestamp '2027-06-16 22:00' at time zone 'Europe/Amsterdam', 'pending', 0, true);
update settings set overtime_round = 5 where id = 1;
set role authenticated; select as_user(1);
select t_ok((select sum(hours) from team_costs('2027-06-16', '2027-06-16') where kind = 'work' and pos <> '*') = 5, 'te vroeg inklokken telt zonder bevestiging niet mee');
reset role; set role authenticated; select as_user(2);
select t_fails($q$select lead_decide_entry('60000000-0000-0000-0000-000000000580', 'approved', null, null, true)$q$, 'medewerker bevestigt eerder beginnen niet zelf');
reset role; set role authenticated; select as_user(4);
select lead_decide_entry('60000000-0000-0000-0000-000000000580', 'approved', null, null, true);
reset role;
select t_ok((select early_ok and status = 'approved' from time_entries where id = '60000000-0000-0000-0000-000000000580'), 'shiftleader bevestigt: eerder begonnen');
set role authenticated; select as_user(1);
select t_ok((select sum(hours) from team_costs('2027-06-16', '2027-06-16') where kind = 'work' and pos <> '*') = 6, 'bevestigd eerder begin telt mee, naar beneden afgerond (15:58 wordt 16:00)');
reset role;

\echo '== Update 68: kaasplateau met de nieuwe kazen'
select t_ok((select items::text like '%Pierre Robert%' and items::text like '%Achelse Blauwe%' and items::text not like '%Époisses%' and jsonb_array_length(items) = 14 from menu_cards where file_path = 'static:kaarten/Lilou-kaasplateau-team.pdf'), 'kaasplateau: tekst hoort bij de nieuwe pdf');

\echo '== Update 69: documenten alleen voor de directie'
select t_ok((select count(*) = 11 from mgmt_documents), 'elf documenten staan klaar');
set role authenticated; select as_user(1);
select t_ok((select count(*) = 11 from mgmt_documents), 'directie leest de documenten');
select t_ok((select body like '%Kerntaken%' and body not like '%Dec 17%' from mgmt_documents where slug = 'bedrijfsleider'), 'functieprofiel bedrijfsleider heeft zijn tekst');
reset role; set role authenticated; select as_user(2);
select t_ok((select count(*) = 0 from mgmt_documents), 'medewerker ziet geen documenten');
select t_fails($q$insert into mgmt_documents (slug, category, title, body) values ('x', 'x', 'x', 'x')$q$, 'medewerker kan geen document toevoegen');
reset role; set role authenticated; select as_user(4);
select t_ok((select count(*) = 0 from mgmt_documents), 'shiftleader ziet geen documenten');
reset role; set role anon;
select t_fails($q$select * from mgmt_documents$q$, 'niet ingelogd: geen documenten');
reset role;

\echo '== Update 70: geen teamleider meer; eigen functieprofiel voor wie is aangewezen'
select t_ok((select count(*) = 0 from mgmt_documents where body ilike '%teamleider%'), 'het woord teamleider staat nergens meer');
select t_ok((select body like '%BHV-diploma%' and body like '%coacht de assistent-bedrijfsleider%' from mgmt_documents where slug = 'bedrijfsleider'), 'profiel bedrijfsleider is bijgewerkt');
select t_ok((select body like '%Minimaal 16 jaar%' from mgmt_documents where slug = 'bediening'), 'minimumleeftijd staat bij de bediening');
update mgmt_documents set viewer_ids = array['a0000000-0000-0000-0000-000000000004'::uuid] where slug = 'bedrijfsleider';
set role authenticated; select as_user(4);
select t_ok((select count(*) = 1 and min(slug) = 'bedrijfsleider' from mgmt_documents), 'aangewezen medewerker ziet alleen het eigen profiel');
update mgmt_documents set body = 'x', viewer_ids = '{}';
select t_ok((select count(*) = 1 and min(length(body)) > 1000 from mgmt_documents), 'aangewezen medewerker kan het profiel niet aanpassen');
delete from mgmt_documents;
select t_ok((select count(*) = 1 from mgmt_documents), 'aangewezen medewerker kan het profiel niet verwijderen');
reset role; set role authenticated; select as_user(2);
select t_ok((select count(*) = 0 from mgmt_documents), 'andere medewerker ziet nog steeds niets');
reset role; set role authenticated; select as_user(1);
select t_ok((select count(*) = 11 from mgmt_documents), 'directie ziet nog steeds alles');
reset role;

\echo '== Update 71: tijd doorgeven kan ook na goedkeuring'
delete from time_entries where employee_id = 'a0000000-0000-0000-0000-000000000003' and clock_in >= (today_nl() - 5)::timestamp at time zone 'Europe/Amsterdam' and clock_in < (today_nl() - 4)::timestamp at time zone 'Europe/Amsterdam';
insert into time_entries (id, employee_id, clock_in, clock_out, status) values
  ('60000000-0000-0000-0000-000000000710', 'a0000000-0000-0000-0000-000000000003', ((today_nl() - 5) + time '14:15') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', 'approved');
set role authenticated; select as_user(3);
select request_correction('60000000-0000-0000-0000-000000000710', null, ((today_nl() - 5) + time '11:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', 0, 'Vergeten in te klokken');
reset role;
select t_ok((select status = 'pending' and corr_status = 'requested' and corr_reopened and clock_in = ((today_nl() - 5) + time '14:15') at time zone 'Europe/Amsterdam'
               from time_entries where id = '60000000-0000-0000-0000-000000000710'), 'goedgekeurde uren: tijd doorgegeven, uren wachten weer op goedkeuring');
set role authenticated; select as_user(1);
select decide_correction('60000000-0000-0000-0000-000000000710', false, 'Je begon om kwart over twee');
reset role;
select t_ok((select status = 'approved' and corr_status = 'rejected' and not corr_reopened and clock_in = ((today_nl() - 5) + time '14:15') at time zone 'Europe/Amsterdam'
               from time_entries where id = '60000000-0000-0000-0000-000000000710'), 'niet overgenomen: uren zijn weer goedgekeurd zoals ze waren');
set role authenticated; select as_user(3);
select request_correction('60000000-0000-0000-0000-000000000710', null, ((today_nl() - 5) + time '11:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', 0, 'Echt om elf uur begonnen');
reset role; set role authenticated; select as_user(1);
select decide_correction('60000000-0000-0000-0000-000000000710', true);
reset role;
select t_ok((select status = 'pending' and corr_status = 'approved' and not corr_reopened and clock_in = ((today_nl() - 5) + time '11:00') at time zone 'Europe/Amsterdam'
               from time_entries where id = '60000000-0000-0000-0000-000000000710'), 'overgenomen: nieuwe begintijd, de directie keurt de uren opnieuw goed');
update time_entries set status = 'rejected' where id = '60000000-0000-0000-0000-000000000710';
set role authenticated; select as_user(3);
select t_fails($q$select request_correction('60000000-0000-0000-0000-000000000710', null, ((today_nl() - 5) + time '12:00') at time zone 'Europe/Amsterdam', ((today_nl() - 5) + time '17:00') at time zone 'Europe/Amsterdam', 0, 'nog een keer')$q$, 'afgekeurde uren: geen tijd meer doorgeven');
reset role;
delete from time_entries where id = '60000000-0000-0000-0000-000000000710';
\echo '== Update 72 t/m 74: MediaWow (extern) in plaats van gastvrouw'
select t_ok((select count(*) = 4 from mgmt_documents where body like '%MediaWow%'), 'vier documenten noemen MediaWow');
select t_ok((select count(*) = 0 from mgmt_documents where body ilike '%gastvrouw%'), 'gastvrouw komt niet meer voor');
select t_ok((select body like '%| Onderwerp | Eigenaar/chef | MediaWow (Mariska) | Bedrijfsleider |%' and body like '%| Marketing, website, social media | – | Verantwoordelijk |%' from mgmt_documents where slug = 'taakverdeling'), 'taakverdeling: kolom MediaWow');
select t_ok((select body like '%niet in dienst van Lilou%' from mgmt_documents where slug = 'afspraken'), 'afspraken: MediaWow is extern');
select t_ok((select body like '%| Wie beantwoordt welke mail (info@lilou-ede.nl) | Geen. Leveranciers, facturen en pers%' from mgmt_documents where slug = 'taakverdeling'), 'update 75: e-mailregel is duidelijk');
select t_ok((select count(*) = 4 from mgmt_documents where body like '%administratie@lilou-ede.nl%'), 'update 76: leveranciers en facturen naar administratie@');
select t_ok((select count(*) = 0 from mgmt_documents where body like '%leveranciersmails%'), 'update 76: oude tekst is weg');
\echo '== Update 78: fooienverdeling eigenaar, pers naar administratie'
select t_ok((select count(*) = 0 from mgmt_documents where body ~* 'pers-, samenwerkings|over pers, samenwerking|dagafsluiting en fooienverdeling|kassa-afsluiting, fooienverdeling'), 'update 78: oude tekst over pers en fooien is weg');
select t_ok((select count(*) = 2 from mgmt_documents where body like '%ooienverdeling%eigenaar%'), 'update 78: fooienverdeling doet de eigenaar');
select t_ok((select count(*) = 4 from mgmt_documents where body ~* '(pers|Persmail)[^.|]*administratie@lilou-ede.nl'), 'update 78: pers naar administratie@');

\echo '== Update 77: offertes en facturen'
select t_ok((select count(*) = 8 from quote_presets), 'acht vaste regels staan klaar');
select t_ok((select role = 'planner' from employees where id = 'a0000000-0000-0000-0000-000000000004'), 'Eva is shiftleader');
set role authenticated; select as_user(2);
select t_ok((select count(*) = 0 from quote_presets), 'medewerker ziet geen vaste regels');
select t_fails($q$insert into quotes (klant) values ('x')$q$, 'medewerker kan geen offerte maken');
select t_fails($q$insert into invoices (klant) values ('x')$q$, 'medewerker kan geen factuur maken');
reset role; set role anon;
select t_fails($q$select * from invoices$q$, 'niet ingelogd: geen facturen');
reset role; set role authenticated; select as_user(4);
select t_ok((select count(*) = 8 from quote_presets), 'shiftleader ziet de vaste regels');
select t_fails($q$insert into quote_presets (name, price) values ('x', 1)$q$, 'shiftleader beheert de vaste regels niet');
insert into quotes (id, klant, event_date, lines, nr, status) values ('70000000-0000-0000-0000-000000000001', 'Voorbeeld B.V.', public.today_nl() + 30,
  '[{"q":14,"n":"Menu Lilou 3 gangen","p":58,"b":9},{"q":14,"n":"Glas champagne","p":21,"b":21}]', 'OFF-1999-999', 'akkoord');
insert into quotes (id, klant) values ('70000000-0000-0000-0000-000000000002', 'Tweede');
select t_ok((select nr = 'OFF-' || to_char(public.today_nl(), 'YYYY') || '-001' and status = 'concept' and geldig = datum + 14 and created_by = 'a0000000-0000-0000-0000-000000000004' from quotes where id = '70000000-0000-0000-0000-000000000001'), 'offerte krijgt zelf nummer 001, status concept, geldig 14 dagen, maker');
select t_ok((select nr like 'OFF-%-002' from quotes where id = '70000000-0000-0000-0000-000000000002'), 'tweede offerte krijgt 002');
update quotes set status = 'verstuurd' where id = '70000000-0000-0000-0000-000000000001';
select t_fails($q$update quotes set klant = 'Anders' where id = '70000000-0000-0000-0000-000000000001'$q$, 'verstuurde offerte: inhoud zit vast');
select t_fails($q$update quotes set status = 'gefactureerd' where id = '70000000-0000-0000-0000-000000000001'$q$, 'gefactureerd alleen via de knop');
update quotes set status = 'akkoord' where id = '70000000-0000-0000-0000-000000000001';
select quote_to_invoice('70000000-0000-0000-0000-000000000001');
select t_ok((select q.status = 'gefactureerd' and i.status = 'concept' and i.nr is null and i.quote_id = q.id and i.klant = 'Voorbeeld B.V.' and jsonb_array_length(i.lines) = 2 and i.kenmerk = 'Offerte ' || q.nr
  from quotes q join invoices i on i.id = q.invoice_id where q.id = '70000000-0000-0000-0000-000000000001'), 'factuur van offerte: concept met klant en regels, offerte gefactureerd');
select t_fails($q$select quote_to_invoice('70000000-0000-0000-0000-000000000001')$q$, 'niet twee facturen van één offerte');
select t_fails($q$update quotes set status = 'akkoord' where id = '70000000-0000-0000-0000-000000000001'$q$, 'gefactureerde offerte blijft gefactureerd');
update invoices set lines = '[{"q":14,"n":"Menu (eten)","p":48,"b":9},{"q":14,"n":"Menu (dranken)","p":10,"b":21}]', klant = 'Voorbeeld B.V. nieuw' where quote_id = '70000000-0000-0000-0000-000000000001';
select t_ok((select klant = 'Voorbeeld B.V. nieuw' and lines->1->>'b' = '21' from invoices where quote_id = '70000000-0000-0000-0000-000000000001'), 'conceptfactuur is helemaal aanpasbaar');
select t_ok((select klant = 'Voorbeeld B.V.' and jsonb_array_length(lines) = 2 and lines->0->>'p' = '58' from quotes where id = '70000000-0000-0000-0000-000000000001'), 'de offerte zelf is niet veranderd');
select t_fails($q$update invoices set nr = 5, status = 'definitief' where quote_id = '70000000-0000-0000-0000-000000000001'$q$, 'nummer kies je niet zelf');
insert into invoices (id, klant, nr, status) values ('71000000-0000-0000-0000-000000000001', 'Losse factuur', 9999, 'betaald');
select t_ok((select nr is null and status = 'concept' from invoices where id = '71000000-0000-0000-0000-000000000001'), 'nieuwe factuur is altijd een concept zonder nummer');
select t_fails($q$select finalize_invoice('71000000-0000-0000-0000-000000000001')$q$, 'zonder regels niet definitief');
update invoices set lines = '[{"h":"Tafel 11"},{"q":2,"n":"Plat water","p":6,"b":9}]' where id = '71000000-0000-0000-0000-000000000001';
select t_ok(finalize_invoice('71000000-0000-0000-0000-000000000001') = 1007, 'eerste factuur krijgt nummer 1007');
select t_ok(finalize_invoice((select id from invoices where quote_id = '70000000-0000-0000-0000-000000000001')) = 1008, 'tweede factuur krijgt 1008');
select t_fails($q$select finalize_invoice('71000000-0000-0000-0000-000000000001')$q$, 'niet twee keer definitief');
select t_ok((select status = 'definitief' and vervaldatum = datum + 14 and finalized_by = 'a0000000-0000-0000-0000-000000000004' from invoices where nr = 1007), 'definitief: vervaldatum en wie');
select t_fails($q$update invoices set klant = 'Ander' where nr = 1007$q$, 'definitieve factuur niet te wijzigen');
select t_fails($q$update invoices set status = 'concept' where nr = 1007$q$, 'definitieve factuur niet terug naar concept');
select t_fails($q$update invoices set status = 'betaald' where nr = 1007$q$, 'shiftleader zet niet op betaald');
delete from invoices where nr = 1007;
select t_ok((select count(*) = 1 from invoices where nr = 1007), 'definitieve factuur niet te verwijderen');
select credit_invoice((select id from invoices where nr = 1007));
select t_ok((select status = 'concept' and nr is null and lines->1->>'q' = '-2' and lines->0->>'h' = 'Tafel 11' and kenmerk = 'Creditfactuur bij factuur 1007' from invoices where credit_of = (select id from invoices where nr = 1007)), 'creditfactuur: concept met min-aantallen, verwijst naar 1007');
select t_ok(finalize_invoice((select id from invoices where credit_of is not null)) = 1009, 'creditfactuur krijgt het volgende nummer');
select t_fails($q$select credit_invoice((select id from invoices where nr = 1009))$q$, 'geen credit van een creditfactuur');
insert into invoices (id, klant) values ('71000000-0000-0000-0000-000000000002', 'Weg ermee');
delete from invoices where id = '71000000-0000-0000-0000-000000000002';
select t_ok((select count(*) = 0 from invoices where id = '71000000-0000-0000-0000-000000000002'), 'een concept mag weg');
delete from quotes where id = '70000000-0000-0000-0000-000000000001';
select t_ok((select count(*) = 1 from quotes where id = '70000000-0000-0000-0000-000000000001'), 'gefactureerde offerte niet te verwijderen');
reset role; set role authenticated; select as_user(1);
update invoices set status = 'betaald' where nr = 1007;
select t_ok((select status = 'betaald' and paid_at is not null from invoices where nr = 1007), 'directie zet op betaald');
select t_fails($q$update invoices set klant = 'Ander' where nr = 1007$q$, 'ook de directie wijzigt een definitieve factuur niet');
update invoices set status = 'definitief' where nr = 1007;
select t_ok((select status = 'definitief' and paid_at is null from invoices where nr = 1007), 'betaald kan terug naar open');
insert into quote_presets (name, price, vat) values ('Taart', 45, 9);
select t_ok((select count(*) = 9 from quote_presets), 'directie beheert de vaste regels');
select t_ok((select count(*) = 3 and min(nr) = 1007 and max(nr) = 1009 from invoices where nr is not null), 'nummers 1007 t/m 1009, geen gaten');
reset role;

-- Update 80: datum in dienst (verlof naar rato)
set role authenticated; select as_user(1);
update employees set contract_start = '2026-12-01' where id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select contract_start = '2026-12-01' from employees where id = 'a0000000-0000-0000-0000-000000000003'), 'update 80: directie vult de datum in dienst in');
select as_user(2);
select t_ok((select not (to_jsonb(t) ? 'contract_start') from team() t limit 1), 'update 80: collega''s zien de datum in dienst niet');
reset role;

-- Update 81: maandloon zonder vakantiegeld
set role authenticated; select as_user(1);
insert into employee_private (employee_id, monthly_salary, no_holiday_pay) values ('a0000000-0000-0000-0000-000000000001', 3000, true) on conflict (employee_id) do update set no_holiday_pay = true;
select t_ok((select no_holiday_pay from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000001'), 'update 81: directie zet vakantiegeld uit');
select as_user(2);
select t_ok(t_count($q$select * from employee_private where employee_id <> 'a0000000-0000-0000-0000-000000000002'$q$) = 0, 'update 81: medewerker ziet de loongegevens van anderen niet');
update employees set contract_start = '2020-01-01' where id = 'a0000000-0000-0000-0000-000000000002';
update employee_private set no_holiday_pay = true;
update employee_private set tvt_correction = 40;
select t_ok(t_count($q$select 1 from employees where id <> 'a0000000-0000-0000-0000-000000000002'$q$) = 0, 'update 80: medewerker leest geen rij (en dus geen datum in dienst) van een ander');
reset role;
select t_ok((select contract_start is distinct from '2020-01-01' from employees where id = 'a0000000-0000-0000-0000-000000000002'), 'update 80: medewerker kan de eigen datum in dienst niet wijzigen');
select t_ok((select not coalesce(bool_or(no_holiday_pay), false) from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000002'), 'update 81: medewerker kan vakantiegeld niet zelf uitzetten');
select t_ok((select coalesce(max(tvt_correction), 0) = 0 from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000002'), 'update 82: medewerker kan de eigen tijd voor tijd niet wijzigen');
\echo ''
\echo '== Update 85: kloktijden naar beneden afronden'
reset role;
insert into time_entries (employee_id, clock_in, clock_out, status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-08-10 13:36 Europe/Amsterdam', timestamptz '2027-08-10 22:13 Europe/Amsterdam', 'approved');
set role authenticated; select as_user(1);
-- zonder afronden: 13:36–22:13 = 8 u 37 − 30 min pauze = 8,12
select t_ok((select round(sum(hours), 2) = 8.12 from team_costs('2027-08-10', '2027-08-10') where kind = 'work'), 'update 85: standaard niet afronden');
reset role; update settings set clock_round = 10 where id = 1;
set role authenticated; select as_user(1);
-- per 10 minuten: 13:30–22:10 = 8 u 40 − 30 min pauze = 8,17
select t_ok((select round(sum(hours), 2) = 8.17 from team_costs('2027-08-10', '2027-08-10') where kind = 'work'), 'update 85: 13:36 wordt 13:30 en 22:13 wordt 22:10');
reset role;
insert into shifts (employee_id, date, start_time, end_time, position, published) values ('a0000000-0000-0000-0000-000000000003', '2027-08-11', '17:45', '22:15', 'Bediening', true);
insert into time_entries (employee_id, clock_in, clock_out, status) values
  ('a0000000-0000-0000-0000-000000000003', timestamptz '2027-08-11 17:46 Europe/Amsterdam', timestamptz '2027-08-11 22:17 Europe/Amsterdam', 'approved');
set role authenticated; select as_user(1);
-- dienst 17:45–22:15, geklokt 17:46–22:17: telt 17:45–22:15 = 4,5 uur (afronden gaat niet onder het geplande einde)
select t_ok((select round(sum(hours), 2) = 4.50 from team_costs('2027-08-11', '2027-08-11') where kind = 'work'), 'update 85: dienst op het kwartier wordt niet korter door afronden');
select as_user(3);
select t_ok((select (staff_settings()->>'clock_round')::int = 10), 'update 85: medewerker rekent met dezelfde afronding');
update settings set clock_round = 0 where id = 1;
reset role;
select t_ok((select clock_round = 10 from settings where id = 1), 'update 85: medewerker wijzigt de afronding niet');
select t_fails($q$update settings set clock_round = 7 where id = 1$q$, 'update 85: alleen 0, 5, 10 of 15 minuten');
update settings set clock_round = 0 where id = 1;
delete from time_entries where clock_in = timestamptz '2027-08-10 13:36 Europe/Amsterdam';
delete from time_entries where clock_in = timestamptz '2027-08-11 17:46 Europe/Amsterdam'; delete from shifts where employee_id = 'a0000000-0000-0000-0000-000000000003' and date = '2027-08-11';
\echo == Update 86: vakkracht volgens de cao
reset role;
insert into employee_private (employee_id) values ('a0000000-0000-0000-0000-000000000003') on conflict do nothing;
update employee_private set cao_status = 'vakkracht' where employee_id = 'a0000000-0000-0000-0000-000000000003';
select t_ok((select cao_status = 'vakkracht' from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000003'), 'update 86: vakkracht vastgelegd');
select t_fails($$update employee_private set cao_status = 'iets' where employee_id = 'a0000000-0000-0000-0000-000000000003'$$, 'update 86: onbekende waarde geweigerd');
set role authenticated; select as_user(3);
update employee_private set cao_status = 'niet_vakkracht' where employee_id = 'a0000000-0000-0000-0000-000000000003';
reset role;
select t_ok((select cao_status = 'vakkracht' from employee_private where employee_id = 'a0000000-0000-0000-0000-000000000003'), 'update 86: medewerker kan dit niet zelf wijzigen');
update employee_private set cao_status = null where employee_id = 'a0000000-0000-0000-0000-000000000003';
set role authenticated;
\echo == Update 87: beginnummer facturen instelbaar
reset role;
select t_ok((select invoice_start = 1007 from settings where id = 1), 'update 87: standaard 1007');
select t_fails($$update settings set invoice_start = 0 where id = 1$$, 'update 87: nummer 0 geweigerd');
update settings set invoice_start = 1020 where id = 1;
insert into invoices (id, klant, lines) values ('71000000-0000-0000-0000-000000000087', 'Teller', '[{"n":"Diner","q":1,"p":10,"b":9}]');
insert into invoices (id, klant, lines) values ('71000000-0000-0000-0000-000000000088', 'Teller 2', '[{"n":"Diner","q":1,"p":10,"b":9}]');
set role authenticated; select as_user(1);
select t_ok(finalize_invoice('71000000-0000-0000-0000-000000000087') = 1020, 'update 87: volgende factuur krijgt het ingestelde nummer');
reset role; update settings set invoice_start = 1008 where id = 1; set role authenticated; select as_user(1);
select t_ok(finalize_invoice('71000000-0000-0000-0000-000000000088') = 1021, 'update 87: teller te laag gezet: nooit een bestaand nummer, gewoon doortellen');
select as_user(3);
update settings set invoice_start = 5000 where id = 1;
reset role;
select t_ok((select invoice_start = 1008 from settings where id = 1), 'update 87: medewerker kan de teller niet wijzigen');
update settings set invoice_start = 1007 where id = 1;
set role authenticated;
\echo 'ALLE DATABASETESTS GESLAAGD'
