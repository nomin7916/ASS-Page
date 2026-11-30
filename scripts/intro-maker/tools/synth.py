"""Original background music + SFX for the money-history intro (all synthesized here — no samples, no licenses).
Usage: python3 synth.py <style A|B|C> <seconds> <out.wav>
"""
import sys, wave
import numpy as np

SR = 44100
rng = np.random.default_rng(7)


def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def n(s):
    """'C4' -> midi"""
    name, octv = s[:-1], int(s[-1])
    return 12 * (octv + 1) + NOTE[name]


class Track:
    def __init__(self, secs):
        self.L = np.zeros(int(secs * SR) + SR * 3)
        self.R = np.zeros_like(self.L)

    def add(self, sig, t, gain=1.0, pan=0.0):
        i = int(t * SR)
        if i >= len(self.L):
            return
        sig = sig[: len(self.L) - i]
        lg = gain * np.cos((pan + 1) * np.pi / 4)
        rg = gain * np.sin((pan + 1) * np.pi / 4)
        self.L[i:i + len(sig)] += sig * lg
        self.R[i:i + len(sig)] += sig * rg


def env_adsr(nsamp, a=0.005, d=0.1, s=0.6, r=0.05):
    e = np.ones(nsamp) * s
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    na = min(na, nsamp)
    e[:na] = np.linspace(0, 1, na, endpoint=False)
    nd2 = min(nd, nsamp - na)
    if nd2 > 0:
        e[na:na + nd2] = np.linspace(1, s, nd2, endpoint=False)
    if nr > 0 and nsamp > nr:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


_ks_cache = {}


def pluck(m, dur, bright=0.5, decay=0.996):
    key = (m, round(dur, 3), bright, decay)
    if key in _ks_cache:
        return _ks_cache[key]
    f = midi_hz(m)
    N = int(SR / f)
    total = int(dur * SR)
    buf = rng.uniform(-1, 1, N)
    # soften the excitation (less bright = more low-passed noise)
    for _ in range(int((1 - bright) * 6)):
        buf = 0.5 * (buf + np.roll(buf, 1))
    out = np.zeros(total + N)
    out[:N] = buf
    i = N
    while i < total:
        blk = min(N, total - i)
        prev = out[i - N:i - N + blk + 1]
        if len(prev) < blk + 1:
            prev = np.append(prev, prev[-1])
        out[i:i + blk] = decay * 0.5 * (prev[:blk] + prev[1:blk + 1])
        i += blk
    out = out[:total]
    out *= np.linspace(1, 0, total) ** 0.3
    out[-200:] *= np.linspace(1, 0, 200)
    _ks_cache[key] = out
    return out


def sine_partials(m, dur, partials, decays, amps, detune=0.0):
    t = np.arange(int(dur * SR)) / SR
    f = midi_hz(m) * (1 + detune)
    s = np.zeros_like(t)
    for p, d, a in zip(partials, decays, amps):
        if f * p < SR / 2.2:
            s += a * np.sin(2 * np.pi * f * p * t) * np.exp(-t * d)
    s[: int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR))
    s[-300:] *= np.linspace(1, 0, 300)
    return s


def glock(m, dur=1.2):
    return sine_partials(m, dur, [1, 2.76, 5.40, 8.93], [3.0, 7, 12, 18], [1, 0.35, 0.15, 0.06])


def marimba(m, dur=0.6):
    return sine_partials(m, dur, [1, 3.93, 9.2], [7, 25, 45], [1, 0.25, 0.08])


def piano(m, dur=1.4, vel=1.0):
    f = midi_hz(m)
    B = 0.0004
    parts = [k * np.sqrt(1 + B * k * k) for k in range(1, 12)]
    amps = [vel * (1 / k ** 1.25) for k in range(1, 12)]
    decs = [1.6 + 0.9 * k + f / 900 for k in range(1, 12)]
    a = sine_partials(m, dur, parts, decs, amps, detune=+0.0011)
    b = sine_partials(m, dur, parts, decs, amps, detune=-0.0011)  # honky-tonk pair
    s = 0.5 * (a + b)
    click = rng.normal(0, 1, int(0.004 * SR)) * np.linspace(1, 0, int(0.004 * SR)) * 0.08 * vel
    s[: len(click)] += click
    return s


