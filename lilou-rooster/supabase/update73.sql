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
