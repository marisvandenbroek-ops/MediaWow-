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
# knippen vallen op de zinnen, net als in het voorbeeld (som = 13.8 s, daarna de eindkaart)
SHOTS = [
    ('foto/zaal-breed.png', 0.50, 1.30),
    ('foto/clip-keuken.mp4', 0.30, 1.25),
    ('foto/glas-licht.jpeg', 0.40, 0.75),
    ('foto/champagne.jpeg', 0.50, 0.75),
    ('foto/clip-dagen.mov', 3.20, 0.75),
    ('foto/lunchzaal.jpeg', 0.45, 0.75),
    ('foto/glazen.jpeg', 0.45, 1.00),
    ('foto/clip-keuken.mp4', 2.10, 1.00),
    ('foto/zaal-boog.png', 0.60, 0.75),
    ('foto/chef-zw.jpeg', 0.35, 0.75),
    ('foto/tafel-kaars.jpeg', 0.55, 0.75),
    ('foto/clip-dagen.mov', 4.70, 0.75),
    ('foto/clip-keuken.mp4', 3.80, 0.75),
    ('foto/clip-dagen.mov', 8.50, 0.75),
    ('foto/clip-dagen.mov', 6.20, 1.00),
    ('foto/mark-bank.jpeg', 0.47, 0.75),
]

if __name__ == '__main__':
    b.main(shots=SHOTS, lines=LINES, audio='foto/ref-audio-voorbeeld.m4a', audio_offset=0.2, end=15.0,
           out_name='lilou-tafel-reserveren-VOORBEELD-met-audio.mp4',
           silent_name='lilou-tafel-reserveren-zonder-geluid.mp4')
