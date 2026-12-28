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
