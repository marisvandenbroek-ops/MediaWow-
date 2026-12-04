-- Update 59: kaart als tekst met de originele pdf eronder (bv. kaasplateau voor de bediening)
alter table public.menu_cards add column if not exists show_pdf boolean not null default false;
