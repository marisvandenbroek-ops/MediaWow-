-- Update 62: vast maandloon (bijv. directie), naast of in plaats van een uurloon
-- Staat in employee_private: alleen de directie (en de medewerker zelf) ziet het. Telt niet mee in de totalen voor shiftleaders.
alter table public.employee_private add column if not exists monthly_salary numeric(10, 2);
