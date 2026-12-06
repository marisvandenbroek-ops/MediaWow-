"""Reel 'Le 12 O'Clock' (1080x1920, ~11 s) voor de feed.

Opbouw: de klok tikt naar twaalf over de voorbereiding (11:56 -> 11:59, steeds sneller, de laatste
seconden op een halve beat), 12:00 in terracotta, dan de borden een voor een met naam, en een terracotta
slotkaart met het hele aanbod. Geen 'reserveer hier' (het is een feedpost). Belangrijke tekst valt binnen
de 4:5-uitsnede van het profielraster.

Gebruik: python3 build_12reel.py -> export/lilou-12oclock-reel.mp4
"""
import os
import subprocess
from build_12story import png, clip

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-12reel')
B = 60 / 123
LOGO_IV = '<img src="../twelve/logo-o-ivoor-900.png" style="position:absolute;left:498px;top:140px;width:84px">'
LOGO_TE = '<img src="../twelve/logo-o-terra.png" style="position:absolute;left:498px;top:140px;width:84px">'
DONKER = '<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(23,17,14,.65) 0%,rgba(23,17,14,.3) 32%,rgba(23,17,14,0) 46%)"></div>'

# (bron, start/focus, duur in beats, soort, tekst)
SEQ = [
    ('foto/dbx-04.mp4', 2.0, 2, 'tijd', '11:56'),     # tafel dekken
    ('foto/dbx-05.mp4', 1.3, 2, 'tijd', '11:57'),     # glas poetsen
    ('foto/dbx-07.mp4', 4.6, 1, 'tijd', '11:58'),     # tartaar opmaken aan de pass
    ('foto/dbx-10.mp4', 4.6, 1, 'tijd', '11:59'),     # toast opmaken
    ('foto/dbx-09.mp4', 8.0, .5, 'sec', ':57'),       # brigade
    ('foto/dbx-13.mp4', 10.0, .5, 'sec', ':58'),      # fornuis
    ('foto/dbx-12.mp4', 5.0, .5, 'sec', ':59'),       # handen aan de pass
    (None, 0, 2, 'twaalf', '12:00'),
    ('foto/12-paling.jpg', .5, 2, 'bord', ('I', 'Toast', 'met gerookte paling')),
    ('foto/12-tartaar.jpg', .5, 2, 'bord', ('II', 'Steak tartare', 'klassiek, aan tafel')),
    ('foto/12-cappuccino.jpg', .42, 2, 'bord', ('III', 'Cappuccino', 'van knolselderij')),
    (None, 0, 3.6, 'slot', ''),           # seconden
]


def run(cmd):
    subprocess.run(cmd, check=True)


def kleur(out, dur, hexc):
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color=c={hexc}:s=1080x1920:r=30:d={dur:.3f}',
         '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out])


def overlay_png(i, soort, tekst):
    p = os.path.join(TMP, f'o{i}.png')
    if soort == 'tijd':
        png(DONKER + LOGO_IV + f'<div class="v" style="top:300px;font-size:300px;letter-spacing:-.03em;text-shadow:0 6px 60px rgba(23,17,14,.6)">{tekst}</div>', p)
    elif soort == 'sec':
        png(DONKER + LOGO_IV + f'<div class="v" style="top:300px;font-size:300px;letter-spacing:-.03em;text-shadow:0 6px 60px rgba(23,17,14,.6)">'
            f'<span style="opacity:.45">11:59</span><span style="font-size:150px;color:#F3D9C8">{tekst}</span></div>', p)
    elif soort == 'twaalf':
        png('<div style="position:absolute;inset:0;background:#8F2509"></div>'
            '<img src="../twelve/logo-o-ivoor-900.png" style="position:absolute;left:480px;top:420px;width:120px">'
            '<div class="v" style="top:700px;font-size:400px;letter-spacing:-.03em">12:00</div>'
            '<div class="cap" style="top:1230px;color:#F3D9C8">Aan tafel</div>', p)
    elif soort == 'bord':
        nr, naam, sub = tekst
        png('<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,253,248,.92) 0%,rgba(255,253,248,0) 20%,'
            'rgba(255,253,248,0) 64%,rgba(255,253,248,.94) 74%,#FFFDF8 80%)"></div>' + LOGO_TE +
            f'<div class="cap" style="top:1440px;color:#8F2509">Le 12 O’Clock · {nr}</div>'
            f'<div class="v" style="top:1490px;font-size:110px;color:#17110E">{naam}</div>'
            f'<div style="position:absolute;left:0;right:0;top:1618px;font-family:\'DM Sans\';font-size:40px;color:rgba(23,17,14,.75)">{sub}</div>', p)
    elif soort == 'slot':
        png('''<div style="position:absolute;inset:0;background:#8F2509"></div>
<img src="../twelve/logo-o-ivoor-900.png" style="position:absolute;left:480px;top:330px;width:120px">
<div style="position:absolute;left:0;right:0;top:500px;display:flex;justify-content:center;align-items:baseline;gap:22px;font-family:Vonca;font-weight:300;line-height:1">
<span style="font-size:84px">Le</span><span style="font-size:300px;color:#F3D9C8;letter-spacing:-.04em">12</span><span style="font-size:84px">O’Clock</span></div>
<div style="position:absolute;left:0;right:0;top:880px;font-family:'DM Sans';font-size:40px;line-height:1.75">
Toast met gerookte paling<br>Steak tartare<br>Cappuccino van knolselderij<br>Salade César</div>
<div style="position:absolute;left:510px;top:1250px;width:60px;height:2px;background:#F3D9C8"></div>
<div class="v" style="top:1290px;font-size:96px">€ 32,50</div>
<div class="cap" style="top:1420px;color:#F3D9C8">Woensdag t/m zondag · vanaf 12:00</div>
<div class="cap" style="top:1475px;font-size:25px">lilou-ede.nl · 0318-742125</div>''', p)
    return p


