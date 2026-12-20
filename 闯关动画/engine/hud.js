// 闯关动画 · HUD（2D 覆盖层）：关卡标签、任务清单、经验值、阶段横幅、对话框字幕、成就、BOSS 警报、通关结算。
import { W, H, OW, OH, PORTRAIT, clamp, lerp, P, eOut, eIn, eBack, eIO, pulse, rnd, countUp } from './util.js';

export const hc = document.getElementById('hud');
export let x = hc.getContext('2d');
/** 临时换一块画布绘制（竖屏版把场景信息卡先画到设计坐标画布上再搬运），返回原来的上下文 */
export function useCtx(c) { const p = x; x = c; return p; }
/** 竖屏排版：顶部常驻区下沿、场景横幅 / 首领横幅 / 成就提示的位置、信息区、对话框（单位：输出像素） */
export const PL = { top: 40, chromeBottom: 330, bannerY: 342, bossY: 410, toastY: 470, zone: { x0: 40, y0: 1000, x1: 1040, y1: 1545 }, dlgY: 1572, dlgH: 186 };
const TOP = PORTRAIT ? PL.top : 0;
/** 字号自适应：超出 maxW 时按比例缩小 */
export function fit(s, size, maxW, weight = 700, f = SANS, ls = 0) { const w = measure(s, size, weight, f, ls); return w > maxW ? Math.floor(size * maxW / w) : size; }
export let LANG = 'zh';
export let SANS = '"PingFang SC","Hiragino Sans GB","Helvetica Neue",sans-serif';
export const DISP = '"Avenir Next Condensed","Avenir Next","PingFang SC",sans-serif';
export const MONO = '"SF Mono","Menlo",monospace';
export const COL = { cyan: '#3ee8ff', indigo: '#8b8dfc', pink: '#ff6ec7', amber: '#ffc04d', lime: '#9dff6a', red: '#ff4d5e', ink: '#f4f1ff', mute: '#a9a6d6', dim: '#6c6a9e', panel: 'rgba(12,12,38,0.72)' };
export const T = {
  zh: { lv: '关卡', nav: '领航员', mission: '任务', stage: '阶段', clear: '关卡完成', achieve: '成就解锁', boss: '首领出现', warn: '警告', xp: 'XP', done: '完成', start: '任务开始', next: '下一关', defeated: '首领击败' },
  en: { lv: 'LEVEL', nav: 'NAVIGATOR', mission: 'MISSION', stage: 'STAGE', clear: 'LEVEL CLEAR', achieve: 'ACHIEVEMENT', boss: 'BOSS INCOMING', warn: 'WARNING', xp: 'XP', done: 'DONE', start: 'MISSION START', next: 'NEXT LEVEL', defeated: 'BOSS DEFEATED' },
};
export const tr = (k) => T[LANG][k] || T.en[k];
export function setLang(l) { LANG = l; if (l !== 'zh') SANS = '-apple-system,"SF Pro Display","Helvetica Neue",Arial,sans-serif'; }

// ───────── 基础绘制 ─────────
export function font(size, weight = 700, f = SANS) { x.font = `${weight} ${size}px ${f}`; }
export function txt(s, px, py, { size = 30, weight = 700, color = COL.ink, align = 'left', f = SANS, a = 1, ls = 0, base = 'alphabetic', glow = 0, glowC = null } = {}) {
  if (a <= 0.003) return 0;
  x.save(); x.globalAlpha *= clamp(a); font(size, weight, f); x.fillStyle = color; x.textAlign = align; x.textBaseline = base; x.letterSpacing = `${ls}px`;
  if (glow) { x.shadowColor = glowC || color; x.shadowBlur = glow; }
  x.fillText(s, px, py); const w = x.measureText(s).width; x.restore(); return w;
}
export function measure(s, size, weight = 700, f = SANS, ls = 0) { x.save(); font(size, weight, f); x.letterSpacing = `${ls}px`; const w = x.measureText(s).width; x.restore(); return w; }
/** 切角面板路径 */
export function cham(px, py, w, h, c = 14) { x.beginPath(); x.moveTo(px + c, py); x.lineTo(px + w, py); x.lineTo(px + w, py + h - c); x.lineTo(px + w - c, py + h); x.lineTo(px, py + h); x.lineTo(px, py + c); x.closePath(); }
export function panel(px, py, w, h, { c = 14, a = 1, accent = COL.cyan, fill = COL.panel, line = 1.6, glow = 14 } = {}) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha *= clamp(a); cham(px, py, w, h, c); x.fillStyle = fill; x.fill();
  x.shadowColor = accent; x.shadowBlur = glow; x.lineWidth = line; x.strokeStyle = accent + 'cc'; x.stroke();
  // 角标
  x.shadowBlur = 0; x.fillStyle = accent; x.fillRect(px + w - 22, py - 1, 22, 3); x.fillRect(px - 1, py + h - 3, 22, 3);
  x.restore();
}
function star(cx, cy, r, fill, a = 1, stroke = null) {
  x.save(); x.globalAlpha *= a; x.beginPath();
  for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r, an = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); }
  x.closePath(); if (fill) { x.fillStyle = fill; x.shadowColor = fill; x.shadowBlur = 24; x.fill(); } if (stroke) { x.shadowBlur = 0; x.lineWidth = 3; x.strokeStyle = stroke; x.stroke(); } x.restore();
}
export { star };
export function check(cx, cy, s, color, p = 1) {
  x.save(); x.strokeStyle = color; x.lineWidth = s * 0.18; x.lineCap = 'round'; x.lineJoin = 'round'; x.shadowColor = color; x.shadowBlur = 10;
  const pts = [[-0.35, 0], [-0.08, 0.28], [0.4, -0.32]]; x.beginPath();
  const L1 = 0.39, L2 = 0.76, tot = L1 + L2, d = p * tot;
  x.moveTo(cx + pts[0][0] * s, cy + pts[0][1] * s);
  if (d <= L1) { const k = d / L1; x.lineTo(cx + lerp(pts[0][0], pts[1][0], k) * s, cy + lerp(pts[0][1], pts[1][1], k) * s); }
  else { x.lineTo(cx + pts[1][0] * s, cy + pts[1][1] * s); const k = (d - L1) / L2; x.lineTo(cx + lerp(pts[1][0], pts[2][0], k) * s, cy + lerp(pts[1][1], pts[2][1], k) * s); }
  x.stroke(); x.restore();
}

