"""Versie van de reserveer-reel die loopt op de audio van het voorbeeld (stemmen van bellende gasten).

Die audio is van een ander account. Plaats daarom de versie ZONDER geluid en koppel de audio in Instagram
via 'Audio gebruiken'. De versie met geluid is alleen een voorbeeld om de timing te controleren.
De tijden hieronder volgen de stemmen (gemeten op de schermopname, 0,2 s verschoven zodat 'Hi!' vooraan staat).
"""
import build_bellen as b

LINES = [
    ('Hoi!', 0.05, 0.55),
    ('Kan ik een tafel reserveren?', 0.55, 1.30),
    ('Mijn man', 1.30, 1.80),
    ('heeft promotie gemaakt', 1.80, 2.55),
    ('en we willen de mooiste tafel', 2.55, 3.30),
    ('om het te vieren.', 3.30, 4.05),
    ('Hoi!', 4.05, 4.30),
    ('Kan ik een tafel reserveren', 4.30, 4.80),
    ('voor vier vriendinnen?', 4.80, 5.55),
    ('Het is meidenavond!', 5.55, 6.55),
    ('Ik wil graag reserveren,', 6.55, 7.55),
    ('een tafel voor tien.', 7.55, 8.30),
    ('Ja, voor vrijdag.', 8.30, 9.05),
    ('Mijn vader wordt vijftig.', 9.05, 10.55),
    ('Mogen we de menukaart zien?', 10.55, 12.05),
    ('Hoi.', 12.05, 12.30),
    ('Mijn moeder en ik', 12.30, 13.05),
    ('zoeken een bijzondere plek.', 13.05, 13.80),
]
# Foto's: album van Jim van der Meer (by.jimvdmeer), 18-11-2026. Knippen vallen op de zinnen, net als in het voorbeeld (som = 13.8 s, daarna de eindkaart)
SHOTS = [
    ('foto/jim-012.jpg', 0.50, 1.30),   # markies "Lilou c'est tout"
    ('foto/jim-146.jpg', 0.50, 1.25),   # gasten aan tafel
    ('foto/jim-093.jpg', 0.55, 0.75),   # zaal door de boog
    ('foto/champagne.jpeg', 0.50, 0.75),
    ('foto/jim-052.jpg', 0.50, 0.75),   # brigade in de keuken
    ('foto/jim-144.jpg', 0.50, 0.75),   # gasten
    ('foto/jim-072.jpg', 0.50, 1.00),   # rode wijn bij het gerecht
    ('foto/jim-136.jpg', 0.50, 1.00),   # handen aan de pas
    ('foto/jim-100.jpg', 0.50, 0.75),   # lange gedekte tafel
    ('foto/jim-042.jpg', 0.50, 0.75),   # gerecht op zwart
    ('foto/jim-106.jpg', 0.35, 0.75),   # chef in gesprek met een gast
    ('foto/jim-058.jpg', 0.50, 0.75),   # bord van opzij
    ('foto/jim-108.jpg', 0.50, 0.75),   # gedekte plek met O-kaart
    ('foto/jim-153.jpg', 0.50, 0.75),   # gerecht van boven
    ('foto/jim-150.jpg', 0.50, 1.00),   # bediening in beweging
    ('foto/jim-094.jpg', 0.60, 0.75),   # zaal
]

if __name__ == '__main__':
    b.main(shots=SHOTS, lines=LINES, audio='foto/ref-audio-voorbeeld.m4a', audio_offset=0.2, end=15.0,
           out_name='lilou-tafel-reserveren-VOORBEELD-met-audio.mp4',
           silent_name='lilou-tafel-reserveren-zonder-geluid.mp4')