def bass_pluck(m, dur=0.4, saw=0.4):
    t = np.arange(int(dur * SR)) / SR
    f = midi_hz(m)
    s = np.sin(2 * np.pi * f * t) + saw * (2 * ((f * t) % 1) - 1) * np.exp(-t * 12)
    s *= np.exp(-t * 4.0)
    s[: 60] *= np.linspace(0, 1, 60)
    s[-300:] *= np.linspace(1, 0, 300)
    return s


def lowpass(x, cutoff):
    # one-pole low-pass
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.zeros_like(x)
    acc = 0.0
    # vectorized via lfilter-like recursion in chunks would need scipy; do simple loop on short signals only
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def synth_stab(ms, dur=0.25):
    t = np.arange(int(dur * SR)) / SR
    s = np.zeros_like(t)
    for m in ms:
        f = midi_hz(m)
        for det in (-0.004, 0.0, 0.004):
            ph = f * (1 + det) * t
            s += (2 * (ph % 1) - 1)
    s /= 3 * len(ms)
    # fake filter envelope: mix saw with its smoothed version
    k = 18
    sm = np.convolve(s, np.ones(k) / k, mode='same')
    e = np.exp(-t * 14)
    s = sm * (0.6 + 0.4 * e) * env_adsr(len(t), 0.003, 0.08, 0.5, 0.05)
    return s


def square_blip(m, dur=0.12):
    t = np.arange(int(dur * SR)) / SR
    f = midi_hz(m)
    s = np.sign(np.sin(2 * np.pi * f * t)) * 0.5 + np.sin(2 * np.pi * f * t) * 0.5
    return s * np.exp(-t * 18) * env_adsr(len(t), 0.002, 0.02, 1, 0.02)


def kick(dur=0.35):
    t = np.arange(int(dur * SR)) / SR
    f = 50 + 110 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-t * 9)
    s[:80] += rng.normal(0, 0.4, 80) * np.linspace(1, 0, 80)
    return s


def snare(dur=0.22):
    t = np.arange(int(dur * SR)) / SR
    noise = rng.normal(0, 1, len(t))
    noise = noise - np.convolve(noise, np.ones(6) / 6, mode='same')
    s = 0.7 * noise * np.exp(-t * 22) + 0.5 * np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30)
    return s


def clap(dur=0.25):
    t = np.arange(int(dur * SR)) / SR
    noise = rng.normal(0, 1, len(t))
    noise = noise - np.convolve(noise, np.ones(4) / 4, mode='same')
    e = np.zeros_like(t)
    for off in (0.0, 0.011, 0.022):
        i = int(off * SR)
        e[i:] += np.exp(-(t[i:] - off) * (60 if off < 0.02 else 18))
    return noise * e * 0.6


def hat(dur=0.05, open_=False):
    d = 0.25 if open_ else dur
    t = np.arange(int(d * SR)) / SR
    noise = rng.normal(0, 1, len(t))
    hp = noise - np.convolve(noise, np.ones(3) / 3, mode='same')
    return hp * np.exp(-t * (14 if open_ else 70)) * 0.35


def shaker(dur=0.06):
    t = np.arange(int(dur * SR)) / SR
    noise = rng.normal(0, 1, len(t))
    hp = noise - np.convolve(noise, np.ones(3) / 3, mode='same')
    e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return hp * e * 0.18


def reverb(L, R, wet=0.18, secs=1.4):
    nir = int(secs * SR)
    t = np.arange(nir) / SR
    irL = rng.normal(0, 1, nir) * np.exp(-t * 4.2)
    irR = rng.normal(0, 1, nir) * np.exp(-t * 4.2)
    irL[: int(0.012 * SR)] = 0
    irR[: int(0.017 * SR)] = 0
    def conv(x, ir):
        nfft = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
        y = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(ir, nfft), nfft)[: len(x)]
        return y / (np.sqrt(np.sum(ir ** 2)) * 6)
    return L + wet * conv(L, irL), R + wet * conv(R, irR)