// ───────── 常驻 HUD ─────────
/** 左上：关卡标签 + 任务清单。st.objDone[i] = 完成时刻（全局秒）或 Infinity */
export function topLeft(meta, st, a) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a; x.translate(0, TOP);
  const lv = `${tr('lv')} ${String(meta.no).padStart(2, '0')}`;
  const tw = measure(meta.title, 30, 700) + measure(lv, 24, 800, DISP, 3) + 96;
  panel(52, 40, tw, 58, { c: 12, accent: COL.cyan, glow: 10 });
  x.fillStyle = COL.cyan; cham(52, 40, measure(lv, 24, 800, DISP, 3) + 40, 58, 12); x.fill();
  txt(lv, 72, 79, { size: 24, weight: 800, f: DISP, color: '#08091f', ls: 3 });
  txt(meta.title, 52 + measure(lv, 24, 800, DISP, 3) + 60, 80, { size: 30, weight: 700 });
  // 任务清单
  const objs = meta.objectives || [];
  avoid.tl = [Math.max(52 + tw, ...objs.map((o) => 110 + measure(o, 26, 600))) + 16, objs.length ? 176 + (objs.length - 1) * 44 + 22 : 110];
  if (objs.length) {
    txt(tr('mission'), 56, 140, { size: 19, weight: 800, f: DISP, color: COL.amber, ls: 4 });
    objs.forEach((o, i) => {
      const y = 176 + i * 44, td = st.objDone[i], k = clamp((st.t - td) / 0.6), done = st.t >= td;
      x.save(); x.lineWidth = 2; x.strokeStyle = done ? COL.lime : 'rgba(255,255,255,0.45)'; cham(56, y - 22, 26, 26, 6); x.stroke();
      if (done) { x.fillStyle = 'rgba(157,255,106,0.16)'; x.fill(); }
      x.restore();
      if (done) check(69, y - 9, 26, COL.lime, eOut(k));
      const fl = done ? pulse(st.t - td, 0, 1.6, 0.25) : 0;
      txt(o, 96, y, { size: 26, weight: 600, color: done ? COL.lime : COL.ink, a: done ? lerp(1, 0.78, clamp((st.t - td - 1.6) / 0.6)) : 0.92, glow: fl * 18 });
      if (done) { x.save(); x.globalAlpha = 0.55 * a; x.fillStyle = COL.lime; x.fillRect(96, y - 9, measure(o, 26, 600) * eOut(clamp((st.t - td - 0.3) / 0.5)), 2); x.restore(); }
    });
  }
  x.restore();
}
/** 右上：XP 计数 + 阶段进度 */
export function topRight(st, a) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha = a;
  const xpS = String(st.xp).padStart(4, '0'), R = OW - 1920;
  x.translate(R, TOP);
  panel(1640, 40, 228, 58, { c: 12, accent: COL.amber, glow: 10 });
  txt(tr('xp'), 1662, 80, { size: 22, weight: 800, f: DISP, color: COL.amber, ls: 3 });
  txt(xpS, 1848, 82, { size: 34, weight: 700, f: MONO, align: 'right', color: COL.ink, glow: st.xpFlash * 22, glowC: COL.amber });
  if (st.xpGain && st.xpFlash > 0) txt(`+${st.xpGain}`, 1848, 130 - st.xpFlash * 10, { size: 28, weight: 800, f: DISP, align: 'right', color: COL.amber, a: st.xpFlash, glow: 12 });
  // 阶段节点（竖屏左侧是任务清单，节点收窄）
  const n = st.n, x1 = 1868, gap = Math.min(PORTRAIT ? 26 : 34, (PORTRAIT ? 300 : 520) / n), y = 150;
  for (let i = 0; i < n; i++) {
    const px = x1 - (n - 1 - i) * gap, on = i === st.si, past = i < st.si;
    if (i < n - 1) { x.fillStyle = past ? 'rgba(62,232,255,0.6)' : 'rgba(255,255,255,0.14)'; x.fillRect(px + 5, y - 1, gap - 10, 2); }
    x.save(); x.translate(px, y); x.rotate(Math.PI / 4);
    const s = on ? 10 : 7; x.fillStyle = on ? COL.cyan : past ? 'rgba(62,232,255,0.7)' : 'rgba(255,255,255,0.2)';
    if (on) { x.shadowColor = COL.cyan; x.shadowBlur = 16; }
    x.fillRect(-s / 2, -s / 2, s, s); x.restore();
  }
  x.restore();
}

