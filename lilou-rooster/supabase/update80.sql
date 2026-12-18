-- Update 80: datum in dienst, zodat het verlof in het eerste jaar naar rato wordt berekend
alter table public.employees add column if not exists contract_start date;
