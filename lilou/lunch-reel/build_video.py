"""Reserveer-reel (staand 9:16) met bewegend beeld: zelfde stemmen-audio en zinnen als build_stemmen.py.

Bronnen in foto/ (niet in de repo): dbx-01 t/m dbx-13 (video's van Mariska via Dropbox, 3 dec 2026),
clip-avond.mp4 en de twee camera-ritten van Runway. Knipduur per shot gelijk aan build_stemmen.py,
zodat de knippen op de stemmen blijven vallen. Elk shot is uniek; begin en eind zijn de camera-ritten.
"""
import build_bellen as b
import build_stemmen as s

SHOTS = [
    ('foto/ai-boog-dolly-hoog.mp4', 0.00, 1.30), # Hoi! Kan ik een tafel reserveren?  camera door de boog
    ('foto/clip-avond.mp4', 3.00, 1.25),         # Mijn man… promotie              bubbels worden ingeschonken
    ('foto/dbx-06.mp4', 0.20, 0.75),             # …de mooiste tafel               gedekte tafel met bloemen
    ('foto/dbx-04.mp4', 3.00, 0.75),             # om het te vieren.               glas op tafel gezet
    ('foto/dbx-07.mp4', 1.00, 0.50),             # Hoi! Kan ik reserveren          opmaken op de pass
    ('foto/clip-avond.mp4', 9.70, 1.00),         # voor vier vriendinnen?          hele zaal bij avond
    ('foto/dbx-09.mp4', 8.00, 1.00),             # Het is meidenavond!             de keuken in volle gang
    ('foto/dbx-10.mp4', 6.00, 1.00),             # Ik wil graag reserveren,        garneren met pincet
    ('foto/clip-avond.mp4', 7.00, 0.75),         # een tafel voor tien.            lange tafel
    ('foto/dbx-02.mp4', 0.50, 0.75),             # Ja, voor vrijdag.               wijnwand achter glas
    ('foto/dbx-13.mp4', 10.00, 0.75),            # Mijn vader wordt vijftig.       chef aan het fornuis
    ('foto/dbx-08.mp4', 3.00, 0.75),             #                                 amuse met glas
    ('foto/dbx-11.mp4', 6.00, 0.75),             # Mogen we de menukaart zien?     opmaken
    ('foto/clip-avond.mp4', 8.60, 0.75),         #                                 zaal, tafels
    ('foto/dbx-12.mp4', 5.00, 1.00),             # Hoi. Mijn moeder en ik          handen op de pass
    ('foto/ai-lippenzaal-dolly.mp4', 0.30, 1.25),# zoeken een bijzondere plek.     camera de lippenzaal in
]

if __name__ == '__main__':
    b.set_full()
    b.main(shots=SHOTS, lines=s.LINES, audio='foto/ref-audio-voorbeeld.m4a', audio_offset=0.2, end=15.3,
           out_name='lilou-tafel-reserveren-video-VOORBEELD-met-audio.mp4',
           silent_name='lilou-tafel-reserveren-video-zonder-geluid.mp4')