// ───────── 阶段横幅（每个场景开头） ─────────
export function stageBanner(num, title, lt) {
  const a = pulse(lt, 0.15, 2.6, 0.35); if (a <= 0.003) return;
  const s = `${tr('stage')} ${String(num).padStart(2, '0')}`;
  const tsz = PORTRAIT ? fit(title, 40, OW - 200, 800) : 40;
  const w = Math.min(Math.max(measure(title, tsz, 800) + 120, 360), OW), cx = OW / 2, y = PORTRAIT ? PL.bannerY : 120;
  x.save(); x.globalAlpha = a;
  const wipe = eOut(P(lt, 0.15, 0.7));
  x.beginPath(); x.rect(cx - (w / 2) * wipe, y - 10, w * wipe, 120); x.clip();
  const g = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); g.addColorStop(0, 'rgba(12,12,40,0)'); g.addColorStop(0.18, 'rgba(12,12,40,0.78)'); g.addColorStop(0.82, 'rgba(12,12,40,0.78)'); g.addColorStop(1, 'rgba(12,12,40,0)');
  x.fillStyle = g; x.fillRect(cx - w / 2, y, w, 96);
  const g2 = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); g2.addColorStop(0, 'rgba(62,232,255,0)'); g2.addColorStop(0.5, 'rgba(62,232,255,0.95)'); g2.addColorStop(1, 'rgba(62,232,255,0)');
  x.fillStyle = g2; x.fillRect(cx - w / 2, y, w, 2); x.fillRect(cx - w / 2, y + 94, w, 2);
  txt(s, cx, y + 32, { size: 18, weight: 800, f: DISP, color: COL.cyan, align: 'center', ls: 8 });
  txt(title, cx, y + 78, { size: tsz, weight: 800, align: 'center', glow: 16, glowC: 'rgba(62,232,255,0.6)' });
  x.restore();
}

// ───────── 对话框字幕 ─────────
export function subChunks(text) {
  if (LANG === 'zh') {
    const parts = text.split(/(?<=[，。：、；！？])/).map((s) => s.trim()).filter(Boolean), ch = [];
    for (let i = 0; i < parts.length; i++) { let p = parts[i]; while (p.replace(/[，。：、；！？]/g, '').length < 6 && i + 1 < parts.length) p += parts[++i]; ch.push(p); }
    return ch.map((c) => c.replace(/[，。：、；]$/, ''));
  }
  const clauses = text.split(/(?<=[,.;:!?])\s+/).map((s) => s.trim()).filter(Boolean), merged = [];
  for (let i = 0; i < clauses.length; i++) { let c = clauses[i]; while (c.split(/\s+/).length < 4 && i + 1 < clauses.length) c += ' ' + clauses[++i]; merged.push(c); }
  const out = [];
  for (const c of merged) { const w = c.split(/\s+/), n = Math.ceil(w.length / 10), size = Math.ceil(w.length / n); for (let k = 0; k < n; k++) out.push(w.slice(k * size, (k + 1) * size).join(' ')); }
  return out.map((c) => c.replace(/[,;:]$/, ''));
}
/** 领航员头像：一个青色的小精灵（与 3D 里的请求精灵同款） */
function avatar(cx, cy, r, lt, talking) {
  x.save();
  const g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r); g.addColorStop(0, '#c8fbff'); g.addColorStop(0.45, '#3ee8ff'); g.addColorStop(1, '#1a6f9a');
  x.shadowColor = COL.cyan; x.shadowBlur = 22; x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.shadowBlur = 0;
  const bl = (lt % 3.7) > 3.55 ? 0.15 : 1;
  for (const s of [-1, 1]) { x.fillStyle = '#fff'; x.beginPath(); x.ellipse(cx + s * r * 0.32, cy - r * 0.05, r * 0.2, r * 0.22 * bl, 0, 0, 7); x.fill(); x.fillStyle = '#0b0b1a'; x.beginPath(); x.ellipse(cx + s * r * 0.32 + r * 0.04, cy - r * 0.02, r * 0.1, r * 0.12 * bl, 0, 0, 7); x.fill(); }
  const mo = talking ? (0.25 + 0.75 * Math.abs(Math.sin(lt * 11))) : 0.15;
  x.fillStyle = '#0b2440'; x.beginPath(); x.ellipse(cx, cy + r * 0.42, r * 0.18, r * 0.1 * mo + 1.5, 0, 0, 7); x.fill();
  x.strokeStyle = COL.cyan; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + 6, cy - r - 16); x.stroke();
  x.fillStyle = COL.amber; x.shadowColor = COL.amber; x.shadowBlur = 12; x.beginPath(); x.arc(cx + 6, cy - r - 18, 5, 0, 7); x.fill();
  x.restore();
}
export function dialog(sc, lt) {
  const ch = subChunks(sc.text), wts = ch.map((c) => c.length + 2), tot = wts.reduce((a, b) => a + b, 0);
  const v0 = sc.lead, v1 = sc.lead + sc.voiceDur;
  const a = Math.min(eOut(P(lt, v0 - 0.45, v0 - 0.05)), 1 - eIn(P(lt, v1 + 0.25, v1 + 0.75)));
  if (a <= 0.003) return;
  let t0 = v0, idx = ch.length - 1, c0 = v0, c1 = v1;
  for (let i = 0; i < ch.length; i++) { const t1 = t0 + (wts[i] / tot) * sc.voiceDur; if (lt < t1) { idx = i; c0 = t0; c1 = t1; break; } t0 = t1; }
  const s = ch[idx];
  if (PORTRAIT) return dialogPortrait(s, lt, a, c0, c1, v0, v1);
  const bw = 1440, bh = 118, bx = (W - bw) / 2, by = 924;
  x.save(); x.globalAlpha = a; x.translate(0, (1 - a) * 24);
  panel(bx, by, bw, bh, { c: 18, accent: COL.cyan, fill: 'rgba(10,10,34,0.8)', glow: 18 });
  // 名牌
  const nm = tr('nav'), nw = measure(nm, 20, 800, DISP, 4) + 36;
  x.fillStyle = COL.cyan; cham(bx + 120, by - 20, nw, 34, 8); x.fill();
  txt(nm, bx + 138, by + 4, { size: 20, weight: 800, f: DISP, color: '#08091f', ls: 4 });
  const talking = lt > v0 && lt < v1;
  avatar(bx + 64, by + bh / 2 + 4, 34, lt, talking);
  // 打字机：本句时长的前 45% 逐字显出
  const rev = clamp((lt - c0) / Math.max(0.35, (c1 - c0) * 0.45));
  let size = LANG === 'zh' ? 42 : 38; let w = measure(s, size, 600);
  const maxW = bw - 220; if (w > maxW) { size = Math.floor(size * maxW / w); w = measure(s, size, 600); }
  const n = Math.ceil(s.length * rev), shown = s.slice(0, n);
  txt(shown, bx + 130, by + bh / 2 + size * 0.36 + 4, { size, weight: 600 });
  // 继续提示箭头
  if (rev >= 1) { const bob = Math.sin(lt * 6) * 4; x.fillStyle = COL.cyan; x.beginPath(); x.moveTo(bx + bw - 44, by + bh - 34 + bob); x.lineTo(bx + bw - 28, by + bh - 34 + bob); x.lineTo(bx + bw - 36, by + bh - 24 + bob); x.closePath(); x.fill(); }
  x.restore();
}

