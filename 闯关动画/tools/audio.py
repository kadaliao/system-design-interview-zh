"""闯关动画 · 配乐 + 音效 + 旁白混音（全部用代码合成，确定性）。
usage: .venv/bin/python tools/audio.py chXX [zh|en] [--no-music]
读 build/timeline.json（场景与旁白时刻）、build/cues.json（场景情绪与音效事件）、build/audio/vo-*.wav
→ build/audio/mix.wav（48k 立体声，响度 -16 LUFS）
"""
import json, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
ch = sys.argv[1]; lang = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith('--') else 'zh'
NO_MUSIC = '--no-music' in sys.argv
import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
base = f'{ROOT}/{ch}/build' if lang == 'zh' else f'{ROOT}/{ch}/build/{lang}'
TL = json.load(open(f'{base}/timeline.json')); CU = json.load(open(f'{base}/cues.json'))
TOTAL = TL['total'] + 1.0; N = int(TOTAL * SR)
rng = np.random.default_rng(7)

def lp(x, fc, order=2): return sosfilt(butter(order, min(fc, SR * 0.45), 'low', fs=SR, output='sos'), x, axis=0)
def hp(x, fc, order=2): return sosfilt(butter(order, fc, 'high', fs=SR, output='sos'), x, axis=0)
def bp(x, lo, hi, order=2): return sosfilt(butter(order, [lo, min(hi, SR * 0.45)], 'band', fs=SR, output='sos'), x, axis=0)
def mf(m): return 440.0 * 2 ** ((m - 69) / 12)
def tvec(d): return np.arange(int(d * SR)) / SR
def env(n, a=0.005, d=0.1, s=0.0, r=0.05, hold=None):
    t = np.arange(n) / SR; e = np.zeros(n)
    hold = hold if hold is not None else max(0.0, n / SR - a - d - r)
    e = np.where(t < a, t / max(a, 1e-6), e)
    m = (t >= a) & (t < a + d); e[m] = 1 - (1 - s) * (t[m] - a) / max(d, 1e-6)
    m = (t >= a + d) & (t < a + d + hold); e[m] = s
    m = t >= a + d + hold; e[m] = s * np.clip(1 - (t[m] - a - d - hold) / max(r, 1e-6), 0, 1)
    return e
def expdec(n, tau): return np.exp(-np.arange(n) / SR / tau)
def saw(f, d, ph=0.0):
    t = tvec(d); return 2 * ((f * t + ph) % 1.0) - 1
def sq(f, d, duty=0.5): t = tvec(d); return np.where((f * t) % 1.0 < duty, 1.0, -1.0)
def tri(f, d): t = tvec(d); return 2 * np.abs(2 * ((f * t) % 1.0) - 1) - 1
def sine(f, d, ph=0.0):
    if callable(f): return np.sin(2 * np.pi * np.cumsum(f(tvec(d))) / SR)
    return np.sin(2 * np.pi * f * tvec(d) + ph)
def sweep(f0, f1, d, curve=1.0):
    t = tvec(d); k = (t / d) ** curve; f = f0 * (f1 / f0) ** k; return np.sin(2 * np.pi * np.cumsum(f) / SR)
def noise(d): return rng.standard_normal(int(d * SR))
def st(x, pan=0.0):  # 单声道 → 立体声（等功率声像）
    a = (pan + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)], 1)
def add(buf, x, t0, g=1.0):
    i = int(t0 * SR);
    if i >= len(buf) or i + len(x) <= 0: return
    if i < 0: x = x[-i:]; i = 0
    n = min(len(x), len(buf) - i); buf[i:i + n] += x[:n] * g
def bell(m, d=1.2, g=1.0, bright=1.0):
    f = mf(m); n = int(d * SR)
    x = sine(f, d) * expdec(n, d * 0.35) + 0.5 * bright * sine(f * 2.76, d) * expdec(n, d * 0.12) + 0.3 * bright * sine(f * 5.4, d) * expdec(n, d * 0.05)
    return x * env(n, 0.002, 0.01, 1, 0.02, d - 0.04) * g
