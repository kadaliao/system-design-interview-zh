// 教学版 HUD（架构课用）：课号与本课内容、小节进度、小节标题、普通字幕、要点 / 注意 / 问题提示、本课小结。
// 场景写 meta.mode: 'lesson' 时由 player.js 换上；没写的章节照旧用 hud.js 的闯关外观。只做横屏。
import { W, H, PORTRAIT, clamp, lerp, P, eOut, eIn, pulse } from './util.js';
import { x, txt, measure, fit, panel, cham, check, subChunks, avoid, COL, DISP, SANS, LANG } from './hud.js';
if (PORTRAIT) throw new Error('教学模式还没有竖屏排版');

const zh = () => LANG === 'zh';
const lessonNo = (n) => (zh() ? `第 ${n} 课` : `LESSON ${n}`);
const WORD = { zh: { outline: '本课内容', point: '要点', warn: '注意', problem: '问题', solved: '解决', summary: '本课小结' },
  en: { outline: 'IN THIS LESSON', point: 'KEY POINT', warn: 'NOTE', problem: 'PROBLEM', solved: 'SOLVED', summary: 'SUMMARY' } };
const w = (k) => (WORD[LANG] || WORD.en)[k];

/** 左上：课号 + 课名，下面列本课内容，讲完一项打一个勾 */
export function topLeft(meta, st, a) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a;
  const lv = lessonNo(meta.no), lw = measure(lv, 25, 800, SANS, 1), tw = lw + measure(meta.title, 30, 700) + 84;
  panel(52, 40, tw, 58, { c: 12, accent: COL.cyan, glow: 6 });
  x.fillStyle = COL.cyan; cham(52, 40, lw + 40, 58, 12); x.fill();
  txt(lv, 72, 78, { size: 25, weight: 800, color: '#08091f', ls: 1 });
  txt(meta.title, 52 + lw + 60, 80, { size: 30, weight: 700 });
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
  const gap = Math.min(18, 150 / n), R = 1864; // 整块留在 x>1620：名牌的避让线
  for (let i = 0; i < n; i++) {
    const on = i === i0, past = i < i0; x.fillStyle = on ? COL.cyan : past ? 'rgba(62,232,255,0.55)' : 'rgba(255,255,255,0.22)';
    x.beginPath(); x.arc(R - (n - 1 - i) * gap, 69, on ? 6 : 4, 0, 7); x.fill();
  }
  if (i0 >= 0 && i0 < n) txt(`${i0 + 1} / ${n}`, R - (n - 1) * gap - 24, 78, { size: 24, weight: 700, align: 'right', color: COL.mute });
  x.restore();
}
/** 居中的横条：小节标题、问题、解决都用它 */
function strip(head, title, y, a, wipe, color) {
  const bw = Math.max(measure(title, 40, 800) + 160, 400), cx = W / 2, rgba = (al) => color + Math.round(al * 255).toString(16).padStart(2, '0');
  x.save(); x.globalAlpha = a;
  x.beginPath(); x.rect(cx - (bw / 2) * wipe, y - 10, bw * wipe, 120); x.clip();
  const g = x.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0); g.addColorStop(0, 'rgba(12,12,40,0)'); g.addColorStop(0.18, 'rgba(12,12,40,0.82)'); g.addColorStop(0.82, 'rgba(12,12,40,0.82)'); g.addColorStop(1, 'rgba(12,12,40,0)');
  x.fillStyle = g; x.fillRect(cx - bw / 2, y, bw, 96);
  const g2 = x.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0); g2.addColorStop(0, rgba(0)); g2.addColorStop(0.5, rgba(0.9)); g2.addColorStop(1, rgba(0));
  x.fillStyle = g2; x.fillRect(cx - bw / 2, y, bw, 2); x.fillRect(cx - bw / 2, y + 94, bw, 2);
  txt(head, cx, y + 32, { size: 20, weight: 700, color, align: 'center', ls: 4 });
  txt(title, cx, y + 78, { size: 40, weight: 800, align: 'center' });
  x.restore();
}
export function stageBanner(num, title, lt) {
  const a = pulse(lt, 0.15, 2.6, 0.35); if (a <= 0.003) return;
  strip(zh() ? `第 ${num} 节` : `PART ${num}`, title, 120, a, eOut(P(lt, 0.15, 0.7)), COL.cyan);
}
/** 问题 / 解决：type = 'problem' | 'solved' */
export function callout(type, text, t, t0, { dur = 3 } = {}) {
  const k = t - t0; if (k < 0 || k > dur) return;
  strip(w(type), text, 120, pulse(k, 0, dur, 0.35), eOut(P(k, 0, 0.5)), type === 'solved' ? COL.lime : '#ff8a7a');
}
/** 问题 / 解决横条占的矩形，名牌与之重叠时淡出（同 hud.bannerRect） */
export function calloutRect(text, t, t0, { dur = 3 } = {}) {
  const a = pulse(t - t0, 0, dur, 0.35), bw = Math.max(measure(text, 40, 800) + 160, 400);
  return t >= t0 && a > 0.003 ? { x0: W / 2 - bw / 2, x1: W / 2 + bw / 2, y0: 110, y1: 226, a } : null;
}
/** 右侧滑入的提示：kind = 'point' 要点 | 'warn' 注意 */
export function toast(text, t, t0, { kind = 'point', dur = 3.2 } = {}) {
  const k = t - t0; if (k < 0 || k > dur) return;
  const a = pulse(k, 0, dur, 0.35), col = kind === 'warn' ? COL.amber : COL.cyan;
  const bw = Math.max(measure(text, 30, 700) + 64, 260), bx = W - 52 - bw * eOut(P(k, 0, 0.45)) - (1 - a) * 40, by = 200;
  x.save(); x.globalAlpha = a;
  panel(bx, by, bw, 96, { c: 14, accent: col, glow: 10 }); x.fillStyle = col; x.fillRect(bx, by + 16, 5, 64);
  txt(w(kind), bx + 30, by + 36, { size: 20, weight: 700, color: col, ls: 2 });
  txt(text, bx + 30, by + 76, { size: 30, weight: 700 });
  x.restore();
}
/** 普通字幕：底部居中，一次一句 */
export function dialog(sc, lt) {
  const v0 = sc.lead, v1 = sc.lead + sc.voiceDur, a = Math.min(eOut(P(lt, v0 - 0.25, v0)), 1 - eIn(P(lt, v1 + 0.25, v1 + 0.6)));
  if (a <= 0.003) return;
  const ch = subChunks(sc.text), wts = ch.map((c) => c.length + 2), tot = wts.reduce((p, q) => p + q, 0);
  let t0 = v0, s = ch[ch.length - 1];
  for (let i = 0; i < ch.length; i++) { t0 += (wts[i] / tot) * sc.voiceDur; if (lt < t0) { s = ch[i]; break; } }
  const size = fit(s, zh() ? 44 : 40, 1560, 600), sw = measure(s, size, 600);
  x.save(); x.globalAlpha = a; x.fillStyle = 'rgba(8,8,26,0.74)';
  x.beginPath(); x.roundRect(W / 2 - sw / 2 - 34, 944, sw + 68, 82, 14); x.fill();
  txt(s, W / 2, 985 + size * 0.36, { size, weight: 600, align: 'center' });
  x.restore();
}
export function titleCard(lt, d, meta) {
  const a = Math.min(eOut(P(lt, 0.4, 1.2)), 1 - eIn(P(lt, d - 0.8, d - 0.1)));
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a;
  const g = x.createLinearGradient(0, 0, 1100, 0); g.addColorStop(0, 'rgba(6,6,24,0.8)'); g.addColorStop(1, 'rgba(6,6,24,0)');
  x.fillStyle = g; x.fillRect(0, 250, 1100, 460);
  txt(lessonNo(meta.no), 120 - (1 - eOut(P(lt, 0.5, 1.3))) * 40, 360, { size: 38, weight: 800, color: COL.cyan, ls: 4 });
  txt(meta.title, 116 - (1 - eOut(P(lt, 0.7, 1.5))) * 50, 480, { size: fit(meta.title, 120, 1500, 800), weight: 800, glow: 20, glowC: 'rgba(139,141,252,0.5)' });
  txt(zh() ? meta.en.toUpperCase() : meta.series, 122, 536, { size: 28, weight: 700, f: DISP, color: COL.mute, ls: 8, a: eOut(P(lt, 1.1, 1.8)) });
  if (meta.quest) txt(meta.quest, 120, 628, { size: 40, weight: 700, color: COL.amber, a: eOut(P(lt, 1.6, 2.3)) });
  x.restore();
}
/** 本课小结：三条要点，念到哪条出哪条（时刻仍由 meta.stars[i].at 给出） */
export function levelClear(lt, d, meta) {
  const a = Math.min(eOut(P(lt, 0.3, 0.9)), 1 - eIn(P(lt, d - 1.0, d - 0.2)));
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a; x.fillStyle = 'rgba(6,6,24,0.6)'; x.fillRect(0, 0, W, H);
  txt(w('summary'), W / 2, 236, { size: 76, weight: 800, align: 'center', ls: zh() ? 8 : 4 });
  txt(`${lessonNo(meta.no)} · ${meta.title}`, W / 2, 296, { size: 30, weight: 600, align: 'center', color: COL.mute });
  (meta.stars || []).forEach((s, i) => {
    const t0 = s.at ?? (1.4 + i * 0.9), k = eOut(P(lt, t0, t0 + 0.6)); if (k <= 0.003) return;
    const cw = 500, cx = W / 2 + (i - 1) * 540, y = 400 + (1 - k) * 24;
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
