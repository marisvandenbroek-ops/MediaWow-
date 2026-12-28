-- =====================================================================
--  Rooster-app — database schema voor Supabase
--  Plak dit volledig in Supabase → SQL Editor → New query → Run.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tabellen ----------
create table if not exists public.employees (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid unique references auth.users(id) on delete set null,
  name           text not null,
  email          text not null unique,
  phone          text,
  position       text,
  role           text not null default 'staff' check (role in ('staff', 'manager')),
  contract_hours numeric(5,2),
  color          text default '#9a5b3f',
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists public.shifts (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees(id) on delete cascade,
  date          date not null,
  start_time    time not null,
  end_time      time not null,
  break_minutes int  not null default 0 check (break_minutes >= 0),
  position      text,
  note          text,
  published     boolean not null default false,
  created_at    timestamptz not null default now()
);
create index if not exists shifts_date_idx on public.shifts (date);
create index if not exists shifts_emp_idx  on public.shifts (employee_id, date);

create table if not exists public.requests (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees(id) on delete cascade,
  type          text not null check (type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek')),
  start_date    date not null,
  end_date      date not null,
  note          text,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  manager_note  text,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists requests_emp_idx on public.requests (employee_id);

-- ---------- Hulpfuncties ----------
create or replace function public.my_employee_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.employees where user_id = auth.uid() and active
$$;

-- "Vandaag" in Nederland (de database draait in UTC)
create or replace function public.today_nl() returns date
language sql stable as $$ select (now() at time zone 'Europe/Amsterdam')::date $$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employees where user_id = auth.uid() and role = 'manager' and active)
$$;

-- Mag plannen: directie of shiftleader (rol 'planner'). Een shiftleader ziet geen lonen of personeelsgegevens.
alter table public.employees drop constraint if exists employees_role_check;
alter table public.employees add constraint employees_role_check check (role in ('staff', 'planner', 'manager'));
create or replace function public.is_planner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employees where user_id = auth.uid() and role in ('manager', 'planner') and active)
$$;

-- Koppel een account aan de medewerker met hetzelfde e-mailadres,
-- pas zodra dat e-mailadres bevestigd is (voorkomt misbruik van andermans adres)
create or replace function public.link_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null then
    update public.employees set user_id = new.id
     where lower(email) = lower(new.email) and user_id is null;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.link_new_user();

-- En andersom: medewerker toegevoegd nadat het account al bestond
create or replace function public.link_employee()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  new.email := lower(trim(new.email));
  if tg_op = 'UPDATE' and new.email is distinct from old.email then
    new.user_id := null;
  end if;
  if new.user_id is null then
    select u.id into new.user_id from auth.users u
     where lower(u.email) = new.email and u.email_confirmed_at is not null;
  end if;
  return new;
end $$;

drop trigger if exists employees_link on public.employees;
create trigger employees_link
  before insert or update of email on public.employees
  for each row execute function public.link_employee();

-- ---------- Beveiliging (Row Level Security) ----------
alter table public.employees enable row level security;
alter table public.shifts    enable row level security;
alter table public.requests  enable row level security;

-- Medewerkers: iedereen van het team ziet het team; alleen leidinggevenden wijzigen
drop policy if exists emp_select on public.employees;
create policy emp_select on public.employees for select to authenticated
  using (public.is_manager() or user_id = auth.uid());   -- medewerker: alleen de eigen gegevens

drop policy if exists emp_write on public.employees;
create policy emp_write on public.employees for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

-- Diensten: team ziet alleen gepubliceerde diensten; leidinggevenden zien en beheren alles
drop policy if exists shift_select on public.shifts;
create policy shift_select on public.shifts for select to authenticated
  using (public.is_planner() or (published and public.my_employee_id() is not null));
drop policy if exists shift_write on public.shifts;
create policy shift_write on public.shifts for all to authenticated
  using (public.is_planner()) with check (public.is_planner());

-- Aanvragen: medewerker ziet en maakt eigen aanvragen; leidinggevende beoordeelt
drop policy if exists req_select on public.requests;
create policy req_select on public.requests for select to authenticated
  using (public.is_planner() or employee_id = public.my_employee_id());
drop policy if exists req_insert on public.requests;
create policy req_insert on public.requests for insert to authenticated
  with check (employee_id = public.my_employee_id() and status = 'pending' and manager_note is null);   -- aangescherpt in update 50 (onderaan)
drop policy if exists req_update on public.requests;
create policy req_update on public.requests for update to authenticated
  using (public.is_manager()) with check (public.is_manager());
drop policy if exists req_delete on public.requests;
create policy req_delete on public.requests for delete to authenticated
  using (public.is_manager() or (employee_id = public.my_employee_id() and status = 'pending'));

-- =====================================================================
--  KLOKKEN met locatiecontrole
-- =====================================================================
create table if not exists public.settings (
  id             int primary key default 1 check (id = 1),
  lat            double precision,
  lng            double precision,
  radius_m       int not null default 150 check (radius_m between 25 and 2000),
  allow_override boolean not null default true,
  updated_at     timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict do nothing;

create table if not exists public.time_entries (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.employees(id) on delete cascade,
  clock_in         timestamptz not null,
  clock_out        timestamptz,
  break_minutes    int not null default 0 check (break_minutes >= 0),
  break_started_at timestamptz,
  in_lat double precision,  in_lng double precision,  in_accuracy double precision,  in_distance_m int,
  out_lat double precision, out_lng double precision, out_accuracy double precision, out_distance_m int,
  flags            text[] not null default '{}',
  reason           text,
  status           text not null default 'open' check (status in ('open', 'pending', 'approved', 'rejected')),
  manager_note     text,
  edited           boolean not null default false,
  created_at       timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in)
);
create index if not exists time_entries_in_idx on public.time_entries (clock_in);
create unique index if not exists time_entries_one_open on public.time_entries (employee_id) where clock_out is null;

alter table public.settings     enable row level security;
alter table public.time_entries enable row level security;

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings for select to authenticated
  using (public.my_employee_id() is not null or public.is_manager());
drop policy if exists settings_update on public.settings;
create policy settings_update on public.settings for update to authenticated
  using (public.is_manager()) with check (public.is_manager());

-- Medewerkers zien alleen hun eigen registraties en schrijven NIET rechtstreeks:
-- klokken gaat uitsluitend via de functie clock() hieronder (servertijd + afstandscontrole).
drop policy if exists te_select on public.time_entries;
create policy te_select on public.time_entries for select to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id());
drop policy if exists te_write on public.time_entries;
create policy te_write on public.time_entries for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

create or replace function public.distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- Wifi van de zaak: klokken zonder gps als het verzoek van het internetadres van de zaak komt
alter table public.settings add column if not exists wifi_ips text[] not null default '{}';
alter table public.time_entries add column if not exists in_method text;
alter table public.time_entries add column if not exists out_method text;
-- "Planning is leidend": overuren na het einde van de dienst tellen alleen mee na goedkeuring
alter table public.settings add column if not exists plan_leading boolean not null default true;
alter table public.settings add column if not exists plan_margin_min int not null default 5;
alter table public.time_entries add column if not exists overtime_status text check (overtime_status in ('requested', 'approved', 'rejected'));
alter table public.time_entries add column if not exists overtime_reason text;

create or replace function public.request_ip() returns text
language plpgsql stable as $$
declare h json; ip text;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then return null; end;
  if h is null then return null; end if;
  ip := coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1));
  return nullif(trim(ip), '');
end $$;

create or replace function public.register_wifi() returns text
language plpgsql security definer set search_path = public as $$
declare ip text := public.request_ip();
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan het netwerk instellen.'; end if;
  if ip is null then raise exception 'Kon het internetadres niet bepalen.'; end if;
  update public.settings set wifi_ips = array(select distinct unnest(wifi_ips || ip)), updated_at = now() where id = 1;
  return ip;
end $$;
revoke execute on function public.register_wifi() from public, anon;
grant execute on function public.register_wifi() to authenticated;

