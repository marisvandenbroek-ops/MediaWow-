-- Update 82: tijd voor tijd: correctie door de directie (bijvoorbeeld uitbetaalde uren)
alter table public.employee_private add column if not exists tvt_correction numeric(7, 2) not null default 0;
