import numpy as np, soundfile as sf, subprocess, os
from scipy.signal import lfilter

SR = 44100; L = 60; N = SR * L; NI = SR * 10
t = np.arange(N) / SR
OUT = os.path.dirname(os.path.abspath(__file__))

def snap(f): return round(f * L) / L
def pnoise(rng, lo, hi, n=N):
    X = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    w = 1 / (1 + (lo / np.maximum(f, 1e-6)) ** 8) / (1 + (f / hi) ** 8)
    y = np.fft.irfft(X * w, n); return y / (np.std(y) + 1e-12)
def lfo(k, ph=0.0): return 0.5 + 0.5 * np.sin(2 * np.pi * k * t / L + ph)
def add(buf, x, t0, gain=1.0, pan=0.5):
    idx = (int(round(t0 * SR)) + np.arange(len(x))) % len(buf)
    buf[idx, 0] += x * gain * np.cos(pan * np.pi / 2)
    buf[idx, 1] += x * gain * np.sin(pan * np.pi / 2)
def bp(x, fc, q):
    w = 2 * np.pi * fc / SR; a = np.sin(w) / (2 * q)
    return lfilter([a, 0, -a], [1 + a, -2 * np.cos(w), 1 - a], x)
def reverb(buf, rng, decay=2.5, mix=0.3):
    n = len(buf); m = int(decay * 1.6 * SR); tt = np.arange(m) / SR
    out = buf.copy()
    for c in range(2):
        ir = np.zeros(n); ir[:m] = rng.standard_normal(m) * np.exp(-tt * 6.9 / decay / 1.6)
        ir = bp(ir, 1200, 0.4); ir /= np.sqrt((ir ** 2).sum())
        out[:, c] += mix * np.fft.irfft(np.fft.rfft(buf[:, c]) * np.fft.rfft(ir), n)
    return out
def drone(freqs, rng):
    b = np.zeros((N, 2))
    for i, (f, g) in enumerate(freqs):
        for c in range(2):
            ph = rng.uniform(0, 6.28)
            s = np.sin(2 * np.pi * snap(f) * t + ph) + 0.6 * np.sin(2 * np.pi * snap(f + 0.35 + 0.1 * c) * t)
            b[:, c] += g * s * (0.35 + 0.65 * lfo(1 + i % 4, ph + c))
    return b
def tom(rng, f0, dur, tau, drop=1.5, click=0.3, drive=2.5):
    tt = np.arange(int(dur * SR)) / SR
    ph = 2 * np.pi * np.cumsum(f0 * (1 + drop * np.exp(-tt / 0.025))) / SR
    y = np.sin(ph) * np.exp(-tt / tau) + click * rng.standard_normal(len(tt)) * np.exp(-tt / 0.008)
    return np.tanh(drive * y)
def slap(rng, fc=900, dur=0.12):
    tt = np.arange(int(dur * SR)) / SR
    return np.tanh(3 * bp(rng.standard_normal(len(tt)), fc, 2) * np.exp(-tt / 0.03) * 4)
def scream(rng, dur, fa, fb, fc_, formants, drive=6, rough=70):
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = np.interp(tt, [0, dur * 0.15, dur * 0.7, dur], [fa, fb, fb * 0.93, fc_])
    k = int(dur * 40) + 2
    jit = np.interp(tt, np.linspace(0, dur, k), rng.standard_normal(k))
    ph = np.cumsum(f0 * (1 + 0.05 * jit)) / SR
    src = 2 * (ph % 1) - 1 + 0.6 * (2 * ((ph * 0.5) % 1) - 1) + 0.5 * rng.standard_normal(n)
    src *= 1 + 0.6 * np.sin(2 * np.pi * rough * tt + 3 * jit)
    y = sum(bp(src, f, q) * g for f, q, g in formants)
    env = np.minimum(tt / 0.04, 1) * np.minimum((dur - tt) / (dur * 0.35), 1)
    return np.tanh(drive * y / np.std(y)) * env
HIGH = [(1000, 5, 1), (1500, 6, .8), (3000, 8, .5)]
LOW = [(500, 4, 1), (900, 5, .7), (2400, 6, .3)]

