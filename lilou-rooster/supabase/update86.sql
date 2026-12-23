-- Update 86: per medewerker vastleggen of iemand vakkracht is volgens de horeca-cao (alleen directie ziet en wijzigt dit).
alter table public.employee_private add column if not exists cao_status text;
alter table public.employee_private drop constraint if exists employee_private_cao_status_check;
alter table public.employee_private add constraint employee_private_cao_status_check check (cao_status in ('vakkracht', 'niet_vakkracht'));