def reverb_ir(sec=2.4, seed=3):
    r = np.random.default_rng(seed); n = int(sec * SR); t = np.arange(n) / SR
    ir = r.standard_normal((n, 2)) * np.exp(-t / (sec / 6.5))[:, None]
    ir = lp(ir, 6000); ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]; return ir / np.abs(ir).sum(0).max() * 6
IR = reverb_ir()
def verb(x): return np.stack([fftconvolve(x[:, 0], IR[:, 0])[: len(x)], fftconvolve(x[:, 1], IR[:, 1])[: len(x)]], 1)

# ─────────────── 配乐 ───────────────
BPM = 96; BEAT = 60 / BPM; BAR = BEAT * 4
key = int(CU.get('key', 0)); ROOT_M = 45 + ((key * 7) % 12); ROOT_M -= 12 if ROOT_M > 50 else 0
PROG = {
    'calm': [(0, 'm'), (8, 'M'), (3, 'M'), (10, 'M')], 'title': [(0, 'm'), (8, 'M'), (3, 'M'), (10, 'M')],
    'action': [(0, 'm'), (8, 'M'), (3, 'M'), (10, 'M')], 'boss': [(0, 'm'), (1, 'M'), (0, 'm'), (10, 'M')],
    'victory': [(3, 'M'), (8, 'M'), (10, 'M'), (3, 'M')],
}
def chord(mood, bar):
    r, q = PROG[mood][bar % 4]; tones = [0, 3, 7] if q == 'm' else [0, 4, 7]
    return ROOT_M + r, [ROOT_M + r + t for t in tones]

