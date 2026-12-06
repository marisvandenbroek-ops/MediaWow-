"""Story 'Le 12 O'Clock' (1080x1920, ~9,5 s): het LILOU-logo O. is de klok.
Terracotta achtergrond, groot ivoren O., in de binnenkant van de O. de beelden, met wijzers die op de beat
van 11:56 naar 12:00 tikken. Op 12:00 wordt de O. ivoor. Slot: de steak tartare in de O.

Gebruik: python3 build_12o.py -> export/lilou-12oclock-o-story.mp4
Bronnen in foto/ (niet in de repo): dbx-04.mp4, dbx-07.mp4, 12-cappuccino.jpg, 12-paling.jpg, 12-tartaar.jpg
"""
import math
import os
import subprocess
from PIL import Image, ImageDraw, ImageFilter
import build_bellen as b

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-12o')
LOGO = os.path.join(HERE, '..', 'twelve', 'logo-o-ivoor-900.png')
TERRA, IVORY, INK = (143, 37, 9), (255, 253, 248), (23, 17, 14)
BEAT = 60 / 123
T2 = 2 * BEAT
# O. op het canvas
SC = 0.9
OX, OY = 162, 490
SHOTS = [  # (bron, focus, tijd, y-verschuiving van het beeld)
    ('foto/dbx-04.mp4', 2.0, (11, 56), 0),      # tafel dekken
    ('foto/12-cappuccino.jpg', 0.42, (11, 57), 0),  # cappuccino van knolselderij
    ('foto/dbx-07.mp4', 4.6, (11, 58), -120),   # steak tartare aan de pass
    ('foto/12-paling.jpg', 0.5, (11, 59), -60),  # toast met gerookte paling
]
SLOT_SRC, SLOT = 'foto/12-tartaar.jpg', 4.6
T_KNAL = len(SHOTS) * T2
T_SLOT = T_KNAL + T2
END = round(T_SLOT + SLOT, 3)


def run(cmd):
    subprocess.run(cmd, check=True)


def layers():
    """Ring (ivoor), masker van de binnenkant van de O., en het middelpunt."""
    lg = Image.open(LOGO).convert('RGBA')
    lg = lg.resize((round(lg.width * SC), round(lg.height * SC)), Image.LANCZOS)
    ring = Image.new('RGBA', (1080, 1920), (0, 0, 0, 0))
    ring.alpha_composite(lg, (OX, OY))
    ring.save(os.path.join(TMP, 'ring.png'))
    a = ring.split()[3].point(lambda v: 255 if v > 100 else 0)
    # binnenkant: vul vanuit het midden van de O. (rij door het midden, tussen de twee ringranden)
    cy = OY + lg.height // 2
    row = [a.getpixel((x, cy)) for x in range(1080)]
    edges = [x for x in range(1, 1080) if (row[x] > 0) != (row[x - 1] > 0)]
    cx = (edges[1] + edges[2]) // 2
    fill = a.copy()
    ImageDraw.floodfill(fill, (cx, cy), 128)
    inner = fill.point(lambda v: 255 if v == 128 else 0)
    # iets onder de ring laten doorlopen, zodat er geen naad ontstaat
    inner = inner.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1))
    inner.save(os.path.join(TMP, 'mask.png'))
    return cx, cy


