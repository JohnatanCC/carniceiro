"""Sintetiza os efeitos sonoros do jogo em public/audio/*.ogg (numpy + scipy + ffmpeg)."""
import numpy as np, soundfile as sf, subprocess, os, sys
from scipy.signal import lfilter, fftconvolve
SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "audio")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)
T = lambda d: np.arange(int(d * SR)) / SR
def bp(x, fc, q):
    w = 2 * np.pi * fc / SR; a = np.sin(w) / (2 * q)
    return lfilter([a, 0, -a], [1 + a, -2 * np.cos(w), 1 - a], x)
def lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); return lfilter([1 - a], [1, -a], lfilter([1 - a], [1, -a], x))
def hp(x, fc): return x - lp(x, fc)
def noise(d): return rng.standard_normal(int(d * SR))
def pad(x, d): y = np.zeros(int(d * SR)); y[:min(len(x), len(y))] = x[:len(y)]; return y
def mix(d, *parts):
    y = np.zeros(int(d * SR))
    for t0, x, g in parts:
        i = int(t0 * SR); n = min(len(x), len(y) - i)
        if n > 0: y[i:i + n] += x[:n] * g
    return y
def verb(x, decay=1.2, m=0.3):
    n = int(decay * SR); ir = rng.standard_normal(n) * np.exp(-T(decay) * 6.9 / decay); ir = bp(ir, 1500, 0.5); ir /= np.sqrt((ir ** 2).sum())
    return np.concatenate([x, np.zeros(n - 1)]) + m * fftconvolve(x, ir)
def thud(f0, tau, drop=1.5, click=0.3, drive=2.5, d=None):
    t = T(d or tau * 6); ph = 2 * np.pi * np.cumsum(f0 * (1 + drop * np.exp(-t / 0.025))) / SR
    return np.tanh(drive * (np.sin(ph) * np.exp(-t / tau) + click * rng.standard_normal(len(t)) * np.exp(-t / 0.008)))
def metal(d, freqs, tau):
    t = T(d); y = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / (tau * rng.uniform(.5, 1.2))) for f in freqs)
    return y / len(freqs)
def scream(dur, fa, fb, fc_, formants, drive=6, rough=70):
    n = int(dur * SR); t = np.arange(n) / SR
    f0 = np.interp(t, [0, dur * .15, dur * .7, dur], [fa, fb, fb * .93, fc_]); k = int(dur * 40) + 2
    jit = np.interp(t, np.linspace(0, dur, k), rng.standard_normal(k)); ph = np.cumsum(f0 * (1 + .05 * jit)) / SR
    src = 2 * (ph % 1) - 1 + .6 * (2 * ((ph * .5) % 1) - 1) + .5 * rng.standard_normal(n)
    src *= 1 + .6 * np.sin(2 * np.pi * rough * t + 3 * jit)
    y = sum(bp(src, f, q) * g for f, q, g in formants)
    env = np.minimum(t / .04, 1) * np.minimum((dur - t) / (dur * .35), 1)
    return np.tanh(drive * y / np.std(y)) * env
HIGH = [(1000, 5, 1), (1500, 6, .8), (3000, 8, .5)]; LOW = [(500, 4, 1), (900, 5, .7), (2400, 6, .3)]
def loopable(x, xf=0.4):
    n = int(xf * SR); w = np.linspace(0, 1, n); y = x[:-n].copy(); y[:n] = x[:n] * w + x[-n:] * (1 - w); return y
def save(name, x, peak=0.9):
    x = np.asarray(x, dtype=np.float64); x = peak * x / (np.abs(x).max() + 1e-9)
    n = min(len(x), 220); x[:n] *= np.linspace(0, 1, n)
    wav = os.path.join(OUT, name + ".wav"); sf.write(wav, x, SR, subtype="PCM_16")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-c:a", "libvorbis", "-q:a", "5", os.path.join(OUT, name + ".ogg")], check=True)
    os.remove(wav)

