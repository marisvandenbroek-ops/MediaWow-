-- Update 76: leveranciers en facturen gaan naar administratie@lilou-ede.nl en zijn alleen voor de eigenaar.
update public.mgmt_documents set body = replace(body,
  'Stuurt leveranciersmails door naar de eigenaar en pers-',
  'Stuurt mail van leveranciers en facturen door naar administratie@lilou-ede.nl (alleen voor de eigenaar) en pers-'), updated_at = now()
 where slug = 'bedrijfsleider' and body like '%Stuurt leveranciersmails door naar de eigenaar en pers-%';
update public.mgmt_documents set body = replace(body,
  'leveranciersmails naar de eigenaar, en pers-',
  'mail van leveranciers en facturen naar administratie@lilou-ede.nl (alleen voor de eigenaar), en pers-'), updated_at = now()
 where slug = 'assistent-bedrijfsleider' and body like '%leveranciersmails naar de eigenaar, en pers-%';
update public.mgmt_documents set body = replace(body,
  '| Wie beantwoordt welke mail (info@lilou-ede.nl) | Mail van leveranciers |',
  '| Wie beantwoordt welke mail (info@lilou-ede.nl) | Geen. Leveranciers en facturen gaan naar administratie@lilou-ede.nl; die is alleen voor de eigenaar |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%(info@lilou-ede.nl) | Mail van leveranciers |%';
update public.mgmt_documents set body = replace(body,
  'Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.',
  'Mail van leveranciers en facturen gaat naar administratie@lilou-ede.nl en is alleen voor de eigenaar.'), updated_at = now()
 where slug = 'afspraken' and body like '%Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.%';