drop function if exists public.clock(text, double precision, double precision, double precision, text);
create or replace function public.clock(p_action text, p_lat double precision, p_lng double precision,
                                        p_accuracy double precision, p_reason text default null, p_overtime text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare
  me     uuid := public.my_employee_id();
  st     public.settings;
  d      double precision;
  flag   text;
  method text;
  r      text := nullif(trim(coalesce(p_reason, '')), '');
  e      public.time_entries;
  brk    int;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  perform set_config('rooster.via_clock', '1', true);
  select * into st from public.settings where id = 1;
  if p_action in ('in', 'uit') then
    if coalesce(public.request_ip() = any(st.wifi_ips), false) then
      method := 'wifi';
    else
      if st.lat is null and cardinality(st.wifi_ips) = 0 then raise exception 'De werklocatie is nog niet ingesteld.'; end if;
      if p_lat is null or p_lng is null or st.lat is null then
        flag := 'geen_locatie';
      else
        d := public.distance_m(st.lat, st.lng, p_lat, p_lng);
        if d - least(coalesce(p_accuracy, 0), 100) > st.radius_m then flag := 'buiten_locatie'; else method := 'gps'; end if;
      end if;
      if flag is not null and (not st.allow_override or r is null) then
        raise exception using errcode = 'LC001', message =
          case when flag = 'geen_locatie' and cardinality(st.wifi_ips) > 0
                 then 'Je zit niet op de wifi van de zaak en je locatie is onbekend. Verbind met de wifi of zet locatievoorzieningen aan.'
               when flag = 'geen_locatie' then 'Locatie onbekend. Zet locatievoorzieningen aan om te klokken.'
               else format('Je bent %s meter van de werklocatie. Klokken kan alleen op locatie.', round(d)) end;
      end if;
    end if;
  end if;

  select * into e from public.time_entries where employee_id = me and clock_out is null for update;

  if p_action = 'in' then
    if found then raise exception 'Je bent al ingeklokt.'; end if;
    insert into public.time_entries (employee_id, clock_in, in_lat, in_lng, in_accuracy, in_distance_m, in_method, flags, reason)
    values (me, now(), p_lat, p_lng, p_accuracy, round(d), method,
            case when flag is null then '{}'::text[] else array['in_' || flag] end, r)
    returning * into e;
  elsif p_action in ('pauze_start', 'pauze_eind', 'uit') then
    if not found then raise exception 'Je bent niet ingeklokt.'; end if;
    brk := case when e.break_started_at is null then 0 else round(extract(epoch from now() - e.break_started_at) / 60) end;
    if p_action = 'pauze_start' then
      if e.break_started_at is not null then raise exception 'Pauze loopt al.'; end if;
      update public.time_entries set break_started_at = now() where id = e.id returning * into e;
    elsif p_action = 'pauze_eind' then
      if e.break_started_at is null then raise exception 'Er loopt geen pauze.'; end if;
      update public.time_entries set break_minutes = break_minutes + brk, break_started_at = null where id = e.id returning * into e;
    else
      update public.time_entries set
        break_minutes = break_minutes + brk, break_started_at = null, clock_out = now(),
        out_lat = p_lat, out_lng = p_lng, out_accuracy = p_accuracy, out_distance_m = round(d), out_method = method,
        flags = flags || case when flag is null then '{}'::text[] else array['uit_' || flag] end,
        reason = case when r is null then reason else concat_ws(' / ', reason, r) end,
        overtime_status = case when nullif(trim(coalesce(p_overtime, '')), '') is null then null else 'requested' end,
        overtime_reason = nullif(trim(coalesce(p_overtime, '')), ''),
        status = 'pending'
      where id = e.id returning * into e;
    end if;
  else
    raise exception 'Onbekende actie: %', p_action;
  end if;
  return e;
end $$;

revoke all on function public.clock(text, double precision, double precision, double precision, text, text) from public, anon;
grant execute on function public.clock(text, double precision, double precision, double precision, text, text) to authenticated;

-- =====================================================================
--  OPEN DIENSTEN, RUILEN, BESCHIKBAARHEID en MELDINGEN
-- =====================================================================
alter table public.shifts alter column employee_id drop not null;   -- leeg = open dienst
alter table public.settings add column if not exists swap_needs_approval boolean not null default true;

create table if not exists public.shift_applications (
  id          uuid primary key default gen_random_uuid(),
  shift_id    uuid not null references public.shifts(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at  timestamptz not null default now(),
  unique (shift_id, employee_id)
);

create table if not exists public.swaps (
  id            uuid primary key default gen_random_uuid(),
  shift_id      uuid not null references public.shifts(id) on delete cascade,
  from_employee uuid not null references public.employees(id) on delete cascade,
  to_employee   uuid references public.employees(id) on delete cascade,   -- leeg = aan iedereen aangeboden
  swap_shift_id uuid references public.shifts(id) on delete cascade,      -- ingevuld = ruilen tegen deze dienst
  taken_by      uuid references public.employees(id) on delete cascade,
  note          text,
  manager_note  text,
  status        text not null default 'open' check (status in ('open', 'accepted', 'approved', 'rejected', 'cancelled')),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create index if not exists swaps_shift_idx on public.swaps (shift_id);

create table if not exists public.availability (
  employee_id uuid not null references public.employees(id) on delete cascade,
  date        date not null,
  kind        text not null check (kind in ('hele_dag', 'ochtend', 'middag', 'avond', 'tijden', 'niet')),
  note        text,
  updated_at  timestamptz not null default now(),
  primary key (employee_id, date)
);

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  title       text not null,
  body        text,
  view        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_emp_idx on public.notifications (employee_id, created_at desc);

create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  employee_id uuid not null references public.employees(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);

alter table public.shift_applications enable row level security;
alter table public.swaps              enable row level security;
alter table public.availability       enable row level security;
alter table public.notifications      enable row level security;
alter table public.push_subscriptions enable row level security;

-- Aanmeldingen en ruilen: lezen volgens wie het aangaat; schrijven door medewerkers alleen via de functies hieronder
drop policy if exists app_select on public.shift_applications;
create policy app_select on public.shift_applications for select to authenticated
  using (public.is_planner() or employee_id = public.my_employee_id());
drop policy if exists app_write on public.shift_applications;
create policy app_write on public.shift_applications for all to authenticated
  using (public.is_planner()) with check (public.is_planner());

drop policy if exists swap_select on public.swaps;
create policy swap_select on public.swaps for select to authenticated
  using (public.is_manager() or from_employee = public.my_employee_id() or to_employee = public.my_employee_id()
         or taken_by = public.my_employee_id() or (to_employee is null and status = 'open' and public.my_employee_id() is not null));
drop policy if exists swap_write on public.swaps;
create policy swap_write on public.swaps for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

drop policy if exists av_select on public.availability;
create policy av_select on public.availability for select to authenticated
  using (public.is_planner() or employee_id = public.my_employee_id());
drop policy if exists av_write on public.availability;
create policy av_write on public.availability for all to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id())
  with check (public.is_manager() or employee_id = public.my_employee_id());

drop policy if exists notif_select on public.notifications;
create policy notif_select on public.notifications for select to authenticated
  using (employee_id = public.my_employee_id());
drop policy if exists notif_update on public.notifications;
create policy notif_update on public.notifications for update to authenticated
  using (employee_id = public.my_employee_id()) with check (employee_id = public.my_employee_id());
revoke insert, update, delete on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;     -- alleen 'gelezen' mag je zelf zetten

drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (employee_id = public.my_employee_id()) with check (employee_id = public.my_employee_id());

-- ---------- Hulpfuncties voor meldingen ----------
create or replace function public.first_name(p_emp uuid) returns text
language sql stable security definer set search_path = public as $$
  select split_part(name, ' ', 1) from public.employees where id = p_emp
$$;

create or replace function public.shift_label(d date, a time, b time) returns text
language sql immutable as $$
  select (array['zo','ma','di','wo','do','vr','za'])[extract(dow from d)::int + 1] || ' ' || extract(day from d)::int || ' '
      || (array['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'])[extract(month from d)::int]
      || ' ' || to_char(a, 'HH24:MI') || '–' || to_char(b, 'HH24:MI')
$$;

create or replace function public.notify(p_emp uuid, p_title text, p_body text, p_view text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (employee_id, title, body, view)
  select p_emp, p_title, p_body, p_view where p_emp is not null
$$;

create or replace function public.notify_managers(p_title text, p_body text, p_view text, p_except uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (employee_id, title, body, view)
  select id, p_title, p_body, p_view from public.employees
   where role = 'manager' and active and id is distinct from p_except
$$;

create or replace function public.notify_team(p_title text, p_body text, p_view text, p_except uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (employee_id, title, body, view)
  select id, p_title, p_body, p_view from public.employees
   where active and id is distinct from p_except
$$;

revoke execute on function public.notify(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_managers(text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.notify_team(text, text, text, uuid) from public, anon, authenticated;

-- ---------- Automatische meldingen ----------
create or replace function public.trg_shift_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('rooster.skip_notify', true), '') = '1' then return null; end if;
  if tg_op = 'DELETE' then
    if old.published and old.employee_id is not null and old.date >= public.today_nl() then
      perform public.notify(old.employee_id, 'Dienst vervallen', public.shift_label(old.date, old.start_time, old.end_time), 'mijn');
    end if;
    return old;
  end if;
  if old.published and new.published and new.date >= public.today_nl()
     and (old.date, old.start_time, old.end_time, old.employee_id) is distinct from (new.date, new.start_time, new.end_time, new.employee_id) then
    if new.employee_id is not null then
      perform public.notify(new.employee_id,
        case when old.employee_id is distinct from new.employee_id then 'Dienst toegevoegd' else 'Dienst gewijzigd' end,
        public.shift_label(new.date, new.start_time, new.end_time), 'mijn');
    end if;
    if old.employee_id is not null and old.employee_id is distinct from new.employee_id then
      perform public.notify(old.employee_id, 'Dienst vervallen', public.shift_label(old.date, old.start_time, old.end_time), 'mijn');
    end if;
    if old.employee_id is not null and new.employee_id is null then
      perform public.notify_team('Open dienst beschikbaar', public.shift_label(new.date, new.start_time, new.end_time) || '. Meld je aan!', 'diensten', old.employee_id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists shifts_notify on public.shifts;
create trigger shifts_notify after update or delete on public.shifts
  for each row execute function public.trg_shift_notify();

create or replace function public.trg_shift_swaps() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or old.employee_id is distinct from new.employee_id then
    update public.swaps set status = 'cancelled', decided_at = now()
     where status in ('open', 'accepted') and (shift_id = old.id or swap_shift_id = old.id);
  end if;
  return null;
end $$;
drop trigger if exists shifts_swaps on public.shifts;
create trigger shifts_swaps after update of employee_id or delete on public.shifts
  for each row execute function public.trg_shift_swaps();

create or replace function public.trg_request_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare lbl text := case new.type when 'vakantie' then 'Vakantie' when 'vrij' then 'Vrije dag' when 'onbeschikbaar' then 'Niet beschikbaar' else 'Ziekmelding' end;
        per text := to_char(new.start_date, 'DD-MM') || case when new.end_date <> new.start_date then ' t/m ' || to_char(new.end_date, 'DD-MM') else '' end;
begin
  if tg_op = 'INSERT' then
    if new.type = 'ziek' then
      -- ziekmelding: directie én shiftleaders direct op de hoogte, met een duidelijke titel
      insert into public.notifications (employee_id, title, body, view)
      select id, '🤒 Ziekmelding', public.first_name(new.employee_id) || ' heeft zich ziek gemeld: ' || per,
             case when role = 'manager' then 'aanvragen:verlof' else 'planning' end
        from public.employees where role in ('manager', 'planner') and active and id <> new.employee_id;
    else
      perform public.notify_managers('Nieuwe aanvraag', public.first_name(new.employee_id) || ': ' || lbl || ' ' || per, 'aanvragen:verlof');
    end if;
  elsif new.status is distinct from old.status and new.status in ('approved', 'rejected') then
    perform public.notify(new.employee_id, 'Aanvraag ' || case when new.status = 'approved' then 'goedgekeurd' else 'afgewezen' end,
      lbl || ' ' || per || coalesce(' — ' || nullif(new.manager_note, ''), ''), 'aanvragen');
  elsif new.status is distinct from old.status and new.status = 'pending' then
    perform public.notify(new.employee_id, 'Aanvraag weer in behandeling', lbl || ' ' || per || ' wordt opnieuw beoordeeld.', 'aanvragen');
  end if;
  return new;
end $$;
drop trigger if exists requests_notify on public.requests;
create trigger requests_notify after insert or update on public.requests
  for each row execute function public.trg_request_notify();

-- ---------- Week publiceren (met één melding per medewerker) ----------
create or replace function public.publish_week(p_from date, p_to date) returns int
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; r record; n_open int;
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan publiceren.'; end if;
  perform set_config('rooster.skip_notify', '1', true);
  with upd as (update public.shifts set published = true
                where date between p_from and p_to and not published returning id)
  select array_agg(id) into ids from upd;
  if ids is null then return 0; end if;
  for r in select employee_id, count(*) n from public.shifts where id = any(ids) and employee_id is not null group by employee_id loop
    perform public.notify(r.employee_id, 'Je rooster voor week ' || extract(week from p_from)::int || ' staat klaar',
      'Je hebt ' || r.n || ' nieuwe dienst' || case when r.n > 1 then 'en' else '' end || '. Tik om je rooster te bekijken.', 'mijn');
  end loop;
  select count(*) into n_open from public.shifts where id = any(ids) and employee_id is null;
  if n_open > 0 then
    perform public.notify_team('Open dienst' || case when n_open > 1 then 'en' else '' end || ' beschikbaar',
      n_open || ' open dienst' || case when n_open > 1 then 'en' else '' end || ' in week ' || extract(week from p_from)::int || '. Meld je aan!', 'diensten');
  end if;
  return array_length(ids, 1);
end $$;

-- ---------- Open diensten ----------
create or replace function public.open_apply(p_shift uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); s public.shifts;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  select * into s from public.shifts where id = p_shift;
  if not found or s.employee_id is not null or not s.published or s.date < public.today_nl() then
    raise exception 'Deze dienst is niet (meer) open.';
  end if;
  insert into public.shift_applications (shift_id, employee_id) values (p_shift, me)
  on conflict (shift_id, employee_id) do update set status = 'pending', created_at = now();
  perform public.notify_managers('Aanmelding open dienst',
    public.first_name(me) || ' wil ' || public.shift_label(s.date, s.start_time, s.end_time) || ' werken', 'aanvragen:open');
end $$;

create or replace function public.open_withdraw(p_shift uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.shift_applications where shift_id = p_shift and employee_id = public.my_employee_id() and status = 'pending'
$$;

create or replace function public.open_assign(p_shift uuid, p_emp uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.shifts; r record;
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan toewijzen.'; end if;
  if not exists (select 1 from public.employees where id = p_emp and active) then raise exception 'Deze medewerker is niet (meer) actief.'; end if;
  perform set_config('rooster.skip_notify', '1', true);
  update public.shifts set employee_id = p_emp where id = p_shift and employee_id is null returning * into s;
  if not found then raise exception 'Deze dienst is al toegewezen.'; end if;
  update public.shift_applications set status = case when employee_id = p_emp then 'accepted' else 'rejected' end where shift_id = p_shift;
  perform public.notify(p_emp, 'Open dienst is van jou', public.shift_label(s.date, s.start_time, s.end_time), 'mijn');
  for r in select employee_id from public.shift_applications where shift_id = p_shift and employee_id <> p_emp loop
    perform public.notify(r.employee_id, 'Open dienst vergeven', public.shift_label(s.date, s.start_time, s.end_time) || ' is aan een collega gegeven.', 'diensten');
  end loop;
end $$;

-- ---------- Veel diensten tegelijk verwijderen of open zetten (één samenvattende melding) ----------
create or replace function public.shifts_bulk(p_ids uuid[], p_action text) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int; n_open int := 0; v_except uuid;
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan diensten aanpassen.'; end if;
  if p_action not in ('delete', 'open') then raise exception 'Onbekende actie.'; end if;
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

-- ---------- Ziekmelden: wie bellen, en weer beter melden ----------
alter table public.settings add column if not exists sick_contact text;
alter table public.settings add column if not exists sick_phone   text;
create or replace function public.sick_recover(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); r public.requests;
begin
  select * into r from public.requests where id = p_id and employee_id = me and type = 'ziek';
  if not found then raise exception 'Ziekmelding niet gevonden.'; end if;
  if r.end_date > public.today_nl() then
    update public.requests set end_date = greatest(r.start_date, public.today_nl()) where id = p_id;
  end if;
  insert into public.notifications (employee_id, title, body, view)
  select id, '💪 Weer beter', public.first_name(me) || ' is weer beter en kan weer werken.', case when role = 'manager' then 'aanvragen:verlof' else 'planning' end
    from public.employees where role in ('manager', 'planner') and active and id <> me;
end $$;

-- ---------- Ruilen en overdragen ----------
create or replace function public.swap_execute(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w public.swaps;
begin
  select * into w from public.swaps where id = p_id;
  if not exists (select 1 from public.employees where id = w.taken_by and active) then raise exception 'De collega is niet meer actief; de ruil kan niet doorgaan.'; end if;
  perform set_config('rooster.skip_notify', '1', true);
  update public.shifts set employee_id = w.taken_by where id = w.shift_id and employee_id = w.from_employee;
  if not found then raise exception 'De dienst is intussen gewijzigd; de ruil kan niet doorgaan.'; end if;
  if w.swap_shift_id is not null then
    update public.shifts set employee_id = w.from_employee where id = w.swap_shift_id and employee_id = w.taken_by;
    if not found then raise exception 'De dienst van de collega is intussen gewijzigd; de ruil kan niet doorgaan.'; end if;
  end if;
  update public.swaps set status = 'approved', decided_at = now() where id = p_id;
  -- andere openstaande verzoeken voor dezelfde diensten vervallen
  update public.swaps set status = 'cancelled' where id <> p_id and status in ('open', 'accepted')
     and (shift_id in (w.shift_id, w.swap_shift_id) or swap_shift_id in (w.shift_id, w.swap_shift_id));
end $$;
revoke execute on function public.swap_execute(uuid) from public, anon, authenticated;

create or replace function public.swap_offer(p_shift uuid, p_to uuid, p_swap_shift uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); s public.shifts; s2 public.shifts; new_id uuid; lbl text;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  select * into s from public.shifts where id = p_shift;
  if not found or s.employee_id is distinct from me or not s.published or s.date < public.today_nl() then
    raise exception 'Je kunt alleen je eigen, komende diensten aanbieden.';
  end if;
  if p_to = me then raise exception 'Kies een collega.'; end if;
  if p_to is not null and not exists (select 1 from public.employees where id = p_to and active) then raise exception 'Onbekende collega.'; end if;
  if p_swap_shift is not null then
    select * into s2 from public.shifts where id = p_swap_shift;
    if p_to is null or not found or s2.employee_id is distinct from p_to or not s2.published or s2.date < public.today_nl() then
      raise exception 'Je kunt alleen ruilen tegen een komende dienst van de gekozen collega.';
    end if;
  end if;
  if exists (select 1 from public.swaps where shift_id = p_shift and status in ('open', 'accepted')) then
    raise exception 'Voor deze dienst loopt al een verzoek.';
  end if;
  insert into public.swaps (shift_id, from_employee, to_employee, swap_shift_id, note)
  values (p_shift, me, p_to, p_swap_shift, nullif(trim(coalesce(p_note, '')), '')) returning id into new_id;
  lbl := public.shift_label(s.date, s.start_time, s.end_time);
  if p_to is null then
    perform public.notify_team('Dienst aangeboden', public.first_name(me) || ' biedt ' || lbl || ' aan. Wil jij hem overnemen?', 'diensten', me);
  elsif p_swap_shift is not null then
    perform public.notify(p_to, 'Ruilverzoek', public.first_name(me) || ' wil ' || lbl || ' ruilen tegen jouw '
      || public.shift_label(s2.date, s2.start_time, s2.end_time), 'diensten');
  else
    perform public.notify(p_to, 'Dienst aangeboden', public.first_name(me) || ' vraagt of jij ' || lbl || ' wilt overnemen', 'diensten');
  end if;
  return new_id;
end $$;

create or replace function public.swap_respond(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); w public.swaps; s public.shifts; need boolean;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  select * into w from public.swaps where id = p_id for update;
  if not found or w.status <> 'open' then raise exception 'Dit verzoek is niet meer open.'; end if;
  if w.from_employee = me or (w.to_employee is not null and w.to_employee <> me) then raise exception 'Dit verzoek is niet voor jou.'; end if;
  select * into s from public.shifts where id = w.shift_id;
  if not p_accept then
    if w.to_employee is null then return; end if;   -- aanbod aan iedereen: niets doen
    update public.swaps set status = 'rejected', decided_at = now() where id = p_id;
    perform public.notify(w.from_employee, 'Verzoek geweigerd', public.first_name(me) || ' kan ' || public.shift_label(s.date, s.start_time, s.end_time) || ' niet overnemen', 'diensten');
    return;
  end if;
  update public.swaps set status = 'accepted', taken_by = me where id = p_id;
  select swap_needs_approval into need from public.settings where id = 1;
  if coalesce(need, true) then
    perform public.notify(w.from_employee, 'Collega gevonden', public.first_name(me) || ' neemt ' || public.shift_label(s.date, s.start_time, s.end_time) || ' over. Wacht op goedkeuring directie.', 'diensten');
    perform public.notify_managers('Ruil ter goedkeuring', public.first_name(w.from_employee) || ' → ' || public.first_name(me) || ': '
      || public.shift_label(s.date, s.start_time, s.end_time), 'aanvragen:ruilen');
  else
    perform public.swap_execute(p_id);
    perform public.notify(w.from_employee, 'Ruil geregeld', public.first_name(me) || ' neemt ' || public.shift_label(s.date, s.start_time, s.end_time) || ' over.', 'mijn');
    perform public.notify_managers('Dienst geruild', public.first_name(w.from_employee) || ' → ' || public.first_name(me) || ': ' || public.shift_label(s.date, s.start_time, s.end_time), 'planning');
  end if;
end $$;

create or replace function public.swap_decide(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare w public.swaps; s public.shifts; lbl text;
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan ruilen goedkeuren.'; end if;
  select * into w from public.swaps where id = p_id for update;
  if not found or w.status <> 'accepted' then raise exception 'Dit verzoek wacht niet op goedkeuring.'; end if;
  select * into s from public.shifts where id = w.shift_id;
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

create or replace function public.swap_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); w public.swaps;
begin
  select * into w from public.swaps where id = p_id for update;
  if not found or w.from_employee is distinct from me or w.status not in ('open', 'accepted') then
    raise exception 'Dit verzoek kun je niet (meer) intrekken.';
  end if;
  update public.swaps set status = 'cancelled' where id = p_id;
  perform public.notify(coalesce(w.taken_by, w.to_employee), 'Verzoek ingetrokken', public.first_name(me) || ' heeft het verzoek ingetrokken.', 'diensten');
end $$;

revoke execute on function public.publish_week(date, date) from public, anon;
revoke execute on function public.open_apply(uuid) from public, anon;
revoke execute on function public.open_withdraw(uuid) from public, anon;
revoke execute on function public.open_assign(uuid, uuid) from public, anon;
revoke execute on function public.swap_offer(uuid, uuid, uuid, text) from public, anon;
revoke execute on function public.swap_respond(uuid, boolean) from public, anon;
revoke execute on function public.swap_decide(uuid, boolean, text) from public, anon;
revoke execute on function public.swap_cancel(uuid) from public, anon;
grant execute on function public.publish_week(date, date), public.open_apply(uuid), public.open_withdraw(uuid),
  public.open_assign(uuid, uuid), public.swap_offer(uuid, uuid, uuid, text), public.swap_respond(uuid, boolean),
  public.swap_decide(uuid, boolean, text), public.swap_cancel(uuid) to authenticated;
revoke execute on function public.shifts_bulk(uuid[], text) from public, anon;
revoke execute on function public.sick_recover(uuid) from public, anon;
grant execute on function public.sick_recover(uuid) to authenticated;
grant execute on function public.shifts_bulk(uuid[], text) to authenticated;

-- =====================================================================
--  LOONGEGEVENS, VERLOFSALDO, LOGBOEK en AUTOMATISCHE TAKEN
-- =====================================================================
-- Vertrouwelijke gegevens per medewerker: alleen directie (en de medewerker zelf) kan ze zien
create table if not exists public.employee_private (
  employee_id      uuid primary key references public.employees(id) on delete cascade,
  hourly_wage      numeric(8, 2),
  birth_date       date,
  leave_hours_year numeric(6, 2),               -- leeg = 4 × contracturen per week (wettelijk minimum)
  leave_opening    numeric(6, 2) not null default 0,   -- saldo aan het begin van leave_year
  leave_year       int not null default extract(year from now())::int,
  updated_at       timestamptz not null default now()
);
alter table public.employee_private enable row level security;
drop policy if exists priv_select on public.employee_private;
create policy priv_select on public.employee_private for select to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id());
drop policy if exists priv_write on public.employee_private;
create policy priv_write on public.employee_private for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

alter table public.requests add column if not exists leave_hours numeric(6, 2);   -- verlofuren, ingevuld bij goedkeuren

alter table public.settings add column if not exists pct_avond        numeric(5, 2) not null default 0;
alter table public.settings add column if not exists pct_nacht        numeric(5, 2) not null default 0;
alter table public.settings add column if not exists pct_zondag       numeric(5, 2) not null default 0;
alter table public.settings add column if not exists pct_feestdag     numeric(5, 2) not null default 0;
alter table public.settings add column if not exists pct_vakantiegeld numeric(5, 2) not null default 8;
alter table public.settings add column if not exists pct_werkgever    numeric(5, 2) not null default 25;
-- Instellingen die de directie zelf aanpast (pagina Instellingen); leeg = standaard uit config.js
alter table public.settings add column if not exists positions       text[];
alter table public.settings add column if not exists shift_templates jsonb;
alter table public.settings add column if not exists toeslag_windows jsonb;
alter table public.settings add column if not exists mail_on_publish boolean not null default true;
alter table public.settings add column if not exists staffing        jsonb;   -- vaste bezetting: {"0": {"Bediening": 2}} (0 = maandag)
alter table public.settings add column if not exists guest_ratios    jsonb;   -- {"Bediening": 20} = 1 medewerker per 20 gasten
alter table public.settings add column if not exists special_days    jsonb;   -- [{"date": "2026-12-24", "label": "Kerstavond", "kind": "gesloten" | "feestdag"}]

-- Uit dienst: openstaande aanmeldingen en ruilverzoeken vervallen
create or replace function public.trg_employee_inactive() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.active and not new.active then
    update public.shift_applications set status = 'rejected' where employee_id = new.id and status = 'pending';
    update public.swaps set status = 'cancelled', decided_at = now()
     where status in ('open', 'accepted') and (from_employee = new.id or to_employee = new.id or taken_by = new.id);
  end if;
  return null;
end $$;
drop trigger if exists employees_inactive on public.employees;
create trigger employees_inactive after update of active on public.employees
  for each row execute function public.trg_employee_inactive();

-- Kloktijden zijn loonadministratie: een medewerker met kloktijden kan niet verwijderd worden (zet op inactief)
alter table public.time_entries drop constraint if exists time_entries_employee_id_fkey;
alter table public.time_entries add constraint time_entries_employee_id_fkey
  foreign key (employee_id) references public.employees(id) on delete restrict;

-- Contracttypes
alter table public.employees add column if not exists contract_type text not null default 'vast';
alter table public.employees drop constraint if exists employees_contract_type_check;
alter table public.employees add constraint employees_contract_type_check check (contract_type in ('vast', 'minmax', 'nuluren', 'oproep', 'stage'));
alter table public.employees add column if not exists contract_min_hours numeric(5, 2);
alter table public.employees add column if not exists contract_end date;

-- Collega's zien alleen naam, functie en kleur; een shiftleader ziet ook het contract (voor waarschuwingen)
drop function if exists public.team();
create function public.team()
returns table (id uuid, name text, "position" text, role text, color text, active boolean,
               contract_type text, contract_hours numeric, contract_min_hours numeric, contract_end date)
language sql stable security definer set search_path = public as $$
  select e.id, e.name, e.position, e.role, e.color, e.active,
         case when public.is_planner() then e.contract_type end,
         case when public.is_planner() then e.contract_hours end,
         case when public.is_planner() then e.contract_min_hours end,
         case when public.is_planner() then e.contract_end end
    from public.employees e
   where public.my_employee_id() is not null or public.is_manager()
   order by e.name
$$;
revoke execute on function public.team() from public, anon;
grant execute on function public.team() to authenticated;

-- Agenda-abonnement: elke medewerker een eigen geheime link (alleen zelf en directie zien hem)
alter table public.employees add column if not exists calendar_token uuid not null default gen_random_uuid();
create unique index if not exists employees_calendar_token_idx on public.employees (calendar_token);
create or replace function public.reset_calendar_token() returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid := gen_random_uuid();
begin
  update public.employees set calendar_token = t where id = public.my_employee_id();
  if not found then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  return t;
end $$;
revoke execute on function public.reset_calendar_token() from public, anon;
grant execute on function public.reset_calendar_token() to authenticated;

-- Omzet per dag (verwacht en werkelijk) en doelen voor de personeelskosten. Alleen de directie.
create table if not exists public.revenue (
  date       date primary key,
  forecast   numeric(10, 2) check (forecast >= 0),
  actual     numeric(10, 2) check (actual >= 0),
  updated_at timestamptz not null default now()
);
alter table public.revenue enable row level security;
drop policy if exists revenue_mgr on public.revenue;
create policy revenue_mgr on public.revenue for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
alter table public.settings add column if not exists goal_labor_pct    numeric(5, 2);   -- personeelskosten als % van de omzet
alter table public.settings add column if not exists goal_productivity numeric(8, 2);   -- omzet per gewerkt uur
alter table public.settings add column if not exists goal_cost_hour    numeric(6, 2);   -- gemiddelde personeelskosten per uur

-- Verwachte gasten per dag (optioneel, voor de bezettingsberekening). Alleen directie en shiftleaders.
create table if not exists public.day_info (
  date       date primary key,
  guests     int check (guests >= 0),
  note       text,
  updated_at timestamptz not null default now()
);
alter table public.day_info enable row level security;
drop policy if exists day_info_all on public.day_info;
create policy day_info_all on public.day_info for all to authenticated
  using (public.is_planner()) with check (public.is_planner());

-- ---------- Logboek van wijzigingen ----------
create table if not exists public.audit_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      uuid references public.employees(id) on delete set null,
  actor_name text,
  tbl        text not null,
  row_id     uuid,
  action     text not null,
  old        jsonb,
  new        jsonb
);
create index if not exists audit_row_idx on public.audit_log (tbl, row_id, at desc);
alter table public.audit_log enable row level security;
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated using (public.is_manager());
revoke insert, update, delete on public.audit_log from authenticated, anon;

create or replace function public.trg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); o jsonb; n jsonb; rid uuid;
begin
  if coalesce(current_setting('rooster.via_clock', true), '') = '1' then return null; end if;
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  rid := coalesce((n->>'id')::uuid, (o->>'id')::uuid, (n->>'employee_id')::uuid, (o->>'employee_id')::uuid);
  -- Diensten: alleen wijzigingen aan gepubliceerde diensten vastleggen
  if tg_table_name = 'shifts' and (tg_op = 'INSERT' or coalesce((o->>'published')::boolean, false) = false) then return null; end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k.key, o->k.key), '{}'), coalesce(jsonb_object_agg(k.key, n->k.key), '{}')
      into o, n from jsonb_object_keys(n) as k(key) where o->k.key is distinct from n->k.key and k.key not in ('updated_at');
    if o = '{}'::jsonb then return null; end if;
  end if;
  insert into public.audit_log (actor, actor_name, tbl, row_id, action, old, new)
  values (me, (select name from public.employees where id = me), tg_table_name, rid, lower(tg_op), o, n);
  return null;
end $$;

drop trigger if exists audit_time_entries on public.time_entries;
create trigger audit_time_entries after insert or update or delete on public.time_entries for each row execute function public.trg_audit();
drop trigger if exists audit_employees on public.employees;
create trigger audit_employees after insert or update or delete on public.employees for each row execute function public.trg_audit();
drop trigger if exists audit_requests on public.requests;
create trigger audit_requests after update or delete on public.requests for each row execute function public.trg_audit();
drop trigger if exists audit_shifts on public.shifts;
create trigger audit_shifts after update or delete on public.shifts for each row execute function public.trg_audit();
drop trigger if exists audit_private on public.employee_private;
create trigger audit_private after insert or update or delete on public.employee_private for each row execute function public.trg_audit();

-- ---------- Automatische taken ----------
create table if not exists public.reminder_log (
  kind text not null,
  ref  uuid not null,
  at   timestamptz not null default now(),
  primary key (kind, ref)
);
alter table public.reminder_log enable row level security;   -- geen policies: alleen via run_jobs()

create or replace function public.shift_start_ts(x public.shifts) returns timestamptz
language sql stable as $$ select (x.date + x.start_time) at time zone 'Europe/Amsterdam' $$;
create or replace function public.shift_end_ts(x public.shifts) returns timestamptz
language sql stable as $$
  select ((x.date + x.end_time) + case when x.end_time <= x.start_time then interval '1 day' else interval '0' end) at time zone 'Europe/Amsterdam'
$$;
create or replace function public.entry_shift(e public.time_entries) returns public.shifts
language sql stable security definer set search_path = public as $$
  select x.* from public.shifts x
   where x.employee_id = e.employee_id and x.published
     and x.date = (e.clock_in at time zone 'Europe/Amsterdam')::date
   order by abs(extract(epoch from (public.shift_start_ts(x) - e.clock_in))) limit 1
$$;

-- Wordt elke 15 minuten uitgevoerd (pg_cron) en daarnaast door de app zelf; doet niets dubbel.
create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  -- 1. Vergeten uit te klokken: herinnering na 15 min, automatisch uitklokken op de geplande eindtijd na 60 min
  for e in select * from public.time_entries where clock_out is null loop
    x := public.entry_shift(e);
    if x.id is not null then
      pe := public.shift_end_ts(x);
      hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
      if now() > pe + interval '60 minutes' then
        update public.time_entries set
          clock_out = greatest(pe, clock_in + interval '1 minute'),
          break_minutes = break_minutes + case when break_started_at is null then 0
                            else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
          break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
        where id = e.id;
        perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
          'Je was vergeten uit te klokken en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt? Laat het de directie weten.', 'mijn');
        n := n + 1;
      elsif now() > pe + interval '15 minutes' then
        insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
        if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '.', 'mijn'); end if;
      end if;
    elsif now() > e.clock_in + interval '16 hours' then
      update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
             flags = flags || array['auto_uit'], status = 'pending' where id = e.id;
      perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
      perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
      n := n + 1;
    end if;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes' loop
    insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
    if found then
      perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
        public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
    end if;
  end loop;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
   where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
  delete from public.notifications where created_at < now() - interval '180 days';
  delete from public.reminder_log where at < now() - interval '30 days';
  -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
  if to_regclass('public.checklist_ticks') is not null then
    delete from public.checklist_ticks where at < now() - interval '2 years';
    delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
    delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
  end if;
  return n;
end $$;
revoke execute on function public.run_jobs() from public, anon;
grant execute on function public.run_jobs() to authenticated;

-- Elke 15 minuten automatisch (Supabase: Database → Extensions → pg_cron aanzetten)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'rooster-jobs';
  perform cron.schedule('rooster-jobs', '*/15 * * * *', 'select public.run_jobs()');
exception when others then
  raise notice 'pg_cron niet beschikbaar (%). Zet pg_cron aan en voer dit blok opnieuw uit; de app voert de taken ook zelf uit.', sqlerrm;
end $$;

-- Wanneer een medewerker voor het laatst per e-mail is uitgenodigd (gezet door de Edge Function invite-employee)
alter table public.employees add column if not exists invited_at timestamptz;

-- Interne sleutels (zoals de sleutels voor pushmeldingen). Alleen de server-functies kunnen erbij.
create table if not exists public.app_secrets (key text primary key, value text not null, created_at timestamptz not null default now());
alter table public.app_secrets enable row level security;

-- =====================================================================
--  PRIKBORD: mededelingen van de directie (nieuwe menukaart, huisregels e.d.)
-- =====================================================================
create table if not exists public.announcements (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (length(title) between 1 and 120),
  body            text,
  pinned          boolean not null default false,
  attachment_path text,             -- bestand in opslag-map 'mededelingen'
  attachment_name text,
  attachment_type text,
  created_by      uuid references public.employees(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  employee_id     uuid not null references public.employees(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, employee_id)
);
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
drop policy if exists ann_select on public.announcements;
create policy ann_select on public.announcements for select to authenticated
  using (public.my_employee_id() is not null or public.is_manager());
drop policy if exists ann_write on public.announcements;
create policy ann_write on public.announcements for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
drop policy if exists annr_select on public.announcement_reads;
create policy annr_select on public.announcement_reads for select to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id());
drop policy if exists annr_insert on public.announcement_reads;
create policy annr_insert on public.announcement_reads for insert to authenticated
  with check (employee_id = public.my_employee_id());

-- Nieuwe mededeling: iedereen krijgt een melding (en pushmelding)
create or replace function public.trg_announcement_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_team('📣 ' || new.title, coalesce(left(new.body, 140), 'Nieuwe mededeling op het prikbord'), 'mededelingen', new.created_by);
  return null;
end $$;
drop trigger if exists announcements_notify on public.announcements;
create trigger announcements_notify after insert on public.announcements
  for each row execute function public.trg_announcement_notify();

-- Bijgewerkte mededeling opnieuw melden: iedereen moet hem opnieuw lezen
create or replace function public.renotify_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.announcements;
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan dit.'; end if;
  select * into a from public.announcements where id = p_id;
  if not found then raise exception 'Mededeling niet gevonden.'; end if;
  delete from public.announcement_reads where announcement_id = p_id;
  perform public.notify_team('📣 ' || a.title, coalesce(left(a.body, 140), 'Bijgewerkte mededeling op het prikbord'), 'mededelingen', public.my_employee_id());
end $$;
revoke execute on function public.renotify_announcement(uuid) from public, anon;
grant execute on function public.renotify_announcement(uuid) to authenticated;

-- Bijlagen (foto of pdf, bv. de menukaart) in een besloten opslag-map; alleen ingelogd team kan ze openen
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('mededelingen', 'mededelingen', false) on conflict (id) do nothing;
    execute 'drop policy if exists mededelingen_lezen on storage.objects';
    execute $p$create policy mededelingen_lezen on storage.objects for select to authenticated
      using (bucket_id = 'mededelingen' and (public.my_employee_id() is not null or public.is_manager()))$p$;
    execute 'drop policy if exists mededelingen_plaatsen on storage.objects';
    execute $p$create policy mededelingen_plaatsen on storage.objects for insert to authenticated
      with check (bucket_id = 'mededelingen' and public.is_manager())$p$;
    execute 'drop policy if exists mededelingen_verwijderen on storage.objects';
    execute $p$create policy mededelingen_verwijderen on storage.objects for delete to authenticated
      using (bucket_id = 'mededelingen' and public.is_manager())$p$;
  end if;
exception when others then
  raise notice 'Opslag voor bijlagen niet ingesteld (%). Mededelingen werken wel; alleen bijlagen niet.', sqlerrm;
end $$;

-- =====================================================================
--  LIJSTEN: opening/sluiting per afdeling, temperaturen, schoonmaak, registraties en meldingen
--  Elk vinkje bewaart wie het deed en hoe laat (verantwoordelijkheid en HACCP-bewijs).
-- =====================================================================
create table if not exists public.checklists (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 80),
  department  text not null default '',          -- functie (Bediening, Bar, Keuken, Afwas) of '' = iedereen
  moment      text not null default 'dag' check (moment in ('opening', 'sluiting', 'dag', 'week', 'maand')),
  kind        text not null default 'check' check (kind in ('check', 'temp')),
  items       jsonb not null default '[]'::jsonb,   -- [{id, label, max?, min?}]
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
create table if not exists public.checklist_ticks (
  id           uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  period       text not null,                      -- dag: 2026-11-14 · week: maandag · maand: 2026-11
  item_id      text not null,
  employee_id  uuid not null references public.employees(id) on delete restrict,
  at           timestamptz not null default now(),
  value        numeric(6, 1),                      -- temperatuur
  flagged      boolean not null default false,     -- buiten de norm
  note         text check (note is null or length(note) <= 300),
  unique (checklist_id, period, item_id)
);
create index if not exists checklist_ticks_period_idx on public.checklist_ticks (period);
create index if not exists checklist_ticks_emp_idx on public.checklist_ticks (employee_id, at);
create table if not exists public.log_entries (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('ontvangst', 'kern', 'melding')),
  employee_id  uuid not null references public.employees(id) on delete restrict,
  at           timestamptz not null default now(),
  data         jsonb not null default '{}'::jsonb,
  flagged      boolean not null default false,
  resolved_at  timestamptz,
  resolved_by  uuid references public.employees(id) on delete set null,
  resolution   text check (resolution is null or length(resolution) <= 300)
);
create index if not exists log_entries_at_idx on public.log_entries (kind, at desc);

alter table public.checklists enable row level security;
alter table public.checklist_ticks enable row level security;
alter table public.log_entries enable row level security;

drop policy if exists cl_select on public.checklists;
create policy cl_select on public.checklists for select to authenticated using (public.my_employee_id() is not null or public.is_manager());
drop policy if exists cl_write on public.checklists;
create policy cl_write on public.checklists for all to authenticated using (public.is_manager()) with check (public.is_manager());

-- vinkjes: iedereen in het team ziet wat er af is; je vinkt alleen voor jezelf; terugdraaien: jijzelf (zelfde dag) of leiding
drop policy if exists tick_select on public.checklist_ticks;
create policy tick_select on public.checklist_ticks for select to authenticated using (public.my_employee_id() is not null);
drop policy if exists tick_insert on public.checklist_ticks;
create policy tick_insert on public.checklist_ticks for insert to authenticated with check (employee_id = public.my_employee_id());
drop policy if exists tick_update on public.checklist_ticks;
create policy tick_update on public.checklist_ticks for update to authenticated
  using (employee_id = public.my_employee_id() and at > now() - interval '18 hours') with check (employee_id = public.my_employee_id());
drop policy if exists tick_delete on public.checklist_ticks;
create policy tick_delete on public.checklist_ticks for delete to authenticated
  using ((employee_id = public.my_employee_id() and at > now() - interval '18 hours') or public.is_planner());

-- registraties: eigen invoer + leiding ziet alles; afhandelen alleen leiding
drop policy if exists log_select on public.log_entries;
create policy log_select on public.log_entries for select to authenticated using (employee_id = public.my_employee_id() or public.is_planner());
drop policy if exists log_insert on public.log_entries;
create policy log_insert on public.log_entries for insert to authenticated
  with check (employee_id = public.my_employee_id() and resolved_at is null and resolved_by is null);
drop policy if exists log_update on public.log_entries;
create policy log_update on public.log_entries for update to authenticated using (public.is_planner()) with check (public.is_planner());

-- tijd en persoon altijd door de server: niemand kan achteraf iets op een ander tijdstip of namens een ander invullen
create or replace function public.trg_tick_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare it jsonb; cl public.checklists; mx numeric; mn numeric;
begin
  new.at := now();
  new.employee_id := coalesce(public.my_employee_id(), new.employee_id);
  select * into cl from public.checklists where id = new.checklist_id;
  select e into it from jsonb_array_elements(cl.items) e where e->>'id' = new.item_id limit 1;
  if it is null then raise exception 'Onbekend onderdeel van de lijst.'; end if;
  new.flagged := false;
  if cl.kind = 'temp' then
    if new.value is null then raise exception 'Vul een temperatuur in.'; end if;
    mx := nullif(it->>'max', '')::numeric; mn := nullif(it->>'min', '')::numeric;
    if (mx is not null and new.value > mx) or (mn is not null and new.value < mn) then
      new.flagged := true;
      insert into public.notifications (employee_id, title, body, view)
      select id, '🌡️ Temperatuur te hoog', (it->>'label') || ': ' || new.value || ' °C (norm ' || coalesce('max ' || (it->>'max'), 'min ' || (it->>'min')) || ' °C), gemeten door ' || public.first_name(new.employee_id) || '.', 'lijsten'
        from public.employees where role in ('manager', 'planner') and active;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists checklist_ticks_guard on public.checklist_ticks;
create trigger checklist_ticks_guard before insert or update on public.checklist_ticks
  for each row execute function public.trg_tick_guard();

create or replace function public.trg_log_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare t numeric; who text; title text; body text;
begin
  if tg_op = 'UPDATE' then
    -- alleen afhandelen; de invoer zelf blijft zoals hij was
    new.kind := old.kind; new.employee_id := old.employee_id; new.at := old.at; new.data := old.data; new.flagged := old.flagged;
    if new.resolved_at is not null and old.resolved_at is null then new.resolved_by := public.my_employee_id(); new.resolved_at := now(); end if;
    return new;
  end if;
  new.at := now();
  new.employee_id := coalesce(public.my_employee_id(), new.employee_id);
  who := public.first_name(new.employee_id);
  t := nullif(new.data->>'temp', '')::numeric;
  if new.kind = 'ontvangst' then
    new.flagged := (new.data->>'ok') = 'false' or (t is not null and t > coalesce(nullif(new.data->>'max', '')::numeric, 7));
    if new.flagged then title := '📦 Levering afgekeurd of te warm'; body := coalesce(new.data->>'leverancier', '') || ': ' || coalesce(new.data->>'reden', t || ' °C') || ' (' || who || ')'; end if;
  elsif new.kind = 'kern' then
    new.flagged := t is not null and t < 75;
    if new.flagged then title := '🌡️ Kerntemperatuur te laag'; body := coalesce(new.data->>'product', '') || ': ' || t || ' °C (minimaal 75 °C), gemeten door ' || who; end if;
  else
    new.flagged := true;
    title := case new.data->>'soort' when 'incident' then '⚠️ Incident gemeld' when 'klacht' then '💬 Klacht gemeld' else '🔧 Gebrek gemeld' end;
    body := left(coalesce(new.data->>'tekst', ''), 120) || ' (' || who || ')';
  end if;
  if title is not null then
    insert into public.notifications (employee_id, title, body, view)
    select id, title, body, 'lijsten' from public.employees where role in ('manager', 'planner') and active and id <> new.employee_id;
  end if;
  return new;
end $$;
drop trigger if exists log_entries_guard on public.log_entries;
create trigger log_entries_guard before insert or update on public.log_entries
  for each row execute function public.trg_log_guard();
revoke execute on function public.trg_tick_guard() from public, anon, authenticated;
revoke execute on function public.trg_log_guard() from public, anon, authenticated;

-- Startlijsten (uit de Operations Library); alleen als er nog geen lijsten zijn. Aan te passen in Instellingen.
do $$
declare mk text;
begin
  if exists (select 1 from public.checklists) then return; end if;
  insert into public.checklists (name, department, moment, kind, sort, items)
  select v.name, v.dep, v.mom, v.kind, v.sort,
         (select jsonb_agg(case when v.kind = 'temp' then jsonb_build_object('id', 'i' || o, 'label', split_part(x, '|', 1), 'max', nullif(trim(split_part(x, '|', 2)), ''))
                                else jsonb_build_object('id', 'i' || o, 'label', x) end order by o)
            from unnest(v.items) with ordinality as u(x, o))
  from (values
    ('Opening bediening', 'Bediening', 'opening', 'check', 10, array[
      'Alarm uit, rondje gelopen, geen bijzonderheden', 'Lichten en muziek aan (juiste volume)', 'Zaal op temperatuur, ventilatie aan',
      'Entree, ramen en terras toonbaar', 'Vloer schoon, niets onder de tafels', 'Tafels ingedekt; bestek en glazen tegen het licht gecontroleerd',
      'Tafels recht en wiebelen niet', 'Tafelindeling klopt met de reserveringen', 'Kaarsen, bloemen en decoratie verzorgd',
      'Menukaarten en wijnkaart schoon en actueel', 'Servicestations aangevuld (bestek, servetten, borden)', 'Water, karaffen en ijs klaar',
      'Allergeenprikkers, bonnen en pennen aanwezig', 'Reserveringslijst doorgenomen, bijzonderheden gemarkeerd', 'Kassa aan, bonrol vol, pinautomaten getest',
      'Kasgeld geteld', 'Telefoon opneembaar, voicemail afgeluisterd', 'Toiletten schoon en aangevuld']),
    ('Sluiting bediening', 'Bediening', 'sluiting', 'check', 20, array[
      'Laatste gasten weg; toiletten en terras gecontroleerd', 'Tafels afgeruimd, afgenomen en ingedekt', 'Vloer geveegd en gedweild',
      'Kaarsen uit, bloemen water gegeven', 'Menukaarten afgenomen en opgeborgen', 'Servicestations leeg, schoon en aangevuld',
      'Karaffen en koelers schoon, omgekeerd drogen', 'Vuile was in de waszak', 'Alle tafels afgesloten, geen open bonnen',
      'Dagafsluiting (Z-rapport) gedraaid', 'Kas geteld, verschil doorgegeven', 'Pinautomaten aan de lader', 'Toiletten eindschoonmaak en aangevuld',
      'Terrasmeubilair opgeborgen', 'Ramen en deuren op slot, nooduitgangen dicht', 'Muziek en lichten uit', 'Gevonden voorwerpen opgeborgen']),
    ('Opening keuken', 'Keuken', 'opening', 'check', 30, array[
      'Afzuiging aan vóór het aansteken van gas', 'Apparatuur opgestart en werkt (oven, fornuis, plancha, friteuse, vaatwasser)',
      'Nooduitgang en blusdeken vrij', 'Houdbaarheid koelingen gecontroleerd, verlopen weg (waste)', 'Prikthermometer schoon en werkt',
      'Handenwasplaats: zeep, papier, desinfectie', 'Werkbanken, planken en messen schoon en gedesinfecteerd',
      'Iedereen in schone keukenkleding, lang haar vast, geen sieraden', 'Gezondheidscheck: niemand met diarree, braken, koorts of open wond',
      'Reserveringen en allergieën doorgenomen', 'Mise-en-place-lijsten per partie klaar', 'Leveringen van vandaag bekend']),
    ('Sluiting keuken', 'Keuken', 'sluiting', 'check', 40, array[
      'Mise-en-place afgedekt, gelabeld en in de koeling', 'Terugkoelen gestart en geregistreerd', 'Niets buiten de koeling', 'Waste van vandaag geregistreerd',
      'Werkbanken, koelwerkbanken en planken schoon en gedesinfecteerd', 'Fornuis, plancha en salamander ontvet', 'Oven/combisteamer reinigingsprogramma gedraaid',
      'Friteuse: olie gecontroleerd/gefilterd, afgedekt', 'Vloer geveegd, gedweild, putjes leeg', 'Afval en glas weg, bakken schoon',
      'Vaatwasser leeg, filters schoon, deur open', 'Gas dicht, apparatuur uit (behalve koeling)', 'Koelingen en vriezers goed dicht',
      'Afzuiging uit', 'Achterdeur op slot', 'Bestellingen verstuurd', 'Overdracht naar de volgende dienst doorgegeven']),
    ('Opening bar', 'Bar', 'opening', 'check', 50, array[
      'Koelingen aangevuld (FIFO)', 'Open flessen gecontroleerd op datum en geproefd', 'Garnituren vers gesneden, afgedekt, gelabeld',
      'IJsbak vol, schone schep in de bak', 'Glaswerk gepoetst en op de vaste plek', 'Eerste bier getapt en geproefd, lekbak schoon',
      'Koffiemachine warm, eerste espresso geproefd', 'Melk, thee, suiker aangevuld', 'Kassa en pin aan de bar werken', 'Werkblad schoon en leeg']),
    ('Sluiting bar', 'Bar', 'sluiting', 'check', 60, array[
      'Open flessen afgesloten en gelabeld met openingsdatum', 'Garnituren weg of afgedekt en gelabeld', 'Koelingen aangevuld voor morgen',
      'Koffiemachine gereinigd (backflush, stoompijpje, bakjes)', 'Glazenspoelmachine leeg en schoon', 'Tapkranen afgenomen, lekbak schoon, kranen dicht',
      'IJsbak leeg en schoon', 'Werkblad, spoelbak en vloer achter de bar schoon', 'Breuk en derving geregistreerd', 'Bestellijst bar bijgewerkt']),
    ('Temperaturen opening', '', 'opening', 'temp', 70, array[
      'K1 Koelcel | 7', 'K2 Koelwerkbank keuken | 7', 'K3 Koeling bar | 7', 'V1 Vriezer | -18']),
    ('Temperaturen sluiting', '', 'sluiting', 'temp', 80, array[
      'K1 Koelcel | 7', 'K2 Koelwerkbank keuken | 7', 'K3 Koeling bar | 7', 'V1 Vriezer | -18']),
    ('Weekschoonmaak', '', 'week', 'check', 90, array[
      'Koelcellen en koelwerkbanken leeg en grondig schoon', 'Oven/combisteamer grondig', 'Filters afzuigkap in de vaatwasser', 'Wanden en tegels keuken',
      'Afvalbakken uitgespoten', 'Droge opslag: schappen en vloer', 'Barkoelingen uitgenomen en schoon', 'IJsmachine gereinigd',
      'Flessen en spiritrekken stofvrij', 'Ramen en deuren volledig', 'Lampen, lijsten en vensterbanken stofvrij']),
    ('Maandschoonmaak', '', 'maand', 'check', 100, array[
      'Vriezers ontdooid en schoon', 'Afzuigkap afgenomen', 'Vaatwasser ontkalkt', 'IJsmachine gedesinfecteerd'])
  ) as v(name, dep, mom, kind, sort, items);
end $$;

-- =====================================================================
--  TOEGANG PER TABEL
--  Werkt ook als "Automatically expose new tables" in Supabase UIT staat.
--  Welke rijen iemand ziet of wijzigt, bepalen daarna de beveiligingsregels (RLS) hierboven.
-- =====================================================================
revoke all on all tables in schema public from anon;                       -- niet ingelogd: nergens bij
revoke truncate, references, trigger on all tables in schema public from authenticated;   -- tabel leegmaken omzeilt RLS
grant select, insert, update, delete on
  public.employees, public.shifts, public.requests, public.settings, public.time_entries,
  public.shift_applications, public.swaps, public.availability, public.push_subscriptions,
  public.employee_private, public.day_info, public.revenue, public.announcements,
  public.checklists, public.checklist_ticks, public.log_entries
  to authenticated;
grant select, insert on public.announcement_reads to authenticated;
grant select on public.notifications, public.audit_log to authenticated;
revoke insert, update, delete on public.notifications, public.audit_log from authenticated;
grant update (read_at) on public.notifications to authenticated;          -- alleen 'gelezen' zelf zetten
revoke all on public.reminder_log from authenticated;
revoke all on public.app_secrets from authenticated;                        -- sleutels: alleen server                      -- alleen voor interne taken
grant usage, select on all sequences in schema public to authenticated;
-- Server-functies (Edge Functions zoals invite-employee) gebruiken de rol service_role; die komt nooit in de app
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------- Lijsten: controleerbaar maken (controleronde) ----------
-- Werkdag: tot 05:00 hoort nog bij de dag ervoor (sluiten na middernacht telt voor die avond)
create or replace function public.business_day() returns date
language sql stable set search_path = public as $$ select ((now() at time zone 'Europe/Amsterdam') - interval '5 hours')::date $$;

-- Vinkjes worden nooit echt verwijderd: 'ongedaan' laat een spoor achter (wie, wanneer)
alter table public.checklist_ticks add column if not exists removed_at timestamptz;
alter table public.checklist_ticks add column if not exists removed_by uuid references public.employees(id) on delete set null;
alter table public.checklist_ticks drop constraint if exists checklist_ticks_checklist_id_period_item_id_key;
create unique index if not exists checklist_ticks_live_uq on public.checklist_ticks (checklist_id, period, item_id) where removed_at is null;
drop policy if exists tick_update on public.checklist_ticks;
drop policy if exists tick_delete on public.checklist_ticks;
revoke update, delete on public.checklist_ticks from authenticated;

-- Lijsten worden niet verwijderd maar op 'niet actief' gezet (de geschiedenis blijft)
drop policy if exists cl_write on public.checklists;
drop policy if exists cl_insert on public.checklists;
create policy cl_insert on public.checklists for insert to authenticated with check (public.is_manager());
drop policy if exists cl_update on public.checklists;
create policy cl_update on public.checklists for update to authenticated using (public.is_manager()) with check (public.is_manager());
revoke delete on public.checklists from authenticated;
drop trigger if exists audit_checklists on public.checklists;
create trigger audit_checklists after insert or update on public.checklists for each row execute function public.trg_audit();

create or replace function public.list_period(p_moment text, p_day date) returns text
language sql immutable set search_path = public as $$
  select case p_moment when 'week' then (p_day - (extract(isodow from p_day)::int - 1))::text
                       when 'maand' then to_char(p_day, 'YYYY-MM') else p_day::text end
$$;

create or replace function public.trg_tick_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare it jsonb; cl public.checklists; mx numeric; mn numeric;
begin
  new.at := now();
  new.employee_id := coalesce(public.my_employee_id(), new.employee_id);
  new.removed_at := null; new.removed_by := null;
  select * into cl from public.checklists where id = new.checklist_id;
  if not found or not cl.active then raise exception 'Deze lijst is niet actief.'; end if;
  -- de periode bepaalt de server: niemand kan een vinkje op een eerdere dag zetten
  new.period := public.list_period(cl.moment, public.business_day());
  select e into it from jsonb_array_elements(cl.items) e where e->>'id' = new.item_id and coalesce(e->>'removed', '') = '' limit 1;
  if it is null then raise exception 'Onbekend onderdeel van de lijst.'; end if;
  new.flagged := false;
  if cl.kind = 'temp' then
    if new.value is null then raise exception 'Vul een temperatuur in.'; end if;
    mx := case when it->>'max' ~ '^-?[0-9]+([.][0-9]+)?$' then (it->>'max')::numeric end;
    mn := case when it->>'min' ~ '^-?[0-9]+([.][0-9]+)?$' then (it->>'min')::numeric end;
    if (mx is not null and new.value > mx) or (mn is not null and new.value < mn) then
      new.flagged := true;
      insert into public.notifications (employee_id, title, body, view)
      select id, case when mx is not null and new.value > mx then '🌡️ Temperatuur te hoog' else '🌡️ Temperatuur te laag' end,
             (it->>'label') || ': ' || new.value || ' °C (norm ' || coalesce('max ' || (it->>'max'), 'min ' || (it->>'min')) || ' °C), gemeten door '
             || public.first_name(new.employee_id) || coalesce('. Actie: ' || nullif(new.note, ''), '.'), 'lijsten'
        from public.employees where role in ('manager', 'planner') and active and id <> new.employee_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists checklist_ticks_guard on public.checklist_ticks;
create trigger checklist_ticks_guard before insert on public.checklist_ticks
  for each row execute function public.trg_tick_guard();

-- Ongedaan maken: zelf alleen in de huidige periode en niet bij een afwijkende meting; de leiding altijd. Altijd met spoor.
create or replace function public.untick(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); t public.checklist_ticks; cl public.checklists;
begin
  select * into t from public.checklist_ticks where id = p_id and removed_at is null;
  if not found then raise exception 'Dit vinkje bestaat niet (meer).'; end if;
  select * into cl from public.checklists where id = t.checklist_id;
  if not public.is_planner() and (t.employee_id is distinct from me or t.flagged or t.period <> public.list_period(cl.moment, public.business_day())) then
    raise exception 'Dit vinkje kan alleen de leiding nog weghalen.';
  end if;
  update public.checklist_ticks set removed_at = now(), removed_by = me where id = p_id;
end $$;
revoke execute on function public.untick(uuid) from public, anon;
grant execute on function public.untick(uuid) to authenticated;

create or replace function public.trg_log_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare t numeric; tr numeric; mx numeric; who text; title text; body text;
begin
  if tg_op = 'UPDATE' then
    -- alleen afhandelen, en maar één keer; de invoer zelf blijft zoals hij was
    new.kind := old.kind; new.employee_id := old.employee_id; new.at := old.at; new.data := old.data; new.flagged := old.flagged;
    if old.resolved_at is not null then new.resolved_at := old.resolved_at; new.resolved_by := old.resolved_by; new.resolution := old.resolution;
    elsif new.resolved_at is not null then new.resolved_by := public.my_employee_id(); new.resolved_at := now(); end if;
    return new;
  end if;
  new.at := now();
  new.employee_id := coalesce(public.my_employee_id(), new.employee_id);
  new.resolved_at := null; new.resolved_by := null; new.resolution := null;
  who := public.first_name(new.employee_id);
  t := case when new.data->>'temp' ~ '^-?[0-9]+([.][0-9]+)?$' then (new.data->>'temp')::numeric end;
  tr := case when new.data->>'terug' ~ '^-?[0-9]+([.][0-9]+)?$' then (new.data->>'terug')::numeric end;
  if new.kind = 'ontvangst' then
    -- de norm volgt uit de soort product; wat de invuller als norm meestuurt telt niet
    mx := case new.data->>'cat' when 'vis' then 2 when 'vlees' then 4 when 'diepvries' then -15 when 'droog' then null else 7 end;
    new.flagged := coalesce((new.data->>'ok') = 'false', false) or coalesce(t > mx, false);
    if new.flagged then title := '📦 Levering afgekeurd of te warm';
      body := coalesce(new.data->>'leverancier', '') || ': ' || coalesce(nullif(new.data->>'reden', ''), t || ' °C (max ' || mx || ')') || coalesce('. Actie: ' || nullif(new.data->>'actie', ''), '') || ' (' || who || ')'; end if;
  elsif new.kind = 'kern' then
    new.flagged := (t is not null and t < 75) or (tr is not null and tr > 7);
    if new.flagged then title := '🌡️ Kerntemperatuur of terugkoelen buiten de norm';
      body := coalesce(new.data->>'product', '') || ': ' || coalesce(t || ' °C', '') || coalesce(', na 5 uur ' || tr || ' °C', '') || coalesce('. Actie: ' || nullif(new.data->>'actie', ''), '') || ' (' || who || ')'; end if;
  else
    new.flagged := true;
    title := case new.data->>'soort' when 'incident' then '⚠️ Incident gemeld' when 'klacht' then '💬 Klacht gemeld' when 'ongedierte' then '🐭 Ongedierte gemeld' else '🔧 Gebrek gemeld' end;
    body := left(coalesce(new.data->>'tekst', ''), 120) || ' (' || who || ')';
  end if;
  if title is not null then
    insert into public.notifications (employee_id, title, body, view)
    select id, title, body, 'lijsten' from public.employees where role in ('manager', 'planner') and active and id <> new.employee_id;
  end if;
  return new;
end $$;
revoke execute on function public.trg_tick_guard() from public, anon, authenticated;
revoke execute on function public.trg_log_guard() from public, anon, authenticated;

-- =====================================================================
--  AFSPRAKEN: GELEZEN EN AKKOORD
--  Iedere medewerker tekent eenmalig per versie van de afspraken.
--  De directie verhoogt de versie bij een wijziging; dan moet iedereen opnieuw tekenen.
-- =====================================================================
alter table public.settings add column if not exists rules_version int not null default 1;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'settings_rules_version_chk') then
    alter table public.settings add constraint settings_rules_version_chk check (rules_version >= 1);
  end if;
end $$;

create table if not exists public.rules_acks (
  employee_id uuid not null references public.employees(id) on delete cascade,
  version     int  not null,
  at          timestamptz not null default now(),
  primary key (employee_id, version)
);
alter table public.rules_acks enable row level security;
drop policy if exists racks_select on public.rules_acks;
create policy racks_select on public.rules_acks for select to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id());
-- niemand schrijft rechtstreeks: tekenen gaat alleen via ack_rules() (eigen naam, huidige versie, servertijd)
revoke all on public.rules_acks from public, anon, authenticated;
grant select on public.rules_acks to authenticated;

