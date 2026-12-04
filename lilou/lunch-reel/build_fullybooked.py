"""Story 'Fully booked' (1080x1920, ~9 s): snelle knippen op de beat van audio/house-groovy.mp3 (123 BPM),
alleen beeld, daarna de volle zaal met 'Merci.' Alleen echte beelden (Dropbox-clips en foto ann-154).

Gebruik: python3 build_fullybooked.py -> export/lilou-fully-booked-story.mp4
"""
import os
import subprocess
import build_bellen as b

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-fullybooked')
BEAT = 60 / 123
T2 = 2 * BEAT
SHOTS = [  # (bron, start, duur, tekst): alleen beeld, geen woorden; de boodschap zit in de eindkaart
    ('foto/dbx-09.mp4', 8.00, T2, ''),   # brigade
    ('foto/dbx-13.mp4', 10.0, T2, ''),   # fornuis
    ('foto/dbx-12.mp4', 5.00, T2, ''),   # handen aan de pass
    ('foto/dbx-11.mp4', 6.00, T2, ''),   # opmaken
]
CARD_BG = '../vol/_bg.jpg'                # volle zaal (ann-154, linkerdeel)
CARD = 3.9
END = round(sum(s[2] for s in SHOTS) + CARD, 3)

HEAD = '''<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,600&display=block" rel="stylesheet">
<style>@font-face{font-family:Vonca;src:url(fonts/Vonca-Light.woff) format('woff');font-weight:300}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:transparent;color:#FFFDF8;text-align:center}
.cap{position:absolute;left:0;right:0;font-family:'DM Sans';font-weight:600;font-size:27px;letter-spacing:.42em;text-transform:uppercase}
</style></head><body>'''


def png(html, out):
    f = os.path.join(HERE, '_fb.html')
    with open(f, 'w') as h:
        h.write(HEAD + html + '</body></html>')
    js = f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();
const p=await b.newPage({{viewport:{{width:1080,height:1920}}}});await p.goto('file://{f}');
await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
await p.screenshot({{path:'{out}',omitBackground:true}});await b.close();}})()"""
    subprocess.run(['node', '-e', js], check=True)
    os.remove(f)


def main():
    os.makedirs(TMP, exist_ok=True)
    b.set_full()
    parts = []
    for i, (src, start, dur, tekst) in enumerate(SHOTS):
        clip = os.path.join(TMP, f'shot{i}.mp4')
        b.shot_clip_full(src, start, dur, clip)
        parts.append(clip)
        png('''<div style="position:absolute;left:0;right:0;top:0;height:520px;background:linear-gradient(180deg,rgba(23,17,14,.6),rgba(23,17,14,0))"></div>
<div class="cap" style="top:250px;color:#E3AC90">LILOU · Vanavond &amp; morgen</div>''',
            os.path.join(TMP, f't{i}.png'))
    png('''<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(23,17,14,.55) 0%,rgba(23,17,14,.35) 40%,rgba(23,17,14,.75) 100%)"></div>
<div class="cap" style="top:250px;color:#E3AC90">LILOU · Vanavond &amp; morgen</div>
<div style="position:absolute;left:0;right:0;top:660px;font-family:Vonca;font-weight:300;font-size:250px;line-height:1;letter-spacing:-.02em;text-shadow:0 4px 50px rgba(23,17,14,.6)">Merci.</div>
<div style="position:absolute;left:0;right:0;top:960px;font-family:Vonca;font-weight:300;font-size:56px;line-height:1.25;text-shadow:0 2px 30px rgba(23,17,14,.8)">We zitten vol. Dank je wel<br>dat je bij ons aan tafel komt.</div>
<div style="position:absolute;left:510px;top:1440px;width:60px;height:2px;background:#E3AC90"></div>
<div style="position:absolute;left:0;right:0;top:1475px;font-family:'DM Sans';font-size:34px;color:rgba(255,253,248,.88)">Een tafel voor een andere avond?</div>
<div class="cap" style="top:1540px;font-size:26px">0318-742125 · lilou-ede.nl</div>''', os.path.join(TMP, 'card.png'))

    slot = os.path.join(TMP, 'slot.mp4')
    b.shot_clip_full(CARD_BG, 0.5, CARD, slot)
    parts.append(slot)
    lst = os.path.join(TMP, 'list.txt')
    with open(lst, 'w') as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    band = os.path.join(TMP, 'band.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', band], check=True)

    ins = ['-i', band]
    for i in range(len(SHOTS)):
        ins += ['-loop', '1', '-t', str(END), '-i', os.path.join(TMP, f't{i}.png')]
    ins += ['-loop', '1', '-t', str(END), '-i', os.path.join(TMP, 'card.png'), '-i', os.path.join(HERE, 'audio/house-groovy.mp3')]
    fc = ["[0:v]setpts=PTS-STARTPTS[v0]"]
    t, last = 0.0, 'v0'
    for i, (_, _, dur, _) in enumerate(SHOTS):
        fc.append(f"[{last}][{i+1}:v]overlay=0:0:enable='between(t,{t:.3f},{t+dur-0.001:.3f})'[v{i+1}]")
        last, t = f'v{i+1}', t + dur
    k = len(SHOTS) + 1
    fc.append(f"[{k}:v]format=rgba,fade=t=in:st={t+0.15:.3f}:d=0.5:alpha=1[card]")
    fc.append(f"[{last}][card]overlay=0:0[vout]")
    fc.append(f"[{k+1}:a]atrim=0:{END},afade=t=out:st={END-1.2}:d=1.2,loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, 'export', 'lilou-fully-booked-story.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
                    '-t', str(END), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], check=True)
    print('Klaar:', out, END, 's')


if __name__ == '__main__':
    main()