/** 竖屏对话框：宽 1000，最多两行，固定高度 */
export function wrap2(s, size, maxW) {
  if (measure(s, size, 600) <= maxW) return [s];
  const toks = LANG === 'zh' ? [...s] : s.split(/(\s+)/), tot = measure(s, size, 600);
  let best = null;
  for (let k = 1; k < toks.length; k++) {
    const a = toks.slice(0, k).join('').trimEnd(), b = toks.slice(k).join('').trimStart();
    if (!a || !b || (LANG === 'zh' && /^[，。：、；！？,.;:!?）」』]/.test(b))) continue;
    const d = Math.abs(measure(a, size, 600) - tot / 2); if (!best || d < best[0]) best = [d, a, b];
  }
  return best ? [best[1], best[2]] : [s];
}
function dialogPortrait(s, lt, a, c0, c1, v0, v1) {
  const bw = OW - 80, bh = PL.dlgH, bx = 40, by = PL.dlgY, maxW = bw - 180;
  x.save(); x.globalAlpha = a; x.translate(0, (1 - a) * 24);
  panel(bx, by, bw, bh, { c: 18, accent: COL.cyan, fill: 'rgba(10,10,34,0.82)', glow: 18 });
  const nm = tr('nav'), nw = measure(nm, 22, 800, DISP, 4) + 36;
  x.fillStyle = COL.cyan; cham(bx + 28, by - 20, nw, 36, 8); x.fill();
  txt(nm, bx + 46, by + 6, { size: 22, weight: 800, f: DISP, color: '#08091f', ls: 4 });
  avatar(bx + 70, by + bh / 2 + 8, 38, lt, lt > v0 && lt < v1);
  let size = LANG === 'zh' ? 46 : 42, lines = wrap2(s, size, maxW);
  const widest = Math.max(...lines.map((l) => measure(l, size, 600))); if (widest > maxW) { size = Math.floor(size * maxW / widest); lines = wrap2(s, size, maxW); }
  const rev = clamp((lt - c0) / Math.max(0.35, (c1 - c0) * 0.45)), tot = lines.reduce((m, l) => m + l.length, 0);
  let left = Math.ceil(tot * rev); const lh = size * 1.36, y0 = by + bh / 2 + 4 - (lines.length - 1) * lh / 2 + size * 0.36;
  lines.forEach((l, i) => { const n = Math.min(l.length, Math.max(0, left)); left -= l.length; if (n > 0) txt(l.slice(0, n), bx + 140, y0 + i * lh, { size, weight: 600 }); });
  if (rev >= 1) { const bob = Math.sin(lt * 6) * 4; x.fillStyle = COL.cyan; x.beginPath(); x.moveTo(bx + bw - 44, by + bh - 34 + bob); x.lineTo(bx + bw - 28, by + bh - 34 + bob); x.lineTo(bx + bw - 36, by + bh - 24 + bob); x.closePath(); x.fill(); }
  x.restore();
}

