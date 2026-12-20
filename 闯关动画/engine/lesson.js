// 教学版 HUD（架构课用）：课号与本课内容、小节进度、小节标题、普通字幕、要点 / 注意 / 问题提示、本课小结。
// 场景写 meta.mode: 'lesson' 时由 player.js 换上；没写的章节照旧用 hud.js 的闯关外观。横竖屏都支持（竖屏位置取 hud.PL）。
import { OW, OH, PORTRAIT, clamp, lerp, P, eOut, eIn, pulse } from './util.js';
import { x, txt, measure, fit, panel, cham, check, subChunks, wrap2, avoid, PL, COL, DISP, SANS, LANG } from './hud.js';
const W = OW, H = OH, STRIP_Y = PORTRAIT ? PL.bannerY : 120, TOAST_Y = PORTRAIT ? PL.toastY : 200;

const zh = () => LANG === 'zh';
const lessonNo = (n) => (zh() ? `第 ${n} 课` : `LESSON ${n}`);
const WORD = { zh: { outline: '本课内容', point: '要点', warn: '注意', problem: '问题', solved: '解决', summary: '本课小结' },
  en: { outline: 'IN THIS LESSON', point: 'KEY POINT', warn: 'NOTE', problem: 'PROBLEM', solved: 'SOLVED', summary: 'SUMMARY' } };
const w = (k) => (WORD[LANG] || WORD.en)[k];