rattle = lambda d, rate: sum(np.roll(pad(metal(.25, rng.uniform(300, 2600, 6), .05) + .5 * bp(noise(.25), 1800, 2) * np.exp(-T(.25) / .03), d), int(rng.uniform(0, d - .25) * SR)) for _ in range(int(d * rate)))
save("step", lp(thud(70, .05, drop=.6, click=.5, d=.25), 900) + .15 * bp(noise(.25), 1200, 1) * np.exp(-T(.25) / .03), .7)
save("mstep", verb(mix(.6, (0, thud(45, .14, drop=1.2, click=.2, drive=3), 1), (.03, lp(noise(.3), 500) * np.exp(-T(.3) / .08), .4), (.05, bp(noise(.25), 2500, 3) * np.exp(-T(.25) / .05), .08)), .8, .3))
save("glass", verb(sum(np.roll(pad(metal(.2, rng.uniform(2500, 9000, 5), .03) + hp(noise(.2), 4000) * np.exp(-T(.2) / .02), .7), int(rng.uniform(0, .4) * SR)) for _ in range(14)), .6, .2))
save("locker_shake", verb(rattle(.9, 14) * np.minimum(1, (0.9 - T(.9)) / .3), .7, .25), .8)
save("lock_struggle", verb(rattle(3.0, 16) * (0.5 + 0.5 * T(3.0) / 3.0) + mix(3.0, *[(t0, thud(60, .1, drive=3), .8) for t0 in (.2, .8, 1.3, 1.9, 2.3, 2.7)]), .9, .25))
save("locker_burst", verb(mix(1.2, (0, thud(55, .25, drop=2, click=1.2, drive=4), 1.2), (0, metal(1.0, rng.uniform(180, 1800, 9), .25), .9), (0, bp(noise(.5), 900, .7) * np.exp(-T(.5) / .1), .7), (.12, metal(.6, rng.uniform(400, 3000, 6), .12), .5)), 1.4, .35))
save("lock_place", mix(.5, (0, metal(.12, [1900, 2700, 4100], .02), 1), (.16, metal(.2, [1300, 2300, 3300, 5200], .035), 1), (.16, thud(140, .03, click=.8), .5)), .7)
save("lock_break", verb(mix(.9, (0, metal(.8, rng.uniform(900, 5000, 8), .18), 1), (0, hp(noise(.2), 2500) * np.exp(-T(.2) / .03), .9), (.25, metal(.4, rng.uniform(2000, 6000, 5), .08), .5)), .8, .3))
g = sum(scream(5.2, f, f * 1.1, f * .95, LOW, 5, r) for f, r in ((62, 24), (85, 31), (47, 19))) + .6 * lp(noise(5.2), 220) * 3
save("growl", loopable(g * (0.75 + 0.25 * np.sin(2 * np.pi * 0.6 * T(5.2))), .8))
save("scream1", verb(scream(2.2, 520, 980, 600, HIGH, 7) + .5 * scream(2.2, 300, 640, 380, HIGH, 7, 55), 1.8, .5))
save("scream2", verb(scream(1.6, 700, 1150, 820, HIGH, 7, 85) + .5 * scream(1.6, 110, 170, 90, LOW, 7, 33), 1.8, .5))
save("scream3", verb(scream(2.8, 430, 760, 300, HIGH, 6, 60), 2.2, .6))
save("roar1", verb(scream(2.6, 90, 150, 70, LOW, 8, 30) + .4 * scream(2.6, 180, 300, 150, LOW, 8, 44), 2.0, .5))
save("roar2", verb(scream(1.8, 120, 175, 85, LOW, 8, 37), 2.0, .5))
save("hit", verb(mix(.8, (0, thud(50, .2, drop=2.5, click=1.5, drive=4), 1), (0, bp(noise(.3), 700, .8) * np.exp(-T(.3) / .06), .8), (.02, lp(noise(.4), 300) * np.exp(-T(.4) / .12), .8)), .8, .25))
js = mix(2.6, (0, thud(38, .7, drop=2, click=1.5, drive=4), 1.3), (0, scream(2.4, 600, 1250, 500, HIGH, 8, 90), 1), (.03, scream(2.3, 100, 170, 70, LOW, 8, 33), .9), (0, hp(noise(1.2), 3000) * np.exp(-T(1.2) / .35), .35))
save("jumpscare", verb(js, 2.0, .4), .98)
save("skill_warn", verb(mix(.7, (0, metal(.7, [392, 784, 1176, 1570], .22), 1), (0, thud(196, .05, click=.2), .4)), .6, .25), .6)
save("skill_good", mix(.25, (0, metal(.2, [1320, 1980, 2640], .05), 1)), .5)
save("skill_fail", verb(mix(1.2, (0, thud(60, .3, drop=3, click=2, drive=5), 1), (0, bp(noise(.8), 1400, .6) * np.exp(-T(.8) / .18), 1), (.05, metal(.8, rng.uniform(500, 4000, 8), .2), .6)), 1.5, .4), .95)
save("pickup", mix(.3, (0, lp(noise(.12), 2500) * np.exp(-T(.12) / .03), .7), (.05, thud(180, .04, click=.3), .6)), .5)
save("key", verb(sum(np.roll(pad(metal(.35, rng.uniform(3200, 8500, 4), .09), .9), int(t0 * SR)) for t0 in (0, .07, .16, .3, .38)), .5, .2), .6)
ru = sum(np.roll(pad(bp(noise(.3), rng.uniform(500, 2500), 1.5) * np.sin(np.pi * T(.3) / .3) ** 2, 2.6), int(rng.uniform(0, 2.2) * SR)) for _ in range(16)) + mix(2.6, *[(t0, thud(110, .05, click=.6), .5) for t0 in (.1, .9, 1.6, 2.2)])
save("search", ru, .6)
he = sum(np.roll(pad(hp(lp(noise(.5), 5000), 1500) * np.sin(np.pi * T(.5) / .5) ** 3, 4.0), int(rng.uniform(0, 3.4) * SR)) for _ in range(9))
save("heal", he, .45)
wood = lambda d, n: sum(np.roll(pad(thud(rng.uniform(140, 320), .03, drop=.5, click=1.5, drive=3, d=.2) + bp(noise(.2), rng.uniform(900, 2400), 3) * np.exp(-T(.2) / .03), d), int(rng.uniform(0, d - .25) * SR)) for _ in range(n))
save("pallet_drop", verb(mix(1.0, (0, thud(75, .15, drop=2, click=1.5, drive=4), 1.2), (0, wood(.5, 6), .7)), .8, .3))
save("pallet_break", verb(mix(1.2, (0, wood(.9, 22), 1), (0, thud(65, .15, drop=2, click=1, drive=4), .9)), .9, .3))
save("vault", mix(.7, (0, hp(lp(noise(.45), 3000), 500) * np.sin(np.pi * T(.45) / .45) ** 2, .6), (.42, thud(80, .05, click=.5), .8)), .6)
cr = np.tanh(3 * bp((2 * ((np.cumsum(np.interp(T(2.0), [0, 2.0], [55, 95])) / SR) % 1) - 1) * (0.5 + 0.5 * np.sin(2 * np.pi * 9 * T(2.0))), 800, 2))
save("exit_open", verb(mix(3.0, (0, metal(.3, [1500, 2600, 4100], .05), .8), (.3, cr, .6), (2.2, thud(55, .3, drop=1.5, click=1, drive=3), 1)), 1.5, .4))
dr = mix(4.0, *[(t0, np.sin(2 * np.pi * np.cumsum(np.interp(T(.09), [0, .09], [f, f * 2.2])) / SR) * np.exp(-T(.09) / .03), g_) for t0, f, g_ in ((.2, 700, 1), (.95, 900, .6), (1.5, 650, .9), (2.6, 800, .7), (3.1, 720, 1), (3.5, 1000, .5))]) + .35 * pad(scream(4.0, 50, 62, 48, LOW, 4, 22), 4.0)
save("drip", dr, .6)
print("ok", len([f for f in os.listdir(OUT) if f.endswith(".ogg")]), "arquivos")
