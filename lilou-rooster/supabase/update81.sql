-- Update 81: maandloon zonder vakantiegeld (bijvoorbeeld de eigenaar)
alter table public.employee_private add column if not exists no_holiday_pay boolean not null default false;