create or replace function public.ack_rules() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); v int;
begin
  if me is null then raise exception 'Geen medewerker gevonden.'; end if;
  select rules_version into v from public.settings where id = 1;
  insert into public.rules_acks (employee_id, version) values (me, coalesce(v, 1)) on conflict do nothing;
end $$;
revoke execute on function public.ack_rules() from public, anon;
grant execute on function public.ack_rules() to authenticated;

-- nieuwe versie: iedereen behalve de directie krijgt een melding
create or replace function public.trg_rules_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.rules_version > old.rules_version then
    insert into public.notifications (employee_id, title, body, view)
    select id, '📘 Afspraken bijgewerkt', 'Lees de nieuwe afspraken en tik op Gelezen en akkoord.', 'mijn'
      from public.employees where active and role <> 'manager';
  end if;
  return new;
end $$;
revoke execute on function public.trg_rules_notify() from public, anon, authenticated;
drop trigger if exists rules_notify on public.settings;
create trigger rules_notify after update of rules_version on public.settings
  for each row execute function public.trg_rules_notify();

-- =====================================================================
--  CONTROLERONDE 15 NOVEMBER
-- =====================================================================
-- 1. Een klokregistratie hoort alleen bij een dienst als je tijdens (of vlak voor) die dienst inklokte.
--    Voorheen kon een avondregistratie aan de middagdienst van dezelfde dag worden gekoppeld
--    en dan direct automatisch worden uitgeklokt.
create or replace function public.entry_shift(e public.time_entries) returns public.shifts
language sql stable security definer set search_path = public as $$
  select x.* from public.shifts x
   where x.employee_id = e.employee_id and x.published
     and x.date between (e.clock_in at time zone 'Europe/Amsterdam')::date - 1 and (e.clock_in at time zone 'Europe/Amsterdam')::date
     and e.clock_in between public.shift_start_ts(x) - interval '3 hours' and public.shift_end_ts(x)
   order by abs(extract(epoch from (public.shift_start_ts(x) - e.clock_in))) limit 1
$$;
revoke execute on function public.entry_shift(public.time_entries) from public, anon, authenticated;

-- 2. Automatische taken: nooit twee keer tegelijk, en één fout stopt de rest niet meer
create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  if not pg_try_advisory_xact_lock(4711) then return 0; end if;   -- draait al (cron of een ander toestel)

  -- 1. Vergeten uit te klokken: herinnering na 15 min, automatisch uitklokken op de geplande eindtijd na 60 min
  for e in select * from public.time_entries where clock_out is null loop
    begin
      x := public.entry_shift(e);
      if x.id is not null then
        pe := public.shift_end_ts(x);
        hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
        if now() > pe + interval '60 minutes' then
          update public.time_entries set
            clock_out = greatest(pe, clock_in + interval '1 minute'),
            break_minutes = break_minutes + case when break_started_at is null then 0
                              else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
            break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
          where id = e.id and clock_out is null;
          if found then
            perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
              'Je was vergeten uit te klokken en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt? Laat het de directie weten.', 'mijn');
            n := n + 1;
          end if;
        elsif now() > pe + interval '15 minutes' then
          insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
          if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '.', 'mijn'); end if;
        end if;
      elsif now() > e.clock_in + interval '16 hours' then
        update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
               flags = flags || array['auto_uit'], status = 'pending' where id = e.id and clock_out is null;
        if found then
          perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
          n := n + 1;
        end if;
      end if;
    exception when others then
      raise warning 'run_jobs uitklokken %: %', e.id, sqlerrm;
    end;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur (niet bij verlof of ziek)
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and r.status <> 'rejected'
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date) loop
    begin
      insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
      if found then
        perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
          public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
      end if;
    exception when others then
      raise warning 'run_jobs herinnering %: %', x.id, sqlerrm;
    end;
  end loop;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  begin
    update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
     where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
    delete from public.notifications where created_at < now() - interval '180 days';
    delete from public.reminder_log where at < now() - interval '30 days';
    -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
    if to_regclass('public.checklist_ticks') is not null then
      delete from public.checklist_ticks where at < now() - interval '2 years';
      delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
      delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
    end if;
  exception when others then
    raise warning 'run_jobs opruimen: %', sqlerrm;
  end;
  return n;
end $$;
revoke execute on function public.run_jobs() from public, anon;
grant execute on function public.run_jobs() to authenticated;

-- 3. Medewerkers mogen bij een nieuwe aanvraag zelf geen verlofuren of beslissing meesturen
drop policy if exists req_insert on public.requests;
create policy req_insert on public.requests for insert to authenticated
  with check (employee_id = public.my_employee_id() and status = 'pending' and manager_note is null and leave_hours is null);

-- 4. Afspraken opnieuw laten tekenen: altijd +1 via de server, nooit terug naar een lagere versie
create or replace function public.bump_rules() returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan dit.'; end if;
  update public.settings set rules_version = rules_version + 1, updated_at = now() where id = 1 returning rules_version into v;
  return v;
end $$;
revoke execute on function public.bump_rules() from public, anon;
grant execute on function public.bump_rules() to authenticated;

create or replace function public.trg_rules_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.rules_version < old.rules_version then raise exception 'De versie van de afspraken kan niet omlaag.'; end if;
  if new.rules_version > old.rules_version then
    insert into public.notifications (employee_id, title, body, view)
    select id, '📘 Afspraken bijgewerkt', 'Lees de nieuwe afspraken en tik op Gelezen en akkoord.', 'mijn'
      from public.employees where active and role <> 'manager';
  end if;
  return new;
end $$;
revoke execute on function public.trg_rules_notify() from public, anon, authenticated;

-- 5. Snellere zoekopdrachten die de app vaak doet
create index if not exists time_entries_emp_in_idx on public.time_entries (employee_id, clock_in);
create index if not exists time_entries_open_idx on public.time_entries (employee_id) where clock_out is null;
create index if not exists notifications_unread_idx on public.notifications (employee_id) where read_at is null;
create index if not exists swaps_from_idx on public.swaps (from_employee);
create index if not exists swaps_to_idx on public.swaps (to_employee);
create index if not exists shift_applications_emp_idx on public.shift_applications (employee_id);
create index if not exists availability_date_idx on public.availability (date);
create index if not exists requests_emp_idx on public.requests (employee_id, end_date);
create index if not exists log_entries_open_idx on public.log_entries (at) where flagged and resolved_at is null;

-- 6. Hulpfunctie van Supabase zelf niet via internet aanroepbaar
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- =====================================================================
--  UPDATE 28: instellingen afschermen, ingeklokt-overzicht voor shiftleaders
-- =====================================================================
-- 1. Medewerkers lezen de instellingen alleen via staff_settings(): zonder wifi-adressen, doelen en loonpercentages
drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings for select to authenticated
  using (public.is_planner());

create or replace function public.staff_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.my_employee_id() is null then null else
    to_jsonb(s) - 'wifi_ips' - 'goal_labor_pct' - 'goal_productivity' - 'goal_cost_hour'
               - 'pct_avond' - 'pct_nacht' - 'pct_zondag' - 'pct_feestdag' - 'pct_vakantiegeld' - 'pct_werkgever'
               - 'staffing' - 'guest_ratios' - 'mail_on_publish'
    || jsonb_build_object('has_wifi', coalesce(array_length(s.wifi_ips, 1), 0) > 0) end
  from public.settings s where s.id = 1
$$;
revoke execute on function public.staff_settings() from public, anon;
grant execute on function public.staff_settings() to authenticated;

-- 2. Shiftleaders zien wie er vandaag is ingeklokt (alleen voornaam en tijden, geen locatie of uren)
create or replace function public.clocked_today() returns table (employee_id uuid, clock_in timestamptz, clock_out timestamptz, on_break boolean)
language sql stable security definer set search_path = public as $$
  select t.employee_id, t.clock_in, t.clock_out, t.break_started_at is not null
    from public.time_entries t
   where public.is_planner()
     and (t.clock_out is null or t.clock_in > now() - interval '18 hours')
     and t.clock_in > now() - interval '20 hours'
   order by t.clock_in
$$;
revoke execute on function public.clocked_today() from public, anon;
grant execute on function public.clocked_today() to authenticated;

-- 3. Lijsten voor de afwas (alleen toevoegen als ze er nog niet zijn)
insert into public.checklists (name, department, moment, kind, sort, items)
select v.name, 'Afwas', v.mom, 'check', v.sort, v.items::jsonb
  from (values
    ('Opening afwas', 'opening', 55, '[{"id":"i1","label":"Vaatwasser aangezet en laten opwarmen vóór de eerste lading"},{"id":"i2","label":"Temperatuur op het display gecontroleerd (wassen ± 60 °C, naspoelen ± 82 °C)"},{"id":"i3","label":"Zeep en naglansmiddel voldoende"},{"id":"i4","label":"Rekken, korven en schone doeken klaar"},{"id":"i5","label":"Spoelbak en voorspoeldouche schoon"},{"id":"i6","label":"Afvalbakken leeg met nieuwe zak"},{"id":"i7","label":"Handenwasplaats: zeep, papier"}]'),
    ('Sluiting afwas', 'sluiting', 56, '[{"id":"i1","label":"Alle vaat schoon en op de vaste plek"},{"id":"i2","label":"Vaatwasser leeg, filters en zeven schoon, deur open"},{"id":"i3","label":"Machine van buiten afgenomen"},{"id":"i4","label":"Spoelbakken en werkbank schoon en gedesinfecteerd"},{"id":"i5","label":"Afval, glas en karton weg, bakken schoon"},{"id":"i6","label":"Vloer geveegd en gedweild, putjes leeg"},{"id":"i7","label":"Vuile doeken en schorten in de was"}]')
  ) as v(name, mom, sort, items)
 where not exists (select 1 from public.checklists c where c.name = v.name);

-- =====================================================================
--  UPDATE 30: ziek tot je beter bent (zonder vaste einddatum), ingeklokt-overzicht alleen vandaag
-- =====================================================================
alter table public.requests add column if not exists open_end boolean not null default false;

create or replace function public.sick_recover(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); r public.requests;
begin
  select * into r from public.requests where id = p_id and employee_id = me and type = 'ziek';
  if not found then raise exception 'Ziekmelding niet gevonden.'; end if;
  update public.requests set end_date = greatest(r.start_date, public.today_nl()), open_end = false
   where id = p_id and (r.open_end or r.end_date > public.today_nl());
  insert into public.notifications (employee_id, title, body, view)
  select id, '💪 Weer beter', public.first_name(me) || ' is weer beter en kan weer werken.', case when role = 'manager' then 'aanvragen:verlof' else 'planning' end
    from public.employees where role in ('manager', 'planner') and active and id <> me;
end $$;
revoke execute on function public.sick_recover(uuid) from public, anon;
grant execute on function public.sick_recover(uuid) to authenticated;

create or replace function public.clocked_today() returns table (employee_id uuid, clock_in timestamptz, clock_out timestamptz, on_break boolean)
language sql stable security definer set search_path = public as $$
  select t.employee_id, t.clock_in, t.clock_out, t.break_started_at is not null
    from public.time_entries t
   where public.is_planner()
     and (t.clock_out is null or (t.clock_in at time zone 'Europe/Amsterdam')::date = public.today_nl())
     and t.clock_in > now() - interval '20 hours'
   order by t.clock_in
$$;
revoke execute on function public.clocked_today() from public, anon;
grant execute on function public.clocked_today() to authenticated;

-- Herinnering voor de shiftleader: lijsten nog niet af bij opening (1 uur na de eerste dienst)
-- en bij sluiting (half uur voor het einde van de laatste dienst, of van de eigen dienst als die eerder stopt)
create or replace function public.lists_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare d date := public.business_day(); ds text := d::text; first_start timestamptz; last_end timestamptz;
        ld record; m text; t_at timestamptz; msg text; n int := 0;
begin
  select min(public.shift_start_ts(s)), max(public.shift_end_ts(s)) into first_start, last_end
    from public.shifts s where s.published and s.employee_id is not null and s.date = d;
  if first_start is null then return 0; end if;
  for ld in
    select e.id, min(public.shift_start_ts(s)) st, max(public.shift_end_ts(s)) en
      from public.employees e join public.shifts s on s.employee_id = e.id
     where s.published and s.date = d and e.active and e.role in ('manager', 'planner')
       and not exists (select 1 from public.requests r where r.employee_id = e.id and r.status <> 'rejected'
                        and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and d between r.start_date and r.end_date
                        and public.leave_hits(r.from_time, r.to_time, s.start_time, s.end_time))
     group by e.id
  loop
    foreach m in array array['opening', 'sluiting'] loop
      t_at := case m when 'opening' then greatest(first_start + interval '60 minutes', ld.st + interval '15 minutes')
                     else least(last_end, ld.en) - interval '30 minutes' end;
      continue when now() < t_at or now() > t_at + interval '3 hours' or now() > ld.en + interval '30 minutes';
      select string_agg(x.name || ' (' || x.done || ' van ' || x.total || ')', ', ' order by x.sort, x.name) into msg
        from (
          select c.name, c.sort, its.total,
                 (select count(*) from public.checklist_ticks t
                   where t.checklist_id = c.id and t.period = ds and t.removed_at is null and t.item_id = any(its.ids)) done
            from public.checklists c
            cross join lateral (
              select count(*) total, coalesce(array_agg(it->>'id'), '{}') ids
                from jsonb_array_elements(c.items) it
               where coalesce(it->>'from', '') <= ds and (coalesce(it->>'removed', '') = '' or it->>'removed' > ds)) its
           where c.active
             and (case m when 'opening' then c.moment = 'opening' else c.moment in ('dag', 'sluiting') end)
             and (c.department = '' or exists (select 1 from public.shifts s where s.published and s.date = d
                                                and s.employee_id is not null and s.position = c.department))
        ) x
       where x.total > 0 and x.done < x.total;
      continue when msg is null;
      insert into public.reminder_log (kind, ref) values ('lijsten', md5(ds || m || ld.id::text)::uuid) on conflict do nothing;
      if found then
        perform public.notify(ld.id, case m when 'opening' then 'Openingslijsten nog niet af' else 'Sluitingslijsten nog niet af' end,
                              'Nog open: ' || msg || '.', 'lijsten');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function public.lists_reminders() from public, anon, authenticated;

create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  if not pg_try_advisory_xact_lock(4711) then return 0; end if;   -- draait al (cron of een ander toestel)

  -- 1. Vergeten uit te klokken: herinnering na 15 min, automatisch uitklokken op de geplande eindtijd na 60 min
  for e in select * from public.time_entries where clock_out is null loop
    begin
      x := public.entry_shift(e);
      if x.id is not null then
        pe := public.shift_end_ts(x);
        hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
        if now() > pe + interval '60 minutes' then
          update public.time_entries set
            clock_out = greatest(pe, clock_in + interval '1 minute'),
            break_minutes = break_minutes + case when break_started_at is null then 0
                              else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
            break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
          where id = e.id and clock_out is null;
          if found then
            perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
              'Je was vergeten uit te klokken en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt? Laat het de directie weten.', 'mijn');
            n := n + 1;
          end if;
        elsif now() > pe + interval '15 minutes' then
          insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
          if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '.', 'mijn'); end if;
        end if;
      elsif now() > e.clock_in + interval '16 hours' then
        update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
               flags = flags || array['auto_uit'], status = 'pending' where id = e.id and clock_out is null;
        if found then
          perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
          n := n + 1;
        end if;
      end if;
    exception when others then
      raise warning 'run_jobs uitklokken %: %', e.id, sqlerrm;
    end;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur (niet bij verlof of ziek)
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and r.status <> 'rejected'
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date) loop
    begin
      insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
      if found then
        perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
          public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
      end if;
    exception when others then
      raise warning 'run_jobs herinnering %: %', x.id, sqlerrm;
    end;
  end loop;

  -- Ziek zonder einddatum: loopt elke dag door tot 'Ik ben weer beter'
  begin
    update public.requests set end_date = public.today_nl()
     where type = 'ziek' and open_end and status <> 'rejected' and end_date < public.today_nl();
  exception when others then
    raise warning 'run_jobs ziek: %', sqlerrm;
  end;

  -- Lijsten nog niet af: herinnering aan de shiftleader van dienst
  begin
    perform public.lists_reminders();
  exception when others then
    raise warning 'run_jobs lijsten: %', sqlerrm;
  end;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  begin
    update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
     where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
    delete from public.notifications where created_at < now() - interval '180 days';
    delete from public.reminder_log where at < now() - interval '30 days';
    -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
    if to_regclass('public.checklist_ticks') is not null then
      delete from public.checklist_ticks where at < now() - interval '2 years';
      delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
      delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
    end if;
  exception when others then
    raise warning 'run_jobs opruimen: %', sqlerrm;
  end;
  return n;
end $$;
revoke execute on function public.run_jobs() from public, anon;
grant execute on function public.run_jobs() to authenticated;

-- =====================================================================
--  KAARTEN: menukaart, wijnkaart, bites (pdf of foto), door de directie te uploaden
-- =====================================================================
create table if not exists public.menu_cards (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(title) between 1 and 60),
  sort       int  not null default 0,
  file_path  text not null,            -- bestand in opslag-map 'mededelingen' (map kaarten/)
  file_name  text,
  file_type  text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.employees(id) on delete set null
);
alter table public.menu_cards enable row level security;
drop policy if exists mc_select on public.menu_cards;
create policy mc_select on public.menu_cards for select to authenticated
  using (public.my_employee_id() is not null or public.is_manager());
drop policy if exists mc_write on public.menu_cards;
create policy mc_write on public.menu_cards for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
revoke all on public.menu_cards from public, anon;
grant select, insert, update, delete on public.menu_cards to authenticated;
-- eigen gerechtenlijst per kaart (update 31); leeg = lijst uit de pdf
alter table public.menu_cards add column if not exists items jsonb;
alter table public.menu_cards drop constraint if exists menu_cards_items_check;
alter table public.menu_cards add constraint menu_cards_items_check
  check (items is null or (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 500 and pg_column_size(items) < 400000));

-- De vier app-kaarten die met de website meekomen (map kaarten/), alleen als er nog geen kaarten zijn
insert into public.menu_cards (title, sort, file_path, file_name, file_type)
select v.title, v.sort, 'static:kaarten/' || v.f, v.f, 'application/pdf'
  from (values ('Menukaart', 0, 'Lilou-menukaart-app.pdf'), ('Wijnkaart', 1, 'Lilou-wijnkaart-app.pdf'),
               ('Bites', 2, 'Lilou-bites-app.pdf'), ('Kerstmenu', 3, 'Lilou-kerstmenu-app.pdf')) as v(title, sort, f)
 where not exists (select 1 from public.menu_cards);

-- =====================================================================
--  EXTRA AFSCHERMING (uit de beveiligingscontrole van Supabase)
-- =====================================================================
do $$ declare f record; begin
  -- vaste zoekpad voor rekenfuncties
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('shift_label', 'request_ip', 'today_nl', 'distance_m', 'shift_start_ts', 'shift_end_ts')
  loop execute format('alter function %s set search_path = public', f.sig); end loop;
  -- interne hulpfuncties en triggers: niet aanroepbaar via internet (de database gebruikt ze zelf)
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('entry_shift', 'first_name', 'shift_label', 'link_employee', 'link_new_user', 'trg_audit',
              'trg_request_notify', 'trg_shift_notify', 'trg_shift_swaps', 'trg_employee_inactive', 'trg_announcement_notify', 'notify', 'notify_team', 'notify_managers',
              'shift_start_ts', 'shift_end_ts', 'distance_m', 'request_ip')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f.sig); end loop;
  -- hulpfuncties voor de beveiligingsregels: alleen voor ingelogde gebruikers
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('is_manager', 'is_planner', 'my_employee_id', 'today_nl')
  loop execute format('revoke execute on function %s from public, anon', f.sig); execute format('grant execute on function %s to authenticated', f.sig); end loop;
end $$;
-- app_secrets en reminder_log hebben bewust geen regels: alleen de server mag erbij.

-- =====================================================================
--  PROFIEL (update 39)
-- =====================================================================
--   Wie ziet wat:
--   - telefoon + geboortedatum: directie (zoals voorheen) en de medewerker zelf
--   - noodcontacten: directie en shiftleaders (functie emergency_contacts), en de medewerker zelf
--   - kledingmaat: directie en de medewerker zelf
--   - telefoonnummer voor collega's: alleen als de medewerker dat zelf aanzet (functie team_phones)
create table if not exists public.employee_profile (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  emergency   jsonb not null default '[]'::jsonb,
  shirt_size  text,
  share_phone boolean not null default false,
  done_at     timestamptz,
  updated_at  timestamptz not null default now()
);
alter table public.employee_profile drop constraint if exists employee_profile_emergency_check;
alter table public.employee_profile add constraint employee_profile_emergency_check
  check (jsonb_typeof(emergency) = 'array' and jsonb_array_length(emergency) <= 2 and pg_column_size(emergency) < 4000);
alter table public.employee_profile drop constraint if exists employee_profile_shirt_check;
alter table public.employee_profile add constraint employee_profile_shirt_check
  check (shirt_size is null or shirt_size in ('XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'));
alter table public.employee_profile enable row level security;
drop policy if exists prof_select on public.employee_profile;
create policy prof_select on public.employee_profile for select to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id());
drop policy if exists prof_write on public.employee_profile;
create policy prof_write on public.employee_profile for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
revoke all on public.employee_profile from public, anon;
grant select, insert, update, delete on public.employee_profile to authenticated;

-- Eigen profiel lezen (ook telefoon en geboortedatum, die in andere tabellen staan)
create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'phone', e.phone,
    'birth_date', p.birth_date,
    'emergency', coalesce(f.emergency, '[]'::jsonb),
    'shirt_size', f.shirt_size,
    'share_phone', coalesce(f.share_phone, false),
    'done_at', f.done_at)
  from public.employees e
  left join public.employee_private p on p.employee_id = e.id
  left join public.employee_profile f on f.employee_id = e.id
  where e.id = public.my_employee_id()
$$;
revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- Eigen profiel opslaan (alleen voor jezelf; controleert de invoer)
create or replace function public.save_my_profile(p_phone text, p_birth date, p_emergency jsonb, p_shirt text, p_share boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); x jsonb; em jsonb := '[]'::jsonb;
begin
  if me is null then raise exception 'Geen medewerker gekoppeld aan dit account'; end if;
  p_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if p_phone is null or p_phone !~ '^[0-9 +()-]{6,20}$' then raise exception 'Vul een geldig telefoonnummer in.'; end if;
  if p_birth is null or p_birth < date '1930-01-01' or p_birth > (current_date - interval '13 years') then raise exception 'Vul een geldige geboortedatum in.'; end if;
  if p_shirt is not null and p_shirt not in ('XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL') then raise exception 'Kies een maat uit de lijst.'; end if;
  if p_emergency is not null and jsonb_typeof(p_emergency) = 'array' then
    for x in select * from jsonb_array_elements(p_emergency) loop
      continue when coalesce(btrim(x->>'name'), '') = '' and coalesce(btrim(x->>'phone'), '') = '';
      if coalesce(btrim(x->>'name'), '') = '' or coalesce(btrim(x->>'phone'), '') !~ '^[0-9 +()-]{6,20}$' then
        raise exception 'Vul bij een noodcontact een naam en een geldig telefoonnummer in.';
      end if;
      em := em || jsonb_build_array(jsonb_build_object('name', left(btrim(x->>'name'), 60), 'relation', left(btrim(coalesce(x->>'relation', '')), 30), 'phone', btrim(x->>'phone')));
    end loop;
  end if;
  if jsonb_array_length(em) > 2 then raise exception 'Maximaal twee noodcontacten.'; end if;
  update public.employees set phone = p_phone where id = me;
  insert into public.employee_private (employee_id, birth_date) values (me, p_birth)
    on conflict (employee_id) do update set birth_date = excluded.birth_date, updated_at = now();
  insert into public.employee_profile (employee_id, emergency, shirt_size, share_phone, done_at, updated_at)
    values (me, em, p_shirt, coalesce(p_share, false), now(), now())
    on conflict (employee_id) do update set emergency = excluded.emergency, shirt_size = excluded.shirt_size,
      share_phone = excluded.share_phone, done_at = coalesce(public.employee_profile.done_at, now()), updated_at = now();
end $$;
revoke execute on function public.save_my_profile(text, date, jsonb, text, boolean) from public, anon;
grant execute on function public.save_my_profile(text, date, jsonb, text, boolean) to authenticated;

-- Noodcontacten van actieve medewerkers: alleen directie en shiftleaders
create or replace function public.emergency_contacts()
returns table (employee_id uuid, name text, emergency jsonb)
language sql stable security definer set search_path = public as $$
  select e.id, e.name, f.emergency
    from public.employees e join public.employee_profile f on f.employee_id = e.id
   where public.is_planner() and e.active and jsonb_array_length(f.emergency) > 0
   order by e.name
$$;
revoke execute on function public.emergency_contacts() from public, anon;
grant execute on function public.emergency_contacts() to authenticated;

-- Telefoonlijst: alleen collega's die zelf hebben gekozen hun nummer te delen
create or replace function public.team_phones()
returns table (employee_id uuid, name text, "position" text, phone text)
language sql stable security definer set search_path = public as $$
  select e.id, e.name, e.position, e.phone
    from public.employees e join public.employee_profile f on f.employee_id = e.id
   where public.my_employee_id() is not null and e.active and f.share_phone and coalesce(e.phone, '') <> ''
   order by e.name
$$;
revoke execute on function public.team_phones() from public, anon;
grant execute on function public.team_phones() to authenticated;

-- Uit dienst: noodcontacten en het delen van het nummer vervallen meteen
create or replace function public.trg_profile_inactive() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.active and not new.active then
    update public.employee_profile set emergency = '[]'::jsonb, share_phone = false, updated_at = now() where employee_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists employees_profile_inactive on public.employees;
create trigger employees_profile_inactive after update of active on public.employees
  for each row execute function public.trg_profile_inactive();
revoke execute on function public.trg_profile_inactive() from public, anon, authenticated;

create or replace function public.push_test() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id();
begin
  if me is null then raise exception 'Geen medewerker gekoppeld aan dit account'; end if;
  if exists (select 1 from public.notifications where employee_id = me and title = 'Testmelding' and created_at > now() - interval '30 seconds') then
    raise exception 'Even wachten: je hebt net al een testmelding gestuurd.';
  end if;
  perform public.notify(me, 'Testmelding', 'Zie je dit als melding op je telefoon? Dan werken de pushmeldingen op dit toestel.', '');
end $$;
revoke execute on function public.push_test() from public, anon;
grant execute on function public.push_test() to authenticated;

-- =====================================================================
--  RECHTEN PER FUNCTIE (update 41)
-- =====================================================================
alter table public.employees add column if not exists plan_mode text not null default 'functie';
alter table public.employees drop constraint if exists employees_plan_mode_check;
alter table public.employees add constraint employees_plan_mode_check check (plan_mode in ('functie', 'ja', 'nee'));
alter table public.employees add column if not exists extra_lists text[] not null default '{}';
alter table public.settings add column if not exists position_rights jsonb not null default '{}'::jsonb;
alter table public.settings drop constraint if exists settings_position_rights_check;
alter table public.settings add constraint settings_position_rights_check
  check (jsonb_typeof(position_rights) = 'object' and pg_column_size(position_rights) < 20000);
-- wie nu shiftleader is, blijft dat (als uitzondering per persoon)
update public.employees set plan_mode = 'ja' where role = 'planner' and plan_mode = 'functie';

-- Rol afleiden: directie blijft directie; anders uitzondering per persoon, anders het recht van de functie
create or replace function public.trg_employee_role() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr jsonb;
begin
  if new.role = 'manager' then return new; end if;
  -- oudere app die de rol rechtstreeks op 'planner' zet: vertalen naar de uitzondering 'ja'
  if new.role = 'planner' and new.plan_mode = 'functie' and (tg_op = 'INSERT' or old.role is distinct from 'planner') then new.plan_mode := 'ja'; end if;
  select position_rights into pr from public.settings where id = 1;
  new.role := case
    when new.plan_mode = 'ja' then 'planner'
    when new.plan_mode = 'nee' then 'staff'
    when coalesce((coalesce(pr, '{}'::jsonb) -> coalesce(new.position, '') ->> 'plan')::boolean, false) then 'planner'
    else 'staff' end;
  return new;
end $$;
revoke execute on function public.trg_employee_role() from public, anon, authenticated;
drop trigger if exists employees_role on public.employees;
create trigger employees_role before insert or update of role, position, plan_mode on public.employees
  for each row execute function public.trg_employee_role();

-- Rechten van een functie gewijzigd: rollen van iedereen opnieuw afleiden
create or replace function public.trg_rights_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.position_rights is distinct from old.position_rights then
    update public.employees set plan_mode = plan_mode where role <> 'manager';
  end if;
  return null;
end $$;
revoke execute on function public.trg_rights_changed() from public, anon, authenticated;
drop trigger if exists settings_rights on public.settings;
create trigger settings_rights after update of position_rights on public.settings
  for each row execute function public.trg_rights_changed();

-- Update 42: toegang per functie als niveau (medewerker, shiftleader, directie), met uitzondering per persoon.
-- plan_mode per persoon: 'functie' (volgt de functie), 'nee' (medewerker), 'ja' (shiftleader), 'directie'.
-- Er blijft altijd minstens één actief directielid. Veilig om vaker uit te voeren.
alter table public.employees drop constraint if exists employees_plan_mode_check;
alter table public.employees add constraint employees_plan_mode_check check (plan_mode in ('functie', 'ja', 'nee', 'directie'));
-- wie nu directie is, blijft dat (als uitzondering per persoon)
update public.employees set plan_mode = 'directie' where role = 'manager' and plan_mode = 'functie';

create or replace function public.trg_employee_role() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr jsonb; r jsonb; lvl text;
begin
  -- oudere app of handmatige SQL die de rol rechtstreeks zet: vertalen naar een uitzondering
  if new.plan_mode = 'functie' and (tg_op = 'INSERT' or old.role is distinct from new.role) then
    if new.role = 'manager' then new.plan_mode := 'directie';
    elsif new.role = 'planner' then new.plan_mode := 'ja'; end if;
  end if;
  select position_rights into pr from public.settings where id = 1;
  r := coalesce(pr, '{}'::jsonb) -> coalesce(new.position, '');
  lvl := coalesce(r ->> 'level', case when coalesce((r ->> 'plan')::boolean, false) then 'shiftleader' end, 'medewerker');
  new.role := case new.plan_mode
    when 'directie' then 'manager'
    when 'ja' then 'planner'
    when 'nee' then 'staff'
    else case lvl when 'directie' then 'manager' when 'shiftleader' then 'planner' else 'staff' end end;
  if tg_op = 'UPDATE' and old.role = 'manager' and new.role <> 'manager' and old.active
     and not exists (select 1 from public.employees where role = 'manager' and active and id <> new.id) then
    raise exception 'Er moet altijd minstens één directielid overblijven.';
  end if;
  return new;
end $$;
revoke execute on function public.trg_employee_role() from public, anon, authenticated;
drop trigger if exists employees_role on public.employees;
create trigger employees_role before insert or update of role, position, plan_mode on public.employees
  for each row execute function public.trg_employee_role();

