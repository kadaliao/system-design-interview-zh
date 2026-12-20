"""两个系列共用的混音：旁白 + 安静的氛围底乐 + 少量柔和提示音（代码合成，确定性）。
usage: .venv/bin/python tools/audio_lesson.py <章> [zh|en] [--style pad|piano] [--fx none|light|rich] [--out 文件.wav]
读 build/timeline.json、build/cues.json、build/audio/vo-*.wav → build/audio/mix.wav（48k 立体声，-16 LUFS）
底乐比旁白低约 18 dB；和弦只在换节时和节内缓慢更替。
提示音只在换节、要点、出问题、小结时响（rich 再加少量动作声），木质软音色，音高取自当时的和弦，互相至少隔几秒。
"""
import json, os, re, subprocess, sys, wave
import numpy as np
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly

a = sys.argv[1:]
def opt(k, d):
    if k in a: i = a.index(k); v = a[i + 1]; del a[i:i + 2]; return v
    return d
style, outp, fxm = opt('--style', 'pad'), opt('--out', None), opt('--fx', 'rich')
ch = a[0]; lang = a[1] if len(a) > 1 and a[1][0] != '-' else 'zh'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
base = f'{ROOT}/{ch}/build' + ('' if lang == 'zh' else f'/{lang}')
TL = json.load(open(f'{base}/timeline.json')); CU = json.load(open(f'{base}/cues.json')); key = int(CU.get('key', 1) or 1)
SR = 48000; MR = 24000  # 底乐没有高频，用一半采样率合成再升回来
TOTAL = TL['total'] + 1.0; N = int(TOTAL * SR); M = int(TOTAL * MR) + 1
rng = np.random.default_rng(100 + key)
def filt(x, kind, fc, sr, order=2): return sosfilt(butter(order, fc, kind, fs=sr, output='sos'), x, axis=0)
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def smooth(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)

# ── 和弦：四套走向轮换，每课换调；中间声部不放根音，避免半音相撞 ──
PROG = [[(0, 'M'), (9, 'm'), (5, 'M'), (7, 's')], [(5, 'M'), (0, 'M'), (9, 'm'), (4, 'm')],
        [(9, 'm'), (5, 'M'), (0, 'M'), (7, 's')], [(2, 'm'), (5, 'M'), (0, 'M'), (9, 'm')]][key % 4]
TONE = {'M': (4, 7, 11, 2), 'm': (3, 7, 10, 5), 's': (5, 7, 10, 2)}
KEY = (key * 5) % 12
def voicing(r, q):
    root = 36 + (KEY + r) % 12
    return root, sorted(53 + (KEY + r + t - 53) % 12 for t in TONE[q])
chords = []  # (起点, 时长, 根音, 中间声部)
sc = TL['scenes']
for i, s in enumerate(sc):
    n = max(1, round(s['dur'] / 8.5)); d = s['dur'] / n
    for k in range(n):
        last = i == len(sc) - 1 and k == n - 1
        chords.append((s['start'] + k * d, d + (1.0 if last else 0), *voicing(*((0, 'M') if last else PROG[k % 4]))))

music = np.zeros((M, 2))
def put(x, t0):
    i = max(0, int(t0 * MR)); n = min(len(x), M - i)
    if n > 0: music[i:i + n] += x[:n]
# ── 铺底：每个音三层微失谐，泛音很少，起落各三四秒 ──
for t0, d, root, mid in chords:
    A, R = 3.2, 4.2; st = max(0.0, t0 - 1.4); L = d + 1.4 + R; t = np.arange(int(L * MR)) / MR
    e = smooth(t / A) * smooth((L - t) / R)
    for m, g, parts in [(root, 0.16, 4), (root + 12, 0.20, 6)] + [(x, 0.26, 8) for x in mid] + [(mid[1] + 12, 0.07, 4), (mid[3] + 12, 0.07, 4)]:
        for j, cents in enumerate((-5, 0, 5)):
            f = hz(m + cents / 100); ph = rng.random(parts) * 2 * np.pi; rate, p2 = 0.05 + 0.08 * rng.random(), rng.random() * 2 * np.pi
            x = sum(np.sin(2 * np.pi * f * k * t + ph[k - 1]) / k ** 1.5 for k in range(1, parts + 1))
            x = x * e * g * (1.25, 0.4)[j != 1] * (0.8 + 0.2 * np.sin(2 * np.pi * rate * t + p2)); pan = (0 if m < 50 else (j - 1) * 0.55)
            q = (pan + 1) * np.pi / 4; put(np.stack([x * np.cos(q), x * np.sin(q)], 1), st)