def wijzers(cx, cy, h, m, out, kleur=IVORY, schaduw=True):
    S = 3
    im = Image.new('RGBA', (1080 * S, 1920 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    am = math.radians(m * 6)
    ah = math.radians((h % 12 + m / 60) * 30)

    def hand(a, lengte, dikte, col):
        x, y = cx * S + lengte * S * math.sin(a), cy * S - lengte * S * math.cos(a)
        x0, y0 = cx * S - 34 * S * math.sin(a), cy * S + 34 * S * math.cos(a)
        d.line([(x0, y0), (x, y)], fill=col, width=dikte * S)
        d.ellipse([x - dikte * S / 2, y - dikte * S / 2, x + dikte * S / 2, y + dikte * S / 2], fill=col)
        d.ellipse([x0 - dikte * S / 2, y0 - dikte * S / 2, x0 + dikte * S / 2, y0 + dikte * S / 2], fill=col)

    hand(ah, 165, 11, kleur + (255,))
    hand(am, 265, 6, kleur + (255,))
    r = 14 * S
    d.ellipse([cx * S - r, cy * S - r, cx * S + r, cy * S + r], fill=TERRA + (255,), outline=kleur + (255,), width=3 * S)
    im = im.resize((1080, 1920), Image.LANCZOS)
    if schaduw:
        sh = Image.new('RGBA', im.size, INK + (0,))
        sh.putalpha(im.split()[3].point(lambda v: int(v * .55)).filter(ImageFilter.GaussianBlur(10)))
        base = Image.new('RGBA', im.size, (0, 0, 0, 0))
        base.alpha_composite(sh, (0, 6))
        base.alpha_composite(im)
        im = base
    im.save(out)


HEAD = '''<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&display=block" rel="stylesheet">
<style>@font-face{font-family:Vonca;src:url(fonts/Vonca-Light.woff) format('woff');font-weight:300}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:transparent;color:#FFFDF8;text-align:center}
.cap{position:absolute;left:0;right:0;font-family:'DM Sans';font-weight:600;font-size:28px;letter-spacing:.42em;text-transform:uppercase}
.v{position:absolute;left:0;right:0;font-family:Vonca;font-weight:300;line-height:1}
</style></head><body>'''


def png(html, out):
    f = os.path.join(HERE, '_12o.html')
    with open(f, 'w') as h:
        h.write(HEAD + html + '</body></html>')
    js = f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();
const p=await b.newPage({{viewport:{{width:1080,height:1920}}}});await p.goto('file://{f}');
await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
await p.screenshot({{path:'{out}',omitBackground:true}});await b.close();}})()"""
    run(['node', '-e', js])
    os.remove(f)


def bron(src, val, dur, dy, out):
    """Vullend 1080x1920 beeld; foto's met een vloeiende zoom. dy schuift het onderwerp omhoog (negatief) of omlaag."""
    n = round(dur * 30)
    if src.endswith(('.mp4', '.mov')):
        tmp = out + '.raw.mp4'
        b.shot_clip_full(src, val, dur, tmp)
        run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-vf', f"scale=1240:-2,crop=1080:1920:80:{(2204-1920)//2 - dy}",
             '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out])
        os.remove(tmp)
        return
    vf = (f"scale='if(gt(a,9/16),-2,3240)':'if(gt(a,9/16),5760,-2)':flags=lanczos,"
          f"crop=3240:5760:'(iw-3240)*{val}':'(ih-5760)/2',"
          f"zoompan=z='1.08+0.05*on/{n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2-({dy}*3)/zoom':d={n}:s=1080x1920:fps=30")
    run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(HERE, src), '-vf', vf, '-frames:v', str(n),
         '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', '30', out])


