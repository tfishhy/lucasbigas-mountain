"""Original 30 s instrumental for the demo, synthesised from scratch (no samples). 128 BPM, 16 bars, D major.
Usage: python video/music.py out.wav"""
import sys, wave, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR, BPM = 48000, 128; B = 60 / BPM; BAR = 4 * B; N = int(16 * BAR * SR); L = N + 3 * SR; rng = np.random.default_rng(7)
f = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, c, k='low', o=2): return sosfilt(butter(o, c, k, fs=SR, output='sos'), x, axis=0)
def env(n, a, d, s, r, hold):
    t = np.arange(n) / SR; e = np.where(t < a, t / max(a, 1e-4), s + (1 - s) * np.exp(-(t - a) / d)); return e * np.where(t > hold, np.exp(-(t - hold) / r), 1)
def saw(fr, n, ph):
    t = (np.arange(n) * fr / SR + ph) % 1; dt = fr / SR; y = 2 * t - 1; a = t < dt; q = t[a] / dt; y[a] -= 2 * q - q * q - 1; b = t > 1 - dt; q = (t[b] - 1) / dt; y[b] -= q * q + 2 * q + 1; return y
def sup(m, n, det=.10, v=7):
    o = np.zeros((n, 2))
    for i in range(v): k = (i / (v - 1) - .5) * 2; s = saw(f(m + k * det), n, rng.random()); o[:, 0] += s * (.5 - .4 * k); o[:, 1] += s * (.5 + .4 * k)
    return o / v ** .5
def put(bus, t, x, g=1.):
    i = int(t * SR); x = x[:max(0, L - i)]; bus[i:i + len(x)] += (x if x.ndim == 2 else x[:, None]) * g
bus = {k: np.zeros((L, 2)) for k in ('pad', 'arp', 'lead', 'bass', 'drum', 'fx', 'air')}
# two four-bar turns: G  A  Bm  F#m | G  D/F#  Em  A
CH = [(43, [59, 62, 66, 69]), (45, [57, 61, 64, 71]), (47, [59, 62, 66, 73]), (42, [57, 61, 64, 69])] * 1 + [(43, [59, 62, 66, 74]), (42, [57, 62, 66, 69]), (40, [55, 59, 66, 71]), (45, [57, 61, 64, 69])]
prog = [CH[i % 8] for i in range(14)] + [CH[0], (38, [57, 62, 66, 69])]
for b, (root, ch) in enumerate(prog):
    t = b * BAR; full = 4 <= b < 14; n = int((BAR + 1.6) * SR)
    e = env(n, .35 if b < 4 else .02, 1.2, .75, .5, BAR)[:, None]
    for m in ch: put(bus['pad'], t, sup(m, n) * e, .13); put(bus['air'], t, sup(m + 12, n, .16, 5) * e, .05)
    # arpeggio in sixteenths, rising accents
    pat = [0, 2, 1, 3, 2, 4, 3, 5, 1, 3, 2, 4, 3, 5, 4, 6]; notes = ch + [c + 12 for c in ch]
    if b < 15:
        for i, p in enumerate(pat):
            m = notes[p] + 12; k = int(.5 * SR); x = np.arange(k) / SR; s = (np.sin(2 * np.pi * f(m) * x + 1.6 * np.exp(-x / .05) * np.sin(4 * np.pi * f(m) * x)) + .35 * saw(f(m), k, 0)) * np.exp(-x / .13) * np.minimum(1, x / .002)
            pan = .5 + .32 * np.sin(i * 2.1 + b); put(bus['arp'], t + i * B / 4, np.c_[s * (1 - pan), s * pan], (.10 + .05 * (i % 4 == 0)) * (min(1, .25 + b * .22) if b < 4 else 1))
    if full:
        for i in (2, 6, 10, 14, 3, 11): k = int(.24 * SR); s = filt(saw(f(root), k, 0) * .5 + np.sin(2 * np.pi * f(root) * np.arange(k) / SR), 900) * env(k, .004, .2, .6, .03, .19); put(bus['bass'], t + i * B / 4, s, .34)
# lead: glassy bell, own tune, enters with the drop
TUNE = [(0, 78, .75), (.75, 81, .75), (1.5, 85, 1), (2.5, 83, .5), (3, 81, 1), (4, 80.0 + 1, 1.5), (5.5, 76, .5), (6, 78, 2), (8, 74, .75), (8.75, 78, .75), (9.5, 81, 1), (10.5, 85, .5), (11, 86, 1), (12, 85, 1.5), (13.5, 81, .5), (14, 80 - 2, 2)]
for start in (4, 8, 12):
    for o, m, d in TUNE:
        if start * 4 + o >= 56: continue
        k = int((d * B + .8) * SR); x = np.arange(k) / SR; vib = .004 * np.sin(2 * np.pi * 5.2 * x) * np.minimum(1, x / .3); ph = 2 * np.pi * f(m) * (x + np.cumsum(vib) / SR); s = np.sin(ph + 1.1 * np.exp(-x / .18) * np.sin(3 * ph)) + .3 * np.sin(2 * ph) * np.exp(-x / .3); put(bus['lead'], (start * 4 + o) * B, s * env(k, .006, .5, .35, .25, d * B), .13 if start > 4 else .11)