music = filt(music, 'low', 1900, MR, 1)
# ── 毛毡钢琴（只有 piano 版）：中低音区，每个和弦两三个音，起音很软 ──
if style == 'piano':
    keep = music; music = np.zeros((M, 2))
    for t0, d, root, mid in chords:
        seq = [(0.0, root + 12)] + [(d * f + rng.normal(0, 0.05), mid[int(rng.integers(0, 4))]) for f in ((0.30, 0.62) if rng.random() < 0.6 else (0.44,))]
        for dt, m in seq:
            f = hz(m); t = np.arange(int(6 * MR)) / MR
            x = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + 0.0004 * k * k) * t) / k ** 1.9 * np.exp(-t * (0.55 + 0.55 * k)) for k in range(1, 7))
            x = x * smooth(t / 0.018) * smooth((6 - t) / 1.0) * rng.uniform(0.75, 1.0); q = (np.clip((m - 55) / 30, -0.4, 0.4) + 1) * np.pi / 4
            put(np.stack([x * np.cos(q), x * np.sin(q)], 1), max(0, t0 + dt))
    music = keep + filt(music, 'low', 2200, MR) * 1.3
# ── 提示音：音高取自当时的和弦，和底乐是一体的 ──
pad, music = music, np.zeros((M, 2))
def chord_at(t): return [c for c in chords if c[0] <= t + 0.05][-1] if t > chords[0][0] else chords[0]
def note(t0, m, g, pan=0.0, tau=0.55, lo=False):  # 软槌敲木头：起音 12 毫秒，泛音少、衰减快
    f = hz(m); t = np.arange(int(2.6 * MR)) / MR
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / tau) + (0.10 if lo else 0.16) * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / tau * 2.2) + (0 if lo else 0.05) * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t / 0.05)
    x *= smooth(t / (0.03 if lo else 0.012)) * smooth((2.6 - t) / 0.5) * g; q = (pan + 1) * np.pi / 4; put(np.stack([x * np.cos(q), x * np.sin(q)], 1), t0)
def swell(t0):  # 换节：一口很轻的气声推进去，落在新和弦上
    L = 2.4; t = np.arange(int(L * MR)) / MR; e = smooth(t / 1.3) * smooth((L - t) / 1.1)
    w = filt(filt(rng.standard_normal((len(t), 2)), 'low', 520, MR, 4), 'high', 160, MR); put(w * e[:, None] * 0.05, t0 - 1.3)
    for k, m in enumerate(chord_at(t0 + 0.1)[3][:3]): note(t0 + 0.02 + 0.07 * k, m, 0.032, (k - 1) * 0.4, 0.9)
def up(m): return m + 12 if m < 60 else m
ev = [(0, s['start'], 'scene') for s in sc[1:]] if fxm != 'none' else []
for c in CU['cues']:
    k = {'warn': (1, 'warn'), 'star': (1, 'star'), 'chime': (2, 'point'),
         'boss': (1, 'warn'), 'defeat': (1, 'point'), 'objective': (2, 'point'), 'achieve': (2, 'point')}.get(c['name']) or (fxm == 'rich' and {'impact': (3, 'low'), 'deny': (3, 'low'), 'pass': (4, 'tap'), 'lock': (4, 'tap'), 'shield': (4, 'tap'), 'rise': (4, 'tap'), 'select': (5, 'tap'), 'pop': (5, 'tap')}.get(c['name']))
    if k and fxm != 'none': ev.append((k[0], c['t'], k[1]))
GAP = {'light': 4.0, 'rich': 2.8}.get(fxm, 0); on = []
for pr, t, k in sorted(ev):  # 先排重要的，离得太近的次要声音直接不要
    if all(abs(t - u) >= (1.2 if k == 'star' and v == 'star' else GAP) for u, v in on): on.append((t, k))
