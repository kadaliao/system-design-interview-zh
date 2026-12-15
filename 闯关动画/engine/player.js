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
  world.fx.reset(); world.cam.drift(1); world.cam.shake(0);
  if (b) b.def.update?.(b.state, lt, sc.dur, b.K, t);
  const fade = Math.min(first ? U.eOut(U.P(lt, 0, 1.2)) : U.eOut(U.P(lt, 0, 0.45)), last ? 1 - U.P(lt, sc.dur - 1.6, sc.dur) : 1 - U.eIn(U.P(lt, sc.dur - 0.35, sc.dur)));
  world.render(n, t, fade);
  // ── HUD ──
  const X = hud.x; X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, U.W, U.H); X.globalAlpha = 1;
  // 3D 锚点名牌（按深度由远到近）
  const vis = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; }, pv = new kit.THREE.Vector3(), plates = [];
  for (const L of kit.LABELS) { if (L.a <= 0.01 || !vis(L.g)) continue; L.g.getWorldPosition(pv); pv.project(world.camera); if (pv.z > 1 || pv.z < -1) continue; plates.push([pv.z, L, (pv.x + 1) / 2 * U.W, (1 - pv.y) / 2 * U.H]); }
  plates.sort((a, b) => b[0] - a[0]);
  const st = hudState(t, si);
  const showChrome = !first && !(last && b?.def.clear);
  const ca = first ? 0 : last && b?.def.clear ? 1 - U.P(lt, 0, 0.5) : U.eOut(U.P(t, TL.scenes[1].start, TL.scenes[1].start + 0.8));
  hud.avoid.tl = null;
  const bossOpen = EV.some((e) => e.type === 'boss' && e.T >= sc.start && e.T < sc.start + 3);
  hud.avoid.banner = !first && b?.def.stage && !bossOpen ? hud.bannerRect(b.def.stage, lt) : null;
  if (ca > 0) { hud.topLeft(meta, st, ca); hud.topRight(st, ca); }
  X.save(); X.globalAlpha = fade; for (const [, L, sx, sy] of plates) hud.nameplate(L, sx, sy); X.restore();
  // 场景开头就有首领横幅时，横幅本身就是标题，不再叠一条场景标题
  if (!first && b?.def.stage && !bossOpen) hud.stageBanner(si, b.def.stage, lt);
  if (first) hud.titleCard(lt, sc.dur, meta);
  if (b?.def.hud) { X.save(); b.def.hud(b.state, lt, sc.dur, hud, b.K); X.restore(); }
  for (const e of EV) {
    if (e.type === 'achieve' || e.type === 'warn') hud.toast(e.text, t, e.T, { kind: e.type, xp: e.xp ?? XP[e.type] ?? 0, dur: e.dur ?? 3.2 });
    if (e.type === 'boss') hud.bossBanner(e.text, t, e.T, { dur: e.dur ?? 3.2 });
    if (e.type === 'defeat') hud.bossBanner(e.text, t, e.T, { dur: e.dur ?? 2.6, color: hud.COL.lime, head: hud.tr('defeated') });
  }
  if (last && b?.def.clear) hud.levelClear(lt, sc.dur, meta, st);
  if (!first) hud.dialog(sc, lt); else if (lt > sc.lead - 0.5) hud.dialog(sc, lt);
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
  for (const e of EV) cues.push({ t: e.T, name: { objective: 'objective', achieve: 'achieve', boss: 'boss', warn: 'warn', defeat: 'defeat' }[e.type] || 'achieve' });
  const last = TL.scenes[TL.scenes.length - 1];
  if (scenes[last.id]?.clear) { cues.push({ t: last.start + 0.4, name: 'fanfare' }); (meta.stars || []).forEach((s, i) => cues.push({ t: last.start + (s.at ?? (1.4 + i * 0.9)), name: 'star' })); }
  return { total: TL.total, moods: TL.scenes.map((s) => ({ start: s.start, dur: s.dur, mood: (scenes[s.id] || {}).mood || 'calm' })), cues: cues.sort((a, b) => a.t - b.t), key: meta.key ?? meta.no };
};
// 合成两层画布 → JPEG（比整页截图快）
const comp = document.createElement('canvas'); comp.width = U.W; comp.height = U.H; const cx2 = comp.getContext('2d');
// 渲染完整性：WebGL 上下文丢失或相机出现 NaN 时直接报错，不让坏帧悄悄进成片
let glLost = false; document.getElementById('gl').addEventListener('webglcontextlost', () => { glLost = true; });
const sane = () => {
  if (glLost || world.renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
  const c = world.camera; c.updateMatrixWorld();
  if (![...c.matrixWorld.elements, ...c.projectionMatrix.elements].every(Number.isFinite)) throw new Error('camera matrix has NaN/Infinity');
};
window.grab = (n, q = 0.93) => { window.renderFrame(n); sane(); cx2.drawImage(document.getElementById('gl'), 0, 0); cx2.drawImage(hud.hc, 0, 0); return comp.toDataURL('image/jpeg', q).slice(23); };
window.__ready = true;