-- Rechten van een functie gewijzigd: iedereen die de functie volgt opnieuw afleiden (ook wie via de functie directie was)
create or replace function public.trg_rights_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.position_rights is distinct from old.position_rights then
    update public.employees set plan_mode = plan_mode where plan_mode = 'functie';
  end if;
  return null;
end $$;
revoke execute on function public.trg_rights_changed() from public, anon, authenticated;

-- Ook uit dienst zetten of verwijderen mag het laatste actieve directielid niet weghalen
create or replace function public.trg_keep_manager() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'manager' and old.active and (tg_op = 'DELETE' or not new.active)
     and not exists (select 1 from public.employees where role = 'manager' and active and id <> old.id) then
    raise exception 'Er moet altijd minstens één directielid overblijven.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function public.trg_keep_manager() from public, anon, authenticated;
drop trigger if exists employees_keep_manager on public.employees;
create trigger employees_keep_manager before update of active or delete on public.employees
  for each row execute function public.trg_keep_manager();

-- Update 43: "Ik ben weer beter" op de dag van de ziekmelding zelf laat de melding meteen verdwijnen.
-- Het moment van beter melden wordt bewaard (recovered_at). Veilig om vaker uit te voeren.
alter table public.requests add column if not exists recovered_at timestamptz;

create or replace function public.sick_recover(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); r public.requests;
begin
  select * into r from public.requests where id = p_id and employee_id = me and type = 'ziek';
  if not found then raise exception 'Ziekmelding niet gevonden.'; end if;
  if r.recovered_at is not null or r.status = 'rejected' then return; end if;   -- al beter gemeld: geen dubbele melding
  update public.requests set end_date = case when r.open_end or r.end_date > public.today_nl() then greatest(r.start_date, public.today_nl()) else end_date end,
         open_end = false, recovered_at = coalesce(recovered_at, now())
   where id = p_id;
  insert into public.notifications (employee_id, title, body, view)
  select id, '💪 Weer beter', public.first_name(me) || ' is weer beter en kan weer werken.', case when role = 'manager' then 'aanvragen:verlof' else 'planning' end
    from public.employees where role in ('manager', 'planner') and active and id <> me;
end $$;
revoke execute on function public.sick_recover(uuid) from public, anon;
grant execute on function public.sick_recover(uuid) to authenticated;


-- Update 44: diploma's met verloopdatum, dagrapport van de shiftleader, melding bij niet ingeklokt. Veilig om vaker uit te voeren.

-- ---------- Diploma's (SVH Sociale Hygiëne, BHV, HACCP, EHBO) ----------
create table if not exists public.employee_certs (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  kind        text not null check (kind in ('svh', 'bhv', 'haccp', 'ehbo', 'anders')),
  label       text check (label is null or length(label) <= 80),
  expires     date,
  created_at  timestamptz not null default now()
);
create index if not exists employee_certs_emp_idx on public.employee_certs (employee_id);
alter table public.employee_certs enable row level security;
-- Lezen: de medewerker zelf en de leiding (shiftleaders zien wie SVH/BHV heeft voor de planning)
drop policy if exists certs_select on public.employee_certs;
create policy certs_select on public.employee_certs for select to authenticated
  using (public.is_planner() or employee_id = public.my_employee_id());
-- Schrijven: alleen de directie
drop policy if exists certs_write on public.employee_certs;
create policy certs_write on public.employee_certs for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
revoke all on public.employee_certs from public, anon;
grant select, insert, update, delete on public.employee_certs to authenticated;

create or replace function public.cert_label(k text, l text) returns text language sql immutable as $$
  select coalesce(nullif(l, ''), case k when 'svh' then 'Sociale Hygiëne (SVH)' when 'bhv' then 'BHV' when 'haccp' then 'HACCP'
                                         when 'ehbo' then 'EHBO' else 'Diploma' end)
$$;

-- Herinnering 60 dagen (en nog eens rond 30 dagen) voor het verlopen, en de dag erna als hij verlopen is.
-- Niet voor een oud diploma als er al een nieuwer diploma van dezelfde soort is (verlengd).
create or replace function public.cert_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; d date := public.today_nl();
begin
  for c in select x.*, e.name from public.employee_certs x join public.employees e on e.id = x.employee_id
            where e.active and x.expires is not null and x.expires between d - 7 and d + 60
              and not exists (select 1 from public.employee_certs z where z.employee_id = x.employee_id and z.kind = x.kind and z.id <> x.id
                                and (z.expires is null or z.expires > x.expires)) loop
    insert into public.reminder_log (kind, ref) values (case when c.expires < d then 'diploma0' else 'diploma60' end, c.id) on conflict do nothing;
    if found then
      perform public.notify(c.employee_id, public.cert_label(c.kind, c.label) || case when c.expires < d then ' is verlopen' else ' verloopt binnenkort' end,
        'Geldig tot ' || to_char(c.expires, 'DD-MM-YYYY') || '. Regel op tijd een herhaling en geef het nieuwe diploma door aan de directie.', 'mijn');
      perform public.notify_managers('Diploma ' || case when c.expires < d then 'verlopen' else 'verloopt' end || ': ' || public.first_name(c.employee_id),
        public.cert_label(c.kind, c.label) || ' van ' || c.name || ' is geldig tot ' || to_char(c.expires, 'DD-MM-YYYY') || '.', 'team', c.employee_id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.cert_reminders() from public, anon, authenticated;

-- ---------- Niet ingeklokt, 10 minuten na het begin van de dienst ----------
create or replace function public.late_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare x record; n int := 0; lead_ids uuid[];
begin
  for x in select y.*, public.shift_start_ts(y) st from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl()
              and public.shift_start_ts(y) between now() - interval '60 minutes' and now() - interval '10 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and r.status <> 'rejected'
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date
                                and public.leave_hits(r.from_time, r.to_time, y.start_time, y.end_time))
              and not exists (select 1 from public.time_entries t where t.employee_id = y.employee_id
                                and t.clock_in between public.shift_start_ts(y) - interval '3 hours' and now()
                                and (t.clock_out is null or t.clock_out > public.shift_start_ts(y))) loop
    insert into public.reminder_log (kind, ref) values ('telaat', x.id) on conflict do nothing;
    continue when not found;
    -- de leiding die nu werkt; is er niemand, dan de directie
    select array_agg(distinct e.id) into lead_ids from public.employees e join public.shifts s on s.employee_id = e.id
     where e.active and e.role in ('manager', 'planner') and e.id <> x.employee_id and s.published
       and s.date between public.today_nl() - 1 and public.today_nl()
       and now() between public.shift_start_ts(s) - interval '30 minutes' and public.shift_end_ts(s);
    if lead_ids is null then
      select array_agg(id) into lead_ids from public.employees where role = 'manager' and active and id <> x.employee_id;
    end if;
    insert into public.notifications (employee_id, title, body, view)
    select l, public.first_name(x.employee_id) || ' is nog niet ingeklokt',
           'Dienst begon om ' || to_char(x.start_time, 'HH24:MI') || coalesce(' · ' || x.position, '') || '. Even bellen?', 'planning'
      from unnest(coalesce(lead_ids, '{}')) l;
    perform public.notify(x.employee_id, 'Je bent nog niet ingeklokt', 'Je dienst begon om ' || to_char(x.start_time, 'HH24:MI') || '. Vergeet niet in te klokken.', 'mijn');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.late_reminders() from public, anon, authenticated;

-- ---------- Dagrapport van de shiftleader ----------
create table if not exists public.day_reports (
  date        date primary key,
  busy        text check (busy is null or busy in ('rustig', 'normaal', 'druk', 'heel druk')),
  notes       text check (notes is null or length(notes) <= 4000),
  sold_out    text check (sold_out is null or length(sold_out) <= 1000),
  team        text check (team is null or length(team) <= 2000),
  employee_id uuid references public.employees(id) on delete set null,
  updated_by  uuid references public.employees(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.day_reports add column if not exists updated_by uuid references public.employees(id) on delete set null;
alter table public.day_reports enable row level security;
drop policy if exists dayrep_select on public.day_reports;
create policy dayrep_select on public.day_reports for select to authenticated using (public.is_planner());
revoke insert, update, delete on public.day_reports from authenticated, anon;
grant select on public.day_reports to authenticated;

create or replace function public.save_day_report(p_date date, p_busy text, p_notes text, p_sold_out text, p_team text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); isnew boolean;
begin
  if not public.is_planner() then raise exception 'Alleen de leiding kan een dagrapport maken.'; end if;
  if not public.is_manager() and (p_date < public.business_day() - 1 or p_date > public.business_day()) then
    raise exception 'Een dagrapport kun je alleen voor vandaag of gisteren invullen.';
  end if;
  isnew := not exists (select 1 from public.day_reports where date = p_date);
  insert into public.day_reports (date, busy, notes, sold_out, team, employee_id)
  values (p_date, nullif(p_busy, ''), nullif(btrim(coalesce(p_notes, '')), ''), nullif(btrim(coalesce(p_sold_out, '')), ''), nullif(btrim(coalesce(p_team, '')), ''), me)
  on conflict (date) do update set busy = excluded.busy, notes = excluded.notes, sold_out = excluded.sold_out, team = excluded.team,
                                   updated_by = case when day_reports.employee_id = me then day_reports.updated_by else me end, updated_at = now();   -- de schrijver blijft staan; wie het aanpaste staat erbij
  if isnew then
    perform public.notify_managers('Dagrapport ' || to_char(p_date, 'DD-MM'), 'Van ' || public.first_name(me) || coalesce(': ' || left(nullif(btrim(coalesce(p_notes, '')), ''), 120), '.'), 'overzicht:rapport:' || p_date::text, me);
  end if;
end $$;
revoke execute on function public.save_day_report(date, text, text, text, text) from public, anon;
grant execute on function public.save_day_report(date, text, text, text, text) to authenticated;

-- run_jobs: nu ook 'niet ingeklokt' en diploma's
create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  if not pg_try_advisory_xact_lock(4711) then return 0; end if;   -- draait al (cron of een ander toestel)

  -- 1. Vergeten uit te klokken: herinnering na 15 min, automatisch uitklokken op de geplande eindtijd na 60 min
  for e in select * from public.time_entries where clock_out is null loop
    begin
      x := public.entry_shift(e);
      if x.id is not null then
        pe := public.shift_end_ts(x);
        hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
        if now() > pe + interval '60 minutes' then
          update public.time_entries set
            clock_out = greatest(pe, clock_in + interval '1 minute'),
            break_minutes = break_minutes + case when break_started_at is null then 0
                              else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
            break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
          where id = e.id and clock_out is null;
          if found then
            perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
              'Je was vergeten uit te klokken en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt? Laat het de directie weten.', 'mijn');
            n := n + 1;
          end if;
        elsif now() > pe + interval '15 minutes' then
          insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
          if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '.', 'mijn'); end if;
        end if;
      elsif now() > e.clock_in + interval '16 hours' then
        update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
               flags = flags || array['auto_uit'], status = 'pending' where id = e.id and clock_out is null;
        if found then
          perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
          n := n + 1;
        end if;
      end if;
    exception when others then
      raise warning 'run_jobs uitklokken %: %', e.id, sqlerrm;
    end;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur (niet bij verlof of ziek)
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and r.status <> 'rejected'
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date
                                and public.leave_hits(r.from_time, r.to_time, y.start_time, y.end_time)) loop
    begin
      insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
      if found then
        perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
          public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
      end if;
    exception when others then
      raise warning 'run_jobs herinnering %: %', x.id, sqlerrm;
    end;
  end loop;

  -- Ziek zonder einddatum: loopt elke dag door tot 'Ik ben weer beter'
  begin
    update public.requests set end_date = public.today_nl()
     where type = 'ziek' and open_end and status <> 'rejected' and end_date < public.today_nl();
  exception when others then
    raise warning 'run_jobs ziek: %', sqlerrm;
  end;

  -- Lijsten nog niet af: herinnering aan de shiftleader van dienst
  begin
    perform public.lists_reminders();
  exception when others then
    raise warning 'run_jobs lijsten: %', sqlerrm;
  end;

  -- Niet ingeklokt 10 minuten na het begin van de dienst
  begin
    perform public.late_reminders();
  exception when others then
    raise warning 'run_jobs te laat: %', sqlerrm;
  end;

  -- Diploma's die bijna verlopen
  begin
    perform public.cert_reminders();
  exception when others then
    raise warning 'run_jobs diploma: %', sqlerrm;
  end;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  begin
    update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
     where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
    delete from public.notifications where created_at < now() - interval '180 days';
    delete from public.reminder_log where at < now() - interval '30 days';
    -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
    if to_regclass('public.checklist_ticks') is not null then
      delete from public.checklist_ticks where at < now() - interval '2 years';
      delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
      delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
    end if;
    if to_regclass('public.day_reports') is not null then
      delete from public.day_reports where date < public.today_nl() - interval '2 years';
    end if;
  exception when others then
    raise warning 'run_jobs opruimen: %', sqlerrm;
  end;
  return n;
end $$;
revoke execute on function public.run_jobs() from public, anon;
grant execute on function public.run_jobs() to authenticated;


-- Update 45: iedereen die werkt kan een dagrapport schrijven (één per persoon per dag).
-- Directie en shiftleaders lezen alle rapporten; een medewerker ziet alleen zijn eigen rapport. Veilig om vaker uit te voeren.
delete from public.day_reports where employee_id is null;
alter table public.day_reports alter column employee_id set not null;
alter table public.day_reports drop constraint if exists day_reports_employee_id_fkey;
alter table public.day_reports add constraint day_reports_employee_id_fkey foreign key (employee_id) references public.employees(id) on delete cascade;
alter table public.day_reports drop constraint if exists day_reports_pkey;
alter table public.day_reports add constraint day_reports_pkey primary key (date, employee_id);

drop policy if exists dayrep_select on public.day_reports;
create policy dayrep_select on public.day_reports for select to authenticated
  using (public.is_planner() or employee_id = public.my_employee_id());

create or replace function public.save_day_report(p_date date, p_busy text, p_notes text, p_sold_out text, p_team text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); isnew boolean;
begin
  if me is null or not exists (select 1 from public.employees where id = me and active) then raise exception 'Geen actieve medewerker.'; end if;
  if not public.is_manager() and (p_date < public.business_day() - 1 or p_date > public.business_day()) then
    raise exception 'Een dagrapport kun je alleen voor vandaag of gisteren invullen.';
  end if;
  isnew := not exists (select 1 from public.day_reports where date = p_date and employee_id = me);
  insert into public.day_reports (date, busy, notes, sold_out, team, employee_id)
  values (p_date, nullif(p_busy, ''), nullif(btrim(coalesce(p_notes, '')), ''), nullif(btrim(coalesce(p_sold_out, '')), ''), nullif(btrim(coalesce(p_team, '')), ''), me)
  on conflict (date, employee_id) do update set busy = excluded.busy, notes = excluded.notes, sold_out = excluded.sold_out, team = excluded.team, updated_at = now();
  if isnew then
    perform public.notify_managers('Dagrapport ' || to_char(p_date, 'DD-MM'), 'Van ' || public.first_name(me) || coalesce(': ' || left(nullif(btrim(coalesce(p_notes, '')), ''), 120), '.'), 'overzicht:rapport:' || p_date::text, me);
  end if;
end $$;
revoke execute on function public.save_day_report(date, text, text, text, text) from public, anon;
grant execute on function public.save_day_report(date, text, text, text, text) to authenticated;

-- =====================================================================
--  EERSTE LEIDINGGEVENDE — pas naam en e-mail aan en voer daarna uit:
-- =====================================================================
-- insert into public.employees (name, email, role, position)
-- values ('Voornaam Achternaam', 'jij@lilou.nl', 'manager', 'Shiftleader');

-- Update 46: beschikbaarheid met eigen tijden (bijv. "beschikbaar van 18:00 tot 23:00")
alter table public.availability add column if not exists from_time time;
alter table public.availability add column if not exists to_time time;
alter table public.availability drop constraint if exists availability_kind_check;
alter table public.availability add constraint availability_kind_check
  check (kind in ('hele_dag', 'ochtend', 'middag', 'avond', 'tijden', 'niet'));
alter table public.availability drop constraint if exists availability_times_check;
alter table public.availability add constraint availability_times_check
  check (kind <> 'tijden' or (from_time is not null and to_time is not null and from_time <> to_time));
-- Update 47: allergenen per gerecht op de menukaarten, met controle door de directie
-- allergens = { "<gerecht>": { "codes": ["gluten","melk"], "ok": true|false, "by": "<naam>", "at": "<tijd>" } }
alter table public.menu_cards add column if not exists allergens jsonb not null default '{}'::jsonb;

create or replace function public.set_menu_allergens(p_card uuid, p_key text, p_codes text[], p_ok boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  allowed text[] := array['gluten','schaaldieren','ei','vis','pinda','soja','melk','noten','selderij','mosterd','sesam','sulfiet','lupine','weekdieren'];
  codes text[];
  v jsonb;
  who text;
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan allergenen vastleggen.'; end if;
  p_key := lower(trim(coalesce(p_key, '')));
  if p_key = '' or length(p_key) > 120 then raise exception 'Onbekend gerecht.'; end if;
  select array(select distinct c from unnest(coalesce(p_codes, '{}')) c where c = any(allowed) order by 1) into codes;
  select name into who from public.employees where id = public.my_employee_id();
  v := jsonb_build_object('codes', to_jsonb(codes), 'ok', coalesce(p_ok, false), 'by', coalesce(who, ''), 'at', now());
  update public.menu_cards set allergens = jsonb_set(coalesce(allergens, '{}'::jsonb), array[p_key], v, true) where id = p_card;
  if not found then raise exception 'Kaart niet gevonden.'; end if;
  return v;
end $$;
revoke execute on function public.set_menu_allergens(uuid, text, text[], boolean) from public, anon;
grant execute on function public.set_menu_allergens(uuid, text, text[], boolean) to authenticated;
-- Update 48: shiftleaders mogen ook lijsten aanmaken en aanpassen (net als de directie)
drop policy if exists cl_insert on public.checklists;
create policy cl_insert on public.checklists for insert to authenticated with check (public.is_planner());
drop policy if exists cl_update on public.checklists;
create policy cl_update on public.checklists for update to authenticated using (public.is_planner()) with check (public.is_planner());
-- Update 49: shiftleaders mogen ruilverzoeken zien en goedkeuren (verlof en kloktijden blijven bij de directie)

-- meldingen voor shiftleaders
create or replace function public.notify_planners(p_title text, p_body text, p_view text, p_except uuid[] default '{}') returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (employee_id, title, body, view)
  select id, p_title, p_body, p_view from public.employees
   where role = 'planner' and active and not (id = any(coalesce(p_except, '{}')))
$$;
revoke execute on function public.notify_planners(text, text, text, uuid[]) from public, anon, authenticated;

-- shiftleaders zien alle ruilverzoeken
drop policy if exists swap_select on public.swaps;
create policy swap_select on public.swaps for select to authenticated
  using (public.is_planner() or from_employee = public.my_employee_id() or to_employee = public.my_employee_id()
         or taken_by = public.my_employee_id() or (to_employee is null and status = 'open' and public.my_employee_id() is not null));

-- collega neemt over: directie én shiftleaders krijgen het verzoek ter goedkeuring
create or replace function public.swap_respond(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); w public.swaps; s public.shifts; need boolean;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  select * into w from public.swaps where id = p_id for update;
  if not found or w.status <> 'open' then raise exception 'Dit verzoek is niet meer open.'; end if;
  if w.from_employee = me or (w.to_employee is not null and w.to_employee <> me) then raise exception 'Dit verzoek is niet voor jou.'; end if;
  select * into s from public.shifts where id = w.shift_id;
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

-- goedkeuren of afwijzen: directie of shiftleader (niet je eigen ruil)
create or replace function public.swap_decide(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare w public.swaps; s public.shifts; lbl text; me uuid := public.my_employee_id();
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan ruilen goedkeuren.'; end if;
  select * into w from public.swaps where id = p_id for update;
  if not found or w.status <> 'accepted' then raise exception 'Dit verzoek wacht niet op goedkeuring.'; end if;
  if not public.is_manager() and me in (w.from_employee, w.taken_by) then raise exception 'Je eigen ruil wordt door iemand anders goedgekeurd.'; end if;
  select * into s from public.shifts where id = w.shift_id;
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
revoke execute on function public.swap_respond(uuid, boolean) from public, anon;
revoke execute on function public.swap_decide(uuid, boolean, text) from public, anon;
grant execute on function public.swap_respond(uuid, boolean), public.swap_decide(uuid, boolean, text) to authenticated;
alter function public.cert_label(text, text) set search_path = public;

-- ===================================================================== 
-- Update 50: goedgekeurd verlof intrekken
-- Medewerker vraagt erom (de directie krijgt een melding); de directie trekt het in of laat het staan.

alter table public.requests add column if not exists cancel_asked_at timestamptz;

-- medewerkers mogen bij een nieuwe aanvraag geen verlofuren of intrekverzoek meesturen
drop policy if exists req_insert on public.requests;
create policy req_insert on public.requests for insert to authenticated
  with check (employee_id = public.my_employee_id() and status = 'pending' and manager_note is null
              and leave_hours is null and cancel_asked_at is null);

-- verandert de status (terugzetten, afwijzen, opnieuw goedkeuren), dan vervalt een oud intrekverzoek
create or replace function public.trg_request_clear_cancel() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status then new.cancel_asked_at := null; end if;
  return new;
end $$;
drop trigger if exists requests_clear_cancel on public.requests;
create trigger requests_clear_cancel before update on public.requests
  for each row execute function public.trg_request_clear_cancel();

create or replace function public.req_label(r public.requests) returns text
language sql stable set search_path = public as $$
  select (case r.type when 'vakantie' then 'Vakantie' when 'vrij' then 'Vrije dag' when 'onbeschikbaar' then 'Niet beschikbaar' else 'Ziekmelding' end)
      || ' ' || to_char(r.start_date, 'DD-MM') || case when r.end_date <> r.start_date then ' t/m ' || to_char(r.end_date, 'DD-MM') else '' end
$$;

-- medewerker: vraag om goedgekeurd verlof in te trekken
create or replace function public.request_cancel_ask(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); r public.requests;
begin
  if me is null then raise exception 'Je account is niet gekoppeld aan een medewerker.'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found or r.employee_id <> me then raise exception 'Deze aanvraag is niet van jou.'; end if;
  if r.status <> 'approved' or r.type = 'ziek' then raise exception 'Alleen goedgekeurd verlof kun je laten intrekken.'; end if;
  if r.end_date < (now() at time zone 'Europe/Amsterdam')::date then raise exception 'Dit verlof is al voorbij.'; end if;
  if r.cancel_asked_at is not null then raise exception 'Je hebt dit al gevraagd. De directie beslist.'; end if;
  update public.requests set cancel_asked_at = now() where id = p_id;
  perform public.notify_managers('Verlof intrekken?', public.first_name(me) || ' wil ' || lower(public.req_label(r)) || ' intrekken', 'aanvragen:verlof');
end $$;

-- directie: verlof intrekken of laten staan.
-- Nog niet begonnen: aanvraag weg, alle uren terug. Al begonnen: alleen het deel vanaf vandaag vervalt.
create or replace function public.request_withdraw(p_id uuid, p_keep boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare r public.requests; t date := (now() at time zone 'Europe/Amsterdam')::date; uren text;
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan verlof intrekken.'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found then raise exception 'Deze aanvraag bestaat niet meer.'; end if;
  if r.status <> 'approved' or r.type = 'ziek' then raise exception 'Alleen goedgekeurd verlof kan worden ingetrokken.'; end if;
  if p_keep then
    update public.requests set cancel_asked_at = null where id = p_id;
    perform public.notify(r.employee_id, 'Verlof blijft staan', public.req_label(r) || ' blijft staan. Vraag de directie als je wilt overleggen.', 'aanvragen');
    return;
  end if;
  if r.end_date < t then raise exception 'Dit verlof is al voorbij en kan niet meer worden ingetrokken.'; end if;
  uren := case when r.type in ('vakantie', 'vrij') then ' De uren staan weer op je saldo.' else '' end;
  if r.start_date < t then
    update public.requests
       set end_date = t - 1, cancel_asked_at = null,
           leave_hours = case when leave_hours is null then null
                              else round(leave_hours * (t - r.start_date)::numeric / (r.end_date - r.start_date + 1), 1) end
     where id = p_id;
    perform public.notify(r.employee_id, 'Verlof ingetrokken', public.req_label(r) || ': het deel vanaf vandaag is ingetrokken.' || uren, 'aanvragen');
  else
    delete from public.requests where id = p_id;
    perform public.notify(r.employee_id, 'Verlof ingetrokken', public.req_label(r) || ' is ingetrokken.' || uren, 'aanvragen');
  end if;
end $$;

revoke execute on function public.request_cancel_ask(uuid) from public, anon;
revoke execute on function public.request_withdraw(uuid, boolean) from public, anon;
grant execute on function public.request_cancel_ask(uuid), public.request_withdraw(uuid, boolean) to authenticated;

-- raakt verlof (eventueel een deel van de dag) deze dienst? zonder tijden: altijd
create or replace function public.leave_hits(f time, t time, st time, et time) returns boolean
language sql immutable set search_path = public as $$
  select f is null or t is null or st is null or et is null or (
    (extract(epoch from f) / 60) < (extract(epoch from et) / 60 + case when et <= st then 1440 else 0 end)
    and (extract(epoch from st) / 60) < (extract(epoch from t) / 60 + case when t <= f then 1440 else 0 end))
$$;

-- Update 51: verlof voor een deel van de dag (bijv. een uurtje vrij voor de tandarts)
alter table public.requests add column if not exists from_time time;
alter table public.requests add column if not exists to_time time;
alter table public.requests drop constraint if exists requests_part_day;
alter table public.requests add constraint requests_part_day check (
  (from_time is null and to_time is null)
  or (from_time is not null and to_time is not null and from_time <> to_time and start_date = end_date and type <> 'ziek')
);

-- melding en labels met de tijden erbij
create or replace function public.req_label(r public.requests) returns text
language sql stable set search_path = public as $$
  select (case r.type when 'vakantie' then 'Vakantie' when 'vrij' then 'Vrije dag' when 'onbeschikbaar' then 'Niet beschikbaar' else 'Ziekmelding' end)
      || ' ' || to_char(r.start_date, 'DD-MM') || case when r.end_date <> r.start_date then ' t/m ' || to_char(r.end_date, 'DD-MM') else '' end
      || case when r.from_time is not null then ' ' || to_char(r.from_time, 'HH24:MI') || '–' || to_char(r.to_time, 'HH24:MI') else '' end
$$;

-- (Lunchkaart: door de directie zelf geüpload in de app, niet via de database)

-- Update 52: eindcontrole privacy en beveiliging
-- 1. Logboek bewaart nooit kloklocaties; locatiewissen na 90 dagen komt niet in het logboek; logboek 7 jaar
create or replace function public.trg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); o jsonb; n jsonb; rid uuid;
        loc text[] := array['in_lat', 'in_lng', 'in_accuracy', 'out_lat', 'out_lng', 'out_accuracy'];
begin
  if coalesce(current_setting('rooster.via_clock', true), '') = '1' then return null; end if;
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  if tg_table_name = 'time_entries' then o := o - loc; n := n - loc; end if;
  rid := coalesce((n->>'id')::uuid, (o->>'id')::uuid, (n->>'employee_id')::uuid, (o->>'employee_id')::uuid);
  -- Diensten: alleen wijzigingen aan gepubliceerde diensten vastleggen
  if tg_table_name = 'shifts' and (tg_op = 'INSERT' or coalesce((o->>'published')::boolean, false) = false) then return null; end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k.key, o->k.key), '{}'), coalesce(jsonb_object_agg(k.key, n->k.key), '{}')
      into o, n from jsonb_object_keys(n) as k(key) where o->k.key is distinct from n->k.key and k.key not in ('updated_at');
    if o = '{}'::jsonb then return null; end if;
  end if;
  insert into public.audit_log (actor, actor_name, tbl, row_id, action, old, new)
  values (me, (select name from public.employees where id = me), tg_table_name, rid, lower(tg_op), o, n);
  return null;
end $$;
-- eenmalig: bestaande locaties uit het logboek halen
update public.audit_log
   set old = case when old is null then null else old - array['in_lat', 'in_lng', 'in_accuracy', 'out_lat', 'out_lng', 'out_accuracy'] end,
       new = case when new is null then null else new - array['in_lat', 'in_lng', 'in_accuracy', 'out_lat', 'out_lng', 'out_accuracy'] end
 where tbl = 'time_entries' and (old ?| array['in_lat', 'out_lat'] or new ?| array['in_lat', 'out_lat']);

-- 2. Ziekmeldingen kan een medewerker niet zelf verwijderen (wel 'Ik ben weer beter')
drop policy if exists req_delete on public.requests;
create policy req_delete on public.requests for delete to authenticated
  using (public.is_manager() or (employee_id = public.my_employee_id() and status = 'pending' and type <> 'ziek'));

-- 3. Uit dienst: ook maat, diploma's en getekende afspraken wissen (zoals in de privacyverklaring)
create or replace function public.trg_profile_inactive() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.active and not new.active then
    update public.employee_profile set emergency = '[]'::jsonb, share_phone = false, shirt_size = null, updated_at = now() where employee_id = new.id;
    delete from public.employee_certs where employee_id = new.id;
    delete from public.rules_acks where employee_id = new.id;
  end if;
  return null;
end $$;

-- 4. Shiftleaders zien van collega's alleen wie wanneer weg is (geen verlofuren of opmerkingen)
drop policy if exists req_select on public.requests;
create policy req_select on public.requests for select to authenticated
  using (public.is_manager() or employee_id = public.my_employee_id());
create or replace function public.team_leave() returns table (id uuid, employee_id uuid, type text, start_date date, end_date date,
  from_time time, to_time time, status text, open_end boolean, recovered_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.employee_id, r.type, r.start_date, r.end_date, r.from_time, r.to_time, r.status, r.open_end, r.recovered_at
    from public.requests r
   where public.is_planner() and r.status <> 'rejected' and r.end_date >= public.today_nl() - 400
$$;
revoke execute on function public.team_leave() from public, anon;
grant execute on function public.team_leave() to authenticated;

-- 5. Herinneringen: alleen goedgekeurd verlof (of ziek) telt als vrij; een openstaande aanvraag niet
create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  if not pg_try_advisory_xact_lock(4711) then return 0; end if;   -- draait al (cron of een ander toestel)

  -- 1. Vergeten uit te klokken: herinnering na 15 min, automatisch uitklokken op de geplande eindtijd na 60 min
  for e in select * from public.time_entries where clock_out is null loop
    begin
      x := public.entry_shift(e);
      if x.id is not null then
        pe := public.shift_end_ts(x);
        hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
        if now() > pe + interval '60 minutes' then
          update public.time_entries set
            clock_out = greatest(pe, clock_in + interval '1 minute'),
            break_minutes = break_minutes + case when break_started_at is null then 0
                              else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
            break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
          where id = e.id and clock_out is null;
          if found then
            perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
              'Je was vergeten uit te klokken en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt? Laat het de directie weten.', 'mijn');
            n := n + 1;
          end if;
        elsif now() > pe + interval '15 minutes' then
          insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
          if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '.', 'mijn'); end if;
        end if;
      elsif now() > e.clock_in + interval '16 hours' then
        update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
               flags = flags || array['auto_uit'], status = 'pending' where id = e.id and clock_out is null;
        if found then
          perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
          n := n + 1;
        end if;
      end if;
    exception when others then
      raise warning 'run_jobs uitklokken %: %', e.id, sqlerrm;
    end;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur (niet bij verlof of ziek)
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and (r.status = 'approved' or (r.type = 'ziek' and r.status <> 'rejected'))
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date
                                and public.leave_hits(r.from_time, r.to_time, y.start_time, y.end_time)) loop
    begin
      insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
      if found then
        perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
          public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
      end if;
    exception when others then
      raise warning 'run_jobs herinnering %: %', x.id, sqlerrm;
    end;
  end loop;

  -- Ziek zonder einddatum: loopt elke dag door tot 'Ik ben weer beter'
  begin
    update public.requests set end_date = public.today_nl()
     where type = 'ziek' and open_end and status <> 'rejected' and end_date < public.today_nl();
  exception when others then
    raise warning 'run_jobs ziek: %', sqlerrm;
  end;

  -- Lijsten nog niet af: herinnering aan de shiftleader van dienst
  begin
    perform public.lists_reminders();
  exception when others then
    raise warning 'run_jobs lijsten: %', sqlerrm;
  end;

  -- Niet ingeklokt 10 minuten na het begin van de dienst
  begin
    perform public.late_reminders();
  exception when others then
    raise warning 'run_jobs te laat: %', sqlerrm;
  end;

  -- Diploma's die bijna verlopen
  begin
    perform public.cert_reminders();
  exception when others then
    raise warning 'run_jobs diploma: %', sqlerrm;
  end;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  begin
    perform set_config('rooster.via_clock', '1', true);   -- locaties wissen zonder ze in het logboek te zetten
    update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
     where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
    perform set_config('rooster.via_clock', '', true);
    delete from public.audit_log where at < now() - interval '7 years';
    delete from public.notifications where created_at < now() - interval '180 days';
    delete from public.reminder_log where at < now() - interval '30 days';
    -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
    if to_regclass('public.checklist_ticks') is not null then
      delete from public.checklist_ticks where at < now() - interval '2 years';
      delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
      delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
    end if;
    if to_regclass('public.day_reports') is not null then
      delete from public.day_reports where date < public.today_nl() - interval '2 years';
    end if;
  exception when others then
    raise warning 'run_jobs opruimen: %', sqlerrm;
  end;
  return n;
end $$;