def finish(name, loop, intro_extra, intro_env, limit=False):
    intro = loop[-NI:] * intro_env[:, None] + intro_extra
    fade = np.ones(NI); fade[-2205:] = np.linspace(1, 0, 2205)
    intro = loop[-NI:] * intro_env[:, None] + intro_extra * fade[:, None]
    full = np.vstack([intro, loop])
    if limit: full = np.tanh(1.6 * full / np.abs(full).max())
    full = 0.89 * full / np.abs(full).max()
    wav = os.path.join(OUT, name + ".wav"); sf.write(wav, full, SR, subtype="PCM_16")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-c:a", "libvorbis", "-q:a", "6",
                    os.path.join(OUT, name + ".ogg")], check=True)
    seam = np.abs(full[NI] - full[-1]).max(); typ = np.abs(np.diff(full[:, 0])).mean()
    js = np.abs(full[NI] - full[NI - 1]).max()
    print(name, "dur", len(full) / SR, "rms dB", round(20 * np.log10(full.std()), 1),
          "loop-seam", round(float(seam), 4), "intro-seam", round(float(js), 4), "typ diff", round(float(typ), 4))

# ---------- AMBIENTE A: drone grave, raspados metálicos distantes ----------
def ambiente_a():
    rng = np.random.default_rng(11)
    b = drone([(43.65, 1.0), (46.25, 0.8), (87.31, 0.45), (98.0, 0.25), (103.83, 0.22)], rng)
    for c in range(2):
        b[:, c] += 0.9 * pnoise(rng, 20, 110) * (0.5 + 0.5 * lfo(2, c))
        b[:, c] += 0.05 * pnoise(rng, 300, 900) * lfo(3, 1 + c)
    ev = np.zeros((N, 2))
    for t0, fc, pan in [(6, 1900, .2), (17, 2700, .8), (29, 2200, .4), (38, 3100, .7), (51, 1700, .3)]:
        n = int(3.5 * SR); tt = np.arange(n) / SR
        x = bp(rng.standard_normal(n), fc * (1 + 0.03 * np.sin(2 * np.pi * 0.7 * tt)), 1) if False else bp(rng.standard_normal(n), fc, 35)
        add(ev, x / np.abs(x).max() * np.sin(np.pi * tt / 3.5) ** 2, t0, 0.22, pan)
    for t0, pan in [(12, .6), (44, .4)]:
        n = int(5 * SR); tt = np.arange(n) / SR
        ph = 2 * np.pi * np.cumsum(np.linspace(74, 55, n)) / SR
        add(ev, np.tanh(2 * np.sin(ph)) * np.sin(np.pi * tt / 5) ** 2 * (0.7 + 0.3 * np.sin(2 * np.pi * 6 * tt)), t0, 0.5, pan)
    b += reverb(ev, rng, 3.5, 0.8)
    env = (np.arange(NI) / NI) ** 2
    finish("ambiente_A_drone", b, np.zeros((NI, 2)), env)

# ---------- AMBIENTE B: batimento surdo, sussurros, notas agudas dissonantes ----------
def ambiente_b():
    rng = np.random.default_rng(23)
    b = drone([(43.65, 0.6), (46.25, 0.4)], rng)
    ev = np.zeros((N, 2))
    for c in range(2):
        b[:, c] += 0.5 * pnoise(rng, 20, 90) * (0.5 + 0.5 * lfo(1, c))
    for i in range(48):  # batimento 48 bpm
        for dt, g in [(0, 1.0), (0.28, 0.65)]:
            add(b, tom(rng, 48, 0.5, 0.13, drop=0.4, click=0, drive=1.2), i * 1.25 + dt, 0.9 * g)
    for i, f in enumerate([1479.98, 1567.98, 1661.22, 2217.46]):
        s = np.sin(2 * np.pi * snap(f) * t + i) * lfo(2 + i, i * 1.7) ** 3
        add(ev, s, 0, 0.035, 0.2 + 0.2 * i)
    for pan, k in [(0.15, 3), (0.85, 4)]:
        e = np.maximum(pnoise(rng, 1.5, 6), 0) ** 1.5
        add(ev, pnoise(rng, 1500, 5000) * e * lfo(k, pan * 9) ** 3, 0, 0.09, pan)
    def swell():
        n = 4 * SR; tt = np.arange(n) / SR
        x = sum(np.sin(2 * np.pi * f * tt) for f in (220, 233.08, 246.94)) / 3 + 0.3 * bp(rng.standard_normal(n), 700, 3)
        e = (tt / 4) ** 3; e[-882:] *= np.linspace(1, 0, 882); return x * e
    for t0 in (16, 37, 56):
        add(ev, swell(), t0, 0.3, rng.uniform(.3, .7))
    b += reverb(ev, rng, 3.0, 0.9)
    b += 2.0 * camada_ambiente()
    extra = np.zeros((NI, 2)); add(extra, swell(), 6 - 0.001, 0.3, 0.5)
    finish("ambiente_B_pulso_v2", b, extra, (np.arange(NI) / NI) ** 1.5)


def lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); return lfilter([1 - a], [1, -a], lfilter([1 - a], [1, -a], x))
def cordas(rng, f, dur, cut, trem=0.0, vib=0.004):
    n = int(dur * SR); tt = np.arange(n) / SR; y = np.zeros(n)
    for det in (-0.006, 0, 0.007):
        ph = np.cumsum(f * (1 + det) * (1 + vib * np.sin(2 * np.pi * 5.2 * tt + rng.uniform(0, 6)))) / SR + rng.uniform()
        y += 2 * (ph % 1) - 1
    y = lp(y, cut)
    if trem: y *= 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * trem * tt)) * np.abs(np.sin(2 * np.pi * trem * tt)) ** 0.5
    return y / 3
def piano(rng, f, dur=5.0):
    n = int(dur * SR); tt = np.arange(n) / SR; y = np.zeros(n)
    for det in (0, rng.uniform(0.004, 0.012)):
        for k in range(1, 9):
            fk = f * (1 + det) * k * np.sqrt(1 + 0.0009 * k * k)
            y += np.sin(2 * np.pi * fk * tt + rng.uniform(0, 6)) * np.exp(-tt * (0.7 + 0.5 * k)) / k ** 1.3
    return y * np.minimum(tt / 0.004, 1)
def camada_ambiente():
    rng = np.random.default_rng(101); ev = np.zeros((N, 2))
    for t0, f, pan in [(3, 87.31, .4), (23, 103.83, .6), (45, 82.41, .45)]:
        x = cordas(rng, f, 9, 500); tt = np.arange(len(x)) / SR
        add(ev, x * np.sin(np.pi * tt / 9) ** 2, t0, 0.55, pan)
    for t0, f in [(9, 523.25), (11.4, 493.88), (21.5, 739.99), (31, 698.46), (33.2, 554.37), (43.5, 493.88), (52, 739.99), (54.6, 523.25)]:
        add(ev, piano(rng, f), t0, rng.uniform(.10, .16), rng.uniform(.25, .75))
    return reverb(ev, rng, 3.5, 1.0)
def camada_perseguicao():
    rng = np.random.default_rng(202); ev = np.zeros((N, 2)); hi = np.zeros((N, 2)); step = 1 / 6
    for bar in range(30):
        f = [87.31, 87.31, 92.5, 103.83][bar % 4]
        for s in (0, 2, 3, 5, 6, 8, 9, 11):
            x = np.tanh(4 * cordas(rng, f, 0.15, 900, vib=0)); x *= np.exp(-np.arange(len(x)) / SR / 0.07)
            add(ev, x, (bar * 12 + s) * step, 0.5 if s in (0, 6) else 0.36, 0.5)
        if bar % 4 == 2:
            n = 4.0
            for f2, pan in [(739.99, .2), (783.99, .5), (830.61, .8)]:
                x = cordas(rng, f2, n, 4000, trem=11); tt = np.arange(len(x)) / SR
                e = (tt / n) ** 1.5; e[-1323:] *= np.linspace(1, 0, 1323)
                add(hi, (x - lp(x, 300)) * e, bar * 2, 0.16, pan)
        if bar % 2 == 1:
            for f2 in (1244.5, 1318.5, 1396.9):
                x = cordas(rng, f2, 0.3, 5000, vib=0); x *= np.exp(-np.arange(len(x)) / SR / 0.1)
                add(hi, x - lp(x, 400), bar * 2, 0.14, rng.uniform(.3, .7))
    return reverb(ev, rng, 1.0, 0.15) + reverb(hi, rng, 2.2, 0.5)

def stinger(rng, low=False):
    x = np.zeros((NI, 2))
    add(x, tom(rng, 38, 2.5, 0.8, drop=2, click=1.2, drive=3), 0, 1.6)
    n = int(0.6 * SR); add(x, bp(rng.standard_normal(n), 400, 0.5) * np.exp(-np.arange(n) / SR / 0.15), 0, 0.5)
    add(x, scream(rng, 2.8, 500, 900, 600, HIGH, 7), 0.02, 0.8, 0.4)
    add(x, scream(rng, 2.4, 110, 160, 80, LOW, 7, 35) if low else scream(rng, 2.2, 650, 1100, 700, HIGH, 7), 0.1, 0.7, 0.65)
    return x