def main():
    os.makedirs(TMP, exist_ok=True)
    parts, ovs, t = [], [], 0.0
    for i, (src, val, beats, soort, tekst) in enumerate(SEQ):
        dur = beats * B if soort != 'slot' else beats
        dur = round(dur * 30) / 30          # hele frames, zodat beeld en tekst gelijk lopen
        o = os.path.join(TMP, f'p{i}.mp4')
        if src:
            clip(src, val, dur, o)
        else:
            kleur(o, dur, '0x8F2509')
        parts.append(o)
        ovs.append((overlay_png(i, soort, tekst), t, t + dur, soort))
        t += dur
    end = round(t, 3)
    lst = os.path.join(TMP, 'list.txt')
    with open(lst, 'w') as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    band = os.path.join(TMP, 'band.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', band])

    # tikjes: op elke wissel voor 12:00 (hoger en sneller bij de seconden), diepe tik op 12:00
    tk = []
    for (_, a, _, soort) in ovs:
        if soort == 'tijd':
            tk.append(f"0.5*sin(2*PI*2400*(t-{a:.3f}))*exp(-(t-{a:.3f})*90)*gte(t,{a:.3f})")
        elif soort == 'sec':
            tk.append(f"0.6*sin(2*PI*3000*(t-{a:.3f}))*exp(-(t-{a:.3f})*120)*gte(t,{a:.3f})")
        elif soort == 'twaalf':
            tk.append(f"0.95*sin(2*PI*880*(t-{a:.3f}))*exp(-(t-{a:.3f})*18)*gte(t,{a:.3f})")
    ticks = os.path.join(TMP, 'ticks.wav')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f"aevalsrc='{'+'.join(tk)}':s=48000:d={end}", ticks])

    ins = ['-i', band]
    for p, _, _, _ in ovs:
        ins += ['-loop', '1', '-t', str(end), '-i', p]
    ins += ['-i', os.path.join(HERE, 'audio/house-groovy.mp3'), '-i', ticks]
    fc, last = ["[0:v]setpts=PTS-STARTPTS[v0]"], 'v0'
    for k, (_, a, z, soort) in enumerate(ovs):
        src = f'[{k+1}:v]'
        if soort in ('bord', 'slot'):  # tekst zacht in
            fc.append(f"{src}format=rgba,fade=t=in:st={a+0.08:.3f}:d=0.25:alpha=1[f{k}]")
            src = f'[f{k}]'
        fc.append(f"[{last}]{src}overlay=0:0:enable='between(t,{a:.3f},{z-0.001:.3f})'[v{k+1}]")
        last = f'v{k+1}'
    n = len(ovs) + 1
    fc.append(f"[{n}:a]atrim=0:{end},afade=t=out:st={end-1.5}:d=1.5[mu]")
    fc.append(f"[{n+1}:a]volume=0.8[tk]")
    fc.append("[mu][tk]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, 'export', 'lilou-12oclock-reel.mp4')
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-map', '[aout]',
         '-t', str(end), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out])
    # cover voor het raster: de slotkaart
    run(['ffmpeg', '-v', 'error', '-y', '-ss', str(end - 1), '-i', out, '-frames:v', '1', '-q:v', '2',
         os.path.join(HERE, 'export', 'lilou-12oclock-reel-cover.jpg')])
    print('Klaar:', out, end, 's')


if __name__ == '__main__':
    main()