kicks = []
for b in range(4, 14):
    for q in range(4):
        t = b * BAR + q * B; kicks.append(t); x = np.arange(int(.35 * SR)) / SR; s = np.sin(2 * np.pi * (47 * x + 9.5 * (1 - np.exp(-x / .028)) * .9)) * np.exp(-x / .12) + .15 * rng.standard_normal(len(x)) * np.exp(-x / .003); put(bus['drum'], t, np.tanh(1.5 * s), .5)
        h = rng.standard_normal((int(.12 * SR), 2)) * np.exp(-np.arange(int(.12 * SR)) / SR / .035)[:, None]; put(bus['drum'], t + B / 2, filt(h, 8000, 'high'), .11)
        for z in (1, 3): h = rng.standard_normal(int(.05 * SR)) * np.exp(-np.arange(int(.05 * SR)) / SR / .012); put(bus['drum'], t + z * B / 4, filt(h, 9500, 'high'), .05)
        if q % 2: c = rng.standard_normal((int(.3 * SR), 2)) * np.exp(-np.arange(int(.3 * SR)) / SR / .075)[:, None]; put(bus['drum'], t, filt(filt(c, 1100, 'high'), 9000), .13); put(bus['fx'], t, filt(c, 1500, 'high'), .035)
# risers into bars 5 and 13, crashes on the big cuts
for bar, bars in ((4, 2), (12, 1)):
    n = int(bars * BAR * SR); u = np.linspace(0, 1, n); s = rng.standard_normal((n, 2)); lo, hi = filt(s, 1500), filt(s, 5000, 'high'); put(bus['fx'], (bar - bars) * BAR, (lo * (1 - u)[:, None] + hi * u[:, None]) * (u ** 2.4)[:, None], .13)
for bar in (0, 4, 8, 12, 14):
    n = int(2.6 * SR); s = filt(rng.standard_normal((n, 2)), 4500, 'high') * np.exp(-np.arange(n) / SR / .8)[:, None]; put(bus['fx'], bar * BAR, s, .10 if bar else .03); x = np.arange(n) / SR; put(bus['fx'], bar * BAR, np.sin(2 * np.pi * (38 * x + 3 * (1 - np.exp(-x / .15)))) * np.exp(-x / .6), .22 if bar else .1)
# pad opens over the intro, closes at the end
t = np.arange(L) / SR; dark, bright = filt(bus['pad'], 700), filt(bus['pad'], 6500); o = np.interp(t, [0, 3.5 * BAR, 4 * BAR, 14 * BAR, 16 * BAR], [.05, .6, 1, 1, .1])[:, None]; pad = dark * (1 - o) + bright * o
duck = np.ones(L)
for k in kicks: i = int(k * SR); m = min(int(.3 * SR), L - i); x = np.arange(m) / SR; duck[i:i + m] = np.minimum(duck[i:i + m], 1 - .72 * np.exp(-(x / .11) ** 1.6))
D = duck[:, None]; n = int(2.8 * SR); ir = filt(rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR / .62)[:, None], 260, 'high'); ir = filt(ir, 7500); ir /= np.sqrt((ir ** 2).sum(0))
send = filt(pad, 200, 'high') * .3 + bus['air'] * .6 + bus['arp'] * .5 + bus['lead'] * .6 + bus['fx'] * .35
wet = np.c_[fftconvolve(send[:, 0], ir[:, 0])[:L], fftconvolve(send[:, 1], ir[:, 1])[:L]]
def delay(x, d, fb, k=5):
    y = x * 0
    for i in range(1, k): j = int(i * d * SR); y[j:] += (x[:-j] if i % 2 else x[:-j, ::-1]) * fb ** i
    return y
mix = filt(pad, 140, 'high') * D + filt(bus['air'], 900, 'high') * D + (bus['arp'] + delay(bus['arp'], .75 * B, .4)) * (.35 + .65 * D) + bus['lead'] + delay(bus['lead'], .75 * B, .42) * .7 + bus['bass'] * D + bus['drum'] + bus['fx'] + wet * (.45 + .55 * D)
mix = filt(mix, 28, 'high')[:N]; mix /= np.percentile(np.abs(mix), 99.7); mix = np.tanh(mix * .95); mix *= .89 / np.abs(mix).max()
fade = np.ones(N); k = int(1.3 * SR); fade[-k:] = np.cos(np.linspace(0, np.pi / 2, k)) ** 1.5; mix *= fade[:, None]
with wave.open(sys.argv[1], 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
r = [20 * np.log10(np.sqrt((mix[int(i * BAR * SR):int((i + 1) * BAR * SR)] ** 2).mean()) + 1e-9) for i in range(16)]; print('dB per bar', [round(float(q), 1) for q in r])