// ───────── 事件：成就 / BOSS / 警告 ─────────
/** 右侧滑入的成就提示，持续 dur 秒 */
export function toast(text, lt, t0, { kind = 'achieve', dur = 3.2, xp = 0 } = {}) {
  const k = lt - t0; if (k < 0 || k > dur) return;
  const a = pulse(k, 0, dur, 0.35), col = kind === 'warn' ? COL.red : COL.amber;
  const head = kind === 'warn' ? tr('warn') : tr('achieve');
  const tsz = PORTRAIT ? fit(text, 30, OW - 104 - 150, 700) : 30;
  const w = Math.max(measure(text, tsz, 700) + 150, 380), bx = OW - 52 - w * eOut(P(k, 0, 0.45)) - (1 - a) * 40, by = PORTRAIT ? PL.toastY : 200;
  x.save(); x.globalAlpha = a;
  panel(bx, by, w, 96, { c: 14, accent: col, glow: 20 });
  x.save(); x.translate(bx + 52, by + 48); x.rotate(k * 0.8);
  if (kind === 'warn') { x.fillStyle = col; x.beginPath(); x.moveTo(0, -24); x.lineTo(24, 18); x.lineTo(-24, 18); x.closePath(); x.fill(); txt('!', 0, 14, { size: 30, weight: 900, align: 'center', color: '#1a0610' }); }
  x.restore();
  if (kind !== 'warn') star(bx + 52, by + 48, 26, col, 1);
  txt(head, bx + 96, by + 38, { size: 18, weight: 800, f: DISP, color: col, ls: 4 });
  txt(text, bx + 96, by + 76, { size: tsz, weight: 700 });
  if (xp) txt(`+${xp} XP`, bx + w - 22, by + 38, { size: 20, weight: 800, f: DISP, align: 'right', color: COL.amber });
  x.restore();
}
/** BOSS 警报：斜纹警戒带 + 大字，持续 dur 秒 */
export function bossBanner(name, lt, t0, { dur = 3.4, color = COL.red, head = null } = {}) {
  const k = lt - t0; if (k < 0 || k > dur) return;
  const a = pulse(k, 0, dur, 0.3), open = eOut(P(k, 0, 0.5)) * (1 - eIn(P(k, dur - 0.4, dur)));
  const cy = PORTRAIT ? PL.bossY : 300, hh = 150 * open, W = OW;
  x.save(); x.globalAlpha = a;
  x.fillStyle = 'rgba(30,4,14,0.82)'; x.fillRect(0, cy - hh / 2, W, hh);
  x.beginPath(); x.rect(0, cy - hh / 2, W, hh); x.clip();
  for (const yy of [cy - hh / 2, cy + hh / 2 - 18]) {
    x.save(); x.beginPath(); x.rect(0, yy, W, 18); x.clip(); x.fillStyle = color;
    const off = (k * 120) % 48; for (let i = -2; i < W / 24 + 2; i++) { const px = i * 48 + off; x.beginPath(); x.moveTo(px, yy); x.lineTo(px + 24, yy); x.lineTo(px + 6, yy + 18); x.lineTo(px - 18, yy + 18); x.closePath(); x.fill(); }
    x.restore();
  }
  const fl = 0.75 + 0.25 * Math.sin(k * 14);
  txt(head || tr('boss'), W / 2, cy - 14, { size: 24, weight: 800, f: DISP, align: 'center', color, ls: 12, a: fl });
  txt(name, W / 2, cy + 44, { size: PORTRAIT ? fit(name, 58, W - 80, 800) : 58, weight: 800, align: 'center', glow: 24, glowC: color });
  x.restore();
}

// ───────── 信息卡（游戏道具说明风格） ─────────
/** card(x,y,w,{title, tag, lines:[...], color, a}) → 返回高度 */
export function card(px, py, w, { title, tag = null, lines = [], color = COL.cyan, a = 1, size = 26 } = {}) {
  if (a <= 0.003) return 0;
  const h = 70 + lines.length * (size + 14) + (lines.length ? 12 : 0);
  x.save(); x.globalAlpha *= a; x.translate((1 - eOut(a)) * 30, 0);
  panel(px, py, w, h, { c: 14, accent: color, glow: 14 });
  if (tag) txt(tag, px + 24, py + 31, { size: 19, weight: 800, f: DISP, color, ls: 3 });
  txt(title, px + 24, py + (tag ? 62 : 48), { size: 32, weight: 800 });
  lines.forEach((l, i) => {
    const [s, c] = Array.isArray(l) ? l : [l, COL.ink];
    txt(s, px + 24, py + (tag ? 62 : 48) + 18 + (i + 1) * (size + 14) - 10, { size, weight: 600, color: c });
  });
  x.restore(); return h;
}
/** 数值条（属性条）：v∈[0,1] */
export function statBar(px, py, w, labelS, v, { color = COL.cyan, a = 1, size = 22 } = {}) {
  if (a <= 0.003) return;
  x.save(); x.globalAlpha *= a;
  txt(labelS, px, py, { size, weight: 600, color: COL.mute });
  const bx = px + measure(labelS, size, 600) + 14, bw = w - (bx - px);
  for (let i = 0; i < 10; i++) { const on = i < Math.round(v * 10); x.fillStyle = on ? color : 'rgba(255,255,255,0.12)'; if (on) { x.shadowColor = color; x.shadowBlur = 8; } else x.shadowBlur = 0; cham(bx + i * (bw / 10), py - size * 0.72, bw / 10 - 5, size * 0.8, 3); x.fill(); }
  x.restore();
}

