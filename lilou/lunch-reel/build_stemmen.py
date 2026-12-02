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
# Foto's: albums van Jim van der Meer (jim-*) en Annemijn Nagtzaam (ann-*). Nooit ann-018 t/m ann-024 (Mark voor de deur). Knippen vallen op de zinnen, net als in het voorbeeld (som = 13.8 s, daarna de eindkaart)
SHOTS = [                               # elk shot uniek; eindigt met twee camera-ritten naar binnen
    ('foto/ann-173.jpg', 0.00, 0.55),       # Hoi!                         markies bij avond
    ('foto/clip-avond.mp4', 0.20, 0.75),    # Kan ik een tafel reserveren? donkere zaal met lichtjes
    ('foto/clip-avond.mp4', 1.60, 1.25),    # Mijn man… promotie           champagne wordt ingeschonken
    ('foto/clip-avond.mp4', 3.00, 0.75),    # …de mooiste tafel            bediening schenkt aan tafel
    ('foto/jim-146.jpg', 0.50, 0.75),       # om het te vieren.            gasten proosten
    ('foto/clip-avond.mp4', 4.42, 0.50),    # Hoi! Kan ik reserveren       bloemstuk met gasten
    ('foto/jim-144.jpg', 0.50, 1.00),       # voor vier vriendinnen?       gasten met de bediening
    ('foto/ann-157.jpg', 0.50, 1.00),       # Het is meidenavond!          zaal, bediening in beweging
    ('foto/clip-keuken.mp4', 3.80, 1.00),   # Ik wil graag reserveren,     garneren
    ('foto/clip-avond.mp4', 7.00, 0.75),    # een tafel voor tien.         lange tafel met gasten
    ('foto/clip-avond.mp4', 8.60, 0.75),    # Ja, voor vrijdag.            borden op tafel
    ('foto/ann-078.jpg', 0.45, 0.75),       # Mijn vader wordt vijftig.    rode wijn wordt ingeschonken
    ('foto/jim-042.jpg', 0.50, 0.75),       #                              gerecht op zwart
    ('foto/ann-085.jpg', 0.50, 0.75),       # Mogen we de menukaart zien?  O-kaart op tafel
    ('foto/clip-keuken.mp4', 0.30, 0.75),   #                              chef met coquilles
    ('foto/ai-boog-dolly.mp4', 0.30, 1.00), # Mijn moeder en ik            camera door de boog de zaal in
    ('foto/ai-lippenzaal-dolly-breed.mp4', 0.30, 1.25),  # bijzondere plek.  camera de lippenzaal in
]

if __name__ == '__main__':
    b.main(shots=SHOTS, lines=LINES, audio='foto/ref-audio-voorbeeld.m4a', audio_offset=0.2, end=15.3,
           out_name='lilou-tafel-reserveren-VOORBEELD-met-audio.mp4',
           silent_name='lilou-tafel-reserveren-zonder-geluid.mp4')
