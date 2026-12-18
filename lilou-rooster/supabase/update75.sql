-- Update 75: de regel over e-mail in de taakverdeling is duidelijker (wie beantwoordt welke mail).
update public.mgmt_documents set body = replace(body,
  '| E-mail (info@lilou-ede.nl) | Leveranciers | Pers, samenwerking, marketing | Klachten, offertes, sollicitaties; bewaakt reactietijd | Reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen |',
  '| Wie beantwoordt welke mail (info@lilou-ede.nl) | Mail van leveranciers | Mail over pers, samenwerking en marketing | Klachten, offertes en sollicitaties; bewaakt de reactietijd | Reserveringen, groepen, standaard private dining, allergieën en cadeaubonnen |'), updated_at = now()
 where slug = 'taakverdeling' and body like '%| E-mail (info@lilou-ede.nl) | Leveranciers |%';
