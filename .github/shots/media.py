#!/usr/bin/env python3
"""مادّةٌ للعرضِ مرسومةٌ بالحسابِ لا منقولةٌ عن أحد: مناظرُ تتحرّكُ ببطء، وموسيقى وأغلفة.
   python3 media.py <مجلَّد>  ←  video/ وaudio/ وposters/"""
import os, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter
OUT = sys.argv[1]; W, H = 1280, 720
for d in ('video', 'audio', 'posters'): os.makedirs(f'{OUT}/{d}', exist_ok=True)
hexc = lambda h: np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], float)

def ridge(rng, w, base, amp, rough=0.55):
    x = np.linspace(0, 1, w); y = np.zeros(w); a, f = 1.0, 2.0
    for _ in range(8):
        n = int(f) + 3; y += a * np.interp(x * f, np.arange(n), rng.uniform(-1, 1, n)); a *= rough; f *= 2
    return base + amp * y

def scene(seed, sky, sun, layers, stars=0, water=None, w=W, h=H):
    S = 2; w, h = w * S, h * S; rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    t = np.clip(yy / (h * 0.72), 0, 1) * (len(sky) - 1); i = np.minimum(t.astype(int), len(sky) - 2); f = (t - i)[..., None]
    c = np.array([hexc(s) for s in sky]); img = c[i] * (1 - f) + c[i + 1] * f
    if stars:
        for _ in range(stars):
            x, y = rng.integers(2, w - 3), rng.integers(2, int(h * 0.55)); b = rng.uniform(90, 255); r = rng.integers(1, 3)
            img[y:y + r + 1, x:x + r + 1] = np.maximum(img[y:y + r + 1, x:x + r + 1], b)
    sx, sy, sr, sc = sun; d = np.hypot(xx - sx * w, yy - sy * h); col = hexc(sc)
    glow = np.exp(-d / (h * 0.22))[..., None] * 0.75; img = img * (1 - glow) + col * glow
    disc = np.clip((sr * h - d) / (2 * S) + 0.5, 0, 1)[..., None]; img = img * (1 - disc) + np.minimum(col * 1.08 + 12, 255) * disc
    if water:
        top = int(water[0] * h); k = np.arange(h - top)
        src = np.clip(top - 1 - (k * 0.9).astype(int), 0, h - 1); ref = img[src]
        shift = (np.sin(k / (3 + k / 40) ) * (2 + k / 30)).astype(int)
        ref = np.stack([np.roll(r, s, axis=0) for r, s in zip(ref, shift)])
        img[top:] = ref * 0.62 + hexc(water[1]) * 0.38
    for n, (base, amp, colr) in enumerate(layers):
        y = ridge(rng, w, base * h, amp * h); m = np.clip((yy - y[None, :]) / S + 0.5, 0, 1)[..., None]
        if water: m = m * (yy < water[0] * h)[..., None]
        shade = hexc(colr) * (1 + 0.18 * np.clip((yy - y[None, :]) / h, 0, 1))[..., None]
        img = img * (1 - m) + np.minimum(shade, 255) * m
    img += rng.normal(0, 1.6, img.shape)
    return Image.fromarray(np.clip(img, 0, 255).astype('uint8')).resize((w // S, h // S), Image.LANCZOS)

SCENES = {
 'atlas':  dict(seed=4,  sky=['1b2a52','8a3f63','f0785a','ffc27a'], sun=(0.64,0.5,0.055,'ffe2a0'), layers=[(0.60,0.07,'8d4a5e'),(0.70,0.06,'5a3150'),(0.82,0.05,'2c1c38')]),
 'desert': dict(seed=11, sky=['070b22','14224f','2c3f7a','6d6a9a'], sun=(0.27,0.2,0.04,'f2f0da'), layers=[(0.72,0.035,'4a3f63'),(0.80,0.03,'33294d'),(0.90,0.03,'1a1430')], stars=420),
 'ocean':  dict(seed=23, sky=['2f6fa8','79b6d4','d9e8df','ffe9bd'], sun=(0.5,0.42,0.045,'fff3cf'), layers=[(0.60,0.02,'3f6c83')], water=(0.64,'1d5573')),
 'forest': dict(seed=31, sky=['c3d6d0','dce6da','eef0dd','f6efd2'], sun=(0.42,0.3,0.04,'fffbe6'), layers=[(0.52,0.05,'a6c0b2'),(0.63,0.05,'719484'),(0.75,0.05,'3d6355'),(0.88,0.04,'173a30')]),
 'dusk':   dict(seed=47, sky=['1a1140','4b1f6b','a8346f','f58a5b'], sun=(0.34,0.55,0.06,'ffcf8a'), layers=[(0.66,0.05,'5b2a63'),(0.78,0.05,'35194a'),(0.90,0.03,'180c28')], stars=90),
 'lake':   dict(seed=58, sky=['10324a','2d7285','8fc3ae','f3dfa4'], sun=(0.7,0.46,0.04,'fff0b8'), layers=[(0.52,0.07,'2b6470'),(0.60,0.04,'164450')], water=(0.66,'0d3440')),
 'snow':   dict(seed=63, sky=['3c5d94','7f9fca','c6d5e8','f7e3dc'], sun=(0.2,0.34,0.035,'fff6e8'), layers=[(0.50,0.09,'b8c8de'),(0.66,0.06,'8399bb'),(0.82,0.05,'40587f')]),
 'copper': dict(seed=77, sky=['2a0f14','7a1f22','d4532b','f9b44d'], sun=(0.5,0.44,0.08,'ffd98a'), layers=[(0.68,0.04,'6b1f22'),(0.80,0.04,'3f1218'),(0.91,0.03,'1d080d')]),
}
VIDEOS = [('غروب على جبال الأطلس','atlas',''),('ليل الصحراء','desert',''),('صباح على المحيط','ocean',''),('ضباب الغابة','forest',''),
          ('01 - قمم الثلج','snow','رحلة في الطبيعة'),('02 - بحيرة الفجر','lake','رحلة في الطبيعة'),('03 - شفق بنفسجي','dusk','رحلة في الطبيعة')]
AUDIOS = [('نسيم المساء','dusk',''),('ضوء على النحاس','copper',''),('01 - الفصل الأول','desert','كتاب صوتي - حكايات الطريق'),
          ('02 - الفصل الثاني','desert','كتاب صوتي - حكايات الطريق'),('03 - الفصل الثالث','desert','كتاب صوتي - حكايات الطريق')]

def music(path, secs, root):
    """وترٌ بسيطٌ يتبدّلُ كلَّ أربعِ ثوان."""
    sr = 44100; n = secs * sr; out = np.zeros(n + 2 * sr); rng = np.random.default_rng(root)
    for b in range(0, secs, 4):
        for semi in ([0, 7, 12, 16], [-3, 4, 9, 12], [-7, 0, 5, 9], [-5, 2, 7, 11])[b // 4 % 4]:
            f = root * 2 ** (semi / 12); t = np.arange(5 * sr) / sr; env = np.minimum(t / 1.2, 1) * np.clip((5 - t) / 1.4, 0, 1)
            s = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t)) * env * 0.09; e = min(len(out), b * sr + len(s)); out[b * sr:e] += s[:e - b * sr]
        for k in range(8):
            f = root * 2 * 2 ** (rng.choice([0, 2, 4, 7, 9, 12]) / 12); t = np.arange(sr) / sr; s = np.sin(2 * np.pi * f * t) * np.exp(-5 * t) * 0.12; a = int((b + k / 2) * sr); e = min(len(out), a + sr); out[a:e] += s[:e - a]
    import wave
    with wave.open(path, 'wb') as w: w.setparams((1, 2, sr, n, 'NONE', '')); w.writeframes((np.clip(out[:n], -1, 1) * 30000).astype('<i2').tobytes())

if __name__ == '__main__':
    ff = lambda *a: subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)
    for k, s in SCENES.items(): scene(**s).save(f'{OUT}/posters/{k}.png'); print(k, flush=True)
    music(f'{OUT}/a.wav', 150, 220)
    for name, k, folder in VIDEOS:
        d = f'{OUT}/video/{folder}'; os.makedirs(d, exist_ok=True)
        ff('-loop', '1', '-framerate', '24', '-i', f'{OUT}/posters/{k}.png', '-i', f'{OUT}/a.wav', '-t', '150',
           '-vf', "scale=1600:900,crop=1280:720:x='160+150*sin(t/24)':y=90", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', f'{d}/{name}.mp4')
    for n, (name, k, folder) in enumerate(AUDIOS):
        d = f'{OUT}/audio/{folder}'; os.makedirs(d, exist_ok=True); music(f'{OUT}/m.wav', 190, [196, 220, 165, 175, 185][n])
        Image.open(f'{OUT}/posters/{k}.png').crop((280, 0, 1000, 720)).resize((600, 600)).save(f'{OUT}/c.jpg', quality=90)
        ff('-i', f'{OUT}/m.wav', '-i', f'{OUT}/c.jpg', '-map', '0', '-map', '1', '-c:a', 'libmp3lame', '-b:a', '192k', '-c:v', 'copy', '-id3v2_version', '3', '-disposition:v', 'attached_pic', '-metadata', f'title={name}', f'{d}/{name}.mp3')
    for f in ('a.wav', 'm.wav', 'c.jpg'): os.remove(f'{OUT}/{f}')
