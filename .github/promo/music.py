"""موسيقى المقطعِ مؤلَّفةً بالحساب، 120 نبضةً في الدقيقةِ فتقعُ النقلاتُ على النبض.  music.py out.wav"""
import sys, wave
import numpy as np
SR, DUR = 44100, 78; N = SR * DUR; L = np.zeros(N + SR * 4); R = L.copy(); rng = np.random.default_rng(7)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def add(s, at, g=1.0, pan=0.0):
    a = int(at * SR); e = min(len(L), a + len(s)); s = s[:e - a] * g; L[a:e] += s * (1 - max(0, pan)); R[a:e] += s * (1 + min(0, pan))
def pad(m, d):
    t = np.arange(int((d + 1) * SR)) / SR; env = np.minimum(t / .7, 1) * np.clip((d + 1 - t) / 1.2, 0, 1); s = 0
    for c in (-.07, .05, .0): f = hz(m + c); s = s + sum(np.sin(2 * np.pi * f * k * t + k) / k ** 1.8 for k in range(1, 6))
    return s * env / 3
def pluck(m, d=1.1): t = np.arange(int(d * SR)) / SR; f = hz(m); return (np.sin(2 * np.pi * f * t) + .45 * np.sin(4 * np.pi * f * t) * np.exp(-6 * t) + .2 * np.sin(6 * np.pi * f * t) * np.exp(-11 * t)) * np.exp(-5 * t) * np.minimum(t / .004, 1)
def kick(): t = np.arange(int(.35 * SR)) / SR; return np.sin(2 * np.pi * (48 * t + 9 * (1 - np.exp(-28 * t)))) * np.exp(-9 * t)
def noise(d, k): n = int(d * SR); x = rng.normal(0, 1, n); x = np.diff(x, prepend=0); return x * np.exp(-np.arange(n) / SR * k)
def clap(): return noise(.22, 24) * .7
def rise(d): n = int(d * SR); x = np.diff(rng.normal(0, 1, n), prepend=0); return x * (np.arange(n) / n) ** 3
CH = [(57, [57, 60, 64, 71]), (53, [57, 60, 65, 69]), (48, [55, 60, 64, 67]), (55, [55, 59, 62, 67])]   # لا صغير، فا، دو، صول
for b in range(0, DUR, 2):
    root, notes = CH[b // 2 % 4]; full = 8 <= b < 72
    for n in notes: add(pad(n, 2), b, .05 if full else .065)
    if b >= 4 and b < 74:
        for i in range(8): add(pluck(notes[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12), b + i * .25, .085 if full else .06, [-.5, .5][i % 2]); add(pluck(notes[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12), b + i * .25 + .375, .028, [.7, -.7][i % 2])
    if full:
        for i in range(4):
            add(kick(), b + i * .5, .42); add(noise(.05, 90), b + i * .5 + .25, .05, .3)
            t = np.arange(int(.42 * SR)) / SR; f = hz(root - 24 + (12 if i == 3 else 0)); add(np.tanh(1.6 * np.sin(2 * np.pi * f * t)) * np.exp(-3 * t) * np.minimum(t / .01, 1), b + i * .5 + .02, .2)
            if i % 2: add(clap(), b + i * .5, .09)
for at in (4, 8, 20, 28, 36, 42, 48, 54, 60, 68): add(rise(1.0), at - 1, .035); add(noise(1.2, 4), at, .022)
for i, m in enumerate((69, 72, 76, 81)): add(pluck(m, 2.5), 72.7 + i * .25, .13)
x = np.stack([L[:N], R[:N]], 1); t = np.arange(N) / SR; x *= (np.minimum(t / .4, 1) * np.clip((DUR - t) / 2.5, 0, 1))[:, None]
x = np.tanh(x * 1.25); x *= .82 / np.abs(x).max()
with wave.open(sys.argv[1], 'wb') as w: w.setparams((2, 2, SR, N, 'NONE', '')); w.writeframes((x * 32767).astype('<i2').tobytes())
