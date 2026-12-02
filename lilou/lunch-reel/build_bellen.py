"""Reel "Ik wil graag een tafel reserveren" (naar een voorbeeld van Cork & Crust).

Filmisch breedbeeld in het midden van een 9:16-kader, snelle knippen tussen echte LILOU-beelden,
en in het midden ondertitels van gasten die bellen om te reserveren. Muziek: audio/house.mp3.

Bronnen in foto/ (niet in de repo): clip-keuken.mp4 (reel 2 dec), clip-dagen.mov (reel 30 nov),
zaal-breed.png, zaal-boog.png en de foto's uit get-photos.sh.

Gebruik:  python3 build_bellen.py   ->  export/lilou-tafel-reserveren.mp4
"""
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-bellen')
FPS = 30
BW, BH, BY = 1080, 600, 660          # breedbeeld-band en positie in het 1080x1920-kader
END = 15.0

# (bron, start of focus, duur). Clips: start in seconden. Foto's: verticale focus 0..1.
SHOTS = [
    ('foto/zaal-breed.png', 0.50, 0.8),
    ('foto/clip-keuken.mp4', 0.30, 0.8),
    ('foto/glas-licht.jpeg', 0.40, 1.0),
    ('foto/clip-dagen.mov', 3.20, 0.5),
    ('foto/clip-keuken.mp4', 2.10, 0.5),
    ('foto/lunchzaal.jpeg', 0.45, 1.2),
    ('foto/chef-zw.jpeg', 0.35, 0.6),
    ('foto/clip-keuken.mp4', 3.80, 0.6),
    ('foto/champagne.jpeg', 0.50, 1.0),
    ('foto/zaal-boog.png', 0.60, 1.0),
    ('foto/glazen.jpeg', 0.45, 0.6),
    ('foto/clip-dagen.mov', 4.70, 0.6),
    ('foto/clip-dagen.mov', 8.50, 0.9),
    ('foto/tafel-kaars.jpeg', 0.55, 0.5),
    ('foto/clip-keuken.mp4', 7.40, 0.6),
    ('foto/mark-bank.jpeg', 0.47, 1.1),
    ('foto/clip-keuken.mp4', 9.00, 0.9),
]

# (tekst, van, tot)
LINES = [
    ('Hoi, kan ik een tafel reserveren?', 0.0, 1.6),
    ('Mijn man wordt vijftig.', 1.6, 2.6),
    ('We zijn met z’n vieren.', 2.6, 3.6),
    ('Een zakenlunch, om twaalf uur.', 3.6, 4.8),
    ('Hebben jullie nog plek op vrijdag?', 4.8, 6.0),
    ('Het is een meidenavond.', 6.0, 7.0),
    ('Een tafel voor tien.', 7.0, 8.0),
    ('Mogen we de wijnkaart alvast zien?', 8.0, 9.2),
    ('Mijn moeder en ik…', 9.2, 10.1),
    ('…zoeken een bijzondere plek.', 10.1, 11.2),
    ('Wij willen de mooiste tafel.', 11.2, 12.3),
]
BAND_END = sum(d for _, _, d in SHOTS)    # 13.2 s
CARD_IN = BAND_END


def run(cmd):
    subprocess.run(cmd, check=True)


def set_full():
    """Beeldvullend staand (9:16) in plaats van een breedbeeld-band."""
    global BW, BH, BY
    BW, BH, BY = 1080, 1920, 0


def shot_clip_full(src, val, dur, out):
    n = round(dur * FPS)
    path = os.path.join(HERE, src)
    enc = ['-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p']
    if src.endswith(('.mp4', '.mov')):
        # clip (staand of liggend): vullend uitsnijden, licht ingezoomd
        vf = (f"scale='if(gt(a,9/16),-2,1160)':'if(gt(a,9/16),2062,-2)',"
              f"crop=1080:1920:'(iw-1080)/2':'(ih-1920)/2',fps={FPS}")
        run(['ffmpeg', '-v', 'error', '-y', '-ss', str(val), '-i', path, '-frames:v', str(n), '-vf', vf, '-an', *enc, out])
    else:
        # foto: vullend, langzaam schuivend; val = verticale focus (staand) of horizontale focus (liggend)
        vf = (f"scale='if(gt(a,9/16),-2,1180)':'if(gt(a,9/16),2060,-2)',"
              f"crop=1080:1920:'if(gt(iw,1200),(iw-1080)*{val}+40*n/{n},(iw-1080)*(0.2+0.6*n/{n}))':"
              f"'if(gt(iw,1200),(ih-1920)/2,(ih-1920)*{val})',fps={FPS}")
        run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-i', path, '-frames:v', str(n), '-vf', vf, *enc, '-r', str(FPS), out])


