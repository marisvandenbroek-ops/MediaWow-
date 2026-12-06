"""Story 'Le 12 O'Clock' (1080x1920, ~9 s): de klok tikt van 11:56 naar 12:00 op de beat van
audio/house-groovy.mp3, over echte beelden van de lunchvoorbereiding. Op 12:00 een terracotta knal,
daarna de tartaar op tafel met de propositie. Een zacht tikje op elke minuut.

Gebruik: python3 build_12story.py -> export/lilou-12oclock-story.mp4
"""
import os
import subprocess
import build_bellen as b

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-12story')
BEAT = 60 / 123
T2 = 2 * BEAT
SHOTS = [  # (bron, start, tijd)
    ('foto/dbx-04.mp4', 2.0, '11:56'),   # tafel dekken
    ('foto/12-cappuccino.jpg', 0.42, '11:57'),  # cappuccino van knolselderij (foto 12 O'Clock)
    ('foto/dbx-07.mp4', 4.6, '11:58'),   # tartaar opmaken aan de pass
    ('foto/12-paling.jpg', 0.5, '11:59'),  # toast met gerookte paling (foto 12 O'Clock)
]
KNAL = T2                                # 12:00 in terracotta
SLOT_SRC, SLOT_START, SLOT = 'foto/12-tartaar.jpg', 0.5, 4.6   # steak tartare (foto 12 O'Clock)
T_KNAL = len(SHOTS) * T2
T_SLOT = T_KNAL + KNAL
END = round(T_SLOT + SLOT, 3)

HEAD = '''<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&display=block" rel="stylesheet">
<style>@font-face{font-family:Vonca;src:url(fonts/Vonca-Light.woff) format('woff');font-weight:300}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:transparent;color:#FFFDF8;text-align:center}
.cap{position:absolute;left:0;right:0;font-family:'DM Sans';font-weight:600;font-size:27px;letter-spacing:.42em;text-transform:uppercase;padding-left:.42em}
.v{position:absolute;left:0;right:0;font-family:Vonca;font-weight:300;line-height:1}
</style></head><body>'''


def png(html, out):
    f = os.path.join(HERE, '_12.html')
    with open(f, 'w') as h:
        h.write(HEAD + html + '</body></html>')
    js = f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();
const p=await b.newPage({{viewport:{{width:1080,height:1920}}}});await p.goto('file://{f}');
await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
await p.screenshot({{path:'{out}',omitBackground:true}});await b.close();}})()"""
    subprocess.run(['node', '-e', js], check=True)
    os.remove(f)


def clip(src, val, dur, out):
    """Video via build_bellen; foto's met een vloeiende zoom (berekend op 3x resolutie, dus geen verspringen)."""
    if src.endswith(('.mp4', '.mov')):
        return b.shot_clip_full(src, val, dur, out)
    n = round(dur * 30)
    vf = (f"scale='if(gt(a,9/16),-2,3240)':'if(gt(a,9/16),5760,-2)':flags=lanczos,"
          f"crop=3240:5760:'(iw-3240)*{val}':'(ih-5760)/2',"
          f"zoompan=z='1+0.05*on/{n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={n}:s=1080x1920:fps=30")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(HERE, src), '-vf', vf, '-frames:v', str(n),
                    '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', '30', out], check=True)