create or replace function public.late_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare x record; n int := 0; lead_ids uuid[];
begin
  for x in select y.*, public.shift_start_ts(y) st from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl()
              and public.shift_start_ts(y) between now() - interval '60 minutes' and now() - interval '10 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and (r.status = 'approved' or (r.type = 'ziek' and r.status <> 'rejected'))
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date
                                and public.leave_hits(r.from_time, r.to_time, y.start_time, y.end_time))
              and not exists (select 1 from public.time_entries t where t.employee_id = y.employee_id
                                and t.clock_in between public.shift_start_ts(y) - interval '3 hours' and now()
                                and (t.clock_out is null or t.clock_out > public.shift_start_ts(y))) loop
    insert into public.reminder_log (kind, ref) values ('telaat', x.id) on conflict do nothing;
    continue when not found;
    -- de leiding die nu werkt; is er niemand, dan de directie
    select array_agg(distinct e.id) into lead_ids from public.employees e join public.shifts s on s.employee_id = e.id
     where e.active and e.role in ('manager', 'planner') and e.id <> x.employee_id and s.published
       and s.date between public.today_nl() - 1 and public.today_nl()
       and now() between public.shift_start_ts(s) - interval '30 minutes' and public.shift_end_ts(s);
    if lead_ids is null then
      select array_agg(id) into lead_ids from public.employees where role = 'manager' and active and id <> x.employee_id;
    end if;
    insert into public.notifications (employee_id, title, body, view)
    select l, public.first_name(x.employee_id) || ' is nog niet ingeklokt',
           'Dienst begon om ' || to_char(x.start_time, 'HH24:MI') || coalesce(' · ' || x.position, '') || '. Even bellen?', 'planning'
      from unnest(coalesce(lead_ids, '{}')) l;
    perform public.notify(x.employee_id, 'Je bent nog niet ingeklokt', 'Je dienst begon om ' || to_char(x.start_time, 'HH24:MI') || '. Vergeet niet in te klokken.', 'mijn');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.lists_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare d date := public.business_day(); ds text := d::text; first_start timestamptz; last_end timestamptz;
        ld record; m text; t_at timestamptz; msg text; n int := 0;
begin
  select min(public.shift_start_ts(s)), max(public.shift_end_ts(s)) into first_start, last_end
    from public.shifts s where s.published and s.employee_id is not null and s.date = d;
  if first_start is null then return 0; end if;
  for ld in
    select e.id, min(public.shift_start_ts(s)) st, max(public.shift_end_ts(s)) en
      from public.employees e join public.shifts s on s.employee_id = e.id
     where s.published and s.date = d and e.active and e.role in ('manager', 'planner')
       and not exists (select 1 from public.requests r where r.employee_id = e.id and (r.status = 'approved' or (r.type = 'ziek' and r.status <> 'rejected'))
                        and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and d between r.start_date and r.end_date
                        and public.leave_hits(r.from_time, r.to_time, s.start_time, s.end_time))
     group by e.id
  loop
    foreach m in array array['opening', 'sluiting'] loop
      t_at := case m when 'opening' then greatest(first_start + interval '60 minutes', ld.st + interval '15 minutes')
                     else least(last_end, ld.en) - interval '30 minutes' end;
      continue when now() < t_at or now() > t_at + interval '3 hours' or now() > ld.en + interval '30 minutes';
      select string_agg(x.name || ' (' || x.done || ' van ' || x.total || ')', ', ' order by x.sort, x.name) into msg
        from (
          select c.name, c.sort, its.total,
                 (select count(*) from public.checklist_ticks t
                   where t.checklist_id = c.id and t.period = ds and t.removed_at is null and t.item_id = any(its.ids)) done
            from public.checklists c
            cross join lateral (
              select count(*) total, coalesce(array_agg(it->>'id'), '{}') ids
                from jsonb_array_elements(c.items) it
               where coalesce(it->>'from', '') <= ds and (coalesce(it->>'removed', '') = '' or it->>'removed' > ds)) its
           where c.active
             and (case m when 'opening' then c.moment = 'opening' else c.moment in ('dag', 'sluiting') end)
             and (c.department = '' or exists (select 1 from public.shifts s where s.published and s.date = d
                                                and s.employee_id is not null and s.position = c.department))
        ) x
       where x.total > 0 and x.done < x.total;
      continue when msg is null;
      insert into public.reminder_log (kind, ref) values ('lijsten', md5(ds || m || ld.id::text)::uuid) on conflict do nothing;
      if found then
        perform public.notify(ld.id, case m when 'opening' then 'Openingslijsten nog niet af' else 'Sluitingslijsten nog niet af' end,
                              'Nog open: ' || msg || '.', 'lijsten');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

-- 6. Rest van lopend verlof intrekken: de app rekent de uren die blijven staan uit de geplande diensten (p_hours)
drop function if exists public.request_withdraw(uuid, boolean);
create or replace function public.request_withdraw(p_id uuid, p_keep boolean default false, p_hours numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.requests; t date := (now() at time zone 'Europe/Amsterdam')::date; uren text;
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan verlof intrekken.'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found then raise exception 'Deze aanvraag bestaat niet meer.'; end if;
  if r.status <> 'approved' or r.type = 'ziek' then raise exception 'Alleen goedgekeurd verlof kan worden ingetrokken.'; end if;
  if p_keep then
    update public.requests set cancel_asked_at = null where id = p_id;
    perform public.notify(r.employee_id, 'Verlof blijft staan', public.req_label(r) || ' blijft staan. Vraag de directie als je wilt overleggen.', 'aanvragen');
    return;
  end if;
  if r.end_date < t then raise exception 'Dit verlof is al voorbij en kan niet meer worden ingetrokken.'; end if;
  uren := case when r.type in ('vakantie', 'vrij') then ' De uren staan weer op je saldo.' else '' end;
  if r.start_date < t then
    update public.requests
       set end_date = t - 1, cancel_asked_at = null,
           leave_hours = case when leave_hours is null then null
                              when p_hours is not null then least(leave_hours, greatest(0, round(p_hours, 1)))
                              else round(leave_hours * (t - r.start_date)::numeric / (r.end_date - r.start_date + 1), 1) end
     where id = p_id;
    perform public.notify(r.employee_id, 'Verlof ingetrokken', public.req_label(r) || ': het deel vanaf vandaag is ingetrokken.' || uren, 'aanvragen');
  else
    delete from public.requests where id = p_id;
    perform public.notify(r.employee_id, 'Verlof ingetrokken', public.req_label(r) || ' is ingetrokken.' || uren, 'aanvragen');
  end if;
end $$;
revoke execute on function public.request_withdraw(uuid, boolean, numeric) from public, anon;
grant execute on function public.request_withdraw(uuid, boolean, numeric) to authenticated;

-- 7. Shiftleaders krijgen de Arbeidstijdenwet-waarschuwingen voor jongeren, zonder geboortedatum: alleen een leeftijdsklasse
create or replace function public.team_age_class() returns table (employee_id uuid, cls text)
language sql stable security definer set search_path = public as $$
  select p.employee_id, case when age(public.today_nl(), p.birth_date) < interval '16 years' then '<16' else '16-17' end
    from public.employee_private p
   where public.is_planner() and p.birth_date is not null and age(public.today_nl(), p.birth_date) < interval '18 years'
$$;
revoke execute on function public.team_age_class() from public, anon;
grant execute on function public.team_age_class() to authenticated;

-- ===== update53 =====
create or replace function public.run_jobs() returns int
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; pe timestamptz; n int := 0; hhmm text;
begin
  if not pg_try_advisory_xact_lock(4711) then return 0; end if;   -- draait al (cron of een ander toestel)

  -- 1. Vergeten uit te klokken: herinnering na 15 min; pas 4 uur na de geplande eindtijd automatisch uitklokken (doorwerken blijft dus gewoon mogelijk)
  for e in select * from public.time_entries where clock_out is null loop
    begin
      x := public.entry_shift(e);
      if x.id is not null then
        pe := public.shift_end_ts(x);
        hhmm := to_char(pe at time zone 'Europe/Amsterdam', 'HH24:MI');
        if now() > pe + interval '4 hours' then
          update public.time_entries set
            clock_out = greatest(pe, clock_in + interval '1 minute'),
            break_minutes = break_minutes + case when break_started_at is null then 0
                              else greatest(0, round(extract(epoch from (greatest(pe, break_started_at) - break_started_at)) / 60))::int end,
            break_started_at = null, flags = flags || array['auto_uit'], status = 'pending'
          where id = e.id and clock_out is null;
          if found then
            perform public.notify(e.employee_id, 'Automatisch uitgeklokt',
              'Je stond 4 uur na het einde van je dienst nog ingeklokt en bent uitgeklokt op ' || hhmm || ' (einde dienst). Langer gewerkt of klopt de eindtijd niet? Geef het door bij Mijn uren via ''Tijd klopt niet''.', 'mijn');
            perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' was vergeten uit te klokken en is automatisch uitgeklokt op ' || hhmm || '.', 'klokken');
            n := n + 1;
          end if;
        elsif now() > pe + interval '15 minutes' then
          insert into public.reminder_log (kind, ref) values ('uitklokken', e.id) on conflict do nothing;
          if found then perform public.notify(e.employee_id, 'Vergeet niet uit te klokken', 'Je dienst eindigde om ' || hhmm || '. Werk je langer door? Prima, klok uit zodra je klaar bent.', 'mijn'); end if;
        end if;
      elsif now() > e.clock_in + interval '16 hours' then
        update public.time_entries set clock_out = clock_in + interval '8 hours', break_started_at = null,
               flags = flags || array['auto_uit'], status = 'pending' where id = e.id and clock_out is null;
        if found then
          perform public.notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          perform public.notify_managers('Registratie controleren', public.first_name(e.employee_id) || ' stond langer dan 16 uur ingeklokt zonder dienst.', 'klokken');
          n := n + 1;
        end if;
      end if;
    exception when others then
      raise warning 'run_jobs uitklokken %: %', e.id, sqlerrm;
    end;
  end loop;

  -- 2. Herinnering: dienst begint over ongeveer een uur (niet bij verlof of ziek)
  for x in select y.* from public.shifts y
            where y.published and y.employee_id is not null and y.date between public.today_nl() - 1 and public.today_nl() + 1
              and public.shift_start_ts(y) between now() + interval '45 minutes' and now() + interval '75 minutes'
              and not exists (select 1 from public.requests r where r.employee_id = y.employee_id and (r.status = 'approved' or (r.type = 'ziek' and r.status <> 'rejected'))
                                and r.type in ('vakantie', 'vrij', 'onbeschikbaar', 'ziek') and y.date between r.start_date and r.end_date
                                and public.leave_hits(r.from_time, r.to_time, y.start_time, y.end_time)) loop
    begin
      insert into public.reminder_log (kind, ref) values ('dienst', x.id) on conflict do nothing;
      if found then
        perform public.notify(x.employee_id, 'Je dienst begint om ' || to_char(x.start_time, 'HH24:MI'),
          public.shift_label(x.date, x.start_time, x.end_time) || coalesce(' · ' || x.position, ''), 'mijn');
      end if;
    exception when others then
      raise warning 'run_jobs herinnering %: %', x.id, sqlerrm;
    end;
  end loop;

  -- Ziek zonder einddatum: loopt elke dag door tot 'Ik ben weer beter'
  begin
    update public.requests set end_date = public.today_nl()
     where type = 'ziek' and open_end and status <> 'rejected' and end_date < public.today_nl();
  exception when others then
    raise warning 'run_jobs ziek: %', sqlerrm;
  end;

  -- Lijsten nog niet af: herinnering aan de shiftleader van dienst
  begin
    perform public.lists_reminders();
  exception when others then
    raise warning 'run_jobs lijsten: %', sqlerrm;
  end;

  -- Niet ingeklokt 10 minuten na het begin van de dienst
  begin
    perform public.late_reminders();
  exception when others then
    raise warning 'run_jobs te laat: %', sqlerrm;
  end;

  -- Diploma's die bijna verlopen
  begin
    perform public.cert_reminders();
  exception when others then
    raise warning 'run_jobs diploma: %', sqlerrm;
  end;

  -- 3. Privacy: exacte locaties na 90 dagen wissen (afstand en wifi/gps blijven), oude meldingen opruimen
  begin
    perform set_config('rooster.via_clock', '1', true);   -- locaties wissen zonder ze in het logboek te zetten
    update public.time_entries set in_lat = null, in_lng = null, in_accuracy = null, out_lat = null, out_lng = null, out_accuracy = null
     where clock_in < now() - interval '90 days' and (in_lat is not null or out_lat is not null);
    perform set_config('rooster.via_clock', '', true);
    delete from public.audit_log where at < now() - interval '7 years';
    delete from public.notifications where created_at < now() - interval '180 days';
    delete from public.reminder_log where at < now() - interval '30 days';
    -- Lijsten en registraties: 2 jaar bewaren (HACCP), meldingen (incidenten) 5 jaar; zie privacyverklaring
    if to_regclass('public.checklist_ticks') is not null then
      delete from public.checklist_ticks where at < now() - interval '2 years';
      delete from public.log_entries where kind <> 'melding' and at < now() - interval '2 years';
      delete from public.log_entries where kind = 'melding' and at < now() - interval '5 years';
    end if;
    if to_regclass('public.day_reports') is not null then
      delete from public.day_reports where date < public.today_nl() - interval '2 years';
    end if;
  exception when others then
    raise warning 'run_jobs opruimen: %', sqlerrm;
  end;
  return n;
end $$;

-- ===== Tijd aanpassen door de medewerker (met goedkeuring van de directie) =====
-- Een medewerker past zijn eigen tijden NIET rechtstreeks aan: hij geeft een aanpassing door
-- (request_correction), de directie neemt die over of niet (decide_correction). Alles staat in het logboek.
alter table public.time_entries add column if not exists corr_in timestamptz;
alter table public.time_entries add column if not exists corr_out timestamptz;
alter table public.time_entries add column if not exists corr_break int;
alter table public.time_entries add column if not exists corr_reason text;
alter table public.time_entries add column if not exists corr_status text;
alter table public.time_entries add column if not exists corr_at timestamptz;
alter table public.time_entries add column if not exists break_set boolean not null default false;   -- update 54
alter table public.time_entries drop constraint if exists time_entries_corr_status_chk;
alter table public.time_entries add constraint time_entries_corr_status_chk check (corr_status in ('requested', 'approved', 'rejected', 'closed'));

-- Past de directie een registratie zelf aan (status, tijden of pauze) terwijl er een doorgegeven tijd openstaat,
-- dan is die aanvraag afgehandeld ('closed'), zodat er later niet alsnog oude tijden worden overgenomen
create or replace function public.trg_corr_close() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.corr_status = 'requested' and new.corr_status = 'requested'
     and (new.status is distinct from old.status or new.clock_in is distinct from old.clock_in
          or new.clock_out is distinct from old.clock_out or new.break_minutes is distinct from old.break_minutes
          or new.break_set is distinct from old.break_set) then
    new.corr_status := 'closed';
  end if;
  return new;
end $$;
revoke execute on function public.trg_corr_close() from public, anon, authenticated;
drop trigger if exists time_entries_corr_close on public.time_entries;
create trigger time_entries_corr_close before update on public.time_entries for each row execute function public.trg_corr_close();

-- Werktijd doorgeven: p_entry = bestaande registratie aanpassen, of p_shift = dienst waarvoor je vergat te klokken
create or replace function public.request_correction(p_entry uuid, p_shift uuid, p_in timestamptz, p_out timestamptz, p_break int, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); e public.time_entries; s public.shifts; x public.shifts;
        r text := nullif(trim(coalesce(p_reason, '')), ''); b int := greatest(0, coalesce(p_break, 0)); nid uuid;
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if me is null then raise exception 'Je bent niet ingelogd.'; end if;
  perform pg_advisory_xact_lock(hashtext('corr' || me::text));   -- één aanvraag tegelijk per medewerker
  if r is null or length(r) < 3 then raise exception 'Schrijf kort op waarom de tijd niet klopt.'; end if;
  if length(r) > 300 then raise exception 'De reden is te lang (maximaal 300 tekens).'; end if;
  if p_in is null or p_out is null or p_out <= p_in then raise exception 'De eindtijd moet na de begintijd liggen.'; end if;
  if p_out - p_in > interval '16 hours' then raise exception 'Een werkdag kan niet langer dan 16 uur zijn.'; end if;
  if p_out > now() + interval '5 minutes' then raise exception 'Je kunt geen tijd in de toekomst doorgeven.'; end if;
  if p_in < now() - interval '8 days' then raise exception 'Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.'; end if;
  if b > 180 or b * interval '1 minute' >= p_out - p_in then raise exception 'De pauze klopt niet.'; end if;

  if p_entry is not null then
    select * into e from public.time_entries where id = p_entry for update;
    if e.id is null or e.employee_id <> me then raise exception 'Registratie niet gevonden.'; end if;
    if e.clock_out is null then raise exception 'Je bent nog ingeklokt. Klok eerst uit.'; end if;
    if e.status <> 'pending' then raise exception 'Deze uren zijn al beoordeeld. Vraag het de directie.'; end if;
    if e.corr_status = 'requested' then raise exception 'Je hebt voor deze registratie al een tijd doorgegeven. Wacht op de directie.'; end if;
    if e.clock_in < now() - interval '8 days' then raise exception 'Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.'; end if;
    if abs(extract(epoch from (p_in - e.clock_in))) > 12 * 3600 then raise exception 'De nieuwe tijden horen niet bij deze registratie.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = me and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < p_out and coalesce(t.clock_out, now()) > p_in) then
      raise exception 'Deze tijden overlappen met een andere registratie van je.';
    end if;
    update public.time_entries set corr_in = p_in, corr_out = p_out, corr_break = b, corr_reason = r, corr_status = 'requested', corr_at = now()
     where id = e.id;
    nid := e.id;
  else
    select * into s from public.shifts where id = p_shift;
    if s.id is null or s.employee_id is distinct from me or not s.published then raise exception 'Dienst niet gevonden.'; end if;
    if s.date < public.today_nl() - 7 or public.shift_start_ts(s) > now() then raise exception 'Dit kan alleen voor diensten van de afgelopen 7 dagen.'; end if;
    -- de tijden moeten bij de geplande dienst horen
    if p_in < public.shift_start_ts(s) - interval '3 hours' or p_in >= public.shift_end_ts(s) or p_out <= public.shift_start_ts(s) then
      raise exception 'Deze tijden horen niet bij die dienst (%–%).', to_char(s.start_time, 'HH24:MI'), to_char(s.end_time, 'HH24:MI');
    end if;
    -- per dienst één keer: heb je al een registratie voor deze dienst (ook een afgekeurde), dan loopt het via de directie
    if exists (select 1 from public.time_entries t where t.employee_id = me and (public.entry_shift(t)).id = s.id) then
      raise exception 'Voor deze dienst is al een registratie. Pas die aan met "Tijd klopt niet" of vraag het de directie.';
    end if;
    if exists (select 1 from public.time_entries t where t.employee_id = me and t.status <> 'rejected'
                 and t.clock_in < p_out and coalesce(t.clock_out, now()) > p_in) then
      raise exception 'Je hebt voor deze tijd al een registratie. Pas die aan met "Tijd klopt niet".';
    end if;
    insert into public.time_entries (employee_id, clock_in, clock_out, break_minutes, break_set, flags, reason, status, edited)
    values (me, p_in, p_out, b, true, array['zelf_ingevoerd'], r, 'pending', true)
    returning * into e;
    x := public.entry_shift(e);
    if x.id is distinct from s.id then raise exception 'Deze tijden horen niet bij die dienst.'; end if;
    if e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      update public.time_entries set overtime_status = 'requested', overtime_reason = r where id = e.id;
    end if;
    nid := e.id;
  end if;

  perform public.notify_managers('Werktijd doorgegeven',
    public.first_name(me) || ' geeft werktijden door voor ' || to_char(p_in at time zone 'Europe/Amsterdam', 'DD-MM') || ': '
      || to_char(p_in at time zone 'Europe/Amsterdam', 'HH24:MI') || '–' || to_char(p_out at time zone 'Europe/Amsterdam', 'HH24:MI')
      || '. Bekijk het bij Klokken.', 'klokken');
  return nid;
end $$;
revoke execute on function public.request_correction(uuid, uuid, timestamptz, timestamptz, int, text) from public, anon;
grant execute on function public.request_correction(uuid, uuid, timestamptz, timestamptz, int, text) to authenticated;

