// 播放器：?ch=ch04[&lang=en] → 读 ../ch04/{script,durations}.json 与 scenes.js，暴露 window.renderFrame(n)（纯函数）与 window.collectCues()。
import { buildTimeline, FPS } from './timeline.js';
import { createWorld } from './world.js';
import * as kit from './kit.js';
import * as U from './util.js';
import * as hud from './hud.js';
const qs = new URLSearchParams(location.search), ch = qs.get('ch'), lang = qs.get('lang') || 'zh', sfx = lang === 'zh' ? '' : `.${lang}`;
hud.setLang(lang);
const [script, dur, mod] = await Promise.all([
  fetch(`../${ch}/script${sfx}.json`).then((r) => r.json()), fetch(`../${ch}/durations${sfx}.json`).then((r) => r.json()), import(`../${ch}/scenes${sfx}.js`),
]);
const TL = buildTimeline(script, dur), { meta, scenes } = mod;
// 教学模式（meta.mode: 'lesson'）：换掉闯关外观的界面层和音效，其余照旧
const LES = meta.mode === 'lesson' ? await import('./lesson.js') : null, UI = LES || hud;
const world = createWorld(document.getElementById('gl'));
const byId = Object.fromEntries(TL.scenes.map((s) => [s.id, s]));
// 旁白念到某个短语的时刻（场景内秒）：按字符加权（标点算停顿）估算
const PUN = /[，。：、；！？,.;:!?]/;
const wOf = (c) => (PUN.test(c) ? (lang === 'zh' ? 2.4 : 5) : c === ' ' ? 1 : 1);
function say(sc, phrase, off = 0) {
  const i = sc.text.indexOf(phrase); if (i < 0) { console.error(`[say missing] ${sc.id}: ${phrase}`); return sc.lead + off; }
  let a = 0, tot = 0; for (let k = 0; k < sc.text.length; k++) { const w = wOf(sc.text[k]); if (k < i) a += w; tot += w; }
  return sc.lead + (a / tot) * sc.voiceDur + off;
}
// 每个场景一个根节点，开场时一次性搭好
const built = TL.scenes.map((sc) => {
  const def = scenes[sc.id]; if (!def) { console.error(`[scene missing] ${sc.id}`); return null; }
  const root = new kit.THREE.Group(); root.visible = false; world.scene.add(root);
  const K = { ...kit, U, root, world, cam: world.cam, fx: world.fx, sc, meta, lang, hud, say: (p, off = 0) => say(sc, p, off), v: (s) => sc.lead + s, vEnd: sc.lead + sc.voiceDur };
  const state = def.build ? def.build(K) || {} : {};
  return { def, root, K, state };
});
// 事件：at = [场景id, 秒]，秒为负表示从场景结尾倒数；'v' 后缀秒表示相对旁白起点（如 '3v'）
const atT = ([id, s, off = 0]) => { const sc = byId[id]; if (!sc) { console.error('[event scene missing]', id); return Infinity; }
  if (typeof s === 'string') return sc.start + (/^-?[\d.]+v$/.test(s) ? sc.lead + parseFloat(s) : s === 'vEnd' ? sc.lead + sc.voiceDur : say(sc, s)) + off;
  return sc.start + (s < 0 ? sc.dur + s : s) + off; };