def main():
    os.makedirs(TMP, exist_ok=True)
    b.set_full()
    parts = []
    for i, (src, start, tijd) in enumerate(SHOTS):
        clip_out = os.path.join(TMP, f'shot{i}.mp4')
        clip(src, start, T2, clip_out)
        parts.append(clip_out)
        png(f'''<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(23,17,14,.65) 0%,rgba(23,17,14,.35) 30%,rgba(23,17,14,0) 45%)"></div>
<img src="../twelve/logo-o-ivoor-900.png" style="position:absolute;left:498px;top:140px;width:84px">
<div class="v" style="top:290px;font-size:300px;letter-spacing:-.03em;text-shadow:0 6px 60px rgba(23,17,14,.6)">{tijd}</div>''',
            os.path.join(TMP, f't{i}.png'))
    # 12:00: volledig terracotta kader
    png('''<div style="position:absolute;inset:0;background:#8F2509"></div>
<img src="../twelve/logo-o-ivoor-900.png" style="position:absolute;left:480px;top:400px;width:120px">
<div class="v" style="top:740px;font-size:380px;letter-spacing:-.03em">12:00</div>
<div class="cap" style="top:1240px;color:#F3D9C8">Aan tafel</div>''', os.path.join(TMP, 'knal.png'))
    png('''<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,253,248,.96) 0%,rgba(255,253,248,.9) 17%,rgba(255,253,248,0) 30%,rgba(255,253,248,0) 63%,rgba(255,253,248,.92) 71%,#FFFDF8 76%)"></div>
<img src="../twelve/logo-o-terra.png" style="position:absolute;left:498px;top:110px;width:84px">
<div style="position:absolute;left:0;right:0;top:215px;display:flex;justify-content:center;align-items:baseline;gap:20px;font-family:Vonca;font-weight:300;line-height:1;color:#17110E">
<span style="font-size:72px">Le</span><span style="font-size:230px;color:#8F2509;letter-spacing:-.04em">12</span><span style="font-size:72px">O’Clock</span></div>
<div style="position:absolute;left:0;right:0;top:1390px;font-family:Vonca;font-weight:300;font-size:84px;line-height:1;color:#8F2509">Vandaag vanaf 12:00</div>
<div style="position:absolute;left:0;right:0;top:1500px;font-family:'DM Sans';font-weight:500;font-size:46px;color:#17110E">Vier klassiekers · € 32,50</div>
<div class="cap" style="top:1590px;font-size:31px;color:#17110E">Reserveer hier</div>
<svg style="position:absolute;left:522px;top:1640px" width="36" height="64" viewBox="0 0 36 64"><path d="M18 0V60M5 47L18 60L31 47" stroke="#8F2509" stroke-width="3" fill="none"/></svg>''',
        os.path.join(TMP, 'slot.png'))

    knal = os.path.join(TMP, 'knal.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-i', os.path.join(TMP, 'knal.png'), '-frames:v', str(round(KNAL * 30)),
                    '-vf', 'format=yuv420p,fps=30', '-c:v', 'libx264', '-crf', '16', '-r', '30', knal], check=True)
    parts.append(knal)
    slot = os.path.join(TMP, 'slot.mp4')
    clip(SLOT_SRC, SLOT_START, SLOT, slot)
    parts.append(slot)
    lst = os.path.join(TMP, 'list.txt')
    with open(lst, 'w') as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    band = os.path.join(TMP, 'band.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', band], check=True)

    # tikjes op elke minuutwissel en een diepere tik op 12:00
    ticks = os.path.join(TMP, 'ticks.wav')
    expr = '+'.join(
        [f"0.5*sin(2*PI*2400*(t-{k*T2:.3f}))*exp(-(t-{k*T2:.3f})*90)*gte(t,{k*T2:.3f})" for k in range(len(SHOTS))]
        + [f"0.9*sin(2*PI*900*(t-{T_KNAL:.3f}))*exp(-(t-{T_KNAL:.3f})*25)*gte(t,{T_KNAL:.3f})"])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f"aevalsrc='{expr}':s=48000:d={END}", ticks], check=True)

    ins = ['-i', band]
    for i in range(len(SHOTS)):
        ins += ['-loop', '1', '-t', str(END), '-i', os.path.join(TMP, f't{i}.png')]
    ins += ['-loop', '1', '-t', str(END), '-i', os.path.join(TMP, 'slot.png'),
            '-i', os.path.join(HERE, 'audio/house-groovy.mp3'), '-i', ticks]
    fc = ["[0:v]setpts=PTS-STARTPTS[v0]"]
    last = 'v0'
    for i in range(len(SHOTS)):
        a = i * T2
        fc.append(f"[{last}][{i+1}:v]overlay=0:0:enable='between(t,{a:.3f},{a+T2-0.001:.3f})'[v{i+1}]")
        last = f'v{i+1}'
    k = len(SHOTS) + 1
    fc.append(f"[{k}:v]format=rgba,fade=t=in:st={T_SLOT+0.25:.3f}:d=0.5:alpha=1[card]")
    fc.append(f"[{last}][card]overlay=0:0[vout]")
    fc.append(f"[{k+1}:a]atrim=0:{END},afade=t=out:st={END-1.2}:d=1.2[m]")
    fc.append(f"[{k+2}:a]volume=0.8[tk]")
    fc.append("[m][tk]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, 'export', 'lilou-12oclock-story.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
                    '-t', str(END), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], check=True)
    print('Klaar:', out, END, 's')


if __name__ == '__main__':
    main()