on.sort(); stars = 0
for j, (t, k) in enumerate(on):
    _, _, root, mid = chord_at(t); pan = 0.25 * (-1) ** j
    if k == 'scene': swell(t)
    elif k == 'point': note(t, up(mid[1]), 0.075, pan); note(t + 0.16, up(mid[3]), 0.06, pan)
    elif k == 'warn': note(t, root + 24, 0.10, 0, 0.8, True); note(t + 0.28, root + 19, 0.09, 0, 0.9, True)
    elif k == 'star': note(t, up(mid[min(stars, 3)]), 0.08, (stars - 1) * 0.3, 0.8); stars += 1
    elif k == 'low': note(t, root + 12 if root > 40 else root + 24, 0.07, 0, 0.45, True)
    else: note(t, up(mid[int(rng.integers(0, 4))]), 0.036, pan, 0.3)
cueM, music = filt(music, 'low', 2600, MR), pad
# ── 长混响（高频先衰减）──
r = np.random.default_rng(3); n = int(4.5 * MR); t = np.arange(n) / MR; w = r.standard_normal((n, 2))
ir = filt(w, 'low', 900, MR) * np.exp(-t / 1.1)[:, None] + 0.35 * filt(w, 'low', 3000, MR) * np.exp(-t / 0.5)[:, None]
ir[:int(0.03 * MR)] *= np.linspace(0, 1, int(0.03 * MR))[:, None]; ir /= np.sqrt((ir ** 2).sum(0))
def finish(x, dry, amt):
    wet = np.stack([fftconvolve(x[:, c], ir[:, c])[:M] for c in (0, 1)], 1)
    return resample_poly(filt(x * dry + wet * amt, 'high', 90, MR), 2, 1, axis=0)[:N]
music, cueM = finish(music, 0.7, 0.5), finish(cueM, 0.62, 0.30)  # 提示音比旁白低约 10 dB
T = np.arange(len(music)) / SR; music *= (smooth(T / 2.5) * smooth((TOTAL - 0.2 - T) / 4.0))[:, None]

# ── 旁白 ──
vo = np.zeros(N)
for s in sc:
    with wave.open(f"{base}/audio/vo-{s['id']}.wav") as f:
        assert f.getframerate() == SR and f.getnchannels() == 1; x = np.frombuffer(f.readframes(f.getnframes()), np.int16) / 32768
    i = int((s['start'] + s['lead']) * SR); n = min(len(x), N - i); vo[i:i + n] += x[:n]
vo = filt(vo, 'high', 70, SR); v2 = np.stack([vo, vo], 1)

def wav(p, x):
    with wave.open(p, 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
tmp = f'{base}/audio/mix_raw.{os.getpid()}.wav'
def lufs(x):
    g = 0.5 / max(np.abs(x).max(), 1e-9); wav(tmp, x * g)
    e = subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-i', tmp, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', e)[-1]) - 20 * np.log10(g)
v2 *= 10 ** ((-16 - lufs(v2)) / 20); music = music[:N]; music *= 10 ** ((-34 - lufs(music)) / 20)
# 说话时再轻轻让开 3 dB；变化很慢，听不出起伏
lvl = sosfiltfilt(butter(1, 0.5, 'low', fs=SR, output='sos'), np.abs(vo)); duck = 1 - 0.3 * np.clip(lvl / np.percentile(lvl, 70), 0, 1)
bed = music * duck[:, None] + cueM[:N]; mix = v2 + bed
if '--stem' in sys.argv: wav(outp.replace('.wav', '-music.wav'), bed)
# 前视限幅：先取 ±4 毫秒内的最小增益再平滑，峰值不超过 0.8，不产生爆音
w = int(0.004 * SR); pk = np.abs(resample_poly(mix.mean(1).astype(np.float32), 4, 1))[:4 * N].reshape(-1, 4).max(1)  # 4 倍过采样，连采样点之间的峰值一起管住
g = np.minimum(1, 0.8 / np.maximum(np.maximum(pk, np.abs(mix).max(1)), 1e-9))
mix *= uniform_filter1d(minimum_filter1d(g, 2 * w + 1), 2 * w + 1)[:, None]
os.remove(tmp); wav(outp or f'{base}/audio/mix.wav', mix)
print('mix ok', ch, lang, style, f'{TOTAL:.1f}s', f'提示音 {len(on)} 个，平均 {TOTAL / max(1, len(on)):.0f} 秒一个')