const EV = (meta.events || []).map((e) => ({ ...e, T: atT(e.at) })).sort((a, b) => a.T - b.T);
const objDone = (meta.objectives || []).map((_, i) => { const e = EV.find((e) => e.type === 'objective' && e.idx === i); return e ? e.T : Infinity; });
const XP = { objective: 150, achieve: 50, boss: 0, defeat: 100 };
// ── 竖屏：场景信息卡（设计坐标 1920×1080）整体搬到下方信息区 ──
// 每个场景先按 0.25 秒采样一遍 hud()，在 1/4 分辨率画布上求出全场景的覆盖范围（并集），
// 之后每帧用同一个缩放平移把 hud() 直接矢量重画进信息区，位置在整场景内保持不动。
// 场景可用 portrait: { view: { w, cx, cy }, hud: [x0, y0, x1, y1] | (state, lt) => [x0, y0, x1, y1] | 'none' } 覆盖默认取景与信息卡范围。
const SM = U.PORTRAIT ? Object.assign(document.createElement('canvas'), { width: U.W / 4, height: U.H / 4 }) : null, smx = SM?.getContext('2d', { willReadFrequently: true });
// 教学模式的竖屏：「↺ 换个做法，再来一遍」这类全屏过场字不跟信息卡走，单独画在画面中央；求范围时也不算它；整幅宽的扫描线在竖屏里会被信息区截成一段，直接不画
let overText = null;
const hudP = LES && U.PORTRAIT ? new Proxy({}, { get: (_, k) => (k === 'txt' ? (str, px, py, o = {}) => (String(str).startsWith('↺') ? ((overText = { str, a: o.a ?? 1 }), 0) : hud.txt(str, px, py, o)) : hud[k]) }) : hud;
if (SM && LES) for (const c of [smx, hud.x]) { const fr = c.fillRect.bind(c); let on = c === smx; c.skipWide = (v) => { on = v; }; c.fillRect = (a, b, w, h) => { if (!(on && w >= U.W)) fr(a, b, w, h); }; }
const hudBoxes = new Map();
function hudBox(si, lt = 0) {
  const b = built[si], sc = TL.scenes[si], ov = b?.def.portrait?.hud; let box = null;
  if (typeof ov === 'function') { const o = ov(b.state, lt); return { x0: o[0], y0: o[1], x1: o[2], y1: o[3] }; } // 同一张卡先后出现在不同位置：按时刻给范围
  if (hudBoxes.has(si)) return pickBox(hudBoxes.get(si), lt);
  if (ov) box = ov === 'none' ? null : { x0: ov[0], y0: ov[1], x1: ov[2], y1: ov[3] };
  else if (b?.def.hud) {
    const sw = SM.width, sh = SM.height, segs = []; let x0 = sw, y0 = sh, x1 = -1, y1 = -1, cur = null;
    const out = (x0, y0, x1, y1) => ({ x0: Math.max(0, x0 * 4 - 10), y0: Math.max(0, y0 * 4 - 10), x1: Math.min(U.W, x1 * 4 + 14), y1: Math.min(U.H, y1 * 4 + 14) });
    const prev = hud.useCtx(smx);
    for (let lt = 0; lt < sc.dur; lt += 0.25) {
      smx.setTransform(1, 0, 0, 1, 0, 0); smx.clearRect(0, 0, sw, sh); smx.globalAlpha = 1; smx.setTransform(0.25, 0, 0, 0.25, 0, 0);
      // 采样只为求范围：某个时刻 update/hud 抛错就跳过这一刻（真正渲染到这一帧时照常报错）
      try { world.fx.reset(); b.def.update?.(b.state, lt, sc.dur, b.K, sc.start + lt); smx.save(); b.def.hud(b.state, lt, sc.dur, hudP, b.K); } catch (e) { console.warn('[portrait sample]', sc.id, lt, e.message); } finally { smx.restore(); }
      const d = smx.getImageData(0, 0, sw, sh).data; let a0 = sw, b0 = sh, a1 = -1, b1 = -1;
      for (let yy = 0; yy < sh; yy++) for (let xx = 0, o = yy * sw * 4 + 3; xx < sw; xx++, o += 4) if (d[o] > 40) { if (xx < a0) a0 = xx; if (xx > a1) a1 = xx; if (yy < b0) b0 = yy; if (yy > b1) b1 = yy; }
      // 教学模式：中间有空档的卡片各算各的范围，不互相拖小
      if (a1 < 0) { cur = null; continue; }
      if (!cur) segs.push(cur = { t0: lt, x0: sw, y0: sh, x1: -1, y1: -1 });
      cur.t1 = lt; cur.x0 = Math.min(cur.x0, a0); cur.y0 = Math.min(cur.y0, b0); cur.x1 = Math.max(cur.x1, a1); cur.y1 = Math.max(cur.y1, b1);
      x0 = Math.min(x0, a0); y0 = Math.min(y0, b0); x1 = Math.max(x1, a1); y1 = Math.max(y1, b1);
    }
    hud.useCtx(prev);
    if (x1 >= 0) box = LES ? segs.map((g) => ({ t0: g.t0, t1: g.t1, ...out(g.x0, g.y0, g.x1, g.y1) })) : out(x0, y0, x1, y1);
  }
  hudBoxes.set(si, box); return pickBox(box, lt);
}
/** 离当前时刻最近的一段（采样间隔之间的淡入淡出也落在该段里） */
function pickBox(box, lt) { if (!Array.isArray(box)) return box; const far = (g) => Math.max(g.t0 - lt, lt - g.t1, 0); return box.reduce((m, g) => (far(g) < far(m) ? g : m)); }
/** 竖屏诊断：各场景信息卡的缩放倍数 */
window.hudScales = () => TL.scenes.map((sc, i) => { hudBox(i); const b = hudBoxes.get(i); return [sc.id, (b ? [b].flat() : []).map((g) => [+(g.t0 ?? 0).toFixed(1), +Math.min(1.4, (hud.PL.zone.x1 - hud.PL.zone.x0) / (g.x1 - g.x0), (hud.PL.zone.y1 - hud.PL.zone.y0) / (g.y1 - g.y0)).toFixed(2), [g.x0, g.y0, g.x1, g.y1]])]; });
function sceneHudPortrait(si, b, lt, sc) {
  const box = hudBox(si, lt); overText = null; if (!box) return;
  const Z = hud.PL.zone, bw = box.x1 - box.x0, bh = box.y1 - box.y0, k = Math.min(1.4, (Z.x1 - Z.x0) / bw, (Z.y1 - Z.y0) / bh);
  const dw = bw * k, dh = bh * k, dx = (Z.x0 + Z.x1 - dw) / 2, dy = Z.y0 + (Z.y1 - Z.y0 - dh) * 0.3, X = hud.x;
  X.save(); X.translate(dx, dy); X.scale(k, k); X.translate(-box.x0, -box.y0);
  X.beginPath(); X.rect(box.x0, box.y0, bw, bh); X.clip();
  X.skipWide?.(true); b.def.hud(b.state, lt, sc.dur, hudP, b.K); X.skipWide?.(false); X.restore();
  if (overText?.a > 0.003) { const { str, a } = overText, size = hud.fit(str, 60, U.OW - 100, 800); hud.txt(str, U.OW / 2, 1060, { size, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
}
function hudState(t, si) {
  let xp = 0, last = -99, gain = 0;
  for (const e of EV) if (e.T <= t) { const g = e.xp ?? XP[e.type] ?? 0; if (g) { xp += g; last = e.T; gain = g; } }
  return { t, si, n: TL.scenes.length, xp, xpGain: gain, xpFlash: U.pulse(t - last, 0, 1.4, 0.15), objDone };
}
window.renderFrame = (n) => {
  const t = n / FPS;
  let si = TL.scenes.findIndex((s) => t >= s.start && t < s.start + s.dur); if (si < 0) si = TL.scenes.length - 1;
  const sc = TL.scenes[si], lt = t - sc.start, b = built[si], first = si === 0, last = si === TL.scenes.length - 1;
  for (const x of built) if (x) x.root.visible = x === b;
  if (U.PORTRAIT) hudBox(si); // 首次进入场景时先采样信息卡范围（会跑一遍 update，必须在本帧 update 之前）
  Object.assign(world.view, { w: 1300, cx: 540, cy: 660 }, b?.def.portrait?.view);
  world.fx.reset(); world.cam.drift(1); world.cam.shake(0);
  if (b) b.def.update?.(b.state, lt, sc.dur, b.K, t);
  const fade = Math.min(first ? U.eOut(U.P(lt, 0, 1.2)) : U.eOut(U.P(lt, 0, 0.45)), last ? 1 - U.P(lt, sc.dur - 1.6, sc.dur) : 1 - U.eIn(U.P(lt, sc.dur - 0.35, sc.dur)));
  world.render(n, t, fade);
  // ── HUD ──
  const X = hud.x; X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, U.OW, U.OH); X.globalAlpha = 1;
  // 3D 锚点名牌（按深度由远到近）
  const vis = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; }, pv = new kit.THREE.Vector3(), plates = [];
  for (const L of kit.LABELS) { if (L.a <= 0.01 || !vis(L.g)) continue; L.g.getWorldPosition(pv); pv.project(world.camera); if (pv.z > 1 || pv.z < -1) continue; plates.push([pv.z, L, (pv.x + 1) / 2 * U.OW, (1 - pv.y) / 2 * U.OH]); }
  plates.sort((a, b) => b[0] - a[0]);
  const st = hudState(t, si);
  const showChrome = !first && !(last && b?.def.clear);
  const ca = first ? 0 : last && b?.def.clear ? 1 - U.P(lt, 0, 0.5) : U.eOut(U.P(t, TL.scenes[1].start, TL.scenes[1].start + 0.8));
  hud.avoid.tl = null;
  const bossOpen = EV.some((e) => (e.type === 'boss' || e.type === 'problem') && e.T >= sc.start && e.T < sc.start + 3);
  hud.avoid.banner = !first && b?.def.stage && !bossOpen ? hud.bannerRect(b.def.stage, lt) : null;
  if (LES) for (const e of EV) if (e.type === 'problem' || e.type === 'solved') hud.avoid.banner = LES.calloutRect(e.text, t, e.T, { dur: e.dur ?? 3 }) || hud.avoid.banner;
  if (ca > 0) { UI.topLeft(meta, st, ca); UI.topRight(st, ca); }
  // 教学模式的竖屏和英文版：名牌互相错开（中文横屏是定稿，保持原样）
  const tidy = LES && (U.PORTRAIT || lang !== 'zh') ? plates.map(([, L, sx, sy]) => ({ L, ...hud.plateBox(L, sx, sy) })) : null;
  if (tidy) hud.declutter(tidy, plates.map(([, , sx, sy]) => [sx, sy]), EV.filter((e) => e.type === 'point' || e.type === 'warn').map((e) => LES.toastRect(e.text, t, e.T, { dur: e.dur ?? 3.2 })).filter(Boolean));
  X.save(); X.globalAlpha = fade; plates.forEach(([, L, sx, sy], i) => hud.nameplate(L, sx, sy, tidy?.[i])); X.restore();
  // 场景开头就有首领横幅时，横幅本身就是标题，不再叠一条场景标题
  if (!first && b?.def.stage && !bossOpen) UI.stageBanner(si, b.def.stage, lt);
  if (first) UI.titleCard(lt, sc.dur, meta);
  if (b?.def.hud) { if (U.PORTRAIT) sceneHudPortrait(si, b, lt, sc); else { X.save(); b.def.hud(b.state, lt, sc.dur, hud, b.K); X.restore(); } }
  for (const e of EV) {
    if (LES) {
      if (e.type === 'point' || e.type === 'warn') LES.toast(e.text, t, e.T, { kind: e.type, dur: e.dur ?? 3.2 });
      if (e.type === 'problem' || e.type === 'solved') LES.callout(e.type, e.text, t, e.T, { dur: e.dur ?? 3 });
      continue;
    }
    if (e.type === 'achieve' || e.type === 'warn') hud.toast(e.text, t, e.T, { kind: e.type, xp: e.xp ?? XP[e.type] ?? 0, dur: e.dur ?? 3.2 });
    if (e.type === 'boss') hud.bossBanner(e.text, t, e.T, { dur: e.dur ?? 3.2 });
    if (e.type === 'defeat') hud.bossBanner(e.text, t, e.T, { dur: e.dur ?? 2.6, color: hud.COL.lime, head: hud.tr('defeated') });
  }
  if (last && b?.def.clear) UI.levelClear(lt, sc.dur, meta, st);
  if (!first) UI.dialog(sc, lt); else if (lt > sc.lead - 0.5) UI.dialog(sc, lt);
};
// 给音频合成用：场景情绪 + 音效事件（全局秒）
window.collectCues = () => {
  const cues = [];
  TL.scenes.forEach((sc, i) => {
    const def = scenes[sc.id] || {};
    if (i > 0) cues.push({ t: sc.start, name: 'whoosh' });
    if (i > 0 && def.stage) cues.push({ t: sc.start + 0.2, name: 'stage' });
    const cl = typeof def.cues === 'function' ? def.cues(built[i]?.K, built[i]?.state) : def.cues || [];
    for (const [lt, name, gain] of cl) cues.push({ t: sc.start + lt, name, gain });
  });
  for (const e of EV) cues.push({ t: e.T, name: { objective: 'objective', achieve: 'achieve', boss: 'boss', warn: 'warn', defeat: 'defeat', point: 'point', problem: 'problem', solved: 'solved' }[e.type] || 'achieve' });
  const last = TL.scenes[TL.scenes.length - 1];
  if (scenes[last.id]?.clear) { cues.push({ t: last.start + 0.4, name: 'fanfare' }); (meta.stars || []).forEach((s, i) => cues.push({ t: last.start + (s.at ?? (1.4 + i * 0.9)), name: 'star' })); }
  const out = { total: TL.total, moods: TL.scenes.map((s) => ({ start: s.start, dur: s.dur, mood: (scenes[s.id] || {}).mood || 'calm' })), cues: cues.sort((a, b) => a.t - b.t), key: meta.key ?? meta.no };
  return LES ? LES.softenCues(out) : out;
};
// 合成两层画布 → JPEG（比整页截图快）
const comp = document.createElement('canvas'); comp.width = U.OW; comp.height = U.OH; const cx2 = comp.getContext('2d');
// 渲染完整性：WebGL 上下文丢失或相机出现 NaN 时直接报错，不让坏帧悄悄进成片
let glLost = false; document.getElementById('gl').addEventListener('webglcontextlost', () => { glLost = true; });
const sane = () => {
  if (glLost || world.renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
  const c = world.camera; c.updateMatrixWorld();
  if (![...c.matrixWorld.elements, ...c.projectionMatrix.elements].every(Number.isFinite)) throw new Error('camera matrix has NaN/Infinity');
};
window.grab = (n, q = 0.93) => { window.renderFrame(n); sane(); cx2.drawImage(document.getElementById('gl'), 0, 0); cx2.drawImage(hud.hc, 0, 0); return comp.toDataURL('image/jpeg', q).slice(23); };
window.__ready = true;
