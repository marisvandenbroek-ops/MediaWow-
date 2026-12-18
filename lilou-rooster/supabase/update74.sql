-- Update 74: MediaWow is extern (niet in dienst) en staat met naam in de documenten.
update public.mgmt_documents set body = replace(body, 'speciale avonden samen met de gastvrouw.', 'speciale avonden samen met Mariska (MediaWow).'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%speciale avonden samen met de gastvrouw.%';
update public.mgmt_documents set body = replace(body, '| Eigenaar/chef | MediaWow | Bedrijfsleider |', '| Eigenaar/chef | MediaWow (Mariska) | Bedrijfsleider |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Eigenaar/chef | MediaWow | Bedrijfsleider |%';
update public.mgmt_documents set body = replace(replace(body,
   'worden gedaan door MediaWow.', 'worden gedaan door MediaWow (Mariska). MediaWow is een extern bedrijf en is niet in dienst van Lilou.'),
   'Geen persoonsnamen in de documenten; alleen functies (eigenaar/chef, MediaWow, bedrijfsleider).', 'Geen persoonsnamen van medewerkers in de documenten; alleen functies (eigenaar/chef, bedrijfsleider). MediaWow is extern en staat er wel met naam in.'), updated_at = now()
 where slug = 'afspraken' and body like '%worden gedaan door MediaWow.%';