def render_mood(mood, t0, t1):
    """在全局拍网格上合成 [t0,t1] 这段某种情绪的配乐（立体声）"""
    d = t1 - t0; out = np.zeros((int(d * SR) + 1, 2))
    b0, b1 = int(np.floor(t0 / BAR)), int(np.ceil(t1 / BAR))
    padCut = {'calm': 1300, 'title': 1600, 'action': 1700, 'boss': 800, 'victory': 2400}[mood]
    for bar in range(b0, b1):
        bt = bar * BAR - t0; root, tones = chord(mood, bar)
        # 垫音：三根失谐锯齿波 / 音
        notes = [tones[0] + 12, tones[1] + 12, tones[2] + 12, tones[0] + 26] if mood != 'boss' else [tones[0] + 12, tones[1] + 12, tones[2] + 12, tones[0] + 24]
        L = BAR + 0.9; n = int(L * SR); e = env(n, 0.7, 0.2, 0.85, 0.9, L - 1.8)
        for k, m in enumerate(notes):
            for j, dc in enumerate((-0.11, 0.0, 0.12)):
                x = saw(mf(m + dc), L, ph=(k * 0.37 + j * 0.21) % 1) * e * 0.05
                add(out, st(lp(x, padCut), (j - 1) * 0.6), bt)
        # 低音
        if mood in ('action', 'boss', 'victory'):
            step = BEAT / 2
            for s in range(8):
                L = step * 0.9; n = int(L * SR); m = root - 12 + (12 if (mood == 'victory' and s % 4 == 3) else 0)
                x = lp(saw(mf(m), L), 260 if mood != 'boss' else 200) * env(n, 0.004, 0.08, 0.6, 0.05) * 0.32
                add(out, st(x), bt + s * step)
        else:
            L = BAR + 0.3; n = int(L * SR); add(out, st(sine(mf(root - 12), L) * env(n, 0.4, 0.3, 0.8, 0.5) * 0.18), bt)
        # 琶音（拨弦）
        div = {'calm': 4, 'title': 8, 'action': 16, 'boss': 8, 'victory': 16}[mood]
        pat = [0, 1, 2, 3, 2, 1, 3, 2] if mood != 'boss' else [0, 1, 0, 1, 0, 2, 0, 3]
        pool = [tones[0] + 24, tones[1] + 24, tones[2] + 24, tones[0] + 36] if mood != 'boss' else [tones[0] + 12, tones[0] + 13, tones[2] + 12, tones[0] + 18]
        step = BAR / div
        for s in range(div):
            m = pool[pat[s % len(pat)]]; L = 0.45; n = int(L * SR)
            x = (0.6 * tri(mf(m), L) + 0.4 * (sq(mf(m), L, 0.3) if mood != 'boss' else saw(mf(m), L))) * expdec(n, 0.12 if mood not in ('calm', 'boss') else 0.25) * env(n, 0.002, 0.01, 1, 0.02, L - 0.03)
            g = {'calm': 0.05, 'title': 0.055, 'action': 0.045, 'boss': 0.05, 'victory': 0.06}[mood] * (1.15 if s % 4 == 0 else 1)
            add(out, st(lp(x, 3200 if mood != 'boss' else 1100), 0.35 * np.sin(s * 1.3)), bt + s * step, g)
        # 鼓
        if mood in ('action', 'boss', 'victory'):
            kicks = [0, 2] if mood != 'boss' else [0, 0.3, 2, 2.3]
            for b in kicks:
                L = 0.35; n = int(L * SR)
                x = sweep(150, 45, L, 0.35) * expdec(n, 0.09) * (0.5 if mood != 'boss' else 0.42)
                add(out, st(x), bt + b * BEAT)
            for s in range(8 if mood != 'boss' else 0):
                L = 0.06; n = int(L * SR); x = hp(noise(L), 7000) * expdec(n, 0.018) * (0.05 if s % 2 else 0.025)
                add(out, st(x, 0.3), bt + s * BEAT / 2)
            if mood == 'boss':
                L = 0.8; n = int(L * SR); x = lp(sweep(110, 60, L, 0.5) + 0.4 * noise(L), 300) * expdec(n, 0.25) * 0.25
                add(out, st(x), bt + 3.5 * BEAT)
        if mood == 'boss':  # 低频持续音，增加压迫感
            L = BAR + 0.2; n = int(L * SR); x = lp(saw(mf(ROOT_M - 24), L) + saw(mf(ROOT_M - 24) * 1.006, L), 140) * env(n, 0.2, 0.1, 1, 0.2) * 0.12
            add(out, st(x), bt)
    # 段内淡入淡出
    n = len(out); f = int(0.9 * SR); w = np.ones(n); w[:f] = np.linspace(0, 1, f) ** 1.5; w[-f:] = np.linspace(1, 0, f) ** 1.5
    return out * w[:, None]

music = np.zeros((N, 2))
if not NO_MUSIC:
    gains = {'calm': 0.85, 'title': 0.9, 'action': 0.8, 'boss': 0.85, 'victory': 1.0}
    for m in CU['moods']:
        t0 = max(0.0, m['start'] - 0.45); t1 = min(TOTAL, m['start'] + m['dur'] + 0.45)
        add(music, render_mood(m['mood'], t0, t1), t0, gains[m['mood']])
    music = music + verb(music) * 0.35