# ───────────────────────── styles ─────────────────────────

def style_B(secs):
    """Ukulele + glockenspiel + claps, 112 BPM, C major I–V–vi–IV — cheerful shorts."""
    bpm = 112
    beat = 60 / bpm
    bar = 4 * beat
    T = Track(secs)
    chords = [('C', ['G4', 'C4', 'E4', 'C5'], 'C2'), ('G', ['G4', 'D4', 'G4', 'B4'], 'G1'),
              ('Am', ['A4', 'C4', 'E4', 'A4'], 'A1'), ('F', ['A4', 'C4', 'F4', 'A4'], 'F1')]
    # strum pattern in beats: (time, dir) D . D U . U D U
    strum = [(0, 'D', 1.0), (1, 'D', 0.8), (1.5, 'U', 0.6), (2.5, 'U', 0.6), (3, 'D', 0.8), (3.5, 'U', 0.55)]
    melody = [  # (bar-in-8, beat, note, len_beats)
        (0, 0, 'E5', .5), (0, .5, 'G5', .5), (0, 1, 'C6', 1), (0, 2.5, 'G5', .5), (0, 3, 'A5', 1),
        (1, 0, 'G5', 1.5), (1, 1.5, 'D5', .5), (1, 2, 'B4', 1), (1, 3, 'D5', 1),
        (2, 0, 'C5', .5), (2, .5, 'E5', .5), (2, 1, 'A5', 1), (2, 2.5, 'G5', .5), (2, 3, 'E5', 1),
        (3, 0, 'F5', 1), (3, 1, 'A5', .5), (3, 1.5, 'G5', .5), (3, 2, 'F5', .5), (3, 2.5, 'E5', .5), (3, 3, 'D5', 1),
        (4, 0, 'E5', .5), (4, .5, 'G5', .5), (4, 1, 'C6', 1), (4, 2.5, 'D6', .5), (4, 3, 'E6', 1),
        (5, 0, 'D6', 1.5), (5, 1.5, 'B5', .5), (5, 2, 'G5', 1), (5, 3, 'B5', 1),
        (6, 0, 'C6', .5), (6, .5, 'B5', .5), (6, 1, 'A5', 1), (6, 2, 'E5', .5), (6, 2.5, 'G5', .5), (6, 3, 'A5', 1),
        (7, 0, 'F5', .5), (7, .5, 'G5', .5), (7, 1, 'A5', .5), (7, 1.5, 'B5', .5), (7, 2, 'C6', 2),
    ]
    nbars = int(np.ceil(secs / bar)) + 1
    for b in range(nbars):
        t0 = b * bar
        name, voicing, root = chords[(b // 1) % 4] if False else chords[b % 4]
        intro = b == 0
        for (bt, d, vel) in strum:
            notes = voicing if d == 'D' else voicing[::-1]
            for k, nm in enumerate(notes):
                T.add(pluck(n(nm), 0.9, bright=0.55, decay=0.995), t0 + bt * beat + k * 0.011, 0.20 * vel, pan=-0.25 + 0.15 * k)
        T.add(bass_pluck(n(root) + 12, 0.45, saw=0.15), t0, 0.32)
        T.add(bass_pluck(n(root) + 12, 0.4, saw=0.15), t0 + 2 * beat, 0.26)
        if not intro:
            for bt in (0, 2):
                T.add(kick(), t0 + bt * beat, 0.55)
            for bt in (1, 3):
                T.add(clap(), t0 + bt * beat, 0.32, pan=0.1)
            for k in range(16):
                T.add(shaker(), t0 + k * beat / 4, 0.5 if k % 2 else 0.8, pan=0.35)
            for (mb, mbt, mn, ml) in melody:
                if mb == b % 8:
                    T.add(glock(n(mn), max(0.5, ml * beat + 0.4)), t0 + mbt * beat, 0.16, pan=0.2)
    L, R = reverb(T.L, T.R, 0.16)
    return L, R, bpm


def style_A(secs, tr=0, arp_from=2):
    """Upbeat electro-funk pop, 120 BPM, Am–F–C–G — punchy news-shorts groove."""
    bpm = 120
    beat = 60 / bpm
    bar = 4 * beat
    T = Track(secs)
    prog = [(['A3', 'C4', 'E4'], 'A1'), (['F3', 'A3', 'C4'], 'F1'), (['C4', 'E4', 'G4'], 'C2'), (['G3', 'B3', 'D4'], 'G1')]
    bass_pat = [0, 0.75, 1.5, 2, 2.5, 3.25, 3.5]
    bass_oct = [0, 12, 0, 0, 12, 0, 12]
    nbars = int(np.ceil(secs / bar)) + 1
    stab_cache = {}
    for b in range(nbars):
        t0 = b * bar
        ch, root = prog[b % 4]
        full = b >= 1
        for bt in range(4):
            T.add(kick(), t0 + bt * beat, 0.62)
        if full:
            for bt in (1, 3):
                T.add(clap(), t0 + bt * beat, 0.30)
                T.add(snare(), t0 + bt * beat, 0.22)
        for k in range(8):
            T.add(hat(open_=(k % 2 == 1 and full)), t0 + k * beat / 2, 0.55 if k % 2 else 0.35, pan=0.3)
        for bt, o in zip(bass_pat, bass_oct):
            T.add(bass_pluck(n(root) + 12 + o + tr, 0.22, saw=0.6), t0 + bt * beat, 0.30)
        key = tuple(ch)
        if key not in stab_cache:
            stab_cache[key] = synth_stab([n(x) + 12 + tr for x in ch], 0.22)
        for bt in (0.5, 1.5, 2.5, 3.5) if full else (0.5, 2.5):
            T.add(stab_cache[key], t0 + bt * beat, 0.30, pan=-0.2)
        if b >= arp_from:
            arp = [n(x) + 24 + tr for x in ch] + [n(ch[0]) + 36 + tr]
            for k in range(16):
                m = arp[[0, 1, 2, 3, 2, 1, 2, 3][k % 8]]
                T.add(square_blip(m, 0.1), t0 + k * beat / 4, 0.045, pan=0.35 if k % 2 else -0.35)
    L, R = reverb(T.L, T.R, 0.12)
    return L, R, bpm


def style_C(secs):
    """Ragtime / vaudeville stride piano, 104 BPM — 'old money' charm. I–VI7–II7–V7 circle."""
    bpm = 104
    beat = 60 / bpm
    bar = 4 * beat
    T = Track(secs)
    prog = [('C2', ['E3', 'G3', 'C4']), ('A1', ['E3', 'G3', 'C#4']), ('D2', ['F#3', 'A3', 'C4']), ('G1', ['F3', 'G3', 'B3']),
            ('C2', ['E3', 'G3', 'C4']), ('C2', ['E3', 'Bb3', 'C4']), ('F1', ['F3', 'A3', 'C4']), ('G1', ['F3', 'G3', 'B3'])]
    mel = [  # bar, beat, note, vel
        [(0, 'E5'), (.5, 'G5'), (.75, 'E5'), (1.25, 'C5'), (1.75, 'D5'), (2, 'E5'), (2.5, 'G5'), (3, 'C6'), (3.5, 'B5')],
        [(0, 'A5'), (.5, 'C#6'), (.75, 'A5'), (1.25, 'E5'), (1.75, 'G5'), (2, 'A5'), (3, 'E5'), (3.5, 'C#5')],
        [(0, 'D5'), (.5, 'F#5'), (.75, 'A5'), (1.25, 'D6'), (1.75, 'C6'), (2, 'A5'), (2.5, 'F#5'), (3, 'D5'), (3.5, 'E5')],
        [(0, 'F5'), (.5, 'D5'), (.75, 'B4'), (1.25, 'G4'), (1.75, 'B4'), (2, 'D5'), (2.5, 'F5'), (3, 'G5'), (3.5, 'G#5')],
        [(0, 'A5'), (.5, 'G5'), (.75, 'E5'), (1.25, 'C5'), (1.75, 'E5'), (2, 'G5'), (2.5, 'C6'), (3, 'E6'), (3.5, 'D6')],
        [(0, 'C6'), (.5, 'Bb5'), (.75, 'G5'), (1.25, 'E5'), (1.75, 'G5'), (2, 'Bb5'), (3, 'C6'), (3.5, 'C#6')],
        [(0, 'D6'), (.5, 'C6'), (.75, 'A5'), (1.25, 'F5'), (1.75, 'A5'), (2, 'C6'), (2.5, 'A5'), (3, 'F5'), (3.5, 'A5')],
        [(0, 'G5'), (.5, 'F5'), (.75, 'D5'), (1.25, 'B4'), (1.75, 'D5'), (2, 'G5'), (2.5, 'F5'), (3, 'D5'), (3.5, 'B4')],
    ]
    nbars = int(np.ceil(secs / bar)) + 1
    for b in range(nbars):
        t0 = b * bar
        root, ch = prog[b % 8]
        # stride: bass on 1 & 3 (octave), chord on 2 & 4
        T.add(piano(n(root) + 12, 0.7, 0.9), t0, 0.30, pan=-0.3)
        T.add(piano(n(root), 0.7, 0.7), t0, 0.22, pan=-0.3)
        T.add(piano(n(root) + 19, 0.7, 0.8), t0 + 2 * beat, 0.26, pan=-0.3)
        for bt in (1, 3):
            for k, x in enumerate(ch):
                T.add(piano(n(x), 0.5, 0.6), t0 + bt * beat + 0.004 * k, 0.15, pan=-0.1)
        if b >= 1:
            for (bt, x) in mel[b % 8]:
                T.add(piano(n(x), 0.9, 1.0), t0 + bt * beat, 0.24, pan=0.15)
            # soft brush/wood block on 2 & 4
            for bt in (1, 3):
                T.add(hat(0.04) * 0.8, t0 + bt * beat, 0.25, pan=0.3)
    L, R = reverb(T.L, T.R, 0.14, 1.1)
    return L, R, bpm


def sfx(kind):
    t = lambda d: np.arange(int(d * SR)) / SR
    if kind == 'coin':  # ka-ching: two bright pings
        a = sine_partials(n('E7'), 0.7, [1, 2.4, 3.9], [6, 12, 20], [1, .4, .2])
        b = sine_partials(n('B7'), 0.9, [1, 2.4, 3.9], [5, 10, 18], [1, .4, .2])
        s = np.zeros(int(1.1 * SR))
        s[: len(a)] += a
        i = int(0.07 * SR)
        s[i:i + len(b)] += b
        return s * 0.7
    if kind == 'whoosh':
        tt = t(0.45)
        noise = rng.normal(0, 1, len(tt))
        e = np.sin(np.pi * tt / 0.45) ** 2
        sm = np.convolve(noise, np.ones(30) / 30, mode='same')
        return (sm * 3 + 0.2 * noise) * e * 0.5
    if kind == 'pop':
        tt = t(0.12)
        f = 300 + 900 * np.exp(-tt * 40)
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 30) * 0.8
    if kind == 'ding':
        return glock(n('C7'), 1.2) * 0.8
    if kind == 'boom':
        return kick(0.6) * 1.1
    if kind == 'type':
        tt = t(0.03)
        return rng.normal(0, 1, len(tt)) * np.exp(-tt * 200) * 0.4
    raise ValueError(kind)


def write_wav(path, L, R):
    x = np.stack([L, R], 1)
    peak = np.max(np.abs(x)) + 1e-9
    x = np.tanh(x / peak * 1.4) / np.tanh(1.4) * 0.89
    w = wave.open(path, 'wb')
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((x * 32767).astype('<i2').tobytes())
    w.close()


def render(style, secs, cues=(), fade=1.5):
    fn = {'A': style_A, 'B': style_B, 'C': style_C, 'AF': globals().get('style_AF'),
          'P1': lambda x: style_A(x, 0, 2), 'P2': lambda x: style_A(x, 3, 1), 'P3': lambda x: style_A(x, -2, 1),
          'S1': lambda x: style_series(x, 0), 'S2': lambda x: style_series(x, 3), 'S3': lambda x: style_series(x, -2)}[style]
    L, R, bpm = fn(secs)
    L, R = L[: int(secs * SR)], R[: int(secs * SR)]
    for (tc, kind, gain) in cues:
        s = sfx(kind)
        i = int(tc * SR)
        s = s[: max(0, len(L) - i)]
        L[i:i + len(s)] += s * gain * np.max(np.abs(L)) * 0.9
        R[i:i + len(s)] += s * gain * np.max(np.abs(R)) * 0.9
    nf = int(fade * SR)
    L[-nf:] *= np.linspace(1, 0, nf) ** 1.5
    R[-nf:] *= np.linspace(1, 0, nf) ** 1.5
    nfi = int(0.05 * SR)
    L[:nfi] *= np.linspace(0, 1, nfi)
    R[:nfi] *= np.linspace(0, 1, nfi)
    return L, R




def lead(m, dur=0.4):
    t = np.arange(int(dur * SR)) / SR
    f = midi_hz(m) * (1 + 0.003 * np.sin(2 * np.pi * 5.5 * t) * np.clip(t * 4, 0, 1))
    ph = np.cumsum(f) / SR
    s = 0.5 * (2 * (ph % 1) - 1) + 0.5 * (2 * ((ph * 1.004) % 1) - 1)
    k = 10
    s = np.convolve(s, np.ones(k) / k, mode='same')
    return s * env_adsr(len(t), 0.01, 0.12, 0.65, 0.08)


def crash(dur=1.6):
    t = np.arange(int(dur * SR)) / SR
    noise = rng.normal(0, 1, len(t))
    hp = noise - np.convolve(noise, np.ones(3) / 3, mode='same')
    return hp * np.exp(-t * 2.6) * 0.4


def riser(dur=2.0):
    t = np.arange(int(dur * SR)) / SR
    noise = rng.normal(0, 1, len(t))
    out = np.zeros_like(noise)
    # brighter as it rises: blend smoothed and raw noise
    sm = np.convolve(noise, np.ones(40) / 40, mode='same')
    a = (t / dur) ** 2
    out = (1 - a) * sm * 4 + a * noise
    return out * (t / dur) ** 1.6 * 0.35


def style_AF(secs):
    """A안 전체본: 120 BPM 일렉트로 펑크, 2초 마디. 0 인트로 · 1~6 그루브 · 7~13 아르페지오 · 14~15 브레이크(라이저) ·
    16~21 리드 멜로디(드롭, 32초 = 브레턴우즈) · 22~ 아웃트로."""
    bpm = 120
    beat = 60 / bpm
    bar = 4 * beat
    T = Track(secs)
    prog = [(['A3', 'C4', 'E4'], 'A1'), (['F3', 'A3', 'C4'], 'F1'), (['C4', 'E4', 'G4'], 'C2'), (['G3', 'B3', 'D4'], 'G1')]
    bass_pat = [0, 0.75, 1.5, 2, 2.5, 3.25, 3.5]
    bass_oct = [0, 12, 0, 0, 12, 0, 12]
    melody = [  # per chord bar: (beat, note, len)
        [(0, 'E5', .5), (.5, 'A5', .5), (1, 'C6', .75), (1.75, 'B5', .25), (2, 'A5', .5), (2.5, 'G5', .5), (3, 'A5', 1)],
        [(0, 'A5', .5), (.5, 'C6', .5), (1, 'F5', .5), (1.5, 'A5', .5), (2, 'C6', .75), (2.75, 'D6', .25), (3, 'C6', 1)],
        [(0, 'G5', .5), (.5, 'C6', .5), (1, 'E6', .75), (1.75, 'D6', .25), (2, 'C6', .5), (2.5, 'B5', .5), (3, 'G5', 1)],
        [(0, 'B5', .5), (.5, 'D6', .5), (1, 'G6', .75), (1.75, 'F#6', .25), (2, 'D6', .5), (2.5, 'B5', .5), (3, 'D6', .5), (3.5, 'E6', .5)],
    ]
    nbars = int(np.ceil(secs / bar)) + 1
    stab_cache = {}
    for b in range(nbars):
        t0 = b * bar
        ch, root = prog[b % 4]
        intro = b == 0
        brk = b in (14, 15)
        outro = b >= 22
        drums = not brk
        if b in (1, 7, 16, 22):
            T.add(crash(), t0, 0.45)
        if b == 15:
            T.add(riser(2.0), t0, 0.6)
        if drums:
            for bt in range(4):
                if intro and bt % 2:
                    continue
                T.add(kick(), t0 + bt * beat, 0.62)
            if not intro:
                for bt in (1, 3):
                    T.add(clap(), t0 + bt * beat, 0.30)
                    T.add(snare(), t0 + bt * beat, 0.22)
                for k in range(8):
                    T.add(hat(open_=(k % 2 == 1)), t0 + k * beat / 2, 0.55 if k % 2 else 0.35, pan=0.3)
        if not brk or b == 15:
            pat = bass_pat if not brk else [0, 2]
            octs = bass_oct if not brk else [0, 0]
            for bt, o in zip(pat, octs):
                T.add(bass_pluck(n(root) + 12 + o, 0.22, saw=0.6), t0 + bt * beat, 0.30)
        key = tuple(ch)
        if key not in stab_cache:
            stab_cache[key] = synth_stab([n(x) + 12 for x in ch], 0.22)
        for bt in ((0.5, 2.5) if intro or brk else (0.5, 1.5, 2.5, 3.5)):
            T.add(stab_cache[key], t0 + bt * beat, 0.30 if not brk else 0.36, pan=-0.2)
        if 7 <= b < 14 or 16 <= b < 22:
            arp = [n(x) + 24 for x in ch] + [n(ch[0]) + 36]
            for k in range(16):
                m = arp[[0, 1, 2, 3, 2, 1, 2, 3][k % 8]]
                T.add(square_blip(m, 0.1), t0 + k * beat / 4, 0.04, pan=0.35 if k % 2 else -0.35)
        if 16 <= b < 22:
            for (bt, nm, ln) in melody[b % 4]:
                T.add(lead(n(nm), ln * beat + 0.05), t0 + bt * beat, 0.11, pan=0.1)
    # last hit
    end_t = secs - 1.2
    T.add(crash(2.0), end_t, 0.4)
    T.add(kick(0.6), end_t, 0.7)
    L, R = reverb(T.L, T.R, 0.13)
    return L, R, bpm


def style_series(secs, tr=0):
    """3부작 전체본: 120 BPM 일렉트로 펑크(A안). 길이에 맞춰 0 인트로 · 그루브 · 4마디부터 아르페지오 ·
    55% 지점 2마디 브레이크(라이저) · 그 뒤 리드 멜로디(드롭) · 마지막 2마디 아웃트로."""
    bpm = 120
    beat = 60 / bpm
    bar = 4 * beat
    T = Track(secs)
    prog = [(['A3', 'C4', 'E4'], 'A1'), (['F3', 'A3', 'C4'], 'F1'), (['C4', 'E4', 'G4'], 'C2'), (['G3', 'B3', 'D4'], 'G1')]
    bass_pat = [0, 0.75, 1.5, 2, 2.5, 3.25, 3.5]
    bass_oct = [0, 12, 0, 0, 12, 0, 12]
    melody = [
        [(0, 'E5', .5), (.5, 'A5', .5), (1, 'C6', .75), (1.75, 'B5', .25), (2, 'A5', .5), (2.5, 'G5', .5), (3, 'A5', 1)],
        [(0, 'A5', .5), (.5, 'C6', .5), (1, 'F5', .5), (1.5, 'A5', .5), (2, 'C6', .75), (2.75, 'D6', .25), (3, 'C6', 1)],
        [(0, 'G5', .5), (.5, 'C6', .5), (1, 'E6', .75), (1.75, 'D6', .25), (2, 'C6', .5), (2.5, 'B5', .5), (3, 'G5', 1)],
        [(0, 'B5', .5), (.5, 'D6', .5), (1, 'G6', .75), (1.75, 'F#6', .25), (2, 'D6', .5), (2.5, 'B5', .5), (3, 'D6', .5), (3.5, 'E6', .5)],
    ]
    total_bars = int(np.ceil(secs / bar))
    brk = max(6, int(total_bars * 0.55))
    brk = brk - (brk % 2)
    lead_from, outro_from = brk + 2, total_bars - 2
    nbars = total_bars + 1
    stab_cache = {}
    for b in range(nbars):
        t0 = b * bar
        ch, root = prog[b % 4]
        intro = b == 0
        is_brk = b in (brk, brk + 1)
        if b in (1, 4, lead_from):
            T.add(crash(), t0, 0.45)
        if b == brk + 1:
            T.add(riser(2.0), t0, 0.6)
        if not is_brk:
            for bt in range(4):
                if intro and bt % 2:
                    continue
                T.add(kick(), t0 + bt * beat, 0.62)
            if not intro:
                for bt in (1, 3):
                    T.add(clap(), t0 + bt * beat, 0.30)
                    T.add(snare(), t0 + bt * beat, 0.22)
                for k in range(8):
                    T.add(hat(open_=(k % 2 == 1)), t0 + k * beat / 2, 0.55 if k % 2 else 0.35, pan=0.3)
        pat, octs = (bass_pat, bass_oct) if not is_brk else ([0, 2], [0, 0])
        if not (is_brk and b == brk):
            for bt, o in zip(pat, octs):
                T.add(bass_pluck(n(root) + 12 + o + tr, 0.22, saw=0.6), t0 + bt * beat, 0.30)
        key = tuple(ch)
        if key not in stab_cache:
            stab_cache[key] = synth_stab([n(x) + 12 + tr for x in ch], 0.22)
        for bt in ((0.5, 2.5) if intro or is_brk else (0.5, 1.5, 2.5, 3.5)):
            T.add(stab_cache[key], t0 + bt * beat, 0.30 if not is_brk else 0.36, pan=-0.2)
        if (4 <= b < brk) or (lead_from <= b < outro_from):
            arp = [n(x) + 24 + tr for x in ch] + [n(ch[0]) + 36 + tr]
            for k in range(16):
                m = arp[[0, 1, 2, 3, 2, 1, 2, 3][k % 8]]
                T.add(square_blip(m, 0.1), t0 + k * beat / 4, 0.04, pan=0.35 if k % 2 else -0.35)
        if lead_from <= b < outro_from:
            for (bt, nm, ln) in melody[b % 4]:
                T.add(lead(n(nm) + tr, ln * beat + 0.05), t0 + bt * beat, 0.11, pan=0.1)
    end_t = secs - 1.2
    T.add(crash(2.0), end_t, 0.4)
    T.add(kick(0.6), end_t, 0.7)
    L, R = reverb(T.L, T.R, 0.13)
    return L, R, bpm


if __name__ == '__main__':
    import json
    style, secs, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
    cues = json.loads(sys.argv[4]) if len(sys.argv) > 4 else []
    L, R = render(style, secs, cues)
    write_wav(out, L, R)
    print('wrote', out, secs)
