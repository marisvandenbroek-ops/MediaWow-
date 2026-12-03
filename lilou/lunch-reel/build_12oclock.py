"""Reel Le 12 O'Clock (staand 9:16, bewegend beeld), geknipt op audio/house-groovy.mp3 (123 BPM).

Gerechten en prijs volgen de lunchkaart op lilou-ede.nl (Le 12 O'Clock, € 32,50; wo t/m zo vanaf 12:00).
Bronnen in foto/ (niet in de repo): dbx-* (video's van Mariska via Dropbox, 3 dec 2026).
"""
import build_bellen as b

BEAT = 60 / 123
T2, T3 = 2 * BEAT, 3 * BEAT

SHOTS = [
    ('foto/dbx-06.mp4', 0.20, T2),   # 12:00.                       zaal bij daglicht, bloemen
    ('foto/dbx-04.mp4', 5.20, T2),   # Le 12 O'Clock.               gedekte ronde tafel
    ('foto/dbx-10.mp4', 6.00, T3),   # Toast met gerookte paling.   garneren
    ('foto/dbx-07.mp4', 1.00, T3),   # Steak tartare.               tartare op de pass
    ('foto/dbx-13.mp4', 10.0, T3),   # Cappuccino van knolselderij. chef aan het fornuis
    ('foto/dbx-11.mp4', 6.00, T3),   # Salade César.                opmaken
    ('foto/dbx-12.mp4', 5.00, T2),   # € 32,50.                     handen op de pass
    ('foto/dbx-01.mp4', 1.00, T3),   # Woensdag t/m zondag          lichtsculptuur, daglicht door de ramen
]


def lines():
    teksten = ['12:00.', 'Le 12 O’Clock.', 'Toast met gerookte paling.', 'Steak tartare.',
               'Cappuccino van knolselderij.', 'Salade César.', '€ 32,50.', 'Woensdag t/m zondag,<br>vanaf 12:00.']
    out, t = [], 0.0
    for tekst, (_, _, d) in zip(teksten, SHOTS):
        out.append((tekst, t, t + d))
        t += d
    return out


if __name__ == '__main__':
    b.set_full()
    end = sum(d for _, _, d in SHOTS) + 8 * BEAT
    b.main(shots=SHOTS, lines=lines(), audio='audio/house-groovy.mp3', end=round(end, 3),
           out_name='lilou-12-oclock.mp4', silent_name='lilou-12-oclock-zonder-geluid.mp4')
