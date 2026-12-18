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