# ─────────────── 音效 ───────────────
def sfx(name, k=0):
    if name == 'whoosh':
        L = 0.7; n = int(L * SR); x = noise(L); e = np.sin(np.pi * np.linspace(0, 1, n)) ** 2
        lo = lp(x, 1800) * e * 0.35; return np.stack([lo * np.linspace(1, 0.3, n), lo * np.linspace(0.3, 1, n)], 1)
    if name == 'stage':
        y = np.zeros(int(1.3 * SR)); add(y, bell(88, 1.2, 0.18), 0); add(y, bell(95, 1.0, 0.14), 0.09); return st(y)
    if name == 'chime':
        x = np.zeros(int(1.6 * SR))
        for i, m in enumerate((84, 88, 91)): add(x, bell(m, 1.2, 0.2), i * 0.08)
        return st(x)
    if name == 'objective':
        x = np.zeros(int(2.2 * SR))
        for i, m in enumerate((79, 83, 86, 91, 95)): add(x, bell(m, 1.4, 0.24 if i < 4 else 0.3), i * 0.07)
        add(x, hp(noise(1.4), 6000) * expdec(int(1.4 * SR), 0.4) * 0.05, 0.25)
        return st(x)
    if name in ('achieve', 'coin'):
        L = 0.5; n = int(L * SR); a = sq(mf(83), 0.07, 0.5) * 0.5; b = sq(mf(88), L - 0.07, 0.5) * expdec(int((L - 0.07) * SR), 0.12)
        x = lp(np.concatenate([a, b]), 5000) * (0.22 if name == 'achieve' else 0.12)
        if name == 'achieve':
            y = np.zeros(int(1.4 * SR)); add(y, x, 0); add(y, bell(91, 1.2, 0.18), 0.12); add(y, bell(98, 1.0, 0.12), 0.2); return st(y)
        return st(x, 0.2)
    if name == 'clink':
        L = 0.3; n = int(L * SR); x = (sine(2400, L) + 0.7 * sine(3720, L) + 0.4 * sine(5130, L)) * expdec(n, 0.05) * 0.12; return st(x, -0.3)
    if name == 'pass': L = 0.16; n = int(L * SR); return st(sweep(620, 980, L) * env(n, 0.003, 0.05, 0.5, 0.08) * 0.16, 0.1)
    if name == 'deny':
        L = 0.11; n = int(L * SR); p = lp(sq(98, L) + sq(103, L), 900) * env(n, 0.003, 0.02, 0.8, 0.03) * 0.16
        x = np.zeros(int(0.3 * SR)); add(x, p, 0); add(x, p, 0.14); return st(x)
    if name == 'warn':  # 两声下行的警示音
        y = np.zeros(int(0.9 * SR))
        for i, (f0, f1) in enumerate(((880, 660), (740, 520))):
            L = 0.18; n = int(L * SR); add(y, lp(sweep(f0, f1, L), 3000) * env(n, 0.004, 0.04, 0.7, 0.08) * 0.16, i * 0.22)
        return st(y)
    if name == 'pop': L = 0.1; n = int(L * SR); return st(sweep(700, 300, L) * expdec(n, 0.03) * 0.2 + hp(noise(L), 3000) * expdec(n, 0.004) * 0.05)
    if name == 'tick':
        L = 0.12; n = int(L * SR); return st(sine(1250, L) * expdec(n, 0.025) * 0.22 + bp(noise(L), 1500, 4000) * expdec(n, 0.006) * 0.1, 0.25)
    if name == 'drop':
        L = 0.6; n = int(L * SR); x = sweep(900, 180, L, 0.7) * env(n, 0.01, 0.1, 0.6, 0.3) * 0.13
        y = np.zeros(int(0.9 * SR)); add(y, x, 0); add(y, lp(noise(0.25), 400) * expdec(int(0.25 * SR), 0.06) * 0.4, 0.55); return st(y, -0.3)
    if name == 'reset':
        L = 0.45; n = int(L * SR); x = lp(noise(L), 3000) * np.linspace(0, 1, n) ** 3 * 0.15; y = np.zeros(int(0.8 * SR)); add(y, x, 0); add(y, bell(84, 0.5, 0.15), 0.43); return st(y)
    if name == 'rain':
        y = np.zeros(int(1.6 * SR)); r = np.random.default_rng(11 + k)
        for i in range(26):
            L = 0.08; n = int(L * SR); f = 400 + r.random() * 600; p = sweep(f, f * 0.5, L) * expdec(n, 0.025) * 0.1
            add(y, p, r.random() * 1.1)
        return st(y)
    if name == 'impact':
        L = 2.0; n = int(L * SR); boom = sweep(90, 32, L, 0.3) * expdec(n, 0.45) * 0.9
        cr = lp(noise(L), 900) * expdec(n, 0.18) * 0.5; x = np.tanh((boom + cr) * 1.6) * 0.55; return st(x)
    if name == 'boss':
        L = 2.6; y = np.zeros(int(L * SR))
        for i in range(4):
            m = 69 if i % 2 == 0 else 64; d = 0.32; n = int(d * SR)
            add(y, lp(saw(mf(m), d) + saw(mf(m) * 1.01, d), 2500) * env(n, 0.01, 0.05, 0.8, 0.08) * 0.09, i * 0.36)
        d = 1.6; n = int(d * SR); stab = sum(lp(saw(mf(m) * (1 + dc), d), 900) for m in (33, 45, 52) for dc in (-0.004, 0.004)) * env(n, 0.02, 0.3, 0.5, 0.8) * 0.06
        add(y, stab, 0.0); add(y, lp(noise(2.0), 200) * env(int(2 * SR), 0.3, 0.5, 0.6, 1.0) * 0.25, 0.0)
        return st(y)
    if name == 'defeat':
        y = np.zeros(int(2.4 * SR))
        for i, m in enumerate((57, 64, 69, 76)):
            d = 1.8 - i * 0.12; n = int(d * SR); x = lp(saw(mf(m), d) + saw(mf(m) * 1.004, d), 3000) * env(n, 0.03, 0.2, 0.6, 0.8) * 0.06
            add(y, x, i * 0.1)
        add(y, hp(noise(1.6), 5000) * np.linspace(0, 1, int(1.6 * SR)) ** 2 * 0.05, 0)
        return st(y)
    if name == 'fanfare':
        y = np.zeros(int(3.6 * SR)); r0 = ROOT_M + 3 + 12
        for i, m in enumerate((r0, r0 + 4, r0 + 7, r0 + 12)):
            d = 0.25 if i < 3 else 2.4; n = int(d * SR)
            for dc in (-0.004, 0.0, 0.004):
                x = lp(saw(mf(m + 12) * (1 + dc), d), 3500) * env(n, 0.02, 0.1, 0.75, 0.6 if i == 3 else 0.08) * 0.05
                add(y, x, i * 0.18)
        for m in (r0, r0 + 4, r0 + 7):
            d = 2.6; n = int(d * SR); add(y, lp(saw(mf(m), d), 2000) * env(n, 0.05, 0.3, 0.6, 1.2) * 0.04, 0.54)
        return st(y)
    if name == 'star': return st(bell(84 + 3 * k, 1.6, 0.26) + bell(96 + 3 * k, 1.6, 0.1), (k - 1) * 0.5)
    if name == 'firework':
        r = np.random.default_rng(31 + k); y = np.zeros(int(2.0 * SR)); L = 0.3; n = int(L * SR)
        add(y, lp(noise(L), 1200) * expdec(n, 0.06) * 0.35, 0)
        for i in range(40): add(y, hp(r.standard_normal(200), 3000) * 0.08 * (1 - i / 40), 0.15 + r.random() * 1.4)
        return st(y, (r.random() - 0.5) * 1.2)
    if name == 'rise':
        L = 1.1; n = int(L * SR); x = lp(noise(L), 2500) * np.linspace(0, 1, n) ** 2 * 0.18 + sweep(120, 600, L) * np.linspace(0, 1, n) * 0.06
        y = np.zeros(int(1.6 * SR)); add(y, x, 0); add(y, sweep(140, 45, 0.4, 0.3) * expdec(int(0.4 * SR), 0.1) * 0.6, 1.0); return st(y)
    if name == 'jump':
        L = 0.3; n = int(L * SR); return st(sine(lambda t: 300 + 500 * (t / L) + 30 * np.sin(t * 60), L) * env(n, 0.005, 0.1, 0.5, 0.15) * 0.16, -0.4)
    if name == 'shield':
        y = np.zeros(int(2.0 * SR))
        for i, m in enumerate((76, 83, 88, 95)): add(y, bell(m, 1.6, 0.14), i * 0.04)
        add(y, sweep(200, 900, 0.5) * env(int(0.5 * SR), 0.05, 0.1, 0.5, 0.3) * 0.08, 0); return st(y)
    if name == 'ff':
        L = 0.9; n = int(L * SR); return st(lp(saw(1, L) * 0 + sq(1, L) * 0 + sweep(180, 1400, L, 1.5), 3000) * env(n, 0.05, 0.1, 0.8, 0.2) * 0.1)
    if name == 'packet': L = 0.09; n = int(L * SR); return st(sine(1500, L) * expdec(n, 0.03) * 0.12 + sine(2250, L) * expdec(n, 0.02) * 0.06)
    if name == 'rewind':
        L = 1.0; n = int(L * SR); x = lp(saw(1, L) * 0 + sweep(1400, 120, L, 0.6) * (0.6 + 0.4 * np.sin(np.arange(n) / SR * 2 * np.pi * 16)), 3000) * env(n, 0.02, 0.1, 0.8, 0.3) * 0.15
        return st(x + lp(noise(L), 2500) * np.sin(np.pi * np.linspace(0, 1, n)) * 0.1)
    if name == 'lock':
        y = np.zeros(int(1.4 * SR)); L = 0.08; n = int(L * SR); add(y, bp(noise(L), 800, 5000) * expdec(n, 0.01) * 0.4, 0); add(y, lp(sweep(160, 70, 0.3), 800) * expdec(int(0.3 * SR), 0.06) * 0.5, 0)
        add(y, bell(81, 1.2, 0.16), 0.08); add(y, bell(88, 1.0, 0.12), 0.14); return st(y)
    if name == 'select':
        y = np.zeros(int(1.0 * SR)); add(y, sine(1000, 0.05) * expdec(int(0.05 * SR), 0.015) * 0.15, 0); add(y, sine(1500, 0.05) * expdec(int(0.05 * SR), 0.015) * 0.15, 0.06); add(y, bell(91, 0.8, 0.12), 0.1); return st(y)
    return None