def shot_clip(i, src, val, dur, out):
    if BH == 1920:
        return shot_clip_full(src, val, dur, out)
    n = round(dur * FPS)
    path = os.path.join(HERE, src)
    if src.endswith(('.mp4', '.mov')) and os.path.basename(src).startswith('ai-'):
        # liggende clip (Runway-camerabeweging op een echte foto): vul de band
        vf = f"scale={BW}:-2,crop={BW}:{BH}:0:'(ih-{BH})/2',fps={FPS}"
        run(['ffmpeg', '-v', 'error', '-y', '-ss', str(val), '-i', path, '-frames:v', str(n),
             '-vf', vf, '-an', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out])
    elif src.endswith(('.mp4', '.mov')):
        # verticale clip: horizontale band uit het midden, licht inzoomend
        vf = (f"crop=1080:{BH}:0:{660 if 'keuken' in src else 600},scale=1160:-2,"
              f"crop={BW}:{BH}:'(iw-{BW})/2':'(ih-{BH})/2',fps={FPS}")
        run(['ffmpeg', '-v', 'error', '-y', '-ss', str(val), '-i', path, '-frames:v', str(n),
             '-vf', vf, '-an', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out])
    else:
        # foto: langzaam schuivende uitsnede (geen filter, geen kleurcorrectie)
        vf = (f"scale=1180:-2,crop={BW}:{BH}:'(iw-{BW})*(0.15+0.7*n/{n})':'(ih-{BH})*{val}',fps={FPS}")
        run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-i', path, '-frames:v', str(n),
             '-vf', vf, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', str(FPS), out])


def main(shots=None, lines=None, audio='audio/house.mp3', out_name='lilou-tafel-reserveren.mp4',
         end=None, silent_name=None, audio_offset=0.0):
    shots = shots or SHOTS
    lines = lines or LINES
    end = end or END
    band_end = sum(d for _, _, d in shots)
    os.makedirs(TMP, exist_ok=True)
    parts = []
    for i, (src, val, dur) in enumerate(shots):
        out = os.path.join(TMP, f'shot{i:02d}.mp4')
        shot_clip(i, src, val, dur, out)
        parts.append(out)
    lst = os.path.join(TMP, 'list.txt')
    with open(lst, 'w') as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    band = os.path.join(TMP, 'band.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', band])

    # ondertitels en eindkaart als transparante PNG's (Vonca via de browser)
    import json
    jl = os.path.join(TMP, 'lines.json')
    with open(jl, 'w') as f:
        json.dump([t for t, _, _ in lines], f, ensure_ascii=False)
    run(['node', os.path.join(HERE, 'render-bellen-tekst.js'), jl])

    inputs = ['-f', 'lavfi', '-i', f'color=c=0x17110E:s=1080x1920:r={FPS}:d={end}', '-i', band]
    for k in range(len(lines)):
        inputs += ['-i', os.path.join(TMP, f'line{k:02d}.png')]
    inputs += ['-loop', '1', '-t', str(end), '-i', os.path.join(TMP, 'card.png'),
               '-ss', str(audio_offset), '-i', os.path.join(HERE, audio)]
    fc = [f"[1:v]fade=t=out:st={band_end-0.35}:d=0.35[b]", f"[0:v][b]overlay=0:{BY}:eof_action=pass[v0]"]
    last = 'v0'
    for k, (_, a, b) in enumerate(lines):
        fc.append(f"[{last}][{k+2}:v]overlay=0:0:enable='between(t,{a},{b-0.001})'[v{k+1}]")
        last = f'v{k+1}'
    ci = len(lines) + 2
    fc.append(f"[{ci}:v]format=rgba,fade=t=in:st={band_end}:d=0.6:alpha=1[card]")
    fc.append(f"[{last}][card]overlay=0:0[vout]")
    fc.append(f"[{ci+1}:a]atrim=0:{end},afade=t=in:d=0.1,afade=t=out:st={end-1.0}:d=1.0,"
              f"loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, 'export', out_name)
    run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
         '-t', str(end), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out])
    print('Klaar:', out)
    if silent_name:
        so = os.path.join(HERE, 'export', silent_name)
        run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-c:v', 'copy', '-an', '-movflags', '+faststart', so])
        print('Zonder geluid:', so)


if __name__ == '__main__':
    main()