/** 左上：课号 + 课名，下面列本课内容，讲完一项打一个勾 */
export function topLeft(meta, st, a) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a;
  const lv = lessonNo(meta.no), lw = measure(lv, 25, 800, SANS, 1), ts = PORTRAIT ? fit(meta.title, 30, W - 52 - lw - 84 - 270, 700) : 30, tw = lw + measure(meta.title, ts, 700) + 84;
  panel(52, 40, tw, 58, { c: 12, accent: COL.cyan, glow: 6 });
  x.fillStyle = COL.cyan; cham(52, 40, lw + 40, 58, 12); x.fill();
  txt(lv, 72, 78, { size: 25, weight: 800, color: '#08091f', ls: 1 });
  txt(meta.title, 52 + lw + 60, 80, { size: ts, weight: 700 });
  const objs = meta.objectives || [];
  avoid.tl = [Math.max(52 + tw, ...objs.map((o) => 110 + measure(o, 26, 600))) + 16, objs.length ? 176 + (objs.length - 1) * 44 + 22 : 110];
  if (objs.length) {
    txt(w('outline'), 56, 138, { size: 20, weight: 700, color: COL.mute, ls: 2 });
    objs.forEach((o, i) => {
      const y = 176 + i * 44, td = st.objDone[i], done = st.t >= td, k = done ? eOut(clamp((st.t - td) / 0.6)) : 0;
      if (done) check(68, y - 9, 24, COL.lime, k);
      else { x.save(); x.fillStyle = 'rgba(255,255,255,0.5)'; x.beginPath(); x.arc(68, y - 9, 4, 0, 7); x.fill(); x.restore(); }
      txt(o, 92, y, { size: 26, weight: 600, a: lerp(0.94, 0.66, k) });
    });
  }
  x.restore();
}
/** 右上：第几节 / 共几节（不算片头和小结） */
export function topRight(st, a) {
  if (a <= 0.003) return;
  const n = st.n - 2, i0 = st.si - 1; if (n < 1) return;
  x.save(); x.globalAlpha = a;
  const gap = Math.min(18, 150 / n), R = W - 56; // 横屏时整块留在 x>1620：名牌的避让线
  for (let i = 0; i < n; i++) {
    const on = i === i0, past = i < i0; x.fillStyle = on ? COL.cyan : past ? 'rgba(62,232,255,0.55)' : 'rgba(255,255,255,0.22)';
    x.beginPath(); x.arc(R - (n - 1 - i) * gap, 69, on ? 6 : 4, 0, 7); x.fill();
  }
  if (i0 >= 0 && i0 < n) txt(`${i0 + 1} / ${n}`, R - (n - 1) * gap - 24, 78, { size: 24, weight: 700, align: 'right', color: COL.mute });
  x.restore();
}
const stripSize = (s) => (PORTRAIT ? fit(s, 40, W - 160, 800) : 40), stripW = (s) => Math.max(measure(s, stripSize(s), 800) + 160, 400);
/** 居中的横条：小节标题、问题、解决都用它 */
function strip(head, title, y, a, wipe, color) {
  const sz = stripSize(title), bw = stripW(title), cx = W / 2, rgba = (al) => color + Math.round(al * 255).toString(16).padStart(2, '0');
  x.save(); x.globalAlpha = a;
  x.beginPath(); x.rect(cx - (bw / 2) * wipe, y - 10, bw * wipe, 120); x.clip();
  const g = x.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0); g.addColorStop(0, 'rgba(12,12,40,0)'); g.addColorStop(0.18, 'rgba(12,12,40,0.82)'); g.addColorStop(0.82, 'rgba(12,12,40,0.82)'); g.addColorStop(1, 'rgba(12,12,40,0)');
  x.fillStyle = g; x.fillRect(cx - bw / 2, y, bw, 96);
  const g2 = x.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0); g2.addColorStop(0, rgba(0)); g2.addColorStop(0.5, rgba(0.9)); g2.addColorStop(1, rgba(0));
  x.fillStyle = g2; x.fillRect(cx - bw / 2, y, bw, 2); x.fillRect(cx - bw / 2, y + 94, bw, 2);
  txt(head, cx, y + 32, { size: 20, weight: 700, color, align: 'center', ls: 4 });
  txt(title, cx, y + 78, { size: sz, weight: 800, align: 'center' });
  x.restore();
}
export function stageBanner(num, title, lt) {
  const a = pulse(lt, 0.15, 2.6, 0.35); if (a <= 0.003) return;
  strip(zh() ? `第 ${num} 节` : `PART ${num}`, title, STRIP_Y, a, eOut(P(lt, 0.15, 0.7)), COL.cyan);
}
/** 问题 / 解决：type = 'problem' | 'solved' */
export function callout(type, text, t, t0, { dur = 3 } = {}) {
  const k = t - t0; if (k < 0 || k > dur) return;
  strip(w(type), text, STRIP_Y, pulse(k, 0, dur, 0.35), eOut(P(k, 0, 0.5)), type === 'solved' ? COL.lime : '#ff8a7a');
}
/** 问题 / 解决横条占的矩形，名牌与之重叠时淡出（同 hud.bannerRect） */
export function calloutRect(text, t, t0, { dur = 3 } = {}) {
  const a = pulse(t - t0, 0, dur, 0.35), bw = stripW(text);
  return t >= t0 && a > 0.003 ? { x0: W / 2 - bw / 2, x1: W / 2 + bw / 2, y0: STRIP_Y - 10, y1: STRIP_Y + 106, a } : null;
}
/** 提示框占的矩形（名牌避让用） */
export function toastRect(text, t, t0, { dur = 3.2 } = {}) {
  const k = t - t0, a = pulse(k, 0, dur, 0.35); if (k < 0 || a <= 0.003) return null;
  const bw = Math.max(measure(text, fit(text, 30, W - 168, 700), 700) + 64, 260); return { x0: W - 60 - bw, x1: W, y0: TOAST_Y - 8, y1: TOAST_Y + 104, a };
}
/** 右侧滑入的提示：kind = 'point' 要点 | 'warn' 注意 */
export function toast(text, t, t0, { kind = 'point', dur = 3.2 } = {}) {
  const k = t - t0; if (k < 0 || k > dur) return;
  const a = pulse(k, 0, dur, 0.35), col = kind === 'warn' ? COL.amber : COL.cyan;
  const sz = fit(text, 30, W - 168, 700), bw = Math.max(measure(text, sz, 700) + 64, 260), bx = W - 52 - bw * eOut(P(k, 0, 0.45)) - (1 - a) * 40, by = TOAST_Y;
  x.save(); x.globalAlpha = a;
  panel(bx, by, bw, 96, { c: 14, accent: col, glow: 10 }); x.fillStyle = col; x.fillRect(bx, by + 16, 5, 64);
  txt(w(kind), bx + 30, by + 36, { size: 20, weight: 700, color: col, ls: 2 });
  txt(text, bx + 30, by + 76, { size: sz, weight: 700 });
  x.restore();
}
/** 普通字幕：底部居中，一次一句 */
export function dialog(sc, lt) {
  const v0 = sc.lead, v1 = sc.lead + sc.voiceDur, a = Math.min(eOut(P(lt, v0 - 0.25, v0)), 1 - eIn(P(lt, v1 + 0.25, v1 + 0.6)));
  if (a <= 0.003) return;
  const ch = subChunks(sc.text), wts = ch.map((c) => c.length + 2), tot = wts.reduce((p, q) => p + q, 0);
  let t0 = v0, s = ch[ch.length - 1];
  for (let i = 0; i < ch.length; i++) { t0 += (wts[i] / tot) * sc.voiceDur; if (lt < t0) { s = ch[i]; break; } }
  if (PORTRAIT) {
    let size = zh() ? 48 : 44, ls = wrap2(s, size, W - 140); const widest = Math.max(...ls.map((l) => measure(l, size, 600)));
    if (widest > W - 140) { size = Math.floor(size * (W - 140) / widest); ls = wrap2(s, size, W - 140); }
    const lh = size * 1.36, bw = Math.max(...ls.map((l) => measure(l, size, 600))) + 72, bh = ls.length * lh + 36, cy = PL.dlgY + PL.dlgH / 2;
    x.save(); x.globalAlpha = a; x.fillStyle = 'rgba(8,8,26,0.74)'; x.beginPath(); x.roundRect(W / 2 - bw / 2, cy - bh / 2, bw, bh, 16); x.fill();
    ls.forEach((l, i) => txt(l, W / 2, cy + (i - (ls.length - 1) / 2) * lh + size * 0.36, { size, weight: 600, align: 'center' }));
    x.restore(); return;
  }
  const size = fit(s, zh() ? 44 : 40, 1560, 600), sw = measure(s, size, 600);
  x.save(); x.globalAlpha = a; x.fillStyle = 'rgba(8,8,26,0.74)';
  x.beginPath(); x.roundRect(W / 2 - sw / 2 - 34, 944, sw + 68, 82, 14); x.fill();
  txt(s, W / 2, 985 + size * 0.36, { size, weight: 600, align: 'center' });
  x.restore();
}
export function titleCard(lt, d, meta) {
  const a = Math.min(eOut(P(lt, 0.4, 1.2)), 1 - eIn(P(lt, d - 0.8, d - 0.1)));
  if (a <= 0.003) return;
  if (PORTRAIT) return titleCardPortrait(lt, meta, a);
  x.save(); x.globalAlpha = a;
  const g = x.createLinearGradient(0, 0, 1100, 0); g.addColorStop(0, 'rgba(6,6,24,0.8)'); g.addColorStop(1, 'rgba(6,6,24,0)');
  x.fillStyle = g; x.fillRect(0, 250, 1100, 460);
  txt(lessonNo(meta.no), 120 - (1 - eOut(P(lt, 0.5, 1.3))) * 40, 360, { size: 38, weight: 800, color: COL.cyan, ls: 4 });
  txt(meta.title, 116 - (1 - eOut(P(lt, 0.7, 1.5))) * 50, 480, { size: fit(meta.title, 120, zh() ? 1500 : 1080, 800), weight: 800, glow: 20, glowC: 'rgba(139,141,252,0.5)' });
  txt(zh() ? meta.en.toUpperCase() : meta.series, 122, 536, { size: 28, weight: 700, f: DISP, color: COL.mute, ls: 8, a: eOut(P(lt, 1.1, 1.8)) });
  if (meta.quest) txt(meta.quest, 120, 628, { size: 40, weight: 700, color: COL.amber, a: eOut(P(lt, 1.6, 2.3)) });
  x.restore();
}
function titleCardPortrait(lt, meta, a) {
  const y0 = 1040, sub = zh() ? meta.en.toUpperCase() : meta.series, ts = fit(meta.title, 120, W - 140, 800);
  x.save(); x.globalAlpha = a;
  const g = x.createLinearGradient(0, y0 - 120, 0, y0 + 480); g.addColorStop(0, 'rgba(6,6,24,0)'); g.addColorStop(0.25, 'rgba(6,6,24,0.74)'); g.addColorStop(0.8, 'rgba(6,6,24,0.74)'); g.addColorStop(1, 'rgba(6,6,24,0)');
  x.fillStyle = g; x.fillRect(0, y0 - 120, W, 600);
  txt(lessonNo(meta.no), 74 - (1 - eOut(P(lt, 0.5, 1.3))) * 40, y0 + 40, { size: 38, weight: 800, color: COL.cyan, ls: 4 });
  txt(meta.title, 70 - (1 - eOut(P(lt, 0.7, 1.5))) * 50, y0 + 60 + ts, { size: ts, weight: 800, glow: 20, glowC: 'rgba(139,141,252,0.5)' });
  txt(sub, 76, y0 + 120 + ts, { size: fit(sub, 28, W - 150, 700, DISP, 8), weight: 700, f: DISP, color: COL.mute, ls: 8, a: eOut(P(lt, 1.1, 1.8)) });
  if (meta.quest) txt(meta.quest, 74, y0 + 204 + ts, { size: fit(meta.quest, 42, W - 148, 700), weight: 700, color: COL.amber, a: eOut(P(lt, 1.6, 2.3)) });
  x.restore();
}
/** 本课小结：三条要点，念到哪条出哪条（时刻仍由 meta.stars[i].at 给出） */
export function levelClear(lt, d, meta) {
  const a = Math.min(eOut(P(lt, 0.3, 0.9)), 1 - eIn(P(lt, d - 1.0, d - 0.2)));
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a; x.fillStyle = 'rgba(6,6,24,0.6)'; x.fillRect(0, 0, W, H);
  const top = PORTRAIT ? 250 : 0, name = `${lessonNo(meta.no)} · ${meta.title}`;
  txt(w('summary'), W / 2, top + 236, { size: 76, weight: 800, align: 'center', ls: zh() ? 8 : 4 });
  txt(name, W / 2, top + 296, { size: fit(name, 30, W - 100, 600), weight: 600, align: 'center', color: COL.mute });
  (meta.stars || []).forEach((s, i) => {
    const t0 = s.at ?? (1.4 + i * 0.9), k = eOut(P(lt, t0, t0 + 0.6)); if (k <= 0.003) return;
    const cw = PORTRAIT ? 860 : 500, cx = PORTRAIT ? W / 2 : W / 2 + (i - 1) * 540, y = (PORTRAIT ? 640 + i * 296 : 400) + (1 - k) * 24;
    panel(cx - cw / 2, y, cw, 260, { c: 18, accent: COL.cyan, a: k, glow: 10 });
    txt(String(i + 1), cx, y + 78, { size: 52, weight: 800, f: DISP, align: 'center', color: COL.cyan, a: k });
    txt(s.word, cx, y + 154, { size: fit(s.word, 46, cw - 50, 800), weight: 800, align: 'center', a: k });
    txt(s.sub, cx, y + 212, { size: fit(s.sub, 28, cw - 50, 600), weight: 600, align: 'center', color: '#c9c6ea', a: k });
  });
  x.restore();
}
// 配乐和音效：整课用平缓的底乐，去掉警报、号角、烟花，8 位机音色换成普通提示音
const MOOD = { title: 'title', victory: 'title' };
const CUE = { point: ['chime', 0.6], achieve: ['chime', 0.6], objective: ['chime', 0.6], problem: ['warn', 0.7], boss: ['warn', 0.7], solved: ['chime', 0.8], defeat: ['chime', 0.8], warn: ['warn', 0.6], star: ['star', 0.6], coin: ['clink', 1], impact: ['impact', 0.4], fanfare: null, firework: null };
export function softenCues(c) {
  return { ...c, moods: c.moods.map((m) => ({ ...m, mood: MOOD[m.mood] || 'calm' })),
    cues: c.cues.flatMap((q) => { const r = CUE[q.name]; return r === undefined ? [q] : r ? [{ ...q, name: r[0], gain: (q.gain ?? 1) * r[1] }] : []; }) };
}
