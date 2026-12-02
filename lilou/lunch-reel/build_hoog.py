"""Staande, beeldvullende versie (9:16) van de reserveer-reel op de stemmen-audio.

Zelfde zinnen en timing als build_stemmen.py; alleen de opmaak is beeldvullend en het slotshot is een
staande camerarit (Runway) door de doorgang naar de lippenzaal, gemaakt van de foto van Annemijn.
"""
import build_bellen as b
import build_stemmen as s

SHOTS = [(src, val, dur) for src, val, dur in s.SHOTS]
STAAND = {'foto/ai-boog-dolly.mp4': 'foto/ai-boog-dolly-hoog.mp4',
          'foto/ai-lippenzaal-dolly-breed.mp4': 'foto/ai-lippenzaal-dolly.mp4'}
SHOTS = [(STAAND.get(src, src), val, dur) for src, val, dur in SHOTS]
# clips uit de reel van 30 nov hebben ingebrande dagnamen bovenin; die vallen beeldvullend in beeld
VERVANG = {('foto/clip-dagen.mov', 8.50): ('foto/ann-085.jpg', 0.50),
           ('foto/clip-dagen.mov', 4.70): ('foto/clip-keuken.mp4', 2.10)}
SHOTS = [(*VERVANG.get((src, val), (src, val)), dur) for src, val, dur in SHOTS]
# liggende foto's: horizontale focus kiezen
SHOTS = [(src, 0.55 if src == 'foto/ann-157.jpg' else val, dur) for src, val, dur in SHOTS]

if __name__ == '__main__':
    b.set_full()
    b.main(shots=SHOTS, lines=s.LINES, audio='foto/ref-audio-voorbeeld.m4a', audio_offset=0.2, end=15.3,
           out_name='lilou-tafel-reserveren-hoog-VOORBEELD-met-audio.mp4',
           silent_name='lilou-tafel-reserveren-hoog-zonder-geluid.mp4')