# ---------- PERSEGUIÇÃO A: frenética, 160 BPM, 3-3-2 ----------
def perseguicao_a():
    rng = np.random.default_rng(37)
    step = 60 / 160 / 4; d = np.zeros((N, 2)); sc = np.zeros((N, 2))
    acc = {0, 3, 6, 8, 11, 14}
    for bar in range(40):
        fill = bar % 4 == 3
        for s in range(16):
            t0 = (bar * 16 + s) * step + rng.normal(0, 0.003)
            if fill and s >= 8:
                add(d, tom(rng, 60 + 6 * (s % 3), 0.35, 0.12), t0, 0.5 + 0.06 * (s - 8), 0.3 + 0.05 * (s - 8))
            elif s in acc:
                add(d, tom(rng, 52, 0.6, 0.2, drive=3.5), t0, 1.0 if s in (0, 8) else 0.8)
            else:
                add(d, tom(rng, rng.choice([95, 115, 140]), 0.25, 0.07), t0, rng.uniform(.25, .5), rng.uniform(.2, .8))
            if s in (4, 12): add(d, slap(rng), t0, 0.55, 0.7)
            if s % 2 == 1: add(d, slap(rng, 3500, 0.04), t0, 0.12, 0.25)
    for t0 in [1.5, 7.5, 12, 18.5, 24, 30.5, 36, 41, 47.5, 53]:
        for _ in range(rng.integers(1, 3)):
            fb = rng.uniform(650, 1150)
            add(sc, scream(rng, rng.uniform(1.2, 2.8), fb * .6, fb, fb * rng.uniform(.5, .8), HIGH, 7, rng.uniform(55, 90)),
                t0 + rng.uniform(0, 1.2), rng.uniform(.3, .5), rng.uniform(.15, .85))
    b = reverb(d, rng, 1.2, 0.18) + reverb(sc, rng, 2.5, 0.6)
    b += 0.25 * drone([(43.65, 1), (46.25, .9)], rng)
    for c in range(2): b[:, c] += 0.2 * pnoise(rng, 30, 100)
    e = np.ones(NI); e[:220] = np.linspace(0, 1, 220)
    finish("perseguicao_A_frenetica", b, stinger(rng), e, limit=True)

# ---------- PERSEGUIÇÃO B: galope pesado 12/8, urros graves ----------
def perseguicao_b():
    rng = np.random.default_rng(53)
    step = 1 / 6; d = np.zeros((N, 2)); sc = np.zeros((N, 2))
    for bar in range(30):
        fill = bar % 4 == 3
        for s in range(12):
            t0 = (bar * 12 + s) * step + rng.normal(0, 0.004)
            if fill and s >= 6:
                add(d, tom(rng, 70 - 3 * (s - 6), 0.4, 0.14, drive=3), t0, 0.6 + 0.07 * (s - 6))
                add(d, tom(rng, 70, 0.3, 0.1), t0 + step / 2, 0.4)
            elif s in (0, 6): add(d, tom(rng, 42, 0.9, 0.28, drop=2, drive=4), t0, 1.1)
            elif s in (3, 9): add(d, tom(rng, 58, 0.5, 0.16, drive=3), t0, 0.8)
            elif s in (2, 5, 8, 11): add(d, tom(rng, 85, 0.3, 0.09), t0, 0.55, rng.uniform(.3, .7))
            add(d, slap(rng, 4200, 0.03), t0, 0.1 if s % 3 else 0.2, 0.75)
            if s in (3, 9) and bar % 2: add(d, slap(rng, 700), t0, 0.5, 0.3)
    for t0 in [0.5, 10, 20.5, 30, 40.5, 50]:
        add(sc, scream(rng, rng.uniform(2.2, 3.5), 90, rng.uniform(120, 170), 70, LOW, 8, rng.uniform(28, 40)), t0, 0.6, rng.uniform(.35, .65))
    for t0 in [5, 15.5, 26, 35, 45.5, 55]:
        fb = rng.uniform(600, 1000)
        add(sc, scream(rng, rng.uniform(1.5, 3), fb * .7, fb, fb * .6, HIGH, 6), t0, 0.22, rng.uniform(.1, .9))
    b = reverb(d, rng, 1.6, 0.25) + reverb(sc, rng, 3.0, 0.9)
    b += 0.3 * drone([(43.65, 1), (41.2, .8), (87.31, .3)], rng)
    b += 2.2 * camada_perseguicao()
    for c in range(2): b[:, c] += 0.25 * pnoise(rng, 25, 90)
    e = np.ones(NI); e[:220] = np.linspace(0, 1, 220)
    finish("perseguicao_B_galope_v2", b, stinger(rng, low=True), e, limit=True)

ambiente_b(); perseguicao_b()