// ───────── 片头 / 通关 ─────────
export function titleCard(lt, d, meta) {
  const a = Math.min(eOut(P(lt, 0.4, 1.2)), 1 - eIn(P(lt, d - 0.8, d - 0.1)));
  if (a <= 0.003) return;
  if (PORTRAIT) return titleCardPortrait(lt, d, meta, a);
  x.save(); x.globalAlpha = a;
  const g = x.createLinearGradient(0, 0, 900, 0); g.addColorStop(0, 'rgba(6,6,24,0.78)'); g.addColorStop(1, 'rgba(6,6,24,0)');
  x.fillStyle = g; x.fillRect(0, 250, 1100, 500);
  const lv = `${tr('lv')} ${String(meta.no).padStart(2, '0')}`;
  const sl = eOut(P(lt, 0.5, 1.3));
  txt(lv, 120 - (1 - sl) * 60, 360, { size: 34, weight: 800, f: DISP, color: COL.cyan, ls: 14, glow: 16 });
  txt(meta.title, 116 - (1 - eOut(P(lt, 0.7, 1.5))) * 80, 480, { size: 120, weight: 800, glow: 30, glowC: 'rgba(139,141,252,0.7)' });
  txt(LANG === 'zh' ? meta.en.toUpperCase() : (meta.series || 'SYSTEM DESIGN INTERVIEW'), 122, 536, { size: 28, weight: 700, f: DISP, color: COL.mute, ls: 8, a: eOut(P(lt, 1.1, 1.8)) });
  if (meta.quest) {
    const qa = eOut(P(lt, 1.6, 2.3));
    x.fillStyle = COL.amber; x.globalAlpha = a * qa; cham(120, 580, measure(meta.quest, 34, 700) + 60, 60, 12); x.fill(); x.globalAlpha = a;
    txt(meta.quest, 150, 622, { size: 34, weight: 700, color: '#1a1206', a: qa });
  }
  const ms = eOut(P(lt, d - 2.6, d - 2.0)) * (1 - eIn(P(lt, d - 0.9, d - 0.3)));
  if (ms > 0) txt(tr('start'), W / 2, 820, { size: 54, weight: 800, f: DISP, align: 'center', color: COL.amber, ls: 18 * ms, a: ms, glow: 30 });
  x.restore();
}
function titleCardPortrait(lt, d, meta, a) {
  x.save(); x.globalAlpha = a;
  const y0 = 1040, g = x.createLinearGradient(0, y0 - 120, 0, y0 + 560); g.addColorStop(0, 'rgba(6,6,24,0)'); g.addColorStop(0.25, 'rgba(6,6,24,0.72)'); g.addColorStop(0.8, 'rgba(6,6,24,0.72)'); g.addColorStop(1, 'rgba(6,6,24,0)');
  x.fillStyle = g; x.fillRect(0, y0 - 120, OW, 680);
  const lv = `${tr('lv')} ${String(meta.no).padStart(2, '0')}`, sl = eOut(P(lt, 0.5, 1.3));
  txt(lv, 74 - (1 - sl) * 60, y0 + 40, { size: 34, weight: 800, f: DISP, color: COL.cyan, ls: 14, glow: 16 });
  const tsz = fit(meta.title, 120, OW - 140, 800);
  txt(meta.title, 70 - (1 - eOut(P(lt, 0.7, 1.5))) * 80, y0 + 60 + tsz, { size: tsz, weight: 800, glow: 30, glowC: 'rgba(139,141,252,0.7)' });
  const sub = LANG === 'zh' ? meta.en.toUpperCase() : (meta.series || 'SYSTEM DESIGN INTERVIEW');
  txt(sub, 76, y0 + 120 + tsz, { size: fit(sub, 28, OW - 150, 700, DISP, 8), weight: 700, f: DISP, color: COL.mute, ls: 8, a: eOut(P(lt, 1.1, 1.8)) });
  if (meta.quest) {
    const qa = eOut(P(lt, 1.6, 2.3)), qs = fit(meta.quest, 34, OW - 200, 700), qy = y0 + 170 + tsz;
    x.fillStyle = COL.amber; x.globalAlpha = a * qa; cham(74, qy, measure(meta.quest, qs, 700) + 60, 60, 12); x.fill(); x.globalAlpha = a;
    txt(meta.quest, 104, qy + 42, { size: qs, weight: 700, color: '#1a1206', a: qa });
  }
  const ms = eOut(P(lt, d - 2.6, d - 2.0)) * (1 - eIn(P(lt, d - 0.9, d - 0.3)));
  if (ms > 0) txt(tr('start'), OW / 2, 1640, { size: 54, weight: 800, f: DISP, align: 'center', color: COL.amber, ls: 18 * ms, a: ms, glow: 30 });
  x.restore();
}
function levelClearPortrait(lt, d, meta, st, a) {
  x.save(); x.globalAlpha = a;
  x.fillStyle = 'rgba(6,6,24,0.45)'; x.fillRect(0, 0, OW, OH);
  const s = eBack(P(lt, 0.4, 1.1)), cl = tr('clear'), clF = LANG === 'zh' ? SANS : DISP;
  x.save(); x.translate(OW / 2, 560); x.scale(s, s);
  txt(cl, 0, 0, { size: fit(cl, 96, OW - 120, 800, clF, LANG === 'zh' ? 16 : 10), weight: 800, f: clF, align: 'center', color: COL.amber, ls: LANG === 'zh' ? 16 : 10, glow: 40 });
  x.restore();
  const sub = `${tr('lv')} ${String(meta.no).padStart(2, '0')} · ${meta.title}`;
  txt(sub, OW / 2, 632, { size: fit(sub, 30, OW - 120, 700), weight: 700, align: 'center', color: COL.mute, a: eOut(P(lt, 0.9, 1.4)), ls: 2 });
  const stars = meta.stars || [];
  stars.forEach((sObj, i) => {
    const t0 = sObj.at ?? (1.4 + i * 0.9), k = P(lt, t0, t0 + 0.5), cx = OW / 2 + (i - 1) * 330, cy = 840;
    star(cx, cy - 8, 60, null, 1, 'rgba(255,255,255,0.25)');
    if (k > 0) {
      const sc = eBack(k); x.save(); x.translate(cx, cy - 8); x.scale(sc, sc); x.rotate((1 - k) * 1.5); star(0, 0, 60, COL.amber, 1); x.restore();
      if (k < 1) { x.save(); x.globalAlpha = (1 - k) * a; x.strokeStyle = COL.amber; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy - 8, 60 + k * 80, 0, 7); x.stroke(); x.restore(); }
    }
    const ca = eOut(P(lt, t0 + 0.2, t0 + 0.8));
    panel(cx - 152, cy + 84, 304, 160, { c: 16, accent: COL.amber, a: ca, glow: 16 });
    txt(sObj.word, cx, cy + 156, { size: fit(sObj.word, 44, 276, 800), weight: 800, align: 'center', a: ca, glow: 14, glowC: COL.amber });
    txt(sObj.sub, cx, cy + 208, { size: fit(sObj.sub, 25, 276, 600), weight: 600, align: 'center', color: COL.mute, a: ca });
  });
  const xa = eOut(P(lt, (stars[2]?.at ?? 3.2) + 0.9, (stars[2]?.at ?? 3.2) + 1.5));
  txt(`${tr('xp')}  ${String(st.xp).padStart(4, '0')}`, OW / 2, 1240, { size: 44, weight: 700, f: MONO, align: 'center', color: COL.amber, a: xa, glow: 18 });
  x.restore();
}
/** 通关结算：stars = [{word, sub}]×3 */
export function levelClear(lt, d, meta, st) {
  const a = Math.min(eOut(P(lt, 0.3, 0.9)), 1 - eIn(P(lt, d - 1.0, d - 0.2)));
  if (a <= 0.003) return;
  if (PORTRAIT) return levelClearPortrait(lt, d, meta, st, a);
  x.save(); x.globalAlpha = a;
  x.fillStyle = 'rgba(6,6,24,0.45)'; x.fillRect(0, 0, W, H);
  const s = eBack(P(lt, 0.4, 1.1));
  x.save(); x.translate(W / 2, 200); x.scale(s, s);
  txt(tr('clear'), 0, 0, { size: 96, weight: 800, f: LANG === 'zh' ? SANS : DISP, align: 'center', color: COL.amber, ls: LANG === 'zh' ? 16 : 10, glow: 40 });
  x.restore();
  txt(`${tr('lv')} ${String(meta.no).padStart(2, '0')} · ${meta.title}`, W / 2, 262, { size: 28, weight: 700, align: 'center', color: COL.mute, a: eOut(P(lt, 0.9, 1.4)), ls: 2 });
  const stars = meta.stars || [];
  stars.forEach((sObj, i) => {
    const t0 = sObj.at ?? (1.4 + i * 0.9), k = P(lt, t0, t0 + 0.5), cx = W / 2 + (i - 1) * 470, cy = 470;
    star(cx, cy - 8, 64, null, 1, 'rgba(255,255,255,0.25)');
    if (k > 0) {
      const sc = eBack(k); x.save(); x.translate(cx, cy - 8); x.scale(sc, sc); x.rotate((1 - k) * 1.5); star(0, 0, 64, COL.amber, 1); x.restore();
      if (k < 1) { x.save(); x.globalAlpha = (1 - k) * a; x.strokeStyle = COL.amber; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy - 8, 64 + k * 90, 0, 7); x.stroke(); x.restore(); }
    }
    const ca = eOut(P(lt, t0 + 0.2, t0 + 0.8));
    panel(cx - 200, cy + 86, 400, 150, { c: 16, accent: COL.amber, a: ca, glow: 16 });
    txt(sObj.word, cx, cy + 156, { size: 46, weight: 800, align: 'center', a: ca, glow: 14, glowC: COL.amber });
    txt(sObj.sub, cx, cy + 206, { size: 25, weight: 600, align: 'center', color: COL.mute, a: ca });
  });
  const xa = eOut(P(lt, (stars[2]?.at ?? 3.2) + 0.9, (stars[2]?.at ?? 3.2) + 1.5));
  txt(`${tr('xp')}  ${String(st.xp).padStart(4, '0')}`, W / 2, 830, { size: 40, weight: 700, f: MONO, align: 'center', color: COL.amber, a: xa, glow: 18 });
  x.restore();
}