-- Directie: doorgegeven tijden overnemen of niet
create or replace function public.decide_correction(p_entry uuid, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; n text := nullif(trim(coalesce(p_note, '')), '');
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if not public.is_manager() then raise exception 'Alleen de directie kan dit.'; end if;
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or e.corr_status is distinct from 'requested' then raise exception 'Er staat geen doorgegeven tijd open.'; end if;
  if p_ok then
    if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = e.employee_id and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < e.corr_out and coalesce(t.clock_out, now()) > e.corr_in) then
      raise exception 'Deze tijden overlappen met een andere registratie.';
    end if;
    update public.time_entries set clock_in = corr_in, clock_out = corr_out, break_minutes = corr_break, break_set = true, break_started_at = null,
           corr_status = 'approved', edited = true
     where id = e.id returning * into e;
    x := public.entry_shift(e);
    if x.id is not null and e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      if e.overtime_status is distinct from 'approved' then
        update public.time_entries set overtime_status = 'requested', overtime_reason = coalesce(overtime_reason, corr_reason) where id = e.id;
      end if;
    elsif e.overtime_status = 'requested' then
      update public.time_entries set overtime_status = null, overtime_reason = null where id = e.id;   -- geen overuren meer
    end if;
    perform public.notify(e.employee_id, 'Werktijd aangepast',
      'Je doorgegeven tijd is overgenomen: ' || to_char(e.clock_in at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') || '–'
        || to_char(e.clock_out at time zone 'Europe/Amsterdam', 'HH24:MI') || '.', 'mijn');
  else
    update public.time_entries set corr_status = 'rejected', manager_note = coalesce(n, manager_note) where id = e.id;
    perform public.notify(e.employee_id, 'Werktijd niet aangepast', coalesce(n, 'De directie heeft je doorgegeven tijd niet overgenomen.'), 'mijn');
  end if;
end $$;
revoke execute on function public.decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.decide_correction(uuid, boolean, text) to authenticated;

-- =====================================================================
--  UPDATE 56
-- =====================================================================
-- Update 56: shiftleaders keuren gewerkte tijden goed of af (niet hun eigen), en nemen doorgegeven tijden over.
-- Ze zien daarvoor de kloktijden van de week, zonder exacte locatie. Lonen en kosten blijven alleen voor de directie.
-- Veilig om vaker uit te voeren.

-- 1. Kloktijden van een week voor directie en shiftleaders (zonder coördinaten)
create or replace function public.lead_entries(p_from date, p_to date) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(t) - 'in_lat' - 'in_lng' - 'in_accuracy' - 'out_lat' - 'out_lng' - 'out_accuracy'
    from public.time_entries t
   where public.is_planner()
     and t.clock_in >= (p_from::timestamp at time zone 'Europe/Amsterdam')
     and t.clock_in < ((p_to + 1)::timestamp at time zone 'Europe/Amsterdam')
   order by t.clock_in
$$;
revoke execute on function public.lead_entries(date, date) from public, anon;
grant execute on function public.lead_entries(date, date) to authenticated;

-- 2. Goedkeuren / afkeuren door een shiftleader (alleen registraties die nog gecontroleerd moeten worden)
create or replace function public.lead_decide_entry(p_entry uuid, p_status text, p_note text default null, p_ot text default null)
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
  if e.clock_out is null then raise exception 'Deze medewerker is nog ingeklokt.'; end if;
  if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld.'; end if;
  if p_status = 'approved' and e.corr_status = 'requested' then raise exception 'Beslis eerst over de doorgegeven tijd.'; end if;
  if p_status = 'approved' and e.overtime_status = 'requested' and p_ot is null then raise exception 'Kies met of zonder overuren.'; end if;
  update public.time_entries
     set status = p_status,
         manager_note = coalesce(n, manager_note),
         overtime_status = case when p_ot is not null and e.overtime_status = 'requested' then p_ot else overtime_status end
   where id = e.id;
end $$;
revoke execute on function public.lead_decide_entry(uuid, text, text, text) from public, anon;
grant execute on function public.lead_decide_entry(uuid, text, text, text) to authenticated;

-- 3. Doorgegeven tijden overnemen: ook shiftleaders (niet voor zichzelf)
create or replace function public.decide_correction(p_entry uuid, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; n text := nullif(trim(coalesce(p_note, '')), '');
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan dit.'; end if;
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or e.corr_status is distinct from 'requested' then raise exception 'Er staat geen doorgegeven tijd open.'; end if;
  if e.employee_id = public.my_employee_id() and not public.is_manager() then raise exception 'Je eigen uren keurt de directie goed.'; end if;
  if p_ok then
    if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = e.employee_id and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < e.corr_out and coalesce(t.clock_out, now()) > e.corr_in) then
      raise exception 'Deze tijden overlappen met een andere registratie.';
    end if;
    update public.time_entries set clock_in = corr_in, clock_out = corr_out, break_minutes = corr_break, break_set = true, break_started_at = null,
           corr_status = 'approved', edited = true
     where id = e.id returning * into e;
    x := public.entry_shift(e);
    if x.id is not null and e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      if e.overtime_status is distinct from 'approved' then
        update public.time_entries set overtime_status = 'requested', overtime_reason = coalesce(overtime_reason, corr_reason) where id = e.id;
      end if;
    elsif e.overtime_status = 'requested' then
      update public.time_entries set overtime_status = null, overtime_reason = null where id = e.id;   -- geen overuren meer
    end if;
    perform public.notify(e.employee_id, 'Werktijd aangepast',
      'Je doorgegeven tijd is overgenomen: ' || to_char(e.clock_in at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') || '–'
        || to_char(e.clock_out at time zone 'Europe/Amsterdam', 'HH24:MI') || '.', 'mijn');
  else
    update public.time_entries set corr_status = 'rejected', manager_note = coalesce(n, manager_note) where id = e.id;
    perform public.notify(e.employee_id, 'Werktijd niet aangepast', coalesce(n, 'Je doorgegeven tijd is niet overgenomen.'), 'mijn');
  end if;
end $$;
revoke execute on function public.decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.decide_correction(uuid, boolean, text) to authenticated;

-- 4. Shiftleaders krijgen ook een melding als iemand werktijden doorgeeft (niet over zichzelf)
create or replace function public.trg_notify_leads() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' and 'zelf_ingevoerd' = any(coalesce(new.flags, '{}')))
     or (tg_op = 'UPDATE' and new.corr_status = 'requested' and old.corr_status is distinct from 'requested') then
    insert into public.notifications (employee_id, title, body, view)
    select p.id, 'Werktijd doorgegeven',
           public.first_name(new.employee_id) || ' geeft werktijden door voor '
             || to_char(coalesce(new.corr_in, new.clock_in) at time zone 'Europe/Amsterdam', 'DD-MM') || ': '
             || to_char(coalesce(new.corr_in, new.clock_in) at time zone 'Europe/Amsterdam', 'HH24:MI') || '–'
             || to_char(coalesce(new.corr_out, new.clock_out) at time zone 'Europe/Amsterdam', 'HH24:MI') || '. Bekijk het bij Klokken.',
           'klokken'
      from public.employees p
     where p.role = 'planner' and p.active and p.id <> new.employee_id;
  end if;
  return null;
end $$;
drop trigger if exists time_entries_notify_leads on public.time_entries;
create trigger time_entries_notify_leads after insert or update of corr_status on public.time_entries
  for each row execute function public.trg_notify_leads();

-- =====================================================================
--  UPDATE 57
-- =====================================================================
-- Update 57: na controle. Shiftleaders zien ook geen afstand tot de zaak meer, en beslissen niet over uren van de directie.
-- Veilig om vaker uit te voeren.

-- 1. Kloktijden van een week voor directie en shiftleaders (zonder coördinaten)
create or replace function public.lead_entries(p_from date, p_to date) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(t) - 'in_lat' - 'in_lng' - 'in_accuracy' - 'out_lat' - 'out_lng' - 'out_accuracy' - 'in_distance_m' - 'out_distance_m'
    from public.time_entries t
   where public.is_planner()
     and t.clock_in >= (p_from::timestamp at time zone 'Europe/Amsterdam')
     and t.clock_in < ((p_to + 1)::timestamp at time zone 'Europe/Amsterdam')
   order by t.clock_in
$$;
revoke execute on function public.lead_entries(date, date) from public, anon;
grant execute on function public.lead_entries(date, date) to authenticated;

-- 2. Goedkeuren / afkeuren door een shiftleader (alleen registraties die nog gecontroleerd moeten worden)
create or replace function public.lead_decide_entry(p_entry uuid, p_status text, p_note text default null, p_ot text default null)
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
         overtime_status = case when p_ot is not null and e.overtime_status = 'requested' then p_ot else overtime_status end
   where id = e.id;
end $$;
revoke execute on function public.lead_decide_entry(uuid, text, text, text) from public, anon;
grant execute on function public.lead_decide_entry(uuid, text, text, text) to authenticated;

-- 3. Doorgegeven tijden overnemen: ook shiftleaders (niet voor zichzelf)
create or replace function public.decide_correction(p_entry uuid, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.time_entries; x public.shifts; n text := nullif(trim(coalesce(p_note, '')), '');
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan dit.'; end if;
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or e.corr_status is distinct from 'requested' then raise exception 'Er staat geen doorgegeven tijd open.'; end if;
  if e.employee_id = public.my_employee_id() and not public.is_manager() then raise exception 'Je eigen uren keurt de directie goed.'; end if;
  if not public.is_manager() and exists (select 1 from public.employees m where m.id = e.employee_id and m.role = 'manager') then
    raise exception 'Uren van de directie keurt de directie goed.';
  end if;
  if p_ok then
    if e.status <> 'pending' then raise exception 'Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = e.employee_id and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < e.corr_out and coalesce(t.clock_out, now()) > e.corr_in) then
      raise exception 'Deze tijden overlappen met een andere registratie.';
    end if;
    update public.time_entries set clock_in = corr_in, clock_out = corr_out, break_minutes = corr_break, break_set = true, break_started_at = null,
           corr_status = 'approved', edited = true
     where id = e.id returning * into e;
    x := public.entry_shift(e);
    if x.id is not null and e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      if e.overtime_status is distinct from 'approved' then
        update public.time_entries set overtime_status = 'requested', overtime_reason = coalesce(overtime_reason, corr_reason) where id = e.id;
      end if;
    elsif e.overtime_status = 'requested' then
      update public.time_entries set overtime_status = null, overtime_reason = null where id = e.id;   -- geen overuren meer
    end if;
    perform public.notify(e.employee_id, 'Werktijd aangepast',
      'Je doorgegeven tijd is overgenomen: ' || to_char(e.clock_in at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') || '–'
        || to_char(e.clock_out at time zone 'Europe/Amsterdam', 'HH24:MI') || '.', 'mijn');
  else
    update public.time_entries set corr_status = 'rejected', manager_note = coalesce(n, manager_note) where id = e.id;
    perform public.notify(e.employee_id, 'Werktijd niet aangepast', coalesce(n, 'Je doorgegeven tijd is niet overgenomen.'), 'mijn');
  end if;
end $$;
revoke execute on function public.decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.decide_correction(uuid, boolean, text) to authenticated;


-- Update 58: checklists ook in het Engels. Optionele Engelse naam per lijst (name_en) en per onderdeel (label_en in items).
-- Wie de app in het Engels heeft, ziet de Engelse tekst; is die leeg, dan het Nederlands. Veilig om vaker uit te voeren.

alter table public.checklists add column if not exists name_en text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'checklists_name_en_len') then
    alter table public.checklists add constraint checklists_name_en_len check (name_en is null or length(name_en) between 1 and 80);
  end if;
end $$;

-- Vertaling van de standaardlijsten, eenmalig (alleen waar nog geen Engelse tekst staat; eigen aanpassingen blijven staan)
with names(nl, en) as (values
  ('Opening bediening', 'Opening – floor'),
  ('Sluiting bediening', 'Closing – floor'),
  ('Opening keuken', 'Opening – kitchen'),
  ('Sluiting keuken', 'Closing – kitchen'),
  ('Opening bar', 'Opening – bar'),
  ('Sluiting bar', 'Closing – bar'),
  ('Opening afwas', 'Opening – dishwashing'),
  ('Sluiting afwas', 'Closing – dishwashing'),
  ('Temperaturen opening', 'Temperatures – opening'),
  ('Temperaturen sluiting', 'Temperatures – closing'),
  ('Weekschoonmaak', 'Weekly cleaning'),
  ('Maandschoonmaak', 'Monthly cleaning')
), tr(nl, en) as (values
  ('Alarm uit, rondje gelopen, geen bijzonderheden', 'Alarm off, walked a round, nothing unusual'),
  ('Lichten en muziek aan (juiste volume)', 'Lights and music on (right volume)'),
  ('Zaal op temperatuur, ventilatie aan', 'Dining room at temperature, ventilation on'),
  ('Entree, ramen en terras toonbaar', 'Entrance, windows and terrace presentable'),
  ('Vloer schoon, niets onder de tafels', 'Floor clean, nothing under the tables'),
  ('Tafels ingedekt; bestek en glazen tegen het licht gecontroleerd', 'Tables set; cutlery and glasses checked against the light'),
  ('Tafels recht en wiebelen niet', 'Tables straight and not wobbling'),
  ('Tafelindeling klopt met de reserveringen', 'Table plan matches the reservations'),
  ('Kaarsen, bloemen en decoratie verzorgd', 'Candles, flowers and decoration taken care of'),
  ('Menukaarten en wijnkaart schoon en actueel', 'Menus and wine list clean and up to date'),
  ('Servicestations aangevuld (bestek, servetten, borden)', 'Service stations restocked (cutlery, napkins, plates)'),
  ('Water, karaffen en ijs klaar', 'Water, carafes and ice ready'),
  ('Allergeenprikkers, bonnen en pennen aanwezig', 'Allergen picks, order pads and pens available'),
  ('Reserveringslijst doorgenomen, bijzonderheden gemarkeerd', 'Reservation list reviewed, special notes marked'),
  ('Kassa aan, bonrol vol, pinautomaten getest', 'Till on, receipt roll full, card terminals tested'),
  ('Kasgeld geteld', 'Cash float counted'),
  ('Telefoon opneembaar, voicemail afgeluisterd', 'Phone ready to answer, voicemail checked'),
  ('Toiletten schoon en aangevuld', 'Toilets clean and restocked'),
  ('Laatste gasten weg; toiletten en terras gecontroleerd', 'Last guests gone; toilets and terrace checked'),
  ('Tafels afgeruimd, afgenomen en ingedekt', 'Tables cleared, wiped and set'),
  ('Vloer geveegd en gedweild', 'Floor swept and mopped'),
  ('Kaarsen uit, bloemen water gegeven', 'Candles out, flowers watered'),
  ('Menukaarten afgenomen en opgeborgen', 'Menus wiped and put away'),
  ('Servicestations leeg, schoon en aangevuld', 'Service stations emptied, cleaned and restocked'),
  ('Karaffen en koelers schoon, omgekeerd drogen', 'Carafes and coolers clean, drying upside down'),
  ('Vuile was in de waszak', 'Dirty laundry in the laundry bag'),
  ('Alle tafels afgesloten, geen open bonnen', 'All tables closed in the till, no open bills'),
  ('Dagafsluiting (Z-rapport) gedraaid', 'End-of-day report (Z report) run'),
  ('Kas geteld, verschil doorgegeven', 'Cash counted, any difference reported'),
  ('Pinautomaten aan de lader', 'Card terminals on the charger'),
  ('Toiletten eindschoonmaak en aangevuld', 'Toilets final clean and restocked'),
  ('Terrasmeubilair opgeborgen', 'Terrace furniture put away'),
  ('Frituur knop meterkast uit', 'Fryer switch in the fuse box off'),
  ('Ramen en deuren op slot, nooduitgangen dicht', 'Windows and doors locked, emergency exits closed'),
  ('Muziek en lichten uit', 'Music and lights off'),
  ('Gevonden voorwerpen opgeborgen', 'Lost and found items stored'),
  ('Afzuiging aan vóór het aansteken van gas', 'Extractor on before lighting the gas'),
  ('Apparatuur opgestart en werkt (oven, fornuis, plancha, friteuse, vaatwasser)', 'Equipment started and working (oven, stove, plancha, fryer, dishwasher)'),
  ('Nooduitgang en blusdeken vrij', 'Emergency exit and fire blanket clear'),
  ('Houdbaarheid koelingen gecontroleerd, verlopen weg (waste)', 'Fridge dates checked, expired items thrown out (waste)'),
  ('Prikthermometer schoon en werkt', 'Probe thermometer clean and working'),
  ('Handenwasplaats: zeep, papier, desinfectie', 'Hand wash station: soap, paper, sanitiser'),
  ('Werkbanken, planken en messen schoon en gedesinfecteerd', 'Work benches, boards and knives clean and sanitised'),
  ('Iedereen in schone keukenkleding, lang haar vast, geen sieraden', 'Everyone in clean kitchen clothes, long hair tied up, no jewellery'),
  ('Gezondheidscheck: niemand met diarree, braken, koorts of open wond', 'Health check: nobody with diarrhoea, vomiting, fever or an open wound'),
  ('Reserveringen en allergieën doorgenomen', 'Reservations and allergies reviewed'),
  ('Mise-en-place-lijsten per partie klaar', 'Mise en place lists ready per section'),
  ('Leveringen van vandaag bekend', 'Today''s deliveries known'),
  ('Mise-en-place afgedekt, gelabeld en in de koeling', 'Mise en place covered, labelled and in the fridge'),
  ('Terugkoelen gestart en geregistreerd', 'Cooling down started and recorded'),
  ('Niets buiten de koeling', 'Nothing left outside the fridge'),
  ('Waste van vandaag geregistreerd', 'Today''s waste recorded'),
  ('Werkbanken, koelwerkbanken en planken schoon en gedesinfecteerd', 'Work benches, fridge counters and boards clean and sanitised'),
  ('Fornuis, plancha en salamander ontvet', 'Stove, plancha and salamander degreased'),
  ('Oven/combisteamer reinigingsprogramma gedraaid', 'Oven/combi steamer cleaning programme run'),
  ('Friteuse: olie gecontroleerd/gefilterd, afgedekt', 'Fryer: oil checked/filtered, covered'),
  ('Vloer geveegd, gedweild, putjes leeg', 'Floor swept, mopped, drains emptied'),
  ('Afval en glas weg, bakken schoon', 'Waste and glass out, bins clean'),
  ('Vaatwasser leeg, filters schoon, deur open', 'Dishwasher empty, filters clean, door open'),
  ('Gas dicht, apparatuur uit (behalve koeling)', 'Gas off, equipment off (except refrigeration)'),
  ('Koelingen en vriezers goed dicht', 'Fridges and freezers properly closed'),
  ('Afzuiging uit', 'Extractor off'),
  ('Achterdeur op slot', 'Back door locked'),
  ('Bestellingen verstuurd', 'Orders sent'),
  ('Overdracht naar de volgende dienst doorgegeven', 'Handover to the next shift passed on'),
  ('Koelingen aangevuld (FIFO)', 'Fridges restocked (FIFO)'),
  ('Open flessen gecontroleerd op datum en geproefd', 'Open bottles checked for date and tasted'),
  ('Garnituren vers gesneden, afgedekt, gelabeld', 'Garnishes freshly cut, covered, labelled'),
  ('IJsbak vol, schone schep in de bak', 'Ice bin full, clean scoop in the bin'),
  ('Glaswerk gepoetst en op de vaste plek', 'Glassware polished and in its usual place'),
  ('Eerste bier getapt en geproefd, lekbak schoon', 'First beer poured and tasted, drip tray clean'),
  ('Koffiemachine warm, eerste espresso geproefd', 'Coffee machine warm, first espresso tasted'),
  ('Melk, thee, suiker aangevuld', 'Milk, tea, sugar restocked'),
  ('Kassa en pin aan de bar werken', 'Till and card terminal at the bar working'),
  ('Werkblad schoon en leeg', 'Counter clean and empty'),
  ('Open flessen afgesloten en gelabeld met openingsdatum', 'Open bottles closed and labelled with opening date'),
  ('Garnituren weg of afgedekt en gelabeld', 'Garnishes thrown out or covered and labelled'),
  ('Koelingen aangevuld voor morgen', 'Fridges restocked for tomorrow'),
  ('Koffiemachine gereinigd (backflush, stoompijpje, bakjes)', 'Coffee machine cleaned (backflush, steam wand, trays)'),
  ('Glazenspoelmachine leeg en schoon', 'Glass washer empty and clean'),
  ('Tapkranen afgenomen, lekbak schoon, kranen dicht', 'Beer taps wiped, drip tray clean, taps closed'),
  ('IJsbak leeg en schoon', 'Ice bin empty and clean'),
  ('Werkblad, spoelbak en vloer achter de bar schoon', 'Counter, sink and floor behind the bar clean'),
  ('Breuk en derving geregistreerd', 'Breakage and waste recorded'),
  ('Bestellijst bar bijgewerkt', 'Bar order list updated'),
  ('Vaatwasser aangezet en laten opwarmen vóór de eerste lading', 'Dishwasher switched on and warmed up before the first load'),
  ('Temperatuur op het display gecontroleerd (wassen ± 60 °C, naspoelen ± 82 °C)', 'Temperature on the display checked (wash ± 60 °C, rinse ± 82 °C)'),
  ('Zeep en naglansmiddel voldoende', 'Enough detergent and rinse aid'),
  ('Rekken, korven en schone doeken klaar', 'Racks, baskets and clean cloths ready'),
  ('Spoelbak en voorspoeldouche schoon', 'Sink and pre-rinse spray clean'),
  ('Afvalbakken leeg met nieuwe zak', 'Bins empty with a new bag'),
  ('Handenwasplaats: zeep, papier', 'Hand wash station: soap, paper'),
  ('Alle vaat schoon en op de vaste plek', 'All dishes clean and in their usual place'),
  ('Vaatwasser leeg, filters en zeven schoon, deur open', 'Dishwasher empty, filters and strainers clean, door open'),
  ('Machine van buiten afgenomen', 'Outside of the machine wiped'),
  ('Spoelbakken en werkbank schoon en gedesinfecteerd', 'Sinks and work bench clean and sanitised'),
  ('Afval, glas en karton weg, bakken schoon', 'Waste, glass and cardboard out, bins clean'),
  ('Vloer geveegd en gedweild, putjes leeg', 'Floor swept and mopped, drains emptied'),
  ('Vuile doeken en schorten in de was', 'Dirty cloths and aprons in the laundry'),
  ('K1 Koelcel', 'K1 Walk-in fridge'),
  ('K2 Koelwerkbank keuken', 'K2 Kitchen fridge counter'),
  ('K3 Koeling bar', 'K3 Bar fridge'),
  ('V1 Vriezer', 'V1 Freezer'),
  ('Koelcellen en koelwerkbanken leeg en grondig schoon', 'Walk-in fridges and fridge counters emptied and deep cleaned'),
  ('Oven/combisteamer grondig', 'Oven/combi steamer deep clean'),
  ('Filters afzuigkap in de vaatwasser', 'Extractor hood filters through the dishwasher'),
  ('Wanden en tegels keuken', 'Kitchen walls and tiles'),
  ('Afvalbakken uitgespoten', 'Bins hosed out'),
  ('Droge opslag: schappen en vloer', 'Dry storage: shelves and floor'),
  ('Barkoelingen uitgenomen en schoon', 'Bar fridges emptied and cleaned'),
  ('IJsmachine gereinigd', 'Ice machine cleaned'),
  ('Flessen en spiritrekken stofvrij', 'Bottles and spirit racks dust-free'),
  ('Ramen en deuren volledig', 'Windows and doors, fully'),
  ('Lampen, lijsten en vensterbanken stofvrij', 'Lamps, frames and window sills dust-free'),
  ('Vriezers ontdooid en schoon', 'Freezers defrosted and clean'),
  ('Afzuigkap afgenomen', 'Extractor hood wiped'),
  ('Vaatwasser ontkalkt', 'Dishwasher descaled'),
  ('IJsmachine gedesinfecteerd', 'Ice machine sanitised')
)
update public.checklists c
   set name_en = coalesce(c.name_en, (select n.en from names n where n.nl = trim(c.name))),
       items = (select jsonb_agg(case when a.it ? 'label_en' or t.en is null then a.it else a.it || jsonb_build_object('label_en', t.en) end order by a.o)
                  from jsonb_array_elements(c.items) with ordinality a(it, o)
                  left join tr t on t.nl = trim(a.it->>'label'))
 where jsonb_typeof(c.items) = 'array' and jsonb_array_length(c.items) > 0
   and not exists (select 1 from public.checklists x where x.name_en is not null);   -- alleen de eerste keer: later gewiste vertalingen komen niet terug

-- Update 59: kaart als tekst met de originele pdf eronder
alter table public.menu_cards add column if not exists show_pdf boolean not null default false;

-- Kaasplateau voor de bediening: tekst met de pdf (map kaarten/) eronder. Eenmalig, alleen als hij er nog niet staat.
insert into public.menu_cards (title, sort, file_path, file_name, file_type, show_pdf, items)
select 'Kaasplateau', 4, 'static:kaarten/Lilou-kaasplateau-team.pdf', 'Lilou-kaasplateau-team.pdf', 'application/pdf', true, '[{"group": "Kaasplateau", "section": "De route", "sub": "", "name": "Vijf kazen, één route", "tag": "", "lines": ["Leg de kazen vanaf twaalf uur met de klok mee, van mild naar krachtig, gezien vanaf de gast.", "De ronde tafelkaart ligt naast het bord en wijst de weg. Jij vertelt het verhaal in dezelfde volgorde."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "1 Red Leicester", "tag": "mild", "lines": ["Engeland · koemelk", "Zo vertel je hem: een Engelse koemelkkaas, mild, licht zoet en nootachtig.", "Als de gast vraagt waarom hij oranje is: door annatto, een natuurlijke kleurstof uit de zaden van de achiote-struik."], "price": "", "allergens": "Melk"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "2 Morbier AOP", "tag": "", "lines": ["Franse Jura · rauwe koemelk", "Zo vertel je hem: smeuïge kaas van rauwe koemelk uit de Jura. Let op het donkere streepje.", "Als de gast vraagt wat dat streepje is: vroeger strooiden boeren as over de wrongel van de ochtend, tot de avondmelk erbij kwam. Nu is het plantaardige kool."], "price": "", "allergens": "Melk (rauwe melk)"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "3 Testun al Barolo", "tag": "", "lines": ["Piemonte", "Zo vertel je hem: gerijpt onder de schillen van de Nebbiolo-druif. Daardoor fruitig, met een wijnaroma.", "Als de gast vraagt wat Testun betekent: Piëmontees dialect voor koppig. Een stevige kaas met karakter."], "price": "", "allergens": "Melk"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "4 Langres AOP", "tag": "", "lines": ["Champagne · koemelk", "Zo vertel je hem: romige kaas met een gewassen korst. Het kuiltje bovenop heet de fontaine.", "Als de gast vraagt waarom dat kuiltje er is: de kaas wordt tijdens het rijpen niet gekeerd, dus het midden zakt in. Sommigen schenken er een scheutje champagne in."], "price": "", "allergens": "Melk"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "5 Époisses Berthaut AOP", "tag": "krachtig", "lines": ["Bourgogne · koemelk", "Zo vertel je hem: de krachtigste van het plateau. De korst wordt gewassen met Marc de Bourgogne.", "Als de gast vraagt waarom hij zo sterk ruikt: de korst wordt tijdens het rijpen steeds opnieuw gewassen met marc. Dat geeft de oranje korst en het krachtige aroma."], "price": "", "allergens": "Melk"}, {"group": "Kaasplateau", "section": "Aan tafel", "sub": "", "name": "Het praatje · 20 seconden", "tag": "", "lines": ["“Dit is onze kaasroute, van mild naar krachtig. U begint bovenaan met de Red Leicester, mild en nootachtig, en proeft dan met de klok mee. Na de Morbier met het donkere streepje volgt de Testun, gerijpt onder de druivenschillen van de Nebbiolo. We eindigen romig met de Langres en krachtig met de Époisses. Eet smakelijk.”"], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Aan tafel", "sub": "", "name": "Druk aan tafel?", "tag": "", "lines": ["Houd het op één zin: “Van mild naar krachtig: begint u bovenaan en proef met de klok mee.” De tafelkaart vertelt de rest."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Op temperatuur", "tag": "", "lines": ["Haal de kazen 30 tot 45 minuten voor serveren uit de koeling."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Kaas 1 op twaalf uur", "tag": "", "lines": ["Aan de kant van het bord die van de gast af wijst."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Eigen mes per kaas", "tag": "", "lines": ["Zo blijft de krachtige Époisses uit de mildere kazen."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Tafelkaart erbij", "tag": "", "lines": ["Rechtop naast het bord."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Allergenen", "sub": "", "name": "Melk", "tag": "", "lines": ["Alle vijf de kazen bevatten melk (lactose).", "Morbier AOP is van rauwe melk. Zwanger of twijfel? Altijd even overleggen met de keuken."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Allergenen", "sub": "", "name": "Vegetarisch?", "tag": "", "lines": ["Check het stremsel bij de keuken voordat je het plateau aanbiedt."], "price": "", "allergens": ""}]'::jsonb
where not exists (select 1 from public.menu_cards where file_path = 'static:kaarten/Lilou-kaasplateau-team.pdf');

-- ===== Update 60: cijfers voor shiftleaders zonder lonen =====
-- Update 60: shiftleaders zien dezelfde cijfers als de directie, maar geen lonen.
-- team_costs() rekent op de server de personeelskosten uit, per dag en per functie, gepland en gewerkt.
-- Uurlonen verlaten de database niet; alleen totalen. Zelfde regels als de app (costOf, loonkosten, paidSpan):
-- standaardpauze, avond/nacht/zondag/feestdag-toeslag (hoogste telt), vakantiegeld, werkgeverslasten,
-- planning is leidend (vroeg in- of laat uitklokken telt niet, tenzij overuren goedgekeurd).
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

-- ===== update62 =====
-- Update 62: vast maandloon (bijv. directie), naast of in plaats van een uurloon
-- Staat in employee_private: alleen de directie (en de medewerker zelf) ziet het. Telt niet mee in de totalen voor shiftleaders.
alter table public.employee_private add column if not exists monthly_salary numeric(10, 2);

-- ===== update63 =====
-- Update 63: goedgekeurde overuren afronden op de dichtstbijzijnde stap (ook 5 minuten: 23:42 → 23:40, 23:43 → 23:45)
-- Naar beide kanten, zodat het eerlijk is: wat je goedkeurt, betaal je.
alter table public.settings drop constraint if exists settings_overtime_round_check;
alter table public.settings add constraint settings_overtime_round_check check (overtime_round in (0, 5, 15, 30));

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
             then pe + (round(floor(extract(epoch from cout - pe) / 60) / coalesce(st.overtime_round, 30)) * coalesce(st.overtime_round, 30)) * interval '1 minute'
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

-- ===== update64 =====
-- Update 64: goedgekeurde overuren weer altijd naar beneden afronden (bijv. per 5 minuten: 23:44 → 23:40),
-- zodat wachten met uitklokken niets oplevert. En: beschikbaarheid doorgeven alleen voor oproep- en nulurenkrachten;
-- vaste medewerkers werken volgens het rooster en vragen vrij aan via Verlof.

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
             then pe + (floor(floor(extract(epoch from cout - pe) / 60) / coalesce(st.overtime_round, 30)) * coalesce(st.overtime_round, 30)) * interval '1 minute'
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

create or replace function public.trg_availability_flex() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user <> 'authenticated' or public.is_manager() then return new; end if;
  if not exists (select 1 from public.employees e where e.id = new.employee_id and e.contract_type in ('nuluren', 'oproep')) then
    raise exception 'Met een vast contract geef je geen beschikbaarheid door. Kun je een keer niet? Vraag vrij aan via Verlof.';
  end if;
  return new;
end $$;
drop trigger if exists availability_flex_only on public.availability;
create trigger availability_flex_only before insert or update on public.availability for each row execute function public.trg_availability_flex();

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

-- Update 66: tweede controleronde beveiliging
-- 1. Shiftleaders: kosten met één gemiddeld uurloon van het team. Zo valt er uit geen enkele dienst een persoonlijk loon af te leiden.
-- 2. Shiftleader: eigen dienst van vandaag ook niet via publiceren/concept; diensten die al afgelopen zijn past de directie aan.
-- 3. Publiceren door een shiftleader: alleen vanaf vandaag, niet de eigen dienst van vandaag.
-- 4. Geboortedatum: zelf invullen kan één keer; wijzigen doet de directie (leeftijdsregels en jeugdloon hangen ervan af).

-- 1. team_costs
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.team_costs(date, date)'::regprocedure) into d;
  if position('avgw numeric' in d) > 0 then return; end if;
  n := replace(d, $x$tz text := 'Europe/Amsterdam';$x$, $x$tz text := 'Europe/Amsterdam'; avgw numeric;$x$);
  n := replace(n, $x$  select * into st from public.settings where id = 1;$x$,
    $x$  select * into st from public.settings where id = 1;
  -- shiftleader: één gemiddeld uurloon (van minstens 3 mensen), nooit een persoonlijk loon
  select case when count(*) >= 3 then avg(p.hourly_wage) end into avgw
    from public.employee_private p join public.employees e on e.id = p.employee_id where e.active and p.hourly_wage > 0;$x$);
  n := replace(n, 'select sh1.*, ep.hourly_wage w,', 'select sh1.*, case when mgr then ep.hourly_wage when ep.hourly_wage > 0 then avgw end w,');
  if position('avgw numeric' in n) = 0 or position('into avgw' in n) = 0 or position('then avgw end w' in n) = 0 then
    raise exception 'team_costs: tekst niet gevonden';
  end if;
  execute n;
end $$;

-- 2. shiftleader-slot op diensten
create or replace function public.trg_shift_lead_guard() returns trigger
language plpgsql set search_path = public as $$
declare t date := (now() at time zone 'Europe/Amsterdam')::date; me uuid; chg boolean;
begin
  if current_user <> 'authenticated' or not public.is_planner() or public.is_manager() then return coalesce(new, old); end if;
  me := public.my_employee_id();
  if (tg_op <> 'INSERT' and old.date < t) or (tg_op <> 'DELETE' and new.date < t) then
    raise exception 'Diensten in het verleden past de directie aan.';
  end if;
  -- wat voor de uren telt: wie, wanneer, pauze en of de dienst gepubliceerd is (een notitie mag altijd)
  chg := tg_op <> 'UPDATE' or (new.employee_id, new.start_time, new.end_time, new.date, new.break_minutes, new.published)
           is distinct from (old.employee_id, old.start_time, old.end_time, old.date, old.break_minutes, old.published);
  if chg and ((tg_op <> 'INSERT' and (((old.date + old.end_time) + case when old.end_time <= old.start_time then interval '1 day' else interval '0' end) at time zone 'Europe/Amsterdam') <= now()) or (tg_op <> 'DELETE' and (((new.date + new.end_time) + case when new.end_time <= new.start_time then interval '1 day' else interval '0' end) at time zone 'Europe/Amsterdam') <= now())) then
    raise exception 'Deze dienst is al afgelopen. Dat past de directie aan.';
  end if;
  if tg_op = 'UPDATE' and ((old.date + old.start_time) at time zone 'Europe/Amsterdam') <= now() and (new.employee_id, new.start_time, new.date) is distinct from (old.employee_id, old.start_time, old.date) then
    raise exception 'Deze dienst is al begonnen. Alleen de eindtijd kun je nog aanpassen.';
  end if;
  if (tg_op = 'INSERT' and new.employee_id = me and new.date = t)
     or (tg_op = 'UPDATE' and chg and (old.employee_id = me or new.employee_id = me) and (old.date = t or new.date = t))
     or (tg_op = 'DELETE' and old.employee_id = me and old.date = t) then
    raise exception 'Je eigen dienst van vandaag past de directie aan.';
  end if;
  return coalesce(new, old);
end $$;

-- 3. publiceren
create or replace function public.publish_week(p_from date, p_to date) returns int
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; r record; n_open int; mgr boolean := public.is_manager(); me uuid := public.my_employee_id();
begin
  if not public.is_planner() then raise exception 'Alleen de directie of een shiftleader kan publiceren.'; end if;
  perform set_config('rooster.skip_notify', '1', true);
  with upd as (update public.shifts set published = true
                where date between p_from and p_to and not published
                  and (mgr or (date >= public.today_nl() and not (date = public.today_nl() and employee_id is not distinct from me)))   -- shiftleader: niet het verleden, niet de eigen dienst van vandaag
                returning id)
  select array_agg(id) into ids from upd;
  if ids is null then return 0; end if;
  for r in select employee_id, count(*) n from public.shifts where id = any(ids) and employee_id is not null group by employee_id loop
    perform public.notify(r.employee_id, 'Je rooster voor week ' || extract(week from p_from)::int || ' staat klaar',
      'Je hebt ' || r.n || ' nieuwe dienst' || case when r.n > 1 then 'en' else '' end || '. Tik om je rooster te bekijken.', 'mijn');
  end loop;
  select count(*) into n_open from public.shifts where id = any(ids) and employee_id is null;
  if n_open > 0 then
    perform public.notify_team('Open dienst' || case when n_open > 1 then 'en' else '' end || ' beschikbaar',
      n_open || ' open dienst' || case when n_open > 1 then 'en' else '' end || ' in week ' || extract(week from p_from)::int || '. Meld je aan!', 'diensten');
  end if;
  return array_length(ids, 1);
end $$;
revoke execute on function public.publish_week(date, date) from public, anon;
grant execute on function public.publish_week(date, date) to authenticated;

-- 4. geboortedatum: één keer zelf invullen
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.save_my_profile(text, date, jsonb, text, boolean)'::regprocedure) into d;
  if position('wijzigt de directie' in d) > 0 then return; end if;
  n := replace(d, $x$  if p_shirt is not null and p_shirt not in$x$,
    $x$  if exists (select 1 from public.employee_private where employee_id = me and birth_date is not null and birth_date <> p_birth) then
    raise exception 'Je geboortedatum wijzigt de directie. Klopt hij niet? Geef het door.';
  end if;
  if p_shirt is not null and p_shirt not in$x$);
  if n = d then raise exception 'save_my_profile: tekst niet gevonden'; end if;
  execute n;
end $$;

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

-- Update 68: kaasplateau, nieuwe kazen (Pierre Robert, Délice de Poitou, Le Phébus, Comté, Achelse Blauwe).
-- De pdf in de map kaarten/ is vervangen (zelfde naam); hier de tekst die in de app boven de pdf staat.
update public.menu_cards set items = $kaas$[{"group": "Kaasplateau", "section": "De route", "sub": "", "name": "Vijf kazen, één route", "tag": "", "lines": ["Leg de kazen vanaf twaalf uur met de klok mee, van mild naar krachtig, gezien vanaf de gast.", "De ronde tafelkaart ligt naast het bord en wijst de weg. Jij vertelt het verhaal in dezelfde volgorde."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "1 Pierre Robert", "tag": "mild", "lines": ["Brie · koemelk", "Zo vertel je hem: een triple-crème, zacht, romig en fris. De mildste van het plateau.", "Als de gast vraagt waarom hij zo romig is: hij is gemaakt van room die overblijft bij de brie de Meaux, verrijkt met crème fraîche."], "price": "", "allergens": "Melk"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "2 Délice de Poitou", "tag": "", "lines": ["Loire · geitenmelk", "Zo vertel je hem: een geitenkaasje, gerijpt in houtskool met een snufje zout. Licht citrus, met noot en kruiden.", "Als de gast vraagt naar de grijze korst: dat is houtskool. Daarin rijpt de kaas zo'n acht weken."], "price": "", "allergens": "Melk (geitenmelk)"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "3 Le Phébus", "tag": "", "lines": ["Pyreneeën · rauwe koemelk", "Zo vertel je hem: een tomme van rauwe koemelk, vier maanden gerijpt. Romig, met aardse tonen van champignon.", "Als de gast vraagt wat rauwmelks betekent: de melk is niet gepasteuriseerd. Dat geeft de kaas meer smaak en karakter."], "price": "", "allergens": "Melk (rauwe melk)"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "4 Comté 22 maanden", "tag": "", "lines": ["Jura · rauwe koemelk", "Zo vertel je hem: Franse bergkaas, 22 maanden gerijpt. Zacht tot pikant kruidig van smaak.", "Als de gast vraagt waar die smaak vandaan komt: in de zomer grazen de koeien hoog in de bergen. Die kruiden en bloemen proef je terug."], "price": "", "allergens": "Melk (rauwe melk)"}, {"group": "Kaasplateau", "section": "De kazen", "sub": "", "name": "5 Achelse Blauwe", "tag": "krachtig", "lines": ["Achel, België · rauwe koemelk", "Zo vertel je hem: handgemaakte blauwader met internationale prijzen. Pittig en romig: de afsluiter.", "Als de gast vraagt naar de blauwe aders: hij wordt niet doorprikt, de wrongel wordt precies gestapeld. Maar 17 kazen per week."], "price": "", "allergens": "Melk (rauwe melk)"}, {"group": "Kaasplateau", "section": "Aan tafel", "sub": "", "name": "Het praatje · 20 seconden", "tag": "", "lines": ["“Dit is onze kaasroute, van mild naar krachtig. U begint bovenaan met de Pierre Robert, zacht en romig, en proeft dan met de klok mee. Na het geitenkaasje uit de Loire volgt Le Phébus uit de Pyreneeën. Dan de Comté, 22 maanden gerijpt, en we eindigen pittig met de Achelse Blauwe. Eet smakelijk.”"], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Aan tafel", "sub": "", "name": "Druk aan tafel?", "tag": "", "lines": ["Houd het op één zin: “Van mild naar krachtig: begint u bovenaan en proef met de klok mee.” De tafelkaart vertelt de rest."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Op temperatuur", "tag": "", "lines": ["Haal de kazen 30 tot 45 minuten voor serveren uit de koeling."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Kaas 1 op twaalf uur", "tag": "", "lines": ["Aan de kant van het bord die van de gast af wijst."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Eigen mes per kaas", "tag": "", "lines": ["Zo blijft de pittige Achelse Blauwe uit de mildere kazen."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Serveren", "sub": "", "name": "Tafelkaart erbij", "tag": "", "lines": ["Rechtop naast het bord."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Allergenen", "sub": "", "name": "Melk", "tag": "", "lines": ["Alle vijf de kazen bevatten melk (lactose). Délice de Poitou is van geitenmelk.", "Rauwe melk: Le Phébus, Comté en Achelse Blauwe. Zwanger of twijfel? Altijd even overleggen met de keuken."], "price": "", "allergens": ""}, {"group": "Kaasplateau", "section": "Allergenen", "sub": "", "name": "Vegetarisch?", "tag": "", "lines": ["Check het stremsel bij de keuken voordat je het plateau aanbiedt."], "price": "", "allergens": ""}]$kaas$::jsonb, updated_at = now()
where file_path = 'static:kaarten/Lilou-kaasplateau-team.pdf';

-- =====================================================================
--  Update 69: DOCUMENTEN voor de directie (functieprofielen, takenlijsten, taakverdeling).
--  Alleen de directie kan ze lezen en aanpassen; medewerkers en shiftleaders zien niets.
-- =====================================================================
create table if not exists public.mgmt_documents (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  category   text not null check (length(category) between 1 and 40),
  title      text not null check (length(title) between 1 and 80),
  sort       int  not null default 0,
  body       text not null check (length(body) < 60000),   -- eenvoudige opmaak (markdown)
  updated_at timestamptz not null default now()
);
alter table public.mgmt_documents enable row level security;
drop policy if exists md_all on public.mgmt_documents;
create policy md_all on public.mgmt_documents for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
revoke all on public.mgmt_documents from public, anon;
grant select, insert, update, delete on public.mgmt_documents to authenticated;

insert into public.mgmt_documents (slug, category, title, sort, body) values ('bedrijfsleider', 'Functieprofielen', 'Bedrijfsleider', 0, $doc$De bedrijfsleider is eindverantwoordelijk voor de dagelijkse bedrijfsvoering van Lilou: gastbeleving, team, planning en cijfers. Hij of zij vertaalt de visie van de eigenaar naar een restaurant dat elke dag gastvrij, winstgevend en goed georganiseerd draait.

## Plaats in de organisatie

- Rapporteert aan: de eigenaar/chef
- Werkt nauw samen met: het keukenteam en de gastvrouw (tevens marketing)
- Geeft leiding aan: assistent-bedrijfsleider, teamleiders en de bediening

## Kerntaken

**Gastbeleving en kwaliteit**

- Bewaakt de standaard van service, sfeer en presentatie bij lunch, diner en private dining.
- Is regelmatig zelf op de vloer, vooral bij drukke diensten en bijzondere gasten.
- Handelt klachten af en zet feedback en reviews om in verbeteringen.

**Leidinggeven en team**

- Werft, selecteert en werkt nieuwe medewerkers in.
- Voert functionerings- en beoordelingsgesprekken en coacht teamleiders.
- Zorgt voor duidelijke werkafspraken, instructies en een prettige teamcultuur.
- Bewaakt verzuim en lost personeelsproblemen tijdig op.

**Planning en organisatie**

- Maakt het rooster passend bij de verwachte drukte en het personeelsbudget.
- Bewaakt reserveringen, groepen en private dining (max. 13 personen) in Zenchef.
- Stemt dagelijks af met de keuken over menu, mise-en-place en bijzonderheden.
- Organiseert evenementen en speciale avonden samen met de gastvrouw.

**E-mail en communicatie**

- Behandelt e-mails met meer gewicht: klachten, offertes voor evenementen en sollicitaties.
- Bewaakt dat elke mail aan info@lilou-ede.nl binnen 24 uur een antwoord krijgt.
- Stuurt leveranciersmails door naar de eigenaar en pers-, samenwerkings- en marketingmails naar de gastvrouw.

**Financiën en inkoop**

- Stuurt op omzet, personeelskosten, inkoopkosten en marge.
- Bespreekt de cijfers periodiek met eigenaar en teamleiders.
- Beheert dranken- en wijninkoop en voorraad binnen de afspraken.
- Zorgt voor correcte kassa-afsluiting, fooienverdeling en aanlevering aan de boekhouding.

**Wet- en regelgeving**

- Zorgt dat Lilou voldoet aan de Hygiënecode voor de horeca (HACCP), de Alcoholwet, arbo en brandveiligheid.
- Wordt als leidinggevende bijgeschreven op het aanhangsel van de alcoholvergunning (melding bij de burgemeester van Ede).

## Verantwoordelijkheden en bevoegdheden

- Eindverantwoordelijk voor de bedrijfsvoering tijdens en buiten openingstijden, behalve de keuken.
- Bevoegd om binnen budget personeel aan te nemen (vast contract na akkoord van de eigenaar), roosters vast te stellen en inkopen te doen.
- Beslissingen boven een af te spreken bedrag, investeringen en ontslag in overleg met de eigenaar.

## Resultaatgebieden

| Gebied | Waarop wordt gestuurd |
| --- | --- |
| Omzet | Omzet per dienst en per gast t.o.v. begroting |
| Personeelskosten | Percentage van de omzet binnen begroting |
| Inkoop | Inkoopkosten dranken binnen afgesproken percentage |
| Gasttevredenheid | Reviews, klachten en terugkerende gasten |
| Team | Verloop, verzuim en ingevulde roosters |
| Naleving | Geen tekortkomingen bij controles (NVWA, gemeente) |

## Functie-eisen

- Minimaal mbo 4 (bijv. Manager/ondernemer horeca) of hbo Hotelschool, of aantoonbaar gelijkwaardig niveau.
- Minimaal 3 jaar leidinggevende ervaring in een kwalitatief hoogwaardig restaurant.
- Minimaal 21 jaar, Verklaring kennis en inzicht sociale hygiëne en inschrijving in het Register sociale hygiëne, en voldoet aan de eisen van zedelijk gedrag uit het Alcoholbesluit (wettelijke eisen voor leidinggevenden onder de Alcoholwet).
- Goede wijn- en drankkennis; vakdiploma zoals SVH Wijnspecialist is een pre.
- Ervaring met roosteren, kassasystemen en reserveringssystemen (Zenchef is een pre).
- Begrip van cijfers: omzet, marges, personeelskosten.
- Uitstekend Nederlands en goed Engels.
- Flexibel inzetbaar, ook avonden en weekenden.

## Competenties

- Gastvrij en representatief: voelt aan wat een gast nodig heeft.
- Natuurlijk leider: duidelijk, rechtvaardig en motiverend.
- Ondernemend en resultaatgericht.
- Stressbestendig; houdt overzicht bij drukte.
- Organisatorisch sterk en zorgvuldig.
- Communicatief: schakelt goed tussen gast, team, keuken en eigenaar.

## Nog in te vullen

- [ ] Contracturen
- [ ] Functiegroep en salaris volgens de Horeca-cao (huidige cao loopt tot en met 31 december 2026)
- [ ] Bonus- of winstdelingsregeling
- [ ] Grensbedrag voor inkoop en uitgaven zonder akkoord van de eigenaar
- [ ] Startdatum en proeftijd

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne voor leidinggevenden](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao 2025–2026](https://khn.nl/kennis/cao)
- [KHN: Hygiënecode voor de horeca](https://khn.nl/kennis/hygienecode)$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('assistent-bedrijfsleider', 'Functieprofielen', 'Assistent-bedrijfsleider', 1, $doc$De assistent-bedrijfsleider leidt de diensten op de vloer en zorgt dat elke gast dezelfde Lilou-ervaring krijgt. Hij of zij ondersteunt de bedrijfsleider in planning en organisatie en neemt de leiding over bij diens afwezigheid.

## Plaats in de organisatie

- Rapporteert aan: de bedrijfsleider
- Werkt nauw samen met: keukenteam, teamleiders en de gastvrouw (tevens marketing)
- Geeft leiding aan: bediening en teamleiders tijdens de dienst

## Kerntaken

**Dienstleiding en gastbeleving**

- Leidt lunch- en dinerdiensten als verantwoordelijke op de vloer.
- Houdt de briefing voor de dienst: reserveringen, allergieën, menu en bijzonderheden.
- Werkt zelf actief mee in de bediening en verzorgt wijnadvies aan tafel.
- Lost klachten direct en gastvrij op en meldt bijzonderheden aan de bedrijfsleider.

**Team en instructie**

- Werkt nieuwe medewerkers in op de vloer en bewaakt werkafspraken.
- Coacht medewerkers tijdens de dienst op service, presentatie en drankkennis.
- Signaleert knelpunten in het team en bespreekt deze met de bedrijfsleider.

**Organisatie en administratie**

- Ondersteunt bij het maken van roosters en vangt ziekmeldingen tijdens de dienst op.
- Beheert reserveringen en groepsaanvragen in Zenchef.
- Doet de kassa-afsluiting en dagrapportage.
- Doet voorraadtellingen en vaste bestellingen en controleert leveringen.
- Bewaakt HACCP-registraties, schoonmaakroosters en openings- en sluitprocedures.

**E-mail**

- Beantwoordt dagelijks de gewone mails aan info@lilou-ede.nl: reserveringen, groepsaanvragen, private dining, allergieën en cadeaubonnen.
- Zet klachten, maatwerkoffertes voor evenementen en sollicitatiemails door naar de bedrijfsleider, leveranciersmails naar de eigenaar, en pers-, samenwerkings- en marketingmails naar de gastvrouw.

**Vervanging**

- Neemt bij afwezigheid van de bedrijfsleider de dagelijkse leiding over; aanname, ontslag en grotere inkopen gaan dan in overleg met de eigenaar.

## Verantwoordelijkheden en bevoegdheden

- Verantwoordelijk voor het verloop van de dienst, inclusief opening en sluiting.
- Bevoegd om tijdens de dienst werk te verdelen, pauzes te regelen en kleine compensaties aan gasten te geven binnen afgesproken grenzen.
- Stelt geen roosters vast en neemt geen personeel aan; inkoop boven het afgesproken grensbedrag alleen na akkoord van de bedrijfsleider.

## Resultaatgebieden

| Gebied | Waarop wordt gestuurd |
| --- | --- |
| Dienstverloop | Diensten verlopen volgens planning en standaard |
| Gasttevredenheid | Reviews en afgehandelde klachten |
| Verkoop | Gemiddelde besteding per gast (o.a. wijn en desserts) |
| Administratie | Kassa sluitend, dagrapportage op tijd |
| Naleving | HACCP-registraties volledig en actueel |

## Functie-eisen

- Minimaal mbo 3–4 in de horeca (bijv. Zelfstandig werkend gastheer/-vrouw of Manager/ondernemer horeca) of gelijkwaardig.
- Minimaal 2 jaar ervaring in de bediening van een kwalitatief hoogwaardig restaurant, waarvan bij voorkeur 1 jaar als (meewerkend) leidinggevende.
- Minimaal 21 jaar, Verklaring kennis en inzicht sociale hygiëne en inschrijving in het Register sociale hygiëne, en voldoet aan de eisen van zedelijk gedrag uit het Alcoholbesluit (wettelijke eisen voor leidinggevenden onder de Alcoholwet). Is bijgeschreven op de alcoholvergunning voordat hij of zij zelfstandig diensten leidt.
- Goede wijnkennis of de ambitie die snel op te bouwen.
- Ervaring met kassa- en reserveringssystemen.
- Goed Nederlands en Engels.
- Beschikbaar in avonden en weekenden.

## Competenties

- Gastvrij en oplettend: ziet wat er aan tafel gebeurt.
- Meewerkend leider: geeft het goede voorbeeld op de vloer.
- Stressbestendig en oplossingsgericht.
- Nauwkeurig in administratie en afspraken.
- Leergierig, met de ambitie door te groeien naar bedrijfsleider.

## Nog in te vullen

- [ ] Contracturen
- [ ] Functiegroep en salaris volgens de Horeca-cao (huidige cao loopt tot en met 31 december 2026)
- [ ] Grensbedrag voor inkoop zonder akkoord van de bedrijfsleider
- [ ] Startdatum en proeftijd

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne voor leidinggevenden](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [SBB: kwalificatiedossier Gastheer/-vrouw](https://s-bb.nl/media/spdghzld/gastheer-vrouw-25168-1516-nl-juli2015.pdf)$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('taakverdeling', 'Overzichten', 'Taakverdeling leiding', 2, $doc$De bedrijfsleider stuurt op het geheel en de cijfers; de assistent-bedrijfsleider draagt de diensten. Keuken, leveranciers en marketing blijven bij de eigenaar en de gastvrouw.

| Onderwerp | Eigenaar/chef | Gastvrouw (marketing) | Bedrijfsleider | Assistent-bedrijfsleider |
| --- | --- | --- | --- | --- |
| Visie, investeringen, begroting | Beslist | Denkt mee | Adviseert | – |
| Keuken en menu | Verantwoordelijk | – | Stemt af | Briefing aan team |
| Marketing, website, social media | – | Verantwoordelijk | Levert input | Levert input |
| E-mail (info@lilou-ede.nl) | Leveranciers | Pers, samenwerking, marketing | Klachten, offertes, sollicitaties; bewaakt reactietijd | Reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen |
| Personeel aannemen en beoordelen | Akkoord bij vast contract | – | Verantwoordelijk | Adviseert |
| Roosters | – | – | Stelt vast | Ondersteunt |
| Leiding tijdens de dienst | – | Ontvangst en gastcontact | Bij drukke diensten | Verantwoordelijk |
| Cijferbesprekingen | Ontvangt | Neemt deel | Leidt | Neemt deel |
| Inkoop dranken en voorraad | Akkoord boven grens | – | Verantwoordelijk | Telt en bestelt |
| Kassa, dagafsluiting en fooienverdeling | – | – | Controleert | Voert uit |
| Evenementen en private dining | Menu | Promotie | Organisatie | Uitvoering |

## Nog te beslissen

- [ ] Of teamleiders zelfstandig diensten leiden; zo ja, dan moeten ook zij op de alcoholvergunning worden bijgeschreven
- [ ] BHV-diploma als eis of als pre
- [ ] Opleidings- en doorgroeimogelijkheden (bijv. wijnopleiding, leidinggeven)
- [ ] Werktijden en datum van vaststelling van de profielen$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('afspraken', 'Overzichten', 'Afspraken en open punten', 3, $doc$Voor restaurant Lilou zijn twee functieprofielen voor leidinggevenden gemaakt, een taakverdeling en zeven korte takenlijsten. Een onafhankelijke controle is erop gedaan; de wettelijke punten zijn getoetst aan officiële bronnen. Hieronder staan de afspraken en wat nog open staat.

## Context

- Lilou is een restaurant in Het Pomphuis, Klinkenbergerweg 41, Ede; open sinds 29 november 2026.
- Zo’n 15 medewerkers, onder wie teamleiders; lunch, diner en private dining (max. 13 personen).
- De eigenaar is tevens chef. De gastvrouw doet ook marketing, website en social media.
- Reserveringen lopen via Zenchef; algemene mail via info@lilou-ede.nl.

## Afspraken over vorm en inhoud

- Geen persoonsnamen in de documenten; alleen functies (eigenaar/chef, gastvrouw, bedrijfsleider).
- Geen wervings- of vacaturetaal (“Lilou zoekt”); profielen zijn neutraal beschrijvend.
- Elke functie staat in een eigen document.
- Er komt geen apart profiel voor de teamleider.
- Leidinggevende profielen hebben vaste onderdelen: doel, plaats in de organisatie, kerntaken, bevoegdheden, resultaatgebieden, functie-eisen, competenties. Takenlijsten zijn kort: doel, rapporteert aan, taken, eisen.

## Afspraken over taken

- Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.
- De assistent-bedrijfsleider beantwoordt de dagelijkse mail: reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen.
- De bedrijfsleider behandelt klachten, offertes voor evenementen en sollicitaties, en bewaakt dat elke mail binnen 24 uur antwoord krijgt.
- Pers-, samenwerkings- en marketingmail gaat naar de gastvrouw.
- Vaste contracten alleen na akkoord van de eigenaar.

## Wettelijke punten (gecontroleerd)

- Leidinggevenden moeten onder de Alcoholwet minimaal 21 jaar zijn, een Verklaring kennis en inzicht sociale hygiëne hebben, in het Register sociale hygiëne staan en voldoen aan de eisen van zedelijk gedrag uit het Alcoholbesluit.
- Wie zelfstandig diensten leidt, moet op het aanhangsel van de alcoholvergunning staan (melding bij de burgemeester van Ede).
- Voedselveiligheid: werken volgens de Hygiënecode voor de horeca (HACCP).
- De Horeca-cao loopt tot en met 31 december 2026; functies worden ingedeeld via het Handboek Referentiefuncties Horeca van KHN.

## Nog open

- [ ] Doet de bedrijfsleider nog zelf bestellingen bij leveranciers, of loopt alle leverancierscontact via de eigenaar?
- [ ] Leiden teamleiders zelfstandig diensten? Zo ja: bijschrijven op de alcoholvergunning.
- [ ] Functiegroep en salaris per functie volgens de Horeca-cao (afspraken voor 2027 controleren).
- [ ] Contracturen, werktijden, startdatum en proeftijd.
- [ ] Grensbedragen voor inkoop: bedrijfsleider zonder akkoord eigenaar, assistent zonder akkoord bedrijfsleider.
- [ ] Bonus- of winstdelingsregeling voor de bedrijfsleider.
- [ ] BHV-diploma als eis of pre; opleidings- en doorgroeimogelijkheden.
- [ ] Namen van mbo-diploma’s bij de keukenfuncties nog controleren (niet getoetst).

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao](https://khn.nl/kennis/cao)
- [KHN: Handboek Referentiefuncties Horeca](https://khn.nl/kennis/register-referentiefuncties-horeca)
- [KHN: Hygiënecode](https://khn.nl/kennis/hygienecode)$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('gastheer', 'Takenlijsten', 'Zelfstandig werkend gastheer/-vrouw', 4, $doc$Vaste kracht in de bediening die gasten zelfstandig van ontvangst tot afscheid begeleidt.

**Rapporteert aan:** assistent-bedrijfsleider

## Taken

- Ontvangt gasten, wijst tafels toe en presenteert menu en dranken.
- Neemt bestellingen op, geeft wijnadvies en serveert gerechten en dranken.
- Informeert gasten over allergenen en geeft dit correct door aan de keuken.
- Rekent af en verwerkt betalingen op de kassa.
- Doet de mise-en-place voor de dienst en ruimt na de dienst op.
- Werkt nieuwe collega’s en oproepkrachten in.
- Neemt de telefoon aan en noteert reserveringen in Zenchef.

## Eisen

- Mbo 2–3 horeca (bijv. Gastheer/-vrouw of Zelfstandig werkend gastheer/-vrouw) of vergelijkbare ervaring.
- Minimaal 1 jaar ervaring in de bediening van een restaurant.
- Basiskennis van wijn, of de bereidheid die op te bouwen.
- Goed Nederlands en Engels.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('bediening', 'Takenlijsten', 'Medewerker bediening', 5, $doc$Ondersteunt de bediening onder begeleiding; ook de functie voor oproepkrachten en bijbaners.

**Rapporteert aan:** assistent-bedrijfsleider (tijdens de dienst: de leidinggevende van dienst)

## Taken

- Dekt tafels, poetst glazen en bestek en vult voorraden aan.
- Serveert gerechten en dranken en ruimt tafels af.
- Neemt eenvoudige bestellingen op onder begeleiding.
- Houdt de zaal, het terras en de toiletten netjes tijdens de dienst.
- Helpt bij het opruimen en schoonmaken na sluiting.

## Eisen

- Geen diploma vereist; ervaring in de horeca is een pre.
- Gastvrij, vlot en netjes.
- Goed Nederlands; Engels is een pre.
- Beschikbaar volgens afspraak, vaak avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('bar', 'Takenlijsten', 'Barmedewerker', 6, $doc$Verantwoordelijk voor de bar en de drankenbereiding tijdens de dienst.

**Rapporteert aan:** assistent-bedrijfsleider

## Taken

- Bereidt dranken, koffie, cocktails en alcoholvrije alternatieven volgens de kaart.
- Schenkt wijn per glas correct in en bewaart geopende flessen goed.
- Houdt de bar schoon, gevuld en op orde.
- Controleert de leeftijd van gasten bij twijfel (geen alcohol onder de 18).
- Telt de barvoorraad en meldt tekorten aan de assistent-bedrijfsleider.
- Vult de HACCP-registraties voor de bar in, zoals koelingstemperaturen.

## Eisen

- Ervaring achter de bar, bij voorkeur in een restaurant.
- Kennis van koffie, wijn en cocktails, of de bereidheid die op te bouwen.
- Nauwkeurig en snel.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('souschef', 'Takenlijsten', 'Souschef', 7, $doc$Rechterhand van de chef die de keuken leidt als de chef er niet is.

**Rapporteert aan:** eigenaar/chef

## Taken

- Leidt de keuken tijdens diensten zonder chef en bewaakt kwaliteit en presentatie van elk gerecht.
- Verdeelt het werk over de posten en stuurt koks en commis aan.
- Werkt mee aan nieuwe gerechten en menu’s en schrijft recepturen uit.
- Bestelt keukeninkoop en controleert leveringen op kwaliteit en temperatuur.
- Bewaakt de foodcost, verspilling en voorraad.
- Zorgt dat de keuken werkt volgens de Hygiënecode en dat de HACCP-registraties kloppen.
- Bewaakt de allergeneninformatie per gerecht.
- Werkt nieuwe keukenmedewerkers in.

## Eisen

- Mbo 3–4 koksopleiding (bijv. Zelfstandig werkend kok of Gespecialiseerd kok) of vergelijkbaar niveau.
- Minimaal 3 jaar ervaring in een kwalitatief hoogwaardige keuken, waarvan bij voorkeur 1 jaar als souschef of chef de partie.
- Ervaring met leidinggeven aan een keukenteam.
- Kennis van foodcost en inkoop.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('zelfstandig-kok', 'Takenlijsten', 'Zelfstandig werkend kok', 8, $doc$Verantwoordelijk voor een eigen post in de keuken (chef de partie).

**Rapporteert aan:** souschef / eigenaar/chef

## Taken

- Bereidt de gerechten van de eigen post volgens recept en presentatie.
- Doet de mise-en-place van de post en controleert die voor de dienst.
- Stuurt een kok of commis op de post aan.
- Meldt tekorten en geeft bestellingen door aan de souschef.
- Werkt volgens de Hygiënecode en vult de HACCP-registraties van de post in.
- Maakt de post schoon na de dienst.

## Eisen

- Mbo 3 Zelfstandig werkend kok of vergelijkbare ervaring.
- Minimaal 2 jaar ervaring in een restaurantkeuken.
- Zelfstandig, nauwkeurig en stressbestendig.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('kok-commis', 'Takenlijsten', 'Kok / commis', 9, $doc$Bereidt onder begeleiding onderdelen van gerechten en leert het vak in de keuken van Lilou.

**Rapporteert aan:** zelfstandig werkend kok / souschef

## Taken

- Doet mise-en-place: snijden, voorbereiden, sauzen en garnituren.
- Bereidt eenvoudige gerechten en onderdelen volgens recept.
- Helpt op de posten tijdens de dienst.
- Werkt volgens de Hygiënecode, met aandacht voor koeling, etikettering en allergenen.
- Ruimt op en maakt de werkplek schoon.

## Eisen

- Mbo 2 Kok, in opleiding (bbl) of vergelijkbaar.
- Leergierig, netjes en punctueel.
- Beschikbaar volgens rooster, ook avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('afwasser', 'Takenlijsten', 'Afwasser / keukenhulp', 10, $doc$Zorgt dat vaat, keuken en materiaal schoon en op tijd klaarstaan.

**Rapporteert aan:** souschef / leidinggevende van dienst in de keuken

## Taken

- Wast vaat, glazen, pannen en keukenmateriaal af en ruimt alles op.
- Houdt de spoelkeuken en de vloeren schoon tijdens en na de dienst.
- Voert afval gescheiden af.
- Helpt bij eenvoudige voorbereidingen, zoals groente wassen en schillen.
- Werkt volgens het schoonmaakrooster van de Hygiënecode.

## Eisen

- Geen diploma vereist.
- Aanpakker, netjes en betrouwbaar.
- Beschikbaar volgens rooster, vaak avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;

-- =====================================================================
--  Update 70: documenten kloppend gemaakt (er is geen teamleider; BHV en minimumleeftijd toegevoegd)
--  en een medewerker kan het eigen functieprofiel lezen (viewer_ids).
-- =====================================================================
alter table public.mgmt_documents add column if not exists viewer_ids uuid[] not null default '{}';   -- wie het naast de directie mag lezen
drop policy if exists md_own on public.mgmt_documents;
create policy md_own on public.mgmt_documents for select to authenticated
  using (public.my_employee_id() = any (viewer_ids));

update public.mgmt_documents set body = $doc$De bedrijfsleider is eindverantwoordelijk voor de dagelijkse bedrijfsvoering van Lilou: gastbeleving, team, planning en cijfers. Hij of zij vertaalt de visie van de eigenaar naar een restaurant dat elke dag gastvrij, winstgevend en goed georganiseerd draait.

## Plaats in de organisatie

- Rapporteert aan: de eigenaar/chef
- Werkt nauw samen met: het keukenteam en de gastvrouw (tevens marketing)
- Geeft leiding aan: de assistent-bedrijfsleider en de bediening

## Kerntaken

**Gastbeleving en kwaliteit**

- Bewaakt de standaard van service, sfeer en presentatie bij lunch, diner en private dining.
- Is regelmatig zelf op de vloer, vooral bij drukke diensten en bijzondere gasten.
- Handelt klachten af en zet feedback en reviews om in verbeteringen.

**Leidinggeven en team**

- Werft, selecteert en werkt nieuwe medewerkers in.
- Voert functionerings- en beoordelingsgesprekken en coacht de assistent-bedrijfsleider.
- Zorgt voor duidelijke werkafspraken, instructies en een prettige teamcultuur.
- Bewaakt verzuim en lost personeelsproblemen tijdig op.

**Planning en organisatie**

- Maakt het rooster passend bij de verwachte drukte en het personeelsbudget.
- Bewaakt reserveringen, groepen en private dining (max. 13 personen) in Zenchef.
- Stemt dagelijks af met de keuken over menu, mise-en-place en bijzonderheden.
- Organiseert evenementen en speciale avonden samen met de gastvrouw.

**E-mail en communicatie**

- Behandelt e-mails met meer gewicht: klachten, offertes voor evenementen en sollicitaties.
- Bewaakt dat elke mail aan info@lilou-ede.nl binnen 24 uur een antwoord krijgt.
- Stuurt leveranciersmails door naar de eigenaar en pers-, samenwerkings- en marketingmails naar de gastvrouw.

**Financiën en inkoop**

- Stuurt op omzet, personeelskosten, inkoopkosten en marge.
- Bespreekt de cijfers periodiek met de eigenaar en de assistent-bedrijfsleider.
- Beheert dranken- en wijninkoop en voorraad binnen de afspraken.
- Zorgt voor correcte kassa-afsluiting, fooienverdeling en aanlevering aan de boekhouding.

**Wet- en regelgeving**

- Zorgt dat de bediening en de bar werken volgens de Hygiënecode voor de horeca (HACCP) en dat Lilou voldoet aan de Alcoholwet, arbo en brandveiligheid. De keuken valt onder de chef.
- Wordt als leidinggevende bijgeschreven op het aanhangsel van de alcoholvergunning (melding bij de burgemeester van Ede).

## Verantwoordelijkheden en bevoegdheden

- Eindverantwoordelijk voor de bedrijfsvoering tijdens en buiten openingstijden, behalve de keuken.
- Bevoegd om binnen budget personeel aan te nemen (vast contract na akkoord van de eigenaar), roosters vast te stellen en inkopen te doen.
- Beslissingen boven een af te spreken bedrag, investeringen en ontslag in overleg met de eigenaar.

## Resultaatgebieden

| Gebied | Waarop wordt gestuurd |
| --- | --- |
| Omzet | Omzet per dienst en per gast t.o.v. begroting |
| Personeelskosten | Percentage van de omzet binnen begroting |
| Inkoop | Inkoopkosten dranken binnen afgesproken percentage |
| Gasttevredenheid | Reviews, klachten en terugkerende gasten |
| Team | Verloop, verzuim en ingevulde roosters |
| Naleving | Geen tekortkomingen bij controles (NVWA, gemeente) |

## Functie-eisen

- Minimaal mbo 4 (bijv. Manager/ondernemer horeca) of hbo Hotelschool, of aantoonbaar gelijkwaardig niveau.
- Minimaal 3 jaar leidinggevende ervaring in een kwalitatief hoogwaardig restaurant.
- Minimaal 21 jaar, Verklaring kennis en inzicht sociale hygiëne en inschrijving in het Register sociale hygiëne, en voldoet aan de eisen van zedelijk gedrag uit het Alcoholbesluit (wettelijke eisen voor leidinggevenden onder de Alcoholwet).
- Goede wijn- en drankkennis; vakdiploma zoals SVH Wijnspecialist is een pre.
- Ervaring met roosteren, kassasystemen en reserveringssystemen (Zenchef is een pre).
- Begrip van cijfers: omzet, marges, personeelskosten.
- Uitstekend Nederlands en goed Engels.
- Flexibel inzetbaar, ook avonden en weekenden.
- BHV-diploma, of haalt dit zo snel mogelijk na indiensttreding (er moet altijd een BHV’er aanwezig zijn).

## Competenties

- Gastvrij en representatief: voelt aan wat een gast nodig heeft.
- Natuurlijk leider: duidelijk, rechtvaardig en motiverend.
- Ondernemend en resultaatgericht.
- Stressbestendig; houdt overzicht bij drukte.
- Organisatorisch sterk en zorgvuldig.
- Communicatief: schakelt goed tussen gast, team, keuken en eigenaar.

## Nog in te vullen

- [ ] Contracturen
- [ ] Functiegroep en salaris volgens de Horeca-cao (huidige cao loopt tot en met 31 december 2026)
- [ ] Bonus- of winstdelingsregeling
- [ ] Grensbedrag voor inkoop en uitgaven zonder akkoord van de eigenaar
- [ ] Startdatum en proeftijd

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne voor leidinggevenden](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao 2025–2026](https://khn.nl/kennis/cao)
- [KHN: Hygiënecode voor de horeca](https://khn.nl/kennis/hygienecode)$doc$, updated_at = now()
  where slug = 'bedrijfsleider' and md5(body) = 'd7da0a9230aaccd0c08c967537acc16e';
update public.mgmt_documents set body = $doc$De assistent-bedrijfsleider leidt de diensten op de vloer en zorgt dat elke gast dezelfde Lilou-ervaring krijgt. Hij of zij ondersteunt de bedrijfsleider in planning en organisatie en neemt de leiding over bij diens afwezigheid.

## Plaats in de organisatie

- Rapporteert aan: de bedrijfsleider
- Werkt nauw samen met: het keukenteam en de gastvrouw (tevens marketing)
- Geeft leiding aan: de bediening tijdens de dienst

## Kerntaken

**Dienstleiding en gastbeleving**

- Leidt lunch- en dinerdiensten als verantwoordelijke op de vloer.
- Houdt de briefing voor de dienst: reserveringen, allergieën, menu en bijzonderheden.
- Werkt zelf actief mee in de bediening en verzorgt wijnadvies aan tafel.
- Lost klachten direct en gastvrij op en meldt bijzonderheden aan de bedrijfsleider.

**Team en instructie**

- Werkt nieuwe medewerkers in op de vloer en bewaakt werkafspraken.
- Coacht medewerkers tijdens de dienst op service, presentatie en drankkennis.
- Signaleert knelpunten in het team en bespreekt deze met de bedrijfsleider.

**Organisatie en administratie**

- Ondersteunt bij het maken van roosters en vangt ziekmeldingen tijdens de dienst op.
- Beheert reserveringen en groepsaanvragen in Zenchef.
- Doet de kassa-afsluiting en dagrapportage.
- Doet voorraadtellingen en vaste bestellingen en controleert leveringen.
- Bewaakt HACCP-registraties, schoonmaakroosters en openings- en sluitprocedures.

**E-mail**

- Beantwoordt dagelijks de gewone mails aan info@lilou-ede.nl: reserveringen, groepsaanvragen, private dining, allergieën en cadeaubonnen.
- Zet klachten, maatwerkoffertes voor evenementen en sollicitatiemails door naar de bedrijfsleider, leveranciersmails naar de eigenaar, en pers-, samenwerkings- en marketingmails naar de gastvrouw.

**Vervanging**

- Neemt bij afwezigheid van de bedrijfsleider de dagelijkse leiding over; aanname, ontslag en grotere inkopen gaan dan in overleg met de eigenaar.

## Verantwoordelijkheden en bevoegdheden

- Verantwoordelijk voor het verloop van de dienst, inclusief opening en sluiting.
- Bevoegd om tijdens de dienst werk te verdelen, pauzes te regelen en kleine compensaties aan gasten te geven binnen afgesproken grenzen.
- Stelt geen roosters vast en neemt geen personeel aan; inkoop boven het afgesproken grensbedrag alleen na akkoord van de bedrijfsleider.

## Resultaatgebieden

| Gebied | Waarop wordt gestuurd |
| --- | --- |
| Dienstverloop | Diensten verlopen volgens planning en standaard |
| Gasttevredenheid | Reviews en afgehandelde klachten |
| Verkoop | Gemiddelde besteding per gast (o.a. wijn en desserts) |
| Administratie | Kassa sluitend, dagrapportage op tijd |
| Naleving | HACCP-registraties volledig en actueel |

## Functie-eisen

- Minimaal mbo 3–4 in de horeca (bijv. Zelfstandig werkend gastheer/-vrouw of Manager/ondernemer horeca) of gelijkwaardig.
- Minimaal 2 jaar ervaring in de bediening van een kwalitatief hoogwaardig restaurant, waarvan bij voorkeur 1 jaar als (meewerkend) leidinggevende.
- Minimaal 21 jaar, Verklaring kennis en inzicht sociale hygiëne en inschrijving in het Register sociale hygiëne, en voldoet aan de eisen van zedelijk gedrag uit het Alcoholbesluit (wettelijke eisen voor leidinggevenden onder de Alcoholwet). Is bijgeschreven op de alcoholvergunning voordat hij of zij zelfstandig diensten leidt.
- Goede wijnkennis of de ambitie die snel op te bouwen.
- Ervaring met kassa- en reserveringssystemen.
- Goed Nederlands en Engels.
- Beschikbaar in avonden en weekenden.
- BHV-diploma, of haalt dit zo snel mogelijk na indiensttreding (er moet altijd een BHV’er aanwezig zijn).

## Competenties

- Gastvrij en oplettend: ziet wat er aan tafel gebeurt.
- Meewerkend leider: geeft het goede voorbeeld op de vloer.
- Stressbestendig en oplossingsgericht.
- Nauwkeurig in administratie en afspraken.
- Leergierig, met de ambitie door te groeien naar bedrijfsleider.

## Nog in te vullen

- [ ] Contracturen
- [ ] Functiegroep en salaris volgens de Horeca-cao (huidige cao loopt tot en met 31 december 2026)
- [ ] Grensbedrag voor inkoop zonder akkoord van de bedrijfsleider
- [ ] Startdatum en proeftijd

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne voor leidinggevenden](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [SBB: kwalificatiedossier Gastheer/-vrouw](https://s-bb.nl/media/spdghzld/gastheer-vrouw-25168-1516-nl-juli2015.pdf)$doc$, updated_at = now()
  where slug = 'assistent-bedrijfsleider' and md5(body) = 'e8d554541f6159ca8d0115c75a91813d';
update public.mgmt_documents set body = $doc$De bedrijfsleider stuurt op het geheel en de cijfers; de assistent-bedrijfsleider draagt de diensten. Keuken, leveranciers en marketing blijven bij de eigenaar en de gastvrouw.

| Onderwerp | Eigenaar/chef | Gastvrouw (marketing) | Bedrijfsleider | Assistent-bedrijfsleider |
| --- | --- | --- | --- | --- |
| Visie, investeringen, begroting | Beslist | Denkt mee | Adviseert | – |
| Keuken en menu | Verantwoordelijk | – | Stemt af | Briefing aan team |
| Marketing, website, social media | – | Verantwoordelijk | Levert input | Levert input |
| E-mail (info@lilou-ede.nl) | Leveranciers | Pers, samenwerking, marketing | Klachten, offertes, sollicitaties; bewaakt reactietijd | Reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen |
| Personeel aannemen en beoordelen | Akkoord bij vast contract | – | Verantwoordelijk | Adviseert |
| Roosters | – | – | Stelt vast | Ondersteunt |
| Leiding tijdens de dienst | – | Ontvangst en gastcontact | Bij drukke diensten | Verantwoordelijk |
| Cijferbesprekingen | Ontvangt | Neemt deel | Leidt | Neemt deel |
| Inkoop dranken en voorraad | Akkoord boven grens | – | Verantwoordelijk | Telt en bestelt |
| Kassa, dagafsluiting en fooienverdeling | – | – | Controleert | Voert uit |
| Evenementen en private dining | Menu | Promotie | Organisatie | Uitvoering |

## Nog te beslissen

- [ ] Bedrijfsleider en assistent-bedrijfsleider bijschrijven op de alcoholvergunning (melding bij de gemeente Ede)
- [ ] Opleidings- en doorgroeimogelijkheden (bijv. wijnopleiding, leidinggeven)
- [ ] Werktijden en datum van vaststelling van de profielen$doc$, updated_at = now()
  where slug = 'taakverdeling' and md5(body) = 'aebf3d866d7f7eb9191b4312c4b0e7c4';
update public.mgmt_documents set body = $doc$Voor restaurant Lilou zijn twee functieprofielen voor de leiding gemaakt, een taakverdeling en zeven korte takenlijsten. Een onafhankelijke controle is erop gedaan; de wettelijke punten zijn getoetst aan officiële bronnen. Hieronder staan de afspraken en wat nog open staat.

## Context

- Lilou is een restaurant in Het Pomphuis, Klinkenbergerweg 41, Ede; open sinds 29 november 2026.
- Zo’n 15 medewerkers; lunch, diner en private dining (max. 13 personen).
- De eigenaar is tevens chef. De gastvrouw doet ook marketing, website en social media.
- Reserveringen lopen via Zenchef; algemene mail via info@lilou-ede.nl.

## Afspraken over vorm en inhoud

- Geen persoonsnamen in de documenten; alleen functies (eigenaar/chef, gastvrouw, bedrijfsleider).
- Geen wervings- of vacaturetaal (“Lilou zoekt”); profielen zijn neutraal beschrijvend.
- Elke functie staat in een eigen document.
- De leiding in de bediening bestaat uit de bedrijfsleider en de assistent-bedrijfsleider; een tussenlaag is er niet.
- Leidinggevende profielen hebben vaste onderdelen: doel, plaats in de organisatie, kerntaken, bevoegdheden, resultaatgebieden, functie-eisen, competenties. Takenlijsten zijn kort: doel, rapporteert aan, taken, eisen.

## Afspraken over taken

- Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.
- De assistent-bedrijfsleider beantwoordt de dagelijkse mail: reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen.
- De bedrijfsleider behandelt klachten, offertes voor evenementen en sollicitaties, en bewaakt dat elke mail binnen 24 uur antwoord krijgt.
- Pers-, samenwerkings- en marketingmail gaat naar de gastvrouw.
- Vaste contracten alleen na akkoord van de eigenaar.

## Wettelijke punten (gecontroleerd)

- Leidinggevenden moeten onder de Alcoholwet minimaal 21 jaar zijn, een Verklaring kennis en inzicht sociale hygiëne hebben, in het Register sociale hygiëne staan en voldoen aan de eisen van zedelijk gedrag uit het Alcoholbesluit.
- Wie zelfstandig diensten leidt, moet op het aanhangsel van de alcoholvergunning staan (melding bij de burgemeester van Ede). Lilou mag niet open zijn zonder een leidinggevende die op de vergunning staat.
- Wie jonger is dan 16 jaar werkt niet in de zaal of achter de bar zolang er drank wordt geschonken (Alcoholwet); een stage voor een opleiding is uitgezonderd.
- Er moet altijd een BHV’er aanwezig zijn (Arbowet). De bedrijfsleider, de assistent-bedrijfsleider en de souschef hebben daarom een BHV-diploma.
- Voedselveiligheid: werken volgens de Hygiënecode voor de horeca (HACCP).
- De Horeca-cao loopt tot en met 31 december 2026; functies worden ingedeeld via het Handboek Referentiefuncties Horeca van KHN.

## Nog open

- [ ] Doet de bedrijfsleider nog zelf bestellingen bij leveranciers, of loopt alle leverancierscontact via de eigenaar?
- [ ] Bedrijfsleider en assistent-bedrijfsleider bijschrijven op de alcoholvergunning (melding bij de gemeente Ede).
- [ ] Functiegroep en salaris per functie volgens de Horeca-cao (afspraken voor 2027 controleren).
- [ ] Contracturen, werktijden, startdatum en proeftijd.
- [ ] Grensbedragen voor inkoop: bedrijfsleider zonder akkoord eigenaar, assistent zonder akkoord bedrijfsleider.
- [ ] Bonus- of winstdelingsregeling voor de bedrijfsleider.
- [ ] Opleidings- en doorgroeimogelijkheden.
- [ ] Namen van mbo-diploma’s bij de keukenfuncties nog controleren (niet getoetst).

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao](https://khn.nl/kennis/cao)
- [KHN: Handboek Referentiefuncties Horeca](https://khn.nl/kennis/register-referentiefuncties-horeca)
- [KHN: Hygiënecode](https://khn.nl/kennis/hygienecode)$doc$, updated_at = now()
  where slug = 'afspraken' and md5(body) = '88f8b457b32bb75045be58ef6d9cf486';
update public.mgmt_documents set body = $doc$Ondersteunt de bediening onder begeleiding; ook de functie voor oproepkrachten en bijbaners.

**Rapporteert aan:** assistent-bedrijfsleider (tijdens de dienst: de leidinggevende van dienst)

## Taken

- Dekt tafels, poetst glazen en bestek en vult voorraden aan.
- Serveert gerechten en dranken en ruimt tafels af.
- Neemt eenvoudige bestellingen op onder begeleiding.
- Houdt de zaal, het terras en de toiletten netjes tijdens de dienst.
- Helpt bij het opruimen en schoonmaken na sluiting.

## Eisen

- Minimaal 16 jaar (Alcoholwet).
- Geen diploma vereist; ervaring in de horeca is een pre.
- Gastvrij, vlot en netjes.
- Goed Nederlands; Engels is een pre.
- Beschikbaar volgens afspraak, vaak avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$, updated_at = now()
  where slug = 'bediening' and md5(body) = '1efc75dc9649f586cadb5323d0a807ce';
update public.mgmt_documents set body = $doc$Verantwoordelijk voor de bar en de drankenbereiding tijdens de dienst.

**Rapporteert aan:** assistent-bedrijfsleider

## Taken

- Bereidt dranken, koffie, cocktails en alcoholvrije alternatieven volgens de kaart.
- Schenkt wijn per glas correct in en bewaart geopende flessen goed.
- Houdt de bar schoon, gevuld en op orde.
- Controleert de leeftijd van gasten bij twijfel (geen alcohol onder de 18).
- Telt de barvoorraad en meldt tekorten aan de assistent-bedrijfsleider.
- Vult de HACCP-registraties voor de bar in, zoals koelingstemperaturen.

## Eisen

- Minimaal 16 jaar (Alcoholwet).
- Ervaring achter de bar, bij voorkeur in een restaurant.
- Kennis van koffie, wijn en cocktails, of de bereidheid die op te bouwen.
- Nauwkeurig en snel.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$, updated_at = now()
  where slug = 'bar' and md5(body) = '0d1506dbbef82ef2ba2b74afaa6c92ed';
update public.mgmt_documents set body = $doc$Rechterhand van de chef die de keuken leidt als de chef er niet is.

**Rapporteert aan:** eigenaar/chef

## Taken

- Leidt de keuken tijdens diensten zonder chef en bewaakt kwaliteit en presentatie van elk gerecht.
- Verdeelt het werk over de posten en stuurt koks en commis aan.
- Werkt mee aan nieuwe gerechten en menu’s en schrijft recepturen uit.
- Bestelt keukeninkoop en controleert leveringen op kwaliteit en temperatuur.
- Bewaakt de foodcost, verspilling en voorraad.
- Zorgt dat de keuken werkt volgens de Hygiënecode en dat de HACCP-registraties kloppen.
- Bewaakt de allergeneninformatie per gerecht.
- Werkt nieuwe keukenmedewerkers in.

## Eisen

- Mbo 3–4 koksopleiding (bijv. Zelfstandig werkend kok of Gespecialiseerd kok) of vergelijkbaar niveau.
- Minimaal 3 jaar ervaring in een kwalitatief hoogwaardige keuken, waarvan bij voorkeur 1 jaar als souschef of chef de partie.
- Ervaring met leidinggeven aan een keukenteam.
- Kennis van foodcost en inkoop.
- Beschikbaar in avonden en weekenden.
- BHV-diploma, of haalt dit zo snel mogelijk na indiensttreding (er moet altijd een BHV’er aanwezig zijn).

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$, updated_at = now()
  where slug = 'souschef' and md5(body) = '8af97f8f0654dd6c5c4ea6332f4b4521';

-- Mariëlle ziet het profiel van de bedrijfsleider, Joël dat van de assistent (alleen als er nog niemand is ingesteld)
update public.mgmt_documents set viewer_ids = array(select id from public.employees where name = 'Mariëlle Renken')
  where slug = 'bedrijfsleider' and viewer_ids = '{}';
update public.mgmt_documents set viewer_ids = array(select id from public.employees where name = 'Joël Blumink')
  where slug = 'assistent-bedrijfsleider' and viewer_ids = '{}';

-- =====================================================================
--  Update 71: ook na goedkeuring kan een medewerker nog een tijd doorgeven (tot 8 dagen terug).
--  De uren gaan dan terug naar 'wacht op goedkeuring'. Wordt de doorgegeven tijd niet overgenomen,
--  dan zijn de uren weer goedgekeurd zoals ze waren. Afgekeurde uren blijven bij de directie.
-- =====================================================================
alter table public.time_entries add column if not exists corr_reopened boolean not null default false;

create or replace function public.trg_corr_reopen() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.corr_status = 'requested' and new.corr_status is distinct from 'requested' then
    if old.corr_reopened and new.corr_status = 'rejected' and new.status = 'pending' and old.status = 'pending' then
      new.status := 'approved';
    end if;
    new.corr_reopened := false;
  end if;
  return new;
end $$;
revoke execute on function public.trg_corr_reopen() from public, anon, authenticated;
drop trigger if exists time_entries_corr_reopen on public.time_entries;
create trigger time_entries_corr_reopen before update on public.time_entries for each row execute function public.trg_corr_reopen();

create or replace function public.request_correction(p_entry uuid, p_shift uuid, p_in timestamptz, p_out timestamptz, p_break int, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_employee_id(); e public.time_entries; s public.shifts; x public.shifts;
        r text := nullif(trim(coalesce(p_reason, '')), ''); b int := greatest(0, coalesce(p_break, 0)); nid uuid;
        marg int := coalesce((select plan_margin_min from public.settings where id = 1), 5);
begin
  if me is null then raise exception 'Je bent niet ingelogd.'; end if;
  perform pg_advisory_xact_lock(hashtext('corr' || me::text));   -- één aanvraag tegelijk per medewerker
  if r is null or length(r) < 3 then raise exception 'Schrijf kort op waarom de tijd niet klopt.'; end if;
  if length(r) > 300 then raise exception 'De reden is te lang (maximaal 300 tekens).'; end if;
  if p_in is null or p_out is null or p_out <= p_in then raise exception 'De eindtijd moet na de begintijd liggen.'; end if;
  if p_out - p_in > interval '16 hours' then raise exception 'Een werkdag kan niet langer dan 16 uur zijn.'; end if;
  if p_out > now() + interval '5 minutes' then raise exception 'Je kunt geen tijd in de toekomst doorgeven.'; end if;
  if p_in < now() - interval '8 days' then raise exception 'Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.'; end if;
  if b > 180 or b * interval '1 minute' >= p_out - p_in then raise exception 'De pauze klopt niet.'; end if;

  if p_entry is not null then
    select * into e from public.time_entries where id = p_entry for update;
    if e.id is null or e.employee_id <> me then raise exception 'Registratie niet gevonden.'; end if;
    if e.clock_out is null then raise exception 'Je bent nog ingeklokt. Klok eerst uit.'; end if;
    if e.status = 'rejected' then raise exception 'Deze uren zijn afgekeurd. Vraag het de directie.'; end if;
    if e.corr_status = 'requested' then raise exception 'Je hebt voor deze registratie al een tijd doorgegeven. Wacht op de directie.'; end if;
    if e.clock_in < now() - interval '8 days' then raise exception 'Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.'; end if;
    if abs(extract(epoch from (p_in - e.clock_in))) > 12 * 3600 then raise exception 'De nieuwe tijden horen niet bij deze registratie.'; end if;
    if exists (select 1 from public.time_entries t where t.employee_id = me and t.id <> e.id and t.status <> 'rejected'
                 and t.clock_in < p_out and coalesce(t.clock_out, now()) > p_in) then
      raise exception 'Deze tijden overlappen met een andere registratie van je.';
    end if;
    -- al goedgekeurd: de uren gaan terug naar 'wacht op goedkeuring' tot er over de doorgegeven tijd is beslist
    update public.time_entries set corr_in = p_in, corr_out = p_out, corr_break = b, corr_reason = r, corr_status = 'requested', corr_at = now(),
           corr_reopened = (e.status = 'approved'), status = 'pending'
     where id = e.id;
    nid := e.id;
  else
    select * into s from public.shifts where id = p_shift;
    if s.id is null or s.employee_id is distinct from me or not s.published then raise exception 'Dienst niet gevonden.'; end if;
    if s.date < public.today_nl() - 7 or public.shift_start_ts(s) > now() then raise exception 'Dit kan alleen voor diensten van de afgelopen 7 dagen.'; end if;
    -- de tijden moeten bij de geplande dienst horen
    if p_in < public.shift_start_ts(s) - interval '3 hours' or p_in >= public.shift_end_ts(s) or p_out <= public.shift_start_ts(s) then
      raise exception 'Deze tijden horen niet bij die dienst (%–%).', to_char(s.start_time, 'HH24:MI'), to_char(s.end_time, 'HH24:MI');
    end if;
    -- per dienst één keer: heb je al een registratie voor deze dienst (ook een afgekeurde), dan loopt het via de directie
    if exists (select 1 from public.time_entries t where t.employee_id = me and (public.entry_shift(t)).id = s.id) then
      raise exception 'Voor deze dienst is al een registratie. Pas die aan met "Tijd klopt niet" of vraag het de directie.';
    end if;
    if exists (select 1 from public.time_entries t where t.employee_id = me and t.status <> 'rejected'
                 and t.clock_in < p_out and coalesce(t.clock_out, now()) > p_in) then
      raise exception 'Je hebt voor deze tijd al een registratie. Pas die aan met "Tijd klopt niet".';
    end if;
    insert into public.time_entries (employee_id, clock_in, clock_out, break_minutes, break_set, flags, reason, status, edited)
    values (me, p_in, p_out, b, true, array['zelf_ingevoerd'], r, 'pending', true)
    returning * into e;
    x := public.entry_shift(e);
    if x.id is distinct from s.id then raise exception 'Deze tijden horen niet bij die dienst.'; end if;
    if e.clock_out > public.shift_end_ts(x) + marg * interval '1 minute' then
      update public.time_entries set overtime_status = 'requested', overtime_reason = r where id = e.id;
    end if;
    nid := e.id;
  end if;

  perform public.notify_managers('Werktijd doorgegeven',
    public.first_name(me) || ' geeft werktijden door voor ' || to_char(p_in at time zone 'Europe/Amsterdam', 'DD-MM') || ': '
      || to_char(p_in at time zone 'Europe/Amsterdam', 'HH24:MI') || '–' || to_char(p_out at time zone 'Europe/Amsterdam', 'HH24:MI')
      || '. Bekijk het bij Klokken.', 'klokken');
  return nid;
end $$;
revoke execute on function public.request_correction(uuid, uuid, timestamptz, timestamptz, int, text) from public, anon;
grant execute on function public.request_correction(uuid, uuid, timestamptz, timestamptz, int, text) to authenticated;

-- Update 72: in de documenten staat bij marketing, website en social media dat MediaWow dit doet.
update public.mgmt_documents set body = replace(body, 'de gastvrouw (tevens marketing)', 'de gastvrouw (tevens marketing via MediaWow)'), updated_at = now()
 where slug in ('bedrijfsleider', 'assistent-bedrijfsleider') and body like '%de gastvrouw (tevens marketing)%';
update public.mgmt_documents set body = replace(replace(replace(body,
   '| Gastvrouw (marketing) |', '| Gastvrouw (MediaWow) |'),
   '| Marketing, website, social media | – | Verantwoordelijk |', '| Marketing, website, social media | – | MediaWow (verantwoordelijk) |'),
   'Keuken, leveranciers en marketing blijven', 'Keuken, leveranciers en marketing (MediaWow) blijven'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Gastvrouw (marketing) |%';
update public.mgmt_documents set body = replace(body, 'De gastvrouw doet ook marketing, website en social media.', 'Marketing, website en social media worden gedaan door MediaWow (de gastvrouw).'), updated_at = now()
 where slug = 'afspraken' and body like '%De gastvrouw doet ook marketing, website en social media.%';

-- Update 73: in de documenten heet de rol 'gastvrouw' voortaan MediaWow.
update public.mgmt_documents set body =
  replace(replace(replace(replace(replace(replace(replace(body,
   'de gastvrouw (tevens marketing via MediaWow)', 'MediaWow (marketing)'),
   'Gastvrouw (MediaWow)', 'MediaWow'),
   'MediaWow (de gastvrouw)', 'MediaWow'),
   'marketing (MediaWow) blijven', 'marketing blijven'),
   'MediaWow (verantwoordelijk)', 'Verantwoordelijk'),
   '(eigenaar/chef, gastvrouw, bedrijfsleider)', '(eigenaar/chef, MediaWow, bedrijfsleider)'),
   'de gastvrouw', 'MediaWow'), updated_at = now()
 where body ilike '%gastvrouw%' or body like '%MediaWow (verantwoordelijk)%';
-- Evenementen zijn geen marketing: daar blijft het de gastvrouw.
update public.mgmt_documents set body = replace(body, 'speciale avonden samen met MediaWow.', 'speciale avonden samen met de gastvrouw.'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%speciale avonden samen met MediaWow.%';

-- Update 74: MediaWow is extern (niet in dienst) en staat met naam in de documenten.
update public.mgmt_documents set body = replace(body, 'speciale avonden samen met de gastvrouw.', 'speciale avonden samen met Mariska (MediaWow).'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%speciale avonden samen met de gastvrouw.%';
update public.mgmt_documents set body = replace(body, '| Eigenaar/chef | MediaWow | Bedrijfsleider |', '| Eigenaar/chef | MediaWow (Mariska) | Bedrijfsleider |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Eigenaar/chef | MediaWow | Bedrijfsleider |%';
update public.mgmt_documents set body = replace(replace(body,
   'worden gedaan door MediaWow.', 'worden gedaan door MediaWow (Mariska). MediaWow is een extern bedrijf en is niet in dienst van Lilou.'),
   'Geen persoonsnamen in de documenten; alleen functies (eigenaar/chef, MediaWow, bedrijfsleider).', 'Geen persoonsnamen van medewerkers in de documenten; alleen functies (eigenaar/chef, bedrijfsleider). MediaWow is extern en staat er wel met naam in.'), updated_at = now()
 where slug = 'afspraken' and body like '%worden gedaan door MediaWow.%';

-- Update 75: de regel over e-mail in de taakverdeling is duidelijker (wie beantwoordt welke mail).
update public.mgmt_documents set body = replace(body,
  '| E-mail (info@lilou-ede.nl) | Leveranciers | Pers, samenwerking, marketing | Klachten, offertes, sollicitaties; bewaakt reactietijd | Reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen |',
  '| Wie beantwoordt welke mail (info@lilou-ede.nl) | Mail van leveranciers | Mail over pers, samenwerking en marketing | Klachten, offertes en sollicitaties; bewaakt de reactietijd | Reserveringen, groepen, standaard private dining, allergieën en cadeaubonnen |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| E-mail (info@lilou-ede.nl) | Leveranciers |%';

-- Update 76: leveranciers en facturen gaan naar administratie@lilou-ede.nl en zijn alleen voor de eigenaar.
update public.mgmt_documents set body = replace(body,
  'Stuurt leveranciersmails door naar de eigenaar en pers-',
  'Stuurt mail van leveranciers en facturen door naar administratie@lilou-ede.nl (alleen voor de eigenaar) en pers-'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%Stuurt leveranciersmails door naar de eigenaar en pers-%';
update public.mgmt_documents set body = replace(body,
  'leveranciersmails naar de eigenaar, en pers-',
  'mail van leveranciers en facturen naar administratie@lilou-ede.nl (alleen voor de eigenaar), en pers-'), updated_at = now()
 where slug = 'assistent-bedrijfsleider' and body like '%leveranciersmails naar de eigenaar, en pers-%';
update public.mgmt_documents set body = replace(body,
  '| Wie beantwoordt welke mail (info@lilou-ede.nl) | Mail van leveranciers |',
  '| Wie beantwoordt welke mail (info@lilou-ede.nl) | Geen. Leveranciers en facturen gaan naar administratie@lilou-ede.nl; die is alleen voor de eigenaar |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%(info@lilou-ede.nl) | Mail van leveranciers |%';
update public.mgmt_documents set body = replace(body,
  'Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.',
  'Mail van leveranciers en facturen gaat naar administratie@lilou-ede.nl en is alleen voor de eigenaar.'), updated_at = now()
 where slug = 'afspraken' and body like '%Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.%';

-- Update 77: offertes en facturen.
-- Shiftleaders (planner) en de directie maken offertes en facturen; medewerkers zien niets.
-- Factuurnummers: één doorlopende reeks vanaf 1007, pas uitgedeeld bij 'Definitief maken'. Daarna is de factuur niet meer te wijzigen of te verwijderen.

create table if not exists public.quote_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  price numeric(10,2) not null check (price >= 0 and price < 100000),
  vat int not null default 9 check (vat in (9, 21)),
  sort int not null default 0
);
alter table public.quote_presets enable row level security;
drop policy if exists qp_read on public.quote_presets;
create policy qp_read on public.quote_presets for select to authenticated using (public.is_planner());
drop policy if exists qp_write on public.quote_presets;
create policy qp_write on public.quote_presets for all to authenticated using (public.is_manager()) with check (public.is_manager());
revoke all on public.quote_presets from anon, public;
grant select, insert, update, delete on public.quote_presets to authenticated;
insert into public.quote_presets (name, price, vat, sort)
select * from (values ('Menu Lilou 3 gangen', 58, 9, 1), ('Brood & boter', 6.5, 9, 2), ('Pata Negra', 18, 9, 3), ('Open keuken', 7, 9, 4),
                      ('Friandises', 18, 9, 5), ('Koffie / thee', 3.95, 9, 6), ('Water groot (fles)', 6, 9, 7), ('Glas champagne Rothschild', 21, 21, 8)) v
where not exists (select 1 from public.quote_presets);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  nr text unique,
  status text not null default 'concept' check (status in ('concept', 'verstuurd', 'akkoord', 'afgewezen', 'gefactureerd')),
  klant text not null default '', tav text not null default '', adres text not null default '', pc text not null default '', mail text not null default '',
  datum date not null default public.today_nl(),
  geldig date,
  event_date date,
  tijd text not null default '', gasten text not null default '', ruimte text not null default '', contact text not null default '',
  voorwaarden text not null default '',
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  invoice_id uuid,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  nr int unique,
  status text not null default 'concept' check (status in ('concept', 'definitief', 'betaald')),
  credit_of uuid references public.invoices(id),
  quote_id uuid references public.quotes(id) on delete set null,
  klant text not null default '', tav text not null default '', adres text not null default '', pc text not null default '', mail text not null default '',
  datum date not null default public.today_nl(),
  leverdatum date,
  vervaldatum date,
  kenmerk text not null default '', boekingsregel text not null default '', kassabon text not null default '',
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finalized_at timestamptz,
  finalized_by uuid references public.employees(id) on delete set null,
  paid_at timestamptz,
  check ((status = 'concept') = (nr is null))
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'quotes_invoice_fk') then
    alter table public.quotes add constraint quotes_invoice_fk foreign key (invoice_id) references public.invoices(id) on delete set null;
  end if;
end $$;

alter table public.quotes enable row level security;
alter table public.invoices enable row level security;
drop policy if exists q_read on public.quotes;
create policy q_read on public.quotes for select to authenticated using (public.is_planner());
drop policy if exists q_ins on public.quotes;
create policy q_ins on public.quotes for insert to authenticated with check (public.is_planner());
drop policy if exists q_upd on public.quotes;
create policy q_upd on public.quotes for update to authenticated using (public.is_planner()) with check (public.is_planner());
drop policy if exists q_del on public.quotes;
create policy q_del on public.quotes for delete to authenticated using (public.is_planner() and status = 'concept');
drop policy if exists i_read on public.invoices;
create policy i_read on public.invoices for select to authenticated using (public.is_planner());
drop policy if exists i_ins on public.invoices;
create policy i_ins on public.invoices for insert to authenticated with check (public.is_planner());
drop policy if exists i_upd on public.invoices;
create policy i_upd on public.invoices for update to authenticated using (public.is_planner()) with check (public.is_planner());
drop policy if exists i_del on public.invoices;
create policy i_del on public.invoices for delete to authenticated using (public.is_planner() and status = 'concept');
revoke all on public.quotes, public.invoices from anon, public;
grant select, insert, update, delete on public.quotes, public.invoices to authenticated;

-- Offerte: nummer OFF-jaar-001 bij het aanmaken; inhoud alleen aanpasbaar als concept.
create or replace function public.trg_quote_ins() returns trigger language plpgsql security definer set search_path = public as $$
declare y text := to_char(coalesce(new.datum, public.today_nl()), 'YYYY'); n int;
begin
  perform pg_advisory_xact_lock(hashtext('quote-nr'));
  select coalesce(max(substring(nr from '\d+$')::int), 0) + 1 into n from public.quotes where nr like 'OFF-' || y || '-%';
  new.nr := 'OFF-' || y || '-' || lpad(n::text, 3, '0');
  new.status := 'concept';
  new.invoice_id := null;
  new.created_by := public.my_employee_id();
  new.created_at := now(); new.updated_at := now();
  new.datum := coalesce(new.datum, public.today_nl());
  new.geldig := coalesce(new.geldig, new.datum + 14);
  return new;
end $$;
drop trigger if exists quotes_ins on public.quotes;
create trigger quotes_ins before insert on public.quotes for each row execute function public.trg_quote_ins();

create or replace function public.trg_quote_upd() returns trigger language plpgsql set search_path = public as $$
declare skip text[] := array['status', 'invoice_id', 'updated_at'];
begin
  new.nr := old.nr; new.created_by := old.created_by; new.created_at := old.created_at; new.updated_at := now();
  if coalesce(current_setting('lilou.offerte', true), '') <> '1' then
    if new.invoice_id is distinct from old.invoice_id then raise exception 'Maak de factuur met de knop bij de offerte.'; end if;
    if new.status = 'gefactureerd' and old.status <> 'gefactureerd' then raise exception 'Maak de factuur met de knop bij de offerte.'; end if;
    if old.status = 'gefactureerd' and new.status <> 'gefactureerd' then raise exception 'Van deze offerte is al een factuur gemaakt.'; end if;
  end if;
  if old.status <> 'concept' and (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    raise exception 'Alleen een concept kun je aanpassen. Zet de offerte eerst terug naar concept.';
  end if;
  return new;
end $$;
drop trigger if exists quotes_upd on public.quotes;
create trigger quotes_upd before update on public.quotes for each row execute function public.trg_quote_upd();

-- Factuur: een nieuw concept heeft nooit een nummer; definitief is definitief.
create or replace function public.trg_invoice_ins() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.nr := null; new.status := 'concept'; new.finalized_at := null; new.finalized_by := null; new.paid_at := null;
  new.created_by := public.my_employee_id();
  new.created_at := now(); new.updated_at := now();
  new.datum := coalesce(new.datum, public.today_nl());
  if coalesce(current_setting('lilou.offerte', true), '') <> '1' then new.quote_id := null; new.credit_of := null; end if;
  return new;
end $$;
drop trigger if exists invoices_ins on public.invoices;
create trigger invoices_ins before insert on public.invoices for each row execute function public.trg_invoice_ins();

create or replace function public.trg_invoice_upd() returns trigger language plpgsql set search_path = public as $$
declare skip text[] := array['status', 'paid_at', 'updated_at']; via boolean := coalesce(current_setting('lilou.offerte', true), '') = '1';
begin
  new.created_by := old.created_by; new.created_at := old.created_at; new.updated_at := now();
  new.quote_id := old.quote_id; new.credit_of := old.credit_of;
  if old.status = 'concept' then
    if not via then
      if new.status <> 'concept' or new.nr is not null then raise exception 'Gebruik de knop Definitief maken.'; end if;
      new.finalized_at := null; new.finalized_by := null; new.paid_at := null;
    end if;
    return new;
  end if;
  -- definitief of betaald: alleen de directie zet 'betaald' aan of uit, verder verandert er niets meer
  if (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    raise exception 'Een definitieve factuur kun je niet meer wijzigen. Maak een creditfactuur.';
  end if;
  if new.status = 'concept' then raise exception 'Een definitieve factuur kun je niet meer wijzigen. Maak een creditfactuur.'; end if;
  if new.status is distinct from old.status then
    if not public.is_manager() then raise exception 'Alleen de directie zet een factuur op betaald.'; end if;
    new.paid_at := case when new.status = 'betaald' then now() else null end;
  else
    new.paid_at := old.paid_at;
  end if;
  return new;
end $$;
drop trigger if exists invoices_upd on public.invoices;
create trigger invoices_upd before update on public.invoices for each row execute function public.trg_invoice_upd();

create or replace function public.trg_invoice_del() returns trigger language plpgsql set search_path = public as $$
begin
  if old.status <> 'concept' then raise exception 'Een definitieve factuur kun je niet verwijderen. Maak een creditfactuur.'; end if;
  return old;
end $$;
drop trigger if exists invoices_del on public.invoices;
create trigger invoices_del before delete on public.invoices for each row execute function public.trg_invoice_del();
revoke execute on function public.trg_quote_ins(), public.trg_quote_upd(), public.trg_invoice_ins(), public.trg_invoice_upd(), public.trg_invoice_del() from public, anon, authenticated;

-- Definitief maken: hier wordt het factuurnummer uitgedeeld (verder vanaf 1007, zonder gaten of dubbele nummers).
create or replace function public.finalize_invoice(p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare i public.invoices; n int;
begin
  if not public.is_planner() then raise exception 'Geen rechten'; end if;
  perform pg_advisory_xact_lock(hashtext('invoice-nr'));
  select * into i from public.invoices where id = p_id for update;
  if i.id is null then raise exception 'Factuur niet gevonden.'; end if;
  if i.status <> 'concept' then raise exception 'Deze factuur is al definitief (nummer %).', i.nr; end if;
  if trim(i.klant) = '' then raise exception 'Vul eerst in voor wie de factuur is.'; end if;
  if not exists (select 1 from jsonb_array_elements(i.lines) l where coalesce(l->>'n', '') <> '' and l->>'h' is null) then
    raise exception 'Zet eerst minstens één regel op de factuur.';
  end if;
  select greatest(1006, coalesce(max(nr), 0)) + 1 into n from public.invoices;
  perform set_config('lilou.offerte', '1', true);
  update public.invoices set nr = n, status = 'definitief', finalized_at = now(), finalized_by = public.my_employee_id(),
         vervaldatum = coalesce(vervaldatum, datum + 14)
   where id = p_id;
  perform set_config('lilou.offerte', '', true);
  return n;
end $$;

-- Van een offerte een conceptfactuur maken; de offerte zelf blijft zoals hij is.
create or replace function public.quote_to_invoice(p_quote uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare q public.quotes; nid uuid;
begin
  if not public.is_planner() then raise exception 'Geen rechten'; end if;
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null then raise exception 'Offerte niet gevonden.'; end if;
  if q.invoice_id is not null then raise exception 'Van deze offerte is al een factuur gemaakt.'; end if;
  perform set_config('lilou.offerte', '1', true);
  insert into public.invoices (quote_id, klant, tav, adres, pc, mail, leverdatum, vervaldatum, kenmerk, lines)
  values (q.id, q.klant, q.tav, q.adres, q.pc, q.mail, q.event_date, public.today_nl() + 14, 'Offerte ' || q.nr, q.lines)
  returning id into nid;
  update public.quotes set status = 'gefactureerd', invoice_id = nid where id = q.id;
  perform set_config('lilou.offerte', '', true);
  return nid;
end $$;

-- Creditfactuur: nieuw concept met dezelfde regels in min, verwijst naar het origineel.
create or replace function public.credit_invoice(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.invoices; nid uuid; ls jsonb;
begin
  if not public.is_planner() then raise exception 'Geen rechten'; end if;
  select * into i from public.invoices where id = p_id;
  if i.id is null then raise exception 'Factuur niet gevonden.'; end if;
  if i.status = 'concept' then raise exception 'Een concept kun je gewoon aanpassen of verwijderen.'; end if;
  if i.credit_of is not null then raise exception 'Dit is zelf een creditfactuur.'; end if;
  select coalesce(jsonb_agg(case when l ? 'q' and (l->>'q') ~ '^-?\d+([.,]\d+)?$'
           then jsonb_set(l, '{q}', to_jsonb(-(replace(l->>'q', ',', '.')::numeric))) else l end order by ord), '[]'::jsonb)
    into ls from jsonb_array_elements(i.lines) with ordinality as t(l, ord);
  perform set_config('lilou.offerte', '1', true);
  insert into public.invoices (credit_of, klant, tav, adres, pc, mail, leverdatum, vervaldatum, kenmerk, boekingsregel, lines)
  values (i.id, i.klant, i.tav, i.adres, i.pc, i.mail, i.leverdatum, public.today_nl() + 14, 'Creditfactuur bij factuur ' || i.nr, i.boekingsregel, ls)
  returning id into nid;
  perform set_config('lilou.offerte', '', true);
  return nid;
end $$;
revoke execute on function public.finalize_invoice(uuid), public.quote_to_invoice(uuid), public.credit_invoice(uuid) from public, anon;
grant execute on function public.finalize_invoice(uuid), public.quote_to_invoice(uuid), public.credit_invoice(uuid) to authenticated;


-- Update 78: fooienverdeling doet de eigenaar (niet de bedrijfsleider); persmail gaat naar administratie@lilou-ede.nl (niet naar MediaWow).
update public.mgmt_documents set body = replace(body,
  'Zorgt voor correcte kassa-afsluiting, fooienverdeling en aanlevering aan de boekhouding.',
  'Zorgt voor correcte kassa-afsluiting en aanlevering aan de boekhouding. De fooienverdeling doet de eigenaar.'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%kassa-afsluiting, fooienverdeling en aanlevering%';
update public.mgmt_documents set body = replace(body,
  '| Kassa, dagafsluiting en fooienverdeling | – | – | Controleert | Voert uit |',
  '| Kassa en dagafsluiting | – | – | Controleert | Voert uit |' || E'\n' || '| Fooienverdeling | Doet de eigenaar | – | – | – |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Kassa, dagafsluiting en fooienverdeling |%';

update public.mgmt_documents set body = replace(body,
  'Stuurt mail van leveranciers en facturen door naar administratie@lilou-ede.nl (alleen voor de eigenaar) en pers-, samenwerkings- en marketingmails naar MediaWow.',
  'Stuurt mail van leveranciers, facturen en pers door naar administratie@lilou-ede.nl (alleen voor de eigenaar) en samenwerkings- en marketingmails naar MediaWow.'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%(alleen voor de eigenaar) en pers-, samenwerkings- en marketingmails naar MediaWow.%';
update public.mgmt_documents set body = replace(body,
  'mail van leveranciers en facturen naar administratie@lilou-ede.nl (alleen voor de eigenaar), en pers-, samenwerkings- en marketingmails naar MediaWow.',
  'mail van leveranciers, facturen en pers naar administratie@lilou-ede.nl (alleen voor de eigenaar), en samenwerkings- en marketingmails naar MediaWow.'), updated_at = now()
 where slug = 'assistent-bedrijfsleider' and body like '%(alleen voor de eigenaar), en pers-, samenwerkings- en marketingmails naar MediaWow.%';
update public.mgmt_documents set body = replace(replace(body,
  'Geen. Leveranciers en facturen gaan naar administratie@lilou-ede.nl; die is alleen voor de eigenaar',
  'Geen. Leveranciers, facturen en pers gaan naar administratie@lilou-ede.nl; die is alleen voor de eigenaar'),
  '| Mail over pers, samenwerking en marketing |',
  '| Mail over samenwerking en marketing |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Mail over pers, samenwerking en marketing |%';
update public.mgmt_documents set body = replace(body,
  '- Pers-, samenwerkings- en marketingmail gaat naar MediaWow.',
  '- Persmail gaat naar administratie@lilou-ede.nl. Samenwerkings- en marketingmail gaat naar MediaWow.'), updated_at = now()
 where slug = 'afspraken' and body like '%- Pers-, samenwerkings- en marketingmail gaat naar MediaWow.%';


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

-- Update 80: datum in dienst, zodat het verlof in het eerste jaar naar rato wordt berekend
alter table public.employees add column if not exists contract_start date;

-- Update 81: maandloon zonder vakantiegeld (bijvoorbeeld de eigenaar)
alter table public.employee_private add column if not exists no_holiday_pay boolean not null default false;

-- Update 82: tijd voor tijd: correctie door de directie (bijvoorbeeld uitbetaalde uren)
alter table public.employee_private add column if not exists tvt_correction numeric(7, 2) not null default 0;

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

-- Update 86: per medewerker vastleggen of iemand vakkracht is volgens de horeca-cao (alleen directie ziet en wijzigt dit).
alter table public.employee_private add column if not exists cao_status text;
alter table public.employee_private drop constraint if exists employee_private_cao_status_check;
alter table public.employee_private add constraint employee_private_cao_status_check check (cao_status in ('vakkracht', 'niet_vakkracht'));

-- Update 87: het volgende factuurnummer is instelbaar (als er buiten de app een factuur is gemaakt).
-- Een nummer dat al bestaat wordt nooit opnieuw uitgegeven: het wordt altijd minstens het hoogste nummer + 1.
alter table public.settings add column if not exists invoice_start int not null default 1007;
alter table public.settings drop constraint if exists settings_invoice_start_check;
alter table public.settings add constraint settings_invoice_start_check check (invoice_start between 1 and 9999999);

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.finalize_invoice(uuid)'::regprocedure) into d;
  if position('invoice_start' in d) > 0 then return; end if;
  n := replace(d, $x$select greatest(1006, coalesce(max(nr), 0)) + 1 into n from public.invoices;$x$,
    $x$select greatest((select invoice_start from public.settings where id = 1), coalesce(max(nr), 0) + 1) into n from public.invoices;
  if exists (select 1 from public.invoices where nr = n) then raise exception 'Factuurnummer % bestaat al.', n; end if;$x$);
  if position('invoice_start' in n) = 0 then raise exception 'finalize_invoice: tekst niet gevonden'; end if;
  execute n;
end $$;
