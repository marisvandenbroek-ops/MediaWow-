"""Reel 'Nieuw telefoonnummer' (1080x1920, ~10 s).

0-5 s: een terracotta draaischijftelefoon op een gedekte tafel gaat over (foto/telefoon-ring.mp4,
Runway-animatie van foto/telefoon.png). 5 s: klik van de hoorn, het beeld staat stil en schuift langzaam in,
het nummer verschijnt in Vonca. Geluid: audio/telefoon-bel.mp3 (bel + klik), daarna audio/house-groovy.mp3.
Beeld is met AI gemaakt: bij plaatsen 'AI-label' aanzetten.
"""
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, 'frames-telefoon')
NUMMER = '0318-742125'
CLIP, END, FPS = 5.0, 10.0, 30
RINGS = [0.15, 1.45, 2.75, 4.05]      # start van elke bel
PICK = 5.0                             # klik + nummer
CLIPFILE, OUT = 'foto/telefoon-ring.mp4', 'export/lilou-nieuw-nummer.mp4'
if os.environ.get('ZAAL'):             # variant in de eigen zaal (foto Annemijn, ann-107)
    CLIP, END, RINGS, PICK = 4.0, 9.0, [0.1, 1.35, 2.6], 4.0
    CLIPFILE, OUT = 'foto/telefoon-lilou-ring.mp4', 'export/lilou-nieuw-nummer-zaal.mp4'


def run(cmd):
    subprocess.run(cmd, check=True)


def overlay_png():
    html = f'''<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,500;9..40,700&display=block" rel="stylesheet">
<style>
@font-face{{font-family:Vonca;src:url(fonts/Vonca-Light.woff) format('woff');font-weight:300}}
html,body{{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden;color:#FFFDF8;text-align:center}}
.sh{{text-shadow:0 2px 30px rgba(23,17,14,.9),0 0 8px rgba(23,17,14,.6)}}
.cap{{position:absolute;left:0;right:0;font-family:'DM Sans';font-weight:500;font-size:24px;letter-spacing:.42em;text-transform:uppercase}}
#top{{top:250px}}
#num{{position:absolute;left:0;right:0;top:320px;font-family:Vonca;font-weight:300;font-size:142px;letter-spacing:-.01em;white-space:nowrap}}
#rule{{position:absolute;left:510px;top:520px;width:60px;height:1px;background:#FFFDF8}}
#line{{position:absolute;left:0;right:0;top:550px;font-family:Vonca;font-weight:300;font-style:italic;font-size:62px}}
#logo{{position:absolute;left:480px;top:1560px;width:120px;height:120px;background:#8F2509;
  -webkit-mask:url(img/logo-o-ivory.png) center/contain no-repeat}}
#tag{{top:665px;font-size:27px;font-weight:700;letter-spacing:.32em}}
</style></head><body>
<div style="position:absolute;left:0;right:0;top:0;height:980px;background:linear-gradient(180deg,rgba(23,17,14,.62) 0%,rgba(23,17,14,.45) 45%,rgba(23,17,14,0) 100%)"></div>
<div class="cap sh" id="top">LILOU · Nieuw nummer</div>
<div id="num" class="sh">{NUMMER}</div><div id="rule"></div>
<div id="line" class="sh">Bel ons voor een tafel.</div>
<div class="cap sh" id="tag">Of reserveer via lilou-ede.nl</div>
</body></html>'''
    f = os.path.join(HERE, '_tekst.html')
    with open(f, 'w') as h:
        h.write(html)
    js = f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();
const p=await b.newPage({{viewport:{{width:1080,height:1920}}}});await p.goto('file://{f}');
await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
await p.screenshot({{path:'{TMP}/tekst.png',omitBackground:true}});await b.close();}})()"""
    run(['node', '-e', js])
    os.remove(f)


def main():
    os.makedirs(TMP, exist_ok=True)
    overlay_png()
    clip = os.path.join(HERE, CLIPFILE)
    still = os.path.join(TMP, 'laatste.png')
    run(['ffmpeg', '-v', 'error', '-y', '-sseof', '-0.05', '-i', clip, '-frames:v', '1', '-vf', 'scale=1080:1920', still])
    hold = END - CLIP
    n = int(hold * FPS)
    fc = [
        f"[0:v]scale=1080:1920,fps={FPS},trim=0:{CLIP},setpts=PTS-STARTPTS[a]",
        # stilstaand laatste beeld, langzaam inzoomen
        f"[1:v]scale=2160:3840,zoompan=z='1+0.06*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1080x1920:fps={FPS}[b]",
        "[a][b]concat=n=2:v=1:a=0[v0]",
        # bovenkant iets donkerder voor de leesbaarheid, pas na het opnemen
        "[v0]null[v1]",
        f"[2:v]format=rgba,fade=t=in:st={PICK + 0.15}:d=0.6:alpha=1[t]",
        "[v1][t]overlay=0:0[v]",
    ]
    # geluid: bellen, klik, daarna zachte muziek
    bel = os.path.join(HERE, 'audio/telefoon-bel.mp3')
    ins = ['-i', clip, '-loop', '1', '-t', str(hold), '-i', still, '-loop', '1', '-t', str(END), '-i', f'{TMP}/tekst.png']
    a_parts, k = [], 3
    for r in RINGS:
        ins += ['-i', bel]
        a_parts.append(f"[{k}:a]atrim=0:1.2,asetpts=PTS-STARTPTS,afade=t=out:st=1.0:d=0.2,adelay={int(r*1000)}:all=1[r{k}]")
        k += 1
    ins += ['-i', bel]
    a_parts.append(f"[{k}:a]atrim=4.05:4.5,asetpts=PTS-STARTPTS,volume=1.4,adelay={int(PICK*1000)}:all=1[klik]")
    k += 1
    ins += ['-i', os.path.join(HERE, 'audio/house-groovy.mp3')]
    a_parts.append(f"[{k}:a]atrim=0:{END - PICK},asetpts=PTS-STARTPTS,volume=0.5,afade=t=in:d=0.6,"
                   f"afade=t=out:st={END - PICK - 1.2}:d=1.2,adelay={int((PICK + 0.25)*1000)}:all=1[muz]")
    labels = ''.join(f'[r{i}]' for i in range(3, 3 + len(RINGS))) + '[klik][muz]'
    a_parts.append(f"{labels}amix=inputs={len(RINGS) + 2}:normalize=0,atrim=0:{END},loudnorm=I=-14:TP=-1:LRA=11[aout]")
    out = os.path.join(HERE, OUT)
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc + a_parts), '-map', '[v]', '-map', '[aout]',
         '-t', str(END), '-ar', '48000', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out])
    print('Klaar:', out)


if __name__ == '__main__':
    main()