// ───────── 3D 锚点名牌 ─────────
/** 名牌避让区（由 topLeft 每帧更新：任务清单的右下角） */
export const avoid = { tl: null, banner: null };
/** 场景标题横幅占的矩形与不透明度（名牌与之重叠时淡出） */
export function bannerRect(title, lt) {
  const a = pulse(lt, 0.15, 2.6, 0.35); if (a <= 0.003) return null;
  if (PORTRAIT) { const w = Math.min(Math.max(measure(title, fit(title, 40, OW - 200, 800), 800) + 120, 360), OW); return { x0: OW / 2 - w / 2, x1: OW / 2 + w / 2, y0: PL.bannerY - 10, y1: PL.bannerY + 106, a }; }
  const w = Math.max(measure(title, 40, 800) + 120, 360); return { x0: W / 2 - w / 2, x1: W / 2 + w / 2, y0: 110, y1: 226, a };
}
/** 名牌避让常驻界面之后的中心与半宽半高 */
export function plateBox(L, sx, sy) {
  const isMono = L.font.includes('Mono') || L.font.includes('Menlo');
  font(L.px, L.weight, isMono ? MONO : SANS); const w = x.measureText(L.text).width;
  const ph = L.bg ? L.px * 0.42 : 0, pw = L.bg ? L.px * 0.55 : 0, h = L.px * 1.25 + ph, K = PORTRAIT ? 1.2 : 1, hw = (w / 2 + pw + 6) * K, hh = (h / 2 + 6) * K;
  // 避让常驻 HUD：左上任务区、右上 XP 区、底部对话框（竖屏：顶部整条常驻区、底部对话框）
  if (PORTRAIT) { if (sy - hh < PL.chromeBottom) sy = PL.chromeBottom + hh; if (sy + hh > PL.dlgY - 12) sy = PL.dlgY - 12 - hh; }
  else if (avoid.tl && sy - hh < avoid.tl[1] && sx - hw < avoid.tl[0]) { if (avoid.tl[0] + hw - sx < avoid.tl[1] + hh - sy) sx = avoid.tl[0] + hw; else sy = avoid.tl[1] + hh; }
  if (!PORTRAIT && sy - hh < 175 && sx + hw > 1620) sx = 1620 - hw;
  if (!PORTRAIT && sy + hh > 905) sy = 905 - hh;
  if (PORTRAIT) sx = clamp(sx, hw + 8, OW - hw - 8);
  return { sx, sy, hw, hh };
}
/** 名牌互相错开（教学模式的竖屏和英文版用）。items: [{ L, sx, sy, hw, hh }]，原地改 sy、加 fade。
 *  位移随水平重叠量和不透明度连续变化，名牌互相穿过时是滑动而不是跳变；竖屏里落在横屏画幅之外的名牌淡出。 */
