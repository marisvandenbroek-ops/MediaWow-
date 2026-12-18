-- Update 72: in de documenten staat bij marketing, website en social media dat MediaWow dit doet.
update public.mgmt_documents set body = replace(body, 'de gastvrouw (tevens marketing)', 'de gastvrouw (tevens marketing via MediaWow)'), updated_at = now()
 where slug in ('bedrijfsleider', 'assistent-bedrijfsleider') and body like '%de gastvrouw (tevens marketing)%';
update public.mgmt_documents set body = replace(replace(replace(body,
   '| Gastvrouw (marketing) |', '| Gastvrouw (MediaWow) |'),
   '| Marketing, website, social media | – | Verantwoordelijk |', '| Marketing, website, social media | – | MediaWow (verantwoordelijk) |'),
   'Keuken, leveranciers en marketing blijven', 'Keuken, leveranciers en marketing (MediaWow) blijven'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Gastvrouw (marketing) |%';
update public.mgmt_documents set body = replace(body, 'De gastvrouw doet ook marketing, website en social media.', 'Marketing, website en social media worden gedaan door MediaWow (de gastvrouw).'), updated_at = now()
 where slug = 'afspraken' and body like '%De gastvrouw doet ook marketing, website en social media.%';