GAIN = {'whoosh': 0.55, 'stage': 0.7, 'pass': 0.8, 'deny': 0.8}
fx = np.zeros((N, 2)); starI = 0; kc = {}
for c in CU['cues']:
    k = kc.get(c['name'], 0); kc[c['name']] = k + 1
    if c['name'] == 'star': k = starI; starI += 1
    x = sfx(c['name'], k)
    if x is None: print('unknown sfx', c['name']); continue
    add(fx, x, c['t'], (c.get('gain') or 1.0) * GAIN.get(c['name'], 1.0))
fx = fx + verb(fx) * 0.25

# ─────────────── 旁白 ───────────────
def load(path):
    with wave.open(path) as w:
        assert w.getframerate() == SR, path
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768
vo = np.zeros(N)
for sc in TL['scenes']:
    x = load(f"{base}/audio/vo-{sc['id']}.wav"); add(vo, x, sc['start'] + sc['lead'])
vo = hp(vo, 70)
vo = vo / max(np.abs(vo).max(), 1e-6) * 0.8
# 旁白压低配乐（侧链）
a = np.abs(vo); sm = lp(a, 3.0, 1); sm = sm / max(sm.max(), 1e-6)
duck = 1 - 0.55 * np.clip(sm * 3.0, 0, 1)
voS = st(vo) * 1.0 + verb(st(vo)) * 0.06
mix = voS + music * duck[:, None] * 0.55 + fx * 0.9
# 柔性限幅
mix = np.tanh(mix * 1.1) / 1.1
mix = mix / max(np.abs(mix).max(), 1e-6) * 0.95
with wave.open(f'{base}/audio/mix_raw.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{base}/audio/mix_raw.wav', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '2', f'{base}/audio/mix.wav'], check=True)
print('mix.wav ok', f'{TOTAL:.1f}s', f'cues {len(CU["cues"])}')