export function declutter(items, raw, toasts = []) {
  const ss = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  items.forEach((p, i) => { p.fade = PORTRAIT ? 1 - ss((Math.max(-raw[i][0], raw[i][0] - OW) - 70) / 110) : 1; });
  for (let it = 0; it < 8; it++) {
    const d = items.map(() => 0);
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const A = items[i], B = items[j], ox = A.hw + B.hw - 8 - Math.abs(A.sx - B.sx), oy = A.hh + B.hh - 8 - Math.abs(A.sy - B.sy);
      if (ox <= 0 || oy <= 0) continue;
      const dir = clamp((raw[j][1] - raw[i][1] + (A.L.g.id < B.L.g.id ? 14 : -14)) / 12, -1, 1), k = ss(ox / 30) * ss(Math.min(A.L.a * A.fade, B.L.a * B.fade) * 1.4);
      d[i] -= dir * oy * k * 0.5; d[j] += dir * oy * k * 0.5;
    }
    items.forEach((p, i) => { p.sy += d[i]; if (PORTRAIT) p.sy = clamp(p.sy, PL.chromeBottom + p.hh, PL.dlgY - 12 - p.hh); else p.sy = plateBox(p.L, p.sx, p.sy).sy; });
  }
  for (const p of items) for (const T of toasts) if (p.sx + p.hw > T.x0 && p.sx - p.hw < T.x1 && p.sy + p.hh > T.y0 && p.sy - p.hh < T.y1) p.fade *= 1 - T.a;
}
export function nameplate(L, sx, sy, pos = null) {
  const a = L.a; if (a <= 0.01) return;
  const s = (0.6 + 0.4 * eBack(a)) * (PORTRAIT ? 1.2 : 1), box = pos || plateBox(L, sx, sy), { hw, hh } = box; ({ sx, sy } = box);
  const isMono = L.font.includes('Mono') || L.font.includes('Menlo');
  font(L.px, L.weight, isMono ? MONO : SANS); const w = x.measureText(L.text).width, ph = L.bg ? L.px * 0.42 : 0, pw = L.bg ? L.px * 0.55 : 0, h = L.px * 1.25 + ph;
  let ba = pos?.fade ?? 1; const B = avoid.banner;
  if (B && sx + hw > B.x0 && sx - hw < B.x1 && sy + hh > B.y0 && sy - hh < B.y1) ba *= 1 - B.a;
  x.save(); x.globalAlpha = Math.min(1, a * 1.2) * ba; x.translate(sx, sy); x.scale(s, s);
  font(L.px, L.weight, isMono ? MONO : SANS);
  if (L.bg) {
    cham(-w / 2 - pw, -h / 2, w + pw * 2, h, Math.min(12, h * 0.28)); x.fillStyle = L.bg; x.fill();
    if (L.border) { x.lineWidth = 2.2; x.strokeStyle = L.border; x.shadowColor = L.border; x.shadowBlur = 12; x.stroke(); x.shadowBlur = 0; }
  }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = L.color;
  if (!L.bg) { x.shadowColor = 'rgba(0,0,0,0.9)'; x.shadowBlur = 8; }
  x.fillText(L.text, 0, L.px * 0.05); x.restore();
}