def main():
    os.makedirs(TMP, exist_ok=True)
    b.set_full()
    cx, cy = layers()
    ring, mask = os.path.join(TMP, 'ring.png'), os.path.join(TMP, 'mask.png')

    # beeld in de O.: per shot een bron, dan ivoor (12:00), dan de tartaar
    parts = []
    for i, (src, val, _, dy) in enumerate(SHOTS):
        o = os.path.join(TMP, f'in{i}.mp4')
        bron(src, val, T2, dy, o)
        parts.append(o)
    ivo = os.path.join(TMP, 'in-ivoor.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color=c=0xFFFDF8:s=1080x1920:r=30:d={T2:.3f}',
         '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', ivo])
    parts.append(ivo)
    slot = os.path.join(TMP, 'in-slot.mp4')
    bron(SLOT_SRC, 0.5, SLOT, -90, slot)
    parts.append(slot)
    lst = os.path.join(TMP, 'list.txt')
    with open(lst, 'w') as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    band = os.path.join(TMP, 'band.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', band])

    # wijzers en teksten
    for i, (_, _, (h, m), _) in enumerate(SHOTS):
        wijzers(cx, cy, h, m, os.path.join(TMP, f'w{i}.png'))
        png(f'<div class="cap" style="top:200px">LILOU · Le 12 O’Clock</div>'
            f'<div class="v" style="top:1350px;font-size:190px;letter-spacing:-.02em">{h}:{m:02d}</div>',
            os.path.join(TMP, f't{i}.png'))
    wijzers(cx, cy, 12, 0, os.path.join(TMP, 'w12.png'), kleur=TERRA, schaduw=False)
    png('<div class="cap" style="top:200px">LILOU · Le 12 O’Clock</div>'
        '<div class="v" style="top:1350px;font-size:190px;letter-spacing:-.02em">12:00</div>'
        '<div class="cap" style="top:1580px;color:#F3D9C8">Aan tafel</div>', os.path.join(TMP, 't12.png'))
    png('''<div class="v" style="top:240px;font-size:96px;display:flex;justify-content:center;align-items:baseline;gap:20px">
<span>Le</span><span style="font-size:200px;color:#F3D9C8;letter-spacing:-.04em">12</span><span>O’Clock</span></div>
<div class="v" style="top:1335px;font-size:86px">Vandaag vanaf 12:00</div>
<div style="position:absolute;left:0;right:0;top:1445px;font-family:'DM Sans';font-weight:500;font-size:44px">Vier klassiekers · € 32,50</div>
<div class="cap" style="top:1543px;font-size:30px;color:#F3D9C8">Reserveer hier</div>
<svg style="position:absolute;left:522px;top:1593px" width="36" height="64" viewBox="0 0 36 64"><path d="M18 0V60M5 47L18 60L31 47" stroke="#FFFDF8" stroke-width="3" fill="none"/></svg>''',
        os.path.join(TMP, 'tslot.png'))

    # tikjes
    ticks = os.path.join(TMP, 'ticks.wav')
    expr = '+'.join(
        [f"0.5*sin(2*PI*2400*(t-{k*T2:.3f}))*exp(-(t-{k*T2:.3f})*90)*gte(t,{k*T2:.3f})" for k in range(len(SHOTS))]
        + [f"0.9*sin(2*PI*900*(t-{T_KNAL:.3f}))*exp(-(t-{T_KNAL:.3f})*25)*gte(t,{T_KNAL:.3f})"])
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f"aevalsrc='{expr}':s=48000:d={END}", ticks])

    L = lambda p: ['-loop', '1', '-t', str(END), '-i', p]
    ins = ['-f', 'lavfi', '-i', f'color=c=0x8F2509:s=1080x1920:r=30:d={END}', '-i', band, *L(mask), *L(ring)]
    over = []
    for i in range(len(SHOTS)):
        ins += L(os.path.join(TMP, f'w{i}.png')) + L(os.path.join(TMP, f't{i}.png'))
        over.append((i * T2, (i + 1) * T2))
    ins += L(os.path.join(TMP, 'w12.png')) + L(os.path.join(TMP, 't12.png')) + L(os.path.join(TMP, 'tslot.png'))
    ins += ['-i', os.path.join(HERE, 'audio/house-groovy.mp3'), '-i', ticks]
    fc = ["[2:v]format=gray[m]", "[1:v]setpts=PTS-STARTPTS,format=rgba[bd]", "[bd][m]alphamerge[in]",
          "[0:v][in]overlay=0:0[a0]", "[a0][3:v]overlay=0:0[a1]"]
    last, k = 'a1', 4
    for i, (t0, t1) in enumerate(over):
        fc.append(f"[{last}][{k}:v]overlay=0:0:enable='between(t,{t0:.3f},{t1-0.001:.3f})'[w{i}]")
        fc.append(f"[w{i}][{k+1}:v]overlay=0:0:enable='between(t,{t0:.3f},{t1-0.001:.3f})'[x{i}]")
        last, k = f'x{i}', k + 2
    fc.append(f"[{last}][{k}:v]overlay=0:0:enable='between(t,{T_KNAL:.3f},{T_SLOT-0.001:.3f})'[w12]")
    fc.append(f"[w12][{k+1}:v]overlay=0:0:enable='between(t,{T_KNAL:.3f},{T_SLOT-0.001:.3f})'[x12]")
    fc.append(f"[{k+2}:v]format=rgba,fade=t=in:st={T_SLOT+0.2:.3f}:d=0.5:alpha=1[ts]")
    fc.append("[x12][ts]overlay=0:0[vout]")
    fc.append(f"[{k+3}:a]atrim=0:{END},afade=t=out:st={END-1.2}:d=1.2[mu]")
    fc.append(f"[{k+4}:a]volume=0.8[tk]")
    fc.append("[mu][tk]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, 'export', 'lilou-12oclock-o-story.mp4')
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
         '-t', str(END), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out])
    print('Klaar:', out, END, 's')


if __name__ == '__main__':
    main()
