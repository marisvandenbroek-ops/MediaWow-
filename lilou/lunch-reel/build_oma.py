"""Variant 'Oma neemt op' van de reel Nieuw nummer (1080x1920, 13 s). Op verzoek van de familie.

0-4 s: de telefoon gaat over in de zaal (foto/telefoon-lilou-ring.mp4). 4 s: klik, beeld van oma die opneemt,
langzaam inzoomen, zonder tekst. 8.6 s: overvloeier naar de zaal met het nummer.
BRON=foto (standaard): haar echte foto (foto/oma.jpg). BRON=zaal: AI-beeld van haar in de zaal (foto/oma-zaal.png).
Exports met oma gaan niet in de repo (.gitignore: export/*oma*). Bij de AI-versie het AI-label aanzetten.
"""
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-telefoon')
FPS, CLIP, PHOTO, XF, HOLD = 30, 4.0, 5.2, 0.6, 4.4
END = CLIP + PHOTO + HOLD - XF                 # 13 s
RINGS, PICK = [0.1, 1.35, 2.6], 4.0
BRON = os.environ.get('BRON', 'foto')
if BRON == 'zaal':
    IMG, PREP, FX, FY = 'foto/oma-zaal.png', 'scale=1080:-2,crop=1080:1920:0:(ih-1920)/2', 0.45, 0.42
    OUT = 'export/lilou-nieuw-nummer-oma-zaal.mp4'
else:
    IMG, PREP, FX, FY = 'foto/oma.jpg', 'crop=900:1600:470:0,scale=1080:1920', 0.444, 0.44
    OUT = 'export/lilou-nieuw-nummer-oma-foto.mp4'


def run(cmd):
    subprocess.run(cmd, check=True)


def main():
    clip = os.path.join(HERE, 'foto/telefoon-lilou-ring.mp4')
    still = os.path.join(TMP, 'laatste-zaal.png')
    run(['ffmpeg', '-v', 'error', '-y', '-sseof', '-0.05', '-i', clip, '-frames:v', '1', '-vf', 'scale=1080:1920', still])
    n1, n2 = int(PHOTO * FPS), int(HOLD * FPS)
    zoom = lambda z, n, fx, fy: (f"zoompan=z='1+{z}*on/{n}':x='iw*{fx}-(iw/zoom/2)':y='ih*{fy}-(ih/zoom/2)'"
                                 f":d={n}:s=1080x1920:fps={FPS}")
    fc = [
        f"[0:v]scale=1080:1920,fps={FPS},trim=0:{CLIP},setpts=PTS-STARTPTS,settb=1/{FPS}[a]",
        f"[1:v]{PREP},scale=2160:3840,{zoom(0.08, n1, FX, FY)},setsar=1,settb=1/{FPS}[p0]",
        f"[3:v]format=rgba,fade=t=in:st=0.8:d=0.6:alpha=1,fade=t=out:st=4.6:d=0.5:alpha=1[ot]",
        "[p0][ot]overlay=0:0:shortest=1,settb=1/30[p]",
        f"[2:v]scale=2160:3840,{zoom(0.06, n2, 0.5, 0.5)},setsar=1,settb=1/{FPS}[b]",
        "[a][p]concat=n=2:v=1:a=0,settb=1/30[ap]",
        f"[ap][b]xfade=transition=fade:duration={XF}:offset={CLIP + PHOTO - XF}[v0]",
        f"[4:v]format=rgba,fade=t=in:st={CLIP + PHOTO - XF + 0.8}:d=0.6:alpha=1[t]",
        "[v0][t]overlay=0:0[v]",
    ]
    bel = os.path.join(HERE, 'audio/telefoon-bel.mp3')
    ins = ['-i', clip, '-loop', '1', '-t', str(PHOTO), '-i', os.path.join(HERE, IMG),
           '-loop', '1', '-t', str(HOLD), '-i', still,
           '-loop', '1', '-t', str(PHOTO), '-i', f'{TMP}/oma-tekst.png',
           '-loop', '1', '-t', str(END), '-i', f'{TMP}/tekst.png']
    a, k = [], 5
    for r in RINGS:
        ins += ['-i', bel]
        a.append(f"[{k}:a]atrim=0:1.2,asetpts=PTS-STARTPTS,afade=t=out:st=1.0:d=0.2,adelay={int(r*1000)}:all=1[r{k}]")
        k += 1
    ins += ['-i', bel]
    a.append(f"[{k}:a]atrim=4.05:4.5,asetpts=PTS-STARTPTS,volume=1.4,adelay={int(PICK*1000)}:all=1[klik]")
    k += 1
    ins += ['-i', os.path.join(HERE, 'audio/house-groovy.mp3')]
    a.append(f"[{k}:a]atrim=0:{END - PICK},asetpts=PTS-STARTPTS,volume=0.5,afade=t=in:d=0.8,"
             f"afade=t=out:st={END - PICK - 1.4}:d=1.4,adelay={int((PICK + 0.3)*1000)}:all=1[muz]")
    labels = ''.join(f'[r{i}]' for i in range(5, 5 + len(RINGS))) + '[klik][muz]'
    a.append(f"{labels}amix=inputs={len(RINGS) + 2}:normalize=0,atrim=0:{END},loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, OUT)
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc + a), '-map', '[v]', '-map', '[aout]',
         '-t', str(END), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out])
    print('Klaar:', out)


if __name__ == '__main__':
    main()
