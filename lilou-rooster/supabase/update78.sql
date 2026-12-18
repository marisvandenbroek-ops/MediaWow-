-- Update 78: fooienverdeling doet de eigenaar (niet de bedrijfsleider); persmail gaat naar administratie@lilou-ede.nl (niet naar MediaWow).
update public.mgmt_documents set body = replace(body,
  'Zorgt voor correcte kassa-afsluiting, fooienverdeling en aanlevering aan de boekhouding.',
  'Zorgt voor correcte kassa-afsluiting en aanlevering aan de boekhouding. De fooienverdeling doet de eigenaar.'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%kassa-afsluiting, fooienverdeling en aanlevering%';
update public.mgmt_documents set body = replace(body,
  '| Kassa, dagafsluiting en fooienverdeling | – | – | Controleert | Voert uit |',
  '| Kassa en dagafsluiting | – | – | Controleert | Voert uit |' || E'\n' || '| Fooienverdeling | Doet de eigenaar | – | – | – |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Kassa, dagafsluiting en fooienverdeling |%';

update public.mgmt_documents set body = replace(body,
  'Stuurt mail van leveranciers en facturen door naar administratie@lilou-ede.nl (alleen voor de eigenaar) en pers-, samenwerkings- en marketingmails naar MediaWow.',
  'Stuurt mail van leveranciers, facturen en pers door naar administratie@lilou-ede.nl (alleen voor de eigenaar) en samenwerkings- en marketingmails naar MediaWow.'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%(alleen voor de eigenaar) en pers-, samenwerkings- en marketingmails naar MediaWow.%';
update public.mgmt_documents set body = replace(body,
  'mail van leveranciers en facturen naar administratie@lilou-ede.nl (alleen voor de eigenaar), en pers-, samenwerkings- en marketingmails naar MediaWow.',
  'mail van leveranciers, facturen en pers naar administratie@lilou-ede.nl (alleen voor de eigenaar), en samenwerkings- en marketingmails naar MediaWow.'), updated_at = now()
 where slug = 'assistent-bedrijfsleider' and body like '%(alleen voor de eigenaar), en pers-, samenwerkings- en marketingmails naar MediaWow.%';
update public.mgmt_documents set body = replace(replace(body,
  'Geen. Leveranciers en facturen gaan naar administratie@lilou-ede.nl; die is alleen voor de eigenaar',
  'Geen. Leveranciers, facturen en pers gaan naar administratie@lilou-ede.nl; die is alleen voor de eigenaar'),
  '| Mail over pers, samenwerking en marketing |',
  '| Mail over samenwerking en marketing |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| Mail over pers, samenwerking en marketing |%';
update public.mgmt_documents set body = replace(body,
  '- Pers-, samenwerkings- en marketingmail gaat naar MediaWow.',
  '- Persmail gaat naar administratie@lilou-ede.nl. Samenwerkings- en marketingmail gaat naar MediaWow.'), updated_at = now()
 where slug = 'afspraken' and body like '%- Pers-, samenwerkings- en marketingmail gaat naar MediaWow.%';
