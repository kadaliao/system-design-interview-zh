// 第 7 关 · 唯一 ID 生成器「号码永不撞车」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp, PORTRAIT } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 7, title: 'Unique ID Generator', en: 'Unique ID Generator', quest: 'No Number Collides',
  objectives: ['Unique vs consecutive vs ordered', 'Find a scalable ID scheme', 'Hold Snowflake’s three lines'],
  stars: [{ word: 'Time', sub: 'high bits, gives order' }, { word: 'Machine', sub: 'DC + machine, tells issuers apart' }, { word: 'Sequence', sub: 'no repeats in one ms' }],
  events: [
    { type: 'objective', idx: 0, at: ['need', "We don't need consecutive", 1.0] },
    { type: 'achieve', text: 'Exposed: Step Change Collides', at: ['multi', 'Collision!', 0.4] },
    { type: 'achieve', text: 'Exposed: 128 Bits Too Wide', at: ['uuid', "Still doesn't fit", 0.4] },
    { type: 'achieve', text: 'Exposed: Single Point of Failure', at: ['ticket', 'Add more machines', -0.4] },
    { type: 'achieve', text: 'Item: Snowflake ID', at: ['bits', 'Time sits in the highest bits', -0.6] },
    { type: 'objective', idx: 1, at: ['compose', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Cloned Machine ID', at: ['twin', 0.5] },
    { type: 'defeat', text: 'Cloned Machine ID', at: ['twin', 'hands out machine IDs', 0.9] },
    { type: 'achieve', text: 'Line: Wait When Sequence Runs Out', at: ['seq', 'or reject clearly', 0] },
    { type: 'boss', text: 'Boss: Clock Rollback', at: ['clock', 0.5] },
    { type: 'defeat', text: 'Clock Rollback', at: ['clock', 'Refuse to issue', 1.0] },
    { type: 'objective', idx: 2, at: ['clock', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Mastered: 64-Bit Budget', at: ['budget', 'Every gain costs something', 0] },
  ],
};

const Y = 1.2; // 岛面高度
const SEGC = [PAL.amber, PAL.pink, PAL.indigo, PAL.cyan]; // ID 四段：时间 机房 机器 序列
const ROWC = [0x9a98c8, ...SEGC];                          // 64 位条：符号 + 四段
const RED = new THREE.Color(PAL.red);
const HX = (c) => '#' + c.toString(16).padStart(6, '0');

// ───────── 本章道具 ─────────
/** 号码牌：竖立的小牌子 + 发光边框 + 数字（label） */
function plate(text, color = PAL.amber, { w = 1.4, h = 0.95, size = 0.6 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = mesh(new RoundedBoxGeometry(w, h, 0.22, 3, 0.09), mat(0x1b1a42, { rough: 0.35, clearcoat: 1 })); body.position.y = h / 2; inner.add(body);
  const em = glowMat(color, 2.0);
  for (const [bw, bh, x, y] of [[w, 0.08, 0, h - 0.04], [w, 0.08, 0, 0.04], [0.08, h, -w / 2 + 0.04, h / 2], [0.08, h, w / 2 - 0.04, h / 2]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.25), em); b.position.set(x, y, 0); inner.add(b); }
  const lb = text == null ? null : label(text, { size, color: '#ffffff', bg: null, font: MONO });
  if (lb) { lb.g.position.set(0, h / 2, 0.2); inner.add(lb.g); }
  const o = {
    g, inner, lb, em, h,
    at(x, y, z) { g.position.set(x, y, z); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); if (lb) lb.show(clamp(s * 1.5 - 0.3)); return o; },
    tint(c, k = 2.0) { setGlow(em, c, k); return o; },
    set(t, col) { if (lb) lb.set(t, col); return o; },
  };
  return o;
}
/** 雪花徽章：六臂发光晶体 */
function flake(color = PAL.cyan, r = 3) {
  const g = new THREE.Group(), m = glowMat(color, 2.2);
  for (let i = 0; i < 6; i++) {
    const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 3; g.add(arm);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.18, r, 0.18), m); b.position.y = r / 2; arm.add(b);
    for (const [yy, l] of [[0.45, 0.34], [0.72, 0.22]]) for (const sx of [-1, 1]) {
      const L = r * l, br = new THREE.Mesh(new THREE.BoxGeometry(0.13, L, 0.13), m);
      br.position.set(sx * Math.SQRT1_2 * L / 2, r * yy + Math.SQRT1_2 * L / 2, 0); br.rotation.z = -sx * Math.PI / 4; arm.add(br);
    }
  }
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.2), glowMat(0xffffff, 2.6)));
  g.add(halo(color, r * 2.8, 0.55));
  return { g, m };
}
/** 雪花 ID：四段色块（时间 / 机房 / 机器 / 序列） */
const SEGW = [3.4, 1.6, 1.6, 1.9];
function idBar(vals) {
  const g = new THREE.Group(), gap = 0.12, tot = SEGW.reduce((a, b) => a + b) + gap * 3; let x = -tot / 2;
  const segs = SEGW.map((w, i) => {
    const m = new THREE.MeshPhysicalMaterial({ color: SEGC[i], emissive: SEGC[i], emissiveIntensity: 0.45, roughness: 0.3, clearcoat: 1 });
    const b = mesh(new RoundedBoxGeometry(w, 0.9, 0.9, 3, 0.14), m); b.position.set(x + w / 2, 0.45, 0); g.add(b);
    const l = label(vals[i], { size: 0.6, color: '#ffffff', bg: 'rgba(8,8,28,0.72)', font: MONO }); l.g.position.set(x + w / 2, 0.45, 0.55); g.add(l.g);
    const cx = x + w / 2; x += w + gap; return { b, m, l, c: SEGC[i], cx };
  });
  const o = {
    g, segs, w: tot,
    at(px, py, pz) { g.position.set(px, py, pz); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); segs.forEach((sg) => sg.l.show(clamp(s * 2 - 1))); return o; },
    set(v) { segs.forEach((sg, i) => sg.l.set(v[i])); return o; },
    /** ks：每段亮度（数字或数组）；red：整体染红程度；lime：整体染绿 */
    hi(ks = 0.5, red = 0, lime = 0) {
      segs.forEach((sg, i) => { const k = Array.isArray(ks) ? ks[i] : ks; sg.m.color.set(sg.c).lerp(RED, red); sg.m.emissive.set(sg.c).lerp(RED, red).lerp(new THREE.Color(PAL.lime), lime); sg.m.emissiveIntensity = 0.08 + 0.55 * k; });
      return o;
    },
  };
  return o;
}
/** 64 位方块条（InstancedMesh，每帧整体重设） */
function bitRow(n = 64) {
  const im = new THREE.InstancedMesh(new RoundedBoxGeometry(0.34, 0.95, 0.8, 2, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  im.frustumCulled = false;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1), Pp = V(), C = new THREE.Color();
  const o = {
    g: im,
    set(i, x, y, z, color, k = 1, s = 1) { Pp.set(x, y, z); S.setScalar(Math.max(0.001, s)); M.compose(Pp, Q, S); im.setMatrixAt(i, M); C.set(color).multiplyScalar(k); im.setColorAt(i, C); return o; },
    done() { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; return o; },
  };
  for (let i = 0; i < n; i++) o.set(i, 0, 0, 0, 0xffffff, 1, 0.001);
  o.done(); return o;
}
const CW = 0.42, GAP = 0.6;
function segOf(slot, counts) { let a = 0; for (let s = 0; s < counts.length; s++) { if (slot < a + counts[s]) return s; a += counts[s]; } return counts.length - 1; }
function rowX(slot, counts, sep) { const tot = 64 * CW + (counts.length - 1) * GAP * sep; return -tot / 2 + CW / 2 + slot * CW + segOf(slot, counts) * GAP * sep; }
function segStart(seg, counts) { let a = 0; for (let i = 0; i < seg; i++) a += counts[i]; return a; }
function segMid(seg, counts, sep) { const a = segStart(seg, counts); return (rowX(a, counts, sep) + rowX(a + counts[seg] - 1, counts, sep)) / 2; }
/** 时间格 / 平台：带发光边框的厚板，userData.glow(k) */
function slab(w, d, color) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(w, 0.5, d, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); base.position.y = 0.25; g.add(base);
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, 0.52, sz); g.add(e); }
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), glowMat(color, 0.35, { opacity: 0.25, additive: true })); top.rotation.x = -Math.PI / 2; top.position.y = 0.51; g.add(top);
  g.userData.glow = (k, c = color) => { setGlow(em, c, 0.5 + 1.6 * k); setGlow(top.material, c, 0.35); top.material.opacity = 0.08 + 0.25 * k; };
  return g;
}
/** UUID 长棒：32 个十六进制格（128 位）；v7 前 12 格（48 位时间）为琥珀色 */
function rod(seed, v7 = false) {
  const g = new THREE.Group(), n = 32, w = 0.4, cells = [];
  const mA = mat(PAL.pink, { emissive: PAL.pink, ei: 0.55, rough: 0.3, clearcoat: 1 }), mB = mat(0xb04a9a, { emissive: PAL.pink, ei: 0.2, rough: 0.3, clearcoat: 1 });
  const mT = mat(PAL.amber, { emissive: PAL.amber, ei: 0.55, rough: 0.3, clearcoat: 1 }), mR = mat(PAL.red, { emissive: PAL.red, ei: 0.8, rough: 0.3, clearcoat: 1 });
  for (let i = 0; i < n; i++) {
    const base = v7 && i < 12 ? mT : rnd(seed * 31 + i) < 0.5 ? mA : mB;
    const c = mesh(new RoundedBoxGeometry(w - 0.05, 0.55, 0.55, 2, 0.06), base); c.position.x = -n * w / 2 + w / 2 + i * w; g.add(c); cells.push({ c, base });
  }
  const o = {
    g, L: n * w,
    at(x, y, z) { g.position.set(x, y, z); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    /** 右半边（多出来的 64 位）染红 */
    over(on) { cells.forEach((cl, i) => (cl.c.material = on && i >= 16 ? mR : cl.base)); return o; },
  };
  return o;
}
/** 64 位插槽：凹槽托盘 */
function socket(len = 6.4) {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(len + 0.6, 0.5, 1.2, 3, 0.12), mat(0x1c1c40, { rough: 0.4, clearcoat: 0.8 })); b.position.y = 0.25; g.add(b);
  const em = glowMat(PAL.cyan, 2.2);
  for (const sz of [-0.6, 0.6]) { const e = new THREE.Mesh(new THREE.BoxGeometry(len + 0.6, 0.08, 0.08), em); e.position.set(0, 0.52, sz); g.add(e); }
  for (let i = 0; i <= 16; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 1.0), glowMat(PAL.cyan, i % 4 ? 0.6 : 1.4)); t.position.set(-len / 2 + i * len / 16, 0.51, 0); g.add(t); }
  return { g };
}
/** 主城群岛（片头 / 结算共用）：中心雪花 + 四座发号塔，号码牌沿光路汇入 */
function archipelago(root, seed = 7) {
  place(root, island({ r: 11, seed, tiles: true }), 0, 0, 0);
  const ped = mesh(new THREE.CylinderGeometry(2.4, 3, 1.2, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(0, Y + 0.6, 0); root.add(ped);
  const pr = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.07, 8, 6), glowMat(PAL.cyan, 2)); pr.rotation.x = Math.PI / 2; pr.position.set(0, Y + 1.22, 0); root.add(pr);
  const fl = place(root, flake(PAL.cyan, 3.2), 0, Y + 7.5, 0);
  const sats = [[-20, -7], [-13, 13], [15, 12], [21, -8]].map(([x, z], i) => {
    place(root, island({ r: 5, seed: seed + 10 + i, top: 0x3b5a6e, deco: false }), x, -1.5, z);
    const t = place(root, tower({ h: 5 + (i % 2) * 1.5, w: 2.6, d: 2.6, color: [0x3b3f82, 0x463a7e, 0x33437e, 0x3a3570][i], seed: seed * 5 + i }), x, Y - 1.5, z);
    const bm = beam([V(x, Y - 1.5 + t.top + 0.8, z), V(x * 0.55, Y + 12, z * 0.55), V(0, Y + 7.5, 0)], { color: SEGC[i], r: 0.07, k: 1.6 }); root.add(bm.g);
    return { t, bm, col: SEGC[i] };
  });
  const pl = sats.flatMap((s, j) => [0, 1, 2].map((k) => ({ j, k, p: place(root, plate(null, s.col, { w: 1.1, h: 0.7 })) })));
  return { fl, sats, pl };
}
function archUpdate(A, lt) {
  A.fl.g.rotation.set(0, Math.sin(lt * 0.5) * 0.35, lt * 0.2);
  for (const s of A.sats) { s.t.blink(lt); s.bm.flow(lt * 0.8).draw(1); }
  for (const { j, k, p } of A.pl) { const u = (lt * 0.2 + k / 3 + j * 0.13) % 1, q = A.sats[j].bm.at(u); p.at(q.x, q.y - 0.35, q.z).show(Math.min(1, u * 6, (1 - u) * 5)); }
}
/** Silo glow without blow-out: silo.color() pins the liquid at 2.0, so set every glow material directly */
function dimSilo(o, c, k) { o.g.traverse((m) => { if (m.isMesh && m.material.isMeshBasicMaterial && m.material.userData.base) setGlow(m.material, c, k); }); }
/** 右侧 HUD：四段颜色图例 */
function legend(H, px, py, a) {
  if (a <= 0.003) return;
  H.panel(px, py, 460, 66, { accent: H.COL.indigo, a });
  const cols = [H.COL.amber, H.COL.pink, H.COL.indigo, H.COL.cyan];
  ['Time', 'DC', 'Machine', 'Seq'].forEach((n, i) => {
    const x0 = px + 22 + [0, 105, 192, 340][i]; H.x.save(); H.x.globalAlpha = a; H.x.fillStyle = cols[i]; H.x.shadowColor = cols[i]; H.x.shadowBlur = 8; H.x.fillRect(x0, py + 22, 22, 22); H.x.restore();
    H.txt(n, x0 + 32, py + 42, { size: 24, weight: 700, a });
  });
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { A: archipelago(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-10, -4, p), lerp(26, 21, p), lerp(64, 56, p)], [lerp(-19, -17, p), 4, 0], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      archUpdate(s.A, lt);
    },
  },

  // ───────── 规矩：唯一、连续、有序 ─────────
  need: {
    mood: 'calm', stage: 'Rules · Unique, Consecutive, Ordered',
    build(K) {
      place(K.root, island({ r: 13, seed: 3, tiles: true }), 0, 0, 0);
      const tw = place(K.root, tower({ h: 7, w: 3.4, d: 3.4, color: 0x3a3f7a, seed: 71 }), 0, Y, -8);
      const xN = (n) => -6 + (n - 10) * 1.7, z1 = -0.8, z2 = 3.6;
      const rows = [z1, z2].map((z) => { const g = slab(11.4, 2.4, PAL.indigo); place(K.root, g, -1.8, Y, z); return g; });
      const fount = Array.from({ length: 8 }, (_, i) => place(K.root, plate(null, SEGC[i % 4], { w: 1.0, h: 0.66 })));
      const r1 = [10, 12, 15].map((n) => place(K.root, plate(String(n), PAL.cyan)));
      const gaps = [11, 13, 14].map((n) => ({ r: place(K.root, ring(0.5, { color: PAL.red, w: 0.07, k: 1.8 }), xN(n), Y + 0.55, z1), l: place(K.root, label(String(n), { size: 0.58, color: '#ff9aa6', bg: null, font: MONO }), xN(n), Y + 1.0, z1) }));
      const r2 = [10, 10, 11].map((n) => place(K.root, plate(String(n), PAL.cyan)));
      const v1 = place(K.root, label('✓ unique  ✓ increasing  ✗ consecutive', { size: 0.66, color: '#ffffff', border: PAL.indigo }), xN(12.5), Y + 3.0, z1);
      const v2 = place(K.root, label('✗ collision', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), xN(10) + 0.3, Y + 2.2, z2 + 0.4);
      const boom = place(K.root, burst({ color: PAL.red, n: 26, spread: 2, up: 2.4 }), xN(10), Y + 1.4, z2);
      const req = ['unique IDs', 'roughly sortable by time', 'sixty-four bits, over', 'ten thousand per second'].map((ph) => K.say(ph, -0.2));
      return { tw, rows, fount, r1, gaps, r2, v1, v2, boom, xN, z1, z2, req, t10: K.say('Ten, twelve, fifteen', -0.3), tGap: K.say('but not consecutive'), tDup: K.say('Ten, ten, eleven', -0.3), tOK: K.say("We don't need consecutive"), t3: K.say('unique, consecutive, and ordered') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(5, -1, p), lerp(15, 10.5, p), lerp(27, 17.5, p)], [lerp(0.5, 0.8, p), lerp(3.6, 1.8, p), lerp(-3, 1.2, p)], 38);
      K.fx.dof(0.52, 0.22, 2.2);
      s.tw.blink(lt); s.tw.load(0.7 + 0.3 * Math.sin(lt * 5) ** 2);
      const fa = 1 - P(lt, s.t10 - 1.2, s.t10);
      s.fount.forEach((f, i) => { const u = (lt * 0.45 + i / 8) % 1, a = i * 0.785 + 0.3; f.at(Math.cos(a) * u * 6.5, Y + 7.6 + hop(u) * 4 + u * 1.5, -8 + Math.sin(a) * u * 4).show(Math.min(1, u * 6, (1 - u) * 4) * 0.8 * fa); f.g.rotation.y = u * 4; });
      const rest = Y + 0.52, drop = (pl, t0, x, z, yy = rest) => { const k = P(lt, t0, t0 + 0.55); pl.at(x, lerp(yy + 6, yy, eIn(k)), z).show(lt > t0 ? 1 : 0); return k; };
      const ok = eOut(P(lt, s.tOK, s.tOK + 0.6));
      [10, 12, 15].forEach((n, i) => { drop(s.r1[i], s.t10 + i * 0.5, s.xN(n), s.z1); s.r1[i].tint(PAL.cyan).tint(new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.lime), ok), 2 + ok); });
      const ga = pulse(lt, s.tGap - 0.2, s.tOK + 0.3, 0.3);
      s.gaps.forEach((g, i) => { g.r.show(ga * (0.85 + 0.15 * Math.sin(lt * 6 + i))); g.l.show(ga); });
      s.v1.set(ok > 0.5 ? '✓ unique + ordered: passes' : '✓ unique  ✓ increasing  ✗ consecutive', ok > 0.5 ? '#e6ffd6' : '#ffffff'); s.v1.show(eOut(P(lt, s.tGap, s.tGap + 0.5)));
      // 第二排：10 砸在 10 上
      const tc = s.tDup + 1.0;
      drop(s.r2[0], s.tDup - 0.1, s.xN(10), s.z2);
      if (lt < tc) drop(s.r2[1], s.tDup + 0.45, s.xN(10), s.z2, rest + 1.0);
      else { const k = P(lt, tc, tc + 0.9); s.r2[1].at(s.xN(10) - eOut(k) * 1.6, rest + 1.0 + hop(k) * 1.0 - eIn(P(lt, tc + 0.5, tc + 1.2)) * 1.0, s.z2 + eOut(k) * 0.8).show(1 - P(lt, tc + 0.9, tc + 1.3)); s.r2[1].inner.rotation.z = eOut(k) * 0.8; }
      if (lt < tc) s.r2[1].inner.rotation.z = 0;
      drop(s.r2[2], s.tDup + 1.3, s.xN(11), s.z2);
      const hot = lt > tc ? 1 : 0;
      s.r2[0].tint(hot ? PAL.red : PAL.cyan, 2 + hot); s.r2[1].tint(hot ? PAL.red : PAL.cyan, 2 + hot); s.r2[2].tint(PAL.cyan);
      s.boom.play(P(lt, tc, tc + 1.0)); s.v2.show(eOut(P(lt, tc, tc + 0.4)));
      s.rows[0].userData.glow(0.5 + 0.5 * ok, ok > 0.5 ? PAL.lime : PAL.indigo); s.rows[1].userData.glow(0.5 + 0.5 * hot * pulse(lt, tc, tc + 1.6, 0.2), hot ? PAL.red : PAL.indigo);
      K.cam.shake(0.18 * pulse(lt, tc, tc + 0.5, 0.1));
    },
    hud(s, lt, d, H, K) {
      const items = [['Unique: no repeats', H.COL.ink], ['Roughly sorted by time', H.COL.ink], ['Fits in 64 bits', H.COL.ink], ['Over 10,000 per second', H.COL.ink]];
      const a = eOut(P(lt, s.req[0], s.req[0] + 0.5)) * (1 - eIn(P(lt, s.t10 - 0.6, s.t10)));
      H.card(1330, 320, 530, { tag: 'REQUIREMENTS', title: 'The Rules', lines: items.filter((_, i) => lt >= s.req[i]), color: H.COL.cyan, a, size: 26 });
      const b = eOut(P(lt, s.tGap + 0.4, s.tGap + 1.0)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 320, 530, { tag: 'THREE WORDS', title: 'Unique ≠ Gapless ≠ Ordered', lines: [['Unique: no duplicates', H.COL.ink], ['Consecutive: no gaps', H.COL.mute], ['Ordered: size reflects order', H.COL.ink]], color: H.COL.indigo, a: b, size: 25 });
    },
  },

  // ───────── 方案一：多主自增 ─────────
  multi: {
    portrait: { view: { cx: 420 } }, // 竖屏取景
    mood: 'action', stage: 'Option 1 · Multi-Master',
    build(K) {
      place(K.root, island({ r: 14, seed: 5, tiles: true }), 0, 0, 0);
      const A = place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.cyan }), 9, Y, -3.4), B = place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.indigo }), 9, Y, 3.4);
      const Cs = place(K.root, silo({ r: 1.3, h: 3.0, color: PAL.lime }), 12.8, Y, -0.5);
      const la = place(K.root, label('A: 1, 3, 5 … step 2', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), 9, Y + 5.0, -3.4);
      const lb = place(K.root, label('B: 2, 4, 6 … step 2', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 8.6, Y + 0.2, 5.8);
      const lc = place(K.root, label('Add C · step becomes 3?', { size: 0.6, color: '#e6ffd6', border: PAL.lime }), 13.4, Y + 4.4, -0.5);
      const belt = slab(13, 2.2, PAL.cyan); place(K.root, belt, -1.6, Y, 0);
      const stripes = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 1.9), glowMat(PAL.cyan, 0.8)); K.root.add(m); return m; });
      const tA = K.say('A issues one', -0.5), tF = K.say('But A is already at', -0.2), t20 = K.say('B is still at twenty', 0.2), t23 = K.say("B's next number", -0.3), tHit = K.say('Collision!', -0.15);
      const E = [];
      [1, 2, 3, 4, 5, 6].forEach((n, i) => E.push({ n, src: i % 2, t: tA + i * 0.85 }));
      [97, 99, 101].forEach((n, i) => E.push({ n, src: 0, t: tF + i * 0.85 }));
      E.push({ n: 20, src: 1, t: Math.max(t20, tF + 3 * 0.85) });
      E.push({ n: 23, src: 1, t: t23, hold: true });
      E.forEach((e) => (e.p = place(K.root, plate(String(e.n), e.src ? PAL.indigo : PAL.cyan, { w: 1.25 }))));
      const ghost = place(K.root, plate('23', PAL.cyan, { w: 1.25 }));
      const gl = place(K.root, label('A issued 23 long ago', { size: 0.58, color: '#cff6ff', bg: 'rgba(10,30,50,0.85)', border: PAL.cyan }), 0, 0, 0);
      const l20 = place(K.root, label('20 came later, yet it is smaller than 101', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 0, 0, 0);
      const lhit = place(K.root, label('✗ Collision!', { size: 0.85, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 4.2, Y + 3.6, 0);
      const ff = place(K.root, label('▸▸ Fast-forward', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 9, Y + 6.6, -3.4);
      const boom = place(K.root, burst({ color: PAL.red, n: 28, spread: 2.4, up: 2.6 }), 4.2, Y + 1.2, 0);
      return { A, B, Cs, la, lb, lc, belt, stripes, E, ghost, gl, l20, lhit, ff, boom, tA, tF, t20, t23, tHit, tC: K.say('Add a third database', -0.2), tGh: K.say('A issued that long ago', -0.4), tCmp: K.say("Bigger doesn't mean later") };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, -0.5, p), lerp(13, 12, p), lerp(28, 25.5, p)], [lerp(1.2, 0.8, p), 2.0, 0], 38);
      K.fx.dof(0.52, 0.24, 2.0);
      s.stripes.forEach((m, k) => m.position.set(4.6 - ((k * 1.1 + lt * 1.5) % 12.6), Y + 0.53, 0));
      const entry = V(4.2, Y + 0.52, 0), v = -1.5, xEnd = -7.6;
      let emitA = 0, emitB = 0;
      for (const e of s.E) {
        const k = lt - e.t, src = e.src ? s.B : s.A, sz = e.src ? 3.4 : -3.4;
        if (k < 0) { e.p.show(0); continue; }
        if (k < 0.7) { const u = eIO(k / 0.7); e.p.at(lerp(9, entry.x, u), lerp(Y + 3.8, entry.y, u) + hop(u) * 2.0, lerp(sz, 0, u)).show(eBack(P(k, 0, 0.25))); if (e.src) emitB = Math.max(emitB, 1 - k / 0.7); else emitA = Math.max(emitA, 1 - k / 0.7); }
        else if (e.hold) e.p.at(entry.x, entry.y, 0).show(1);
        else { const x = entry.x + (k - 0.7) * v; e.p.at(x, entry.y, 0).show(1 - P(-x, -xEnd - 0.8, -xEnd)); }
        e.p.tint(e.hold && lt > s.tHit ? PAL.red : e.n === 20 && lt > s.tCmp ? PAL.amber : e.src ? PAL.indigo : PAL.cyan, 2.2);
      }
      s.A.fill(0.4 + 0.5 * P(lt, s.tF, s.tF + 2)); s.B.fill(0.35);
      dimSilo(s.A, PAL.cyan, 0.7 + emitA * 0.35); dimSilo(s.B, PAL.indigo, 0.7 + emitB * 0.35); dimSilo(s.Cs, PAL.lime, 0.65);
      s.ff.show(pulse(lt, s.tF - 0.3, s.tF + 2.4, 0.25));
      // 20 的提示
      const e20 = s.E.find((e) => e.n === 20); s.l20.g.position.copy(e20.p.g.position).add(V(0, 2.3, 0)); s.l20.show(pulse(lt, s.tCmp, s.tC + 0.2, 0.3) * (e20.p.g.visible ? 1 : 0));
      // 第三台 C 升起；B 改步长
      const cr = eBack(P(lt, s.tC, s.tC + 0.9)); s.Cs.g.visible = cr > 0.02; s.Cs.g.scale.set(1, Math.max(0.01, cr), 1); s.Cs.fill(0.2); s.lc.show(eOut(P(lt, s.tC + 0.5, s.tC + 1.0)));
      s.la.show(1); s.lb.show(1); s.lb.set(lt > s.t23 ? 'B: 20 → 23 → 26 … step 3' : 'B: 2, 4, 6 … step 2', lt > s.t23 ? '#e6ffd6' : '#e0e1ff');
      // 历史里的 23 从 A 升起，撞上 B 的 23
      const gk = P(lt, s.tGh, s.tHit);
      if (lt > s.tGh && lt < s.tHit + 1.4) {
        const u = eIO(gk), x = lerp(9, entry.x, u), y = lerp(Y + 4.2, entry.y + 1.0, u) + hop(u) * 2.6, z = lerp(-3.4, 0, u);
        const after = P(lt, s.tHit, s.tHit + 1.0);
        s.ghost.at(x - eOut(after) * 1.4, y + hop(after) * 1.2 - eIn(after) * 0.6, z - eOut(after) * 0.6).show(1 - P(lt, s.tHit + 0.9, s.tHit + 1.4)).tint(lt > s.tHit ? PAL.red : PAL.cyan, 2.4);
        s.gl.g.position.set(x, y + 1.6, z); s.gl.show(pulse(lt, s.tGh + 0.2, s.tHit, 0.2));
      } else { s.ghost.show(0); s.gl.show(0); }
      s.boom.play(P(lt, s.tHit, s.tHit + 1.0)); s.lhit.show(eOut(P(lt, s.tHit, s.tHit + 0.4)));
      K.cam.shake(0.22 * pulse(lt, s.tHit, s.tHit + 0.6, 0.1)); K.fx.flash(1, 0.2, 0.3, 0.2 * pulse(lt, s.tHit, s.tHit + 0.4, 0.1));
      s.belt.userData.glow(0.6);
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const lines = [['✓ Same step, no collisions', H.COL.lime]];
      if (lt > s.tCmp) lines.push(['✗ Bigger ≠ later', H.COL.red]);
      if (lt > s.tC) lines.push(['✗ Resizing means re-stepping', H.COL.red]);
      if (lt > s.tHit + 0.6) lines.push(['✗ Hard to scale across DCs', H.COL.red]);
      H.card(52, 330, 500, { tag: 'MULTI-MASTER', title: 'Offset starts, step k', lines, color: H.COL.cyan, a: eOut(P(lt, s.tA + 1.5, s.tA + 2.1)) * out, size: 25 });
    },
  },

  // ───────── 方案二：UUID ─────────
  uuid: {
    mood: 'action', stage: 'Option 2 · UUID',
    build(K) {
      place(K.root, island({ r: 13, seed: 12, tiles: true }), 0, 0, 0);
      const tws = [-8, 0, 8].map((x, i) => place(K.root, tower({ h: 4.2 + (i % 2), w: 2.6, d: 2.6, color: [0x463a7e, 0x3b3f82, 0x33437e][i], seed: 90 + i }), x, Y, -9));
      const sk = place(K.root, socket(6.4), -3.2, Y, 3.2);
      const lsk = place(K.root, label('64-bit slot', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), -3.2, Y - 0.2, 4.8);
      const lfree = place(K.root, label('Each makes its own · no coordination', { size: 0.62, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), 0, Y + 7.2, -9);
      const mini = Array.from({ length: 9 }, (_, i) => place(K.root, rod(i + 1)));
      const r1 = place(K.root, rod(11)), rv = place(K.root, rod(17, true));
      const sorts = [rod(21), rod(22), rod(23)].map((r) => place(K.root, r));
      const vals = ['f3a9…', '07c1…', 'b25e…'], ord = [1, 2, 0]; // 按值排序后：07c1(②) b25e(③) f3a9(①)
      const sl = vals.map((v, i) => place(K.root, label(`${'①②③'[i]} ${v}`, { size: 0.6, color: '#ffe0f4', bg: 'rgba(40,10,40,0.85)', border: PAL.pink, font: MONO })));
      const lsort = place(K.root, label('Sorted by value: ② ③ ①  ✗ not creation order', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 1.2, Y + 6.9, 0.5);
      const lover = place(K.root, label('64 bits too many', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 3.2, Y + 2.6, 3.2);
      const lv7 = place(K.root, label('UUIDv7: first 48 bits are time', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -4.0, Y + 3.0, 3.2);
      return { tws, sk, lsk, lfree, mini, r1, rv, sorts, sl, ord, lsort, lover, lv7, tGen: K.say('Every server makes its own', -0.3), t128: K.say("But it's one hundred twenty-eight bits", -0.4), tNo: K.say("It simply won't fit", -0.2), tRand: K.say('Random UUIDs', -0.3), tV7: K.say('And UUID version seven', -0.2), tNo2: K.say('is still one hundred twenty-eight bits', -0.2) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 1.5, p), lerp(10, 9, p), lerp(25, 22, p)], [lerp(-0.5, 0.5, p), 3.6, 0], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      s.tws.forEach((t, i) => { t.blink(lt + i); t.load(0.7 + 0.3 * Math.sin(lt * 4 + i * 2) ** 2); });
      // 三座塔各自往天上抛 UUID（小尺寸）
      s.mini.forEach((r, i) => { const j = i % 3, u = (lt * 0.42 + i * 0.37) % 1, on = lt > s.tGen - 0.5 && lt < s.t128 + 1; const tx = [-8, 0, 8][j]; r.at(tx + (rnd(i) - 0.5) * 2 * u, Y + 5.5 + u * 5, -9 + u * 1.5).show(on ? Math.min(1, u * 5, (1 - u) * 4) * 0.3 : 0); r.g.rotation.y = 0.3 * (j - 1); });
      s.lfree.show(pulse(lt, s.tGen, s.t128 + 0.6, 0.3));
      const seat = V(0, Y + 0.85, 3.2); // 棒的左端对齐槽的左端：棒中心 x=0
      const fly = (r, t0, t1, from) => { const k = eIO(P(lt, t0, t1)); r.at(lerp(from[0], seat.x, k), lerp(from[1], seat.y, k) + hop(k) * 3, lerp(from[2], seat.z, k)); return k; };
      // 第一根：装不下
      if (lt > s.t128 && lt < s.tRand + 0.6) { fly(s.r1, s.t128, s.t128 + 1.2, [0, Y + 5.5, -9]); const out = P(lt, s.tRand - 0.4, s.tRand + 0.4); s.r1.g.position.y += eIn(out) * 3; s.r1.show(1 - out).over(lt > s.tNo); } else s.r1.show(0);
      // 三根随机 UUID：按生成顺序排好，再按数值重排
      const sa = pulse(lt, s.tRand, s.tV7 + 0.2, 0.35), sk = eIO(P(lt, s.tRand + 1.4, s.tRand + 2.4));
      s.sorts.forEach((r, i) => { const rank = s.ord.indexOf(i), yy = Y + 5.4 - lerp(i, rank, sk) * 1.35; r.at(1.2, yy, 0.5).show(sa); s.sl[i].g.position.set(-6.8, yy, 0.8); s.sl[i].show(sa); });
      s.lsort.show(sa * eOut(P(lt, s.tRand + 2.4, s.tRand + 2.9)));
      // UUIDv7：仍是 128 位
      if (lt > s.tV7) { fly(s.rv, s.tV7, s.tV7 + 1.2, [8, Y + 5.5, -9]); s.rv.show(1).over(lt > s.tNo2); } else s.rv.show(0);
      s.lv7.show(eOut(P(lt, s.tV7 + 1.1, s.tV7 + 1.6)));
      s.lover.show(Math.max(pulse(lt, s.tNo, s.tRand + 0.2, 0.25), eOut(P(lt, s.tNo2, s.tNo2 + 0.4))));
      s.lsk.show(1);
      const jolt = pulse(lt, s.tNo, s.tNo + 0.4, 0.1) + pulse(lt, s.tNo2, s.tNo2 + 0.4, 0.1); K.cam.shake(0.15 * jolt);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tNo2 + 0.6, s.tNo2 + 1.2)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'UUID · 128 BITS', title: 'No coordination, too wide', lines: [['✓ Generated locally, scales', H.COL.lime], ['✗ 128 bits, over the 64 limit', H.COL.red], ['✗ Random ones not time-sorted', H.COL.red]], color: H.COL.pink, a, size: 25 });
    },
  },

  // ───────── 方案三：票据服务器 ─────────
  ticket: {
    portrait: { view: { w: 1450, cx: 500 } }, // 竖屏取景
    mood: 'action', stage: 'Option 3 · Ticket Server',
    build(K) {
      place(K.root, island({ r: 13, seed: 14, tiles: true }), 0, 0, 0);
      const tw = place(K.root, tower({ h: 6.5, w: 4.2, d: 4.2, color: 0x4a3a7e, seed: 31 }), 0, Y, 0);
      const disp = mesh(new RoundedBoxGeometry(2.4, 1.2, 0.8, 3, 0.15), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })); disp.position.set(0, Y + 2.0, 2.4); K.root.add(disp);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.1), glowMat(PAL.amber, 2.6)); slot.position.set(0, Y + 2.0, 2.82); K.root.add(slot);
      const cnt = place(K.root, label('№ 1000', { size: 0.9, color: '#ffe7b0', border: PAL.amber, font: MONO }), 0, Y + 8.3, 0);
      const ghosts = [-8, 4.5].map((x, i) => place(K.root, tower({ h: 4.4, w: 2.8, d: 2.8, color: 0x5a3a7e, seed: 33 + i }), x, Y, -5));
      const gq = ['Sync?', 'Conflicts?'].map((t, i) => place(K.root, label(t, { size: 0.7, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), i ? 4.5 : -8, Y + 6.0, -5));
      const sparks = place(K.root, burst({ color: PAL.red, n: 40, spread: 4, up: 4 }), 0, Y + 6, 0);
      const lfail = place(K.root, label('✗ Single point of failure', { size: 0.95, color: '#ffd1d6', bg: 'rgba(80,10,24,0.92)', border: PAL.red }), 0, Y + 8.3, 0);
      const dirs = [-2.1, -0.75, 0.75, 2.1]; // 来自四个方向（方位角，弧度）
      const tS = K.say('Everyone comes here', -1.6), tFail = K.say('When the machine breaks', 0.2);
      const R = [];
      for (let i = 0; i < 14; i++) { const arrive = tS + 1.4 + i * 0.62; R.push({ a: dirs[i % 4] + (rnd(i) - 0.5) * 0.25, arrive, served: arrive < tFail - 0.1, n: 1001 + i }); }
      const q = [0, 0, 0, 0]; R.forEach((r, i) => { if (!r.served) r.q = q[i % 4]++; });
      R.forEach((r) => { r.b = place(K.root, bit({ color: PAL.cyan, scale: 1.1 })); r.p = place(K.root, plate(String(r.n), PAL.amber, { w: 1.25, h: 0.8, size: 0.55 })); r.qm = place(K.root, label('?', { size: 0.75, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red })); });
      return { tw, slot, cnt, ghosts, gq, sparks, lfail, R, tS, tFail, tAll: K.say('nobody gets a number'), tMulti: K.say('Add more machines', -0.2), tSimple: K.say("It's simple") };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, 3.4, 0], lerp(-24, 14, p), 27, lerp(30, 27, p), 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const dead = lt > s.tFail, dk = P(lt, s.tFail, s.tFail + 0.6);
      s.tw.hot(dk).load(dead ? 0.08 + 0.3 * pulse(lt, s.tFail, s.tFail + 0.5, 0.1) : 0.9); s.tw.blink(dead ? lt * 4 : lt);
      setGlow(s.slot.material, dead ? PAL.red : PAL.amber, dead ? 1.2 : 2.6);
      s.sparks.play(P(lt, s.tFail, s.tFail + 1.4));
      K.cam.shake(0.3 * pulse(lt, s.tFail, s.tFail + 0.8, 0.1)); K.fx.flash(1, 0.15, 0.25, 0.25 * pulse(lt, s.tFail, s.tFail + 0.4, 0.1));
      let last = 1000;
      for (const r of s.R) {
        const ca = Math.cos(r.a), sa = Math.sin(r.a), stopR = 3.8 + (r.served ? 0 : r.q * 1.5), t0 = r.arrive - 1.4;
        const k = lt - t0; r.qm.show(0);
        if (k < 0) { r.b.show(0); r.p.show(0); continue; }
        const rad = (rr) => [sa * rr, ca * rr];
        if (lt < r.arrive || !r.served) {
          const rr = lerp(12, stopR, eOut(P(k, 0, 1.4))), [x, z] = rad(rr);
          const red = !r.served && lt > Math.max(r.arrive, s.tFail) ? 1 : 0;
          r.b.at(x, Y + (k < 1.4 ? hop((k * 2.6) % 1) * 0.3 : 0), z).look(0, 0).tint(red ? PAL.red : PAL.cyan, red ? 0.45 : 0.32).squash(1).show(eBack(P(k, 0, 0.3)));
          r.p.show(0);
          if (red) { r.qm.g.position.set(x, Y + 2.0 + Math.sin(lt * 4 + r.n) * 0.1, z); r.qm.show(eOut(P(lt, Math.max(r.arrive, s.tFail), Math.max(r.arrive, s.tFail) + 0.4))); }
          continue;
        }
        // 取到号：号码牌从出票口弹出，落到头顶，然后离开
        last = r.n;
        const k2 = lt - r.arrive, aa = r.a + 0.5 * eIO(P(k2, 0.6, 1.6)), rr1 = lerp(stopR, 12, eIO(P(k2, 0.6, 2.6))), x1 = Math.sin(aa) * rr1, z1 = Math.cos(aa) * rr1;
        r.b.at(x1, Y + (k2 > 0.6 ? hop((k2 * 2.6) % 1) * 0.3 : 0), z1).look(k2 > 0.6 ? x1 * 2 : 0, k2 > 0.6 ? z1 * 2 : 0).tint(k2 > 0.3 ? PAL.lime : PAL.cyan, 0.4).show(1 - P(k2, 2.2, 2.6));
        const pk = eOut(P(k2, 0, 0.45));
        r.p.at(lerp(0, x1, pk), lerp(Y + 2.0, Y + 1.25, pk) + hop(pk) * 1.6, lerp(2.9, z1, pk)).show(1 - P(k2, 2.2, 2.6)); r.p.g.rotation.y = r.a;
      }
      s.cnt.set(`№ ${last}`); s.cnt.show(1 - P(lt, s.tFail, s.tFail + 0.3)); s.lfail.show(eOut(P(lt, s.tFail + 0.2, s.tFail + 0.6)));
      const gm = eBack(P(lt, s.tMulti, s.tMulti + 0.9));
      s.ghosts.forEach((g, i) => { g.g.visible = gm > 0.02; g.g.scale.set(1, Math.max(0.01, gm), 1); g.hot(0.4 + 0.3 * Math.sin(lt * 5 + i)); g.blink(lt); });
      s.gq.forEach((l, i) => l.show(eOut(P(lt, s.tMulti + 0.7 + i * 0.3, s.tMulti + 1.1 + i * 0.3))));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const lines = [['✓ Simple, numeric IDs', H.COL.lime]];
      if (lt > s.tFail) lines.push(['✗ Single point of failure', H.COL.red]);
      if (lt > s.tMulti) lines.push(['✗ More servers: sync and conflicts', H.COL.red]);
      H.card(1330, 330, 530, { tag: 'TICKET SERVER', title: 'One machine for all', lines, color: H.COL.amber, a: eOut(P(lt, s.tSimple - 0.2, s.tSimple + 0.4)) * out, size: 25 });
    },
  },

  // ───────── 方案四：雪花算法的 64 位 ─────────
  bits: {
    portrait: { view: { w: 1100, cy: 700 } }, // 竖屏取景
    mood: 'calm', stage: 'Option 4 · Snowflake',
    build(K) {
      place(K.root, island({ r: 16, seed: 21, tiles: true }), 0, 0, -3);
      const fl = place(K.root, flake(PAL.cyan, 2.6), 0, Y + 8.6, -12);
      const row = bitRow(64); K.root.add(row.g);
      const counts = [1, 41, 5, 5, 12];
      const names = ['Sign · 1 bit', 'Timestamp · 41 bits (ms)', 'Datacenter · 5', 'Machine · 5', 'Sequence · 12 bits'];
      const below = [false, false, true, false, true];
      const L = names.map((n, i) => place(K.root, label(n, { size: 0.64, color: '#ffffff', border: ROWC[i] }), 0, 0, 0));
      const zero = place(K.root, label('0', { size: 0.62, color: '#ffffff', bg: null, font: MONO }), 0, 0, 0);
      const hi = place(K.root, label('high', { size: 0.56, color: '#a9a6d6', bg: null }), 0, 0, 0), lo = place(K.root, label('low', { size: 0.56, color: '#a9a6d6', bg: null }), 0, 0, 0);
      const tS = ['One sign bit', 'Forty-one bits', 'Five bits of datacenter', 'Five bits of machine', 'Twelve bits of sequence'].map((ph) => K.say(ph, -0.15));
      return { fl, row, counts, L, below, zero, hi, lo, tS, tSplit: K.say('It splits sixty-four bits', -0.3), tHigh: K.say('Time sits in the highest bits', -0.2), tBig: K.say('bigger means later') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 2, p), lerp(8.6, 8.0, p), lerp(27.5, 26.5, p)], [lerp(-0.4, 0.4, p), 3.8, 0], 40);
      K.fx.dof(0.5, 0.3, 1.6);
      s.fl.g.rotation.set(0, Math.sin(lt * 0.5) * 0.3, lt * 0.15);
      const sep = eIO(P(lt, s.tSplit, s.tSplit + 1.2)), by = Y + 3.2, c = s.counts;
      const hiT = pulse(lt, s.tHigh, d - 0.3, 0.3);
      for (let i = 0; i < 64; i++) {
        const sg = segOf(i, c), a0 = segStart(sg, c), t0 = s.tS[sg] + (i - a0) * 0.015, lit = lt >= s.tS[sg];
        const wave = hop(P(lt, t0, t0 + 0.4));
        const k = lit ? 0.85 + 0.45 * pulse(lt, s.tS[sg], s.tS[sg] + 1.2, 0.2) + (sg === 1 ? 0.35 * hiT * (0.6 + 0.4 * Math.sin(lt * 5 - i * 0.3)) : 0) : 0.3;
        s.row.set(i, rowX(i, c, sep), by + wave * 0.8 + (sg === 1 ? hiT * 0.35 : 0), 0, lit ? ROWC[sg] : 0x8f8dc0, k, eBack(P(lt, 0.3 + i * 0.022, 0.65 + i * 0.022)));
      }
      s.row.done();
      s.L.forEach((l, i) => { const x = segMid(i, c, sep); l.g.position.set(i === 0 ? x - 0.6 : x, PORTRAIT ? by + [-1.15, 1.75, -1.15, 1.75, -2.3][i] : s.below[i] ? by - 1.15 : by + 1.75, 0.4); l.show(eOut(P(lt, s.tS[i], s.tS[i] + 0.4))); });
      s.zero.g.position.set(rowX(0, c, sep), by + 0.36, 0.45); s.zero.show(eOut(P(lt, s.tS[0] + 0.3, s.tS[0] + 0.7)));
      const ea = eOut(P(lt, s.tSplit, s.tSplit + 0.6));
      s.hi.g.position.set(rowX(0, c, sep) - 1.2, by - 0.0, 0.4); s.hi.show(ea); s.lo.g.position.set(rowX(63, c, sep) + 1.2, by, 0.4); s.lo.show(ea);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tBig - 0.3, s.tBig + 0.3)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 650, 530, { tag: 'ORDER', title: 'Time on top → rough order', lines: [['Later time, bigger number', H.COL.ink], ['Clock skew: no strict global order', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 为什么不重复 ─────────
  compose: {
    mood: 'calm', stage: 'Why No Duplicates',
    build(K) {
      place(K.root, island({ r: 9, seed: 23, tiles: true }), 0, 0, 2);
      place(K.root, island({ r: 5.5, seed: 24, top: 0x3b5a6e, deco: false }), -9, -1.5, -13);
      place(K.root, island({ r: 4.5, seed: 25, top: 0x4a3f6e, deco: false }), 8, -1.5, -13);
      const src = [[-11, -13.5], [-7, -12], [8, -13]].map(([x, z], i) => ({ x, z, t: place(K.root, tower({ h: 5.5, w: 2.6, d: 2.6, color: [0x3b3f82, 0x33437e, 0x463a7e][i], seed: 120 + i }), x, Y - 1.5, z) }));
      const sl = ['DC1 · M1', 'DC1 · M2', 'DC2 · M1'].map((t, i) => place(K.root, label(t, { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), src[i].x, Y + 6.0, src[i].z));
      // 四组对比：[上方来源, 上方值, 下方来源, 下方值, 不同的段]
      const B = [
        [0, ['t1000', 'dc1', 'm1', 's0'], 2, ['t1000', 'dc2', 'm1', 's0'], 1],
        [0, ['t1001', 'dc1', 'm1', 's0'], 1, ['t1001', 'dc1', 'm2', 's0'], 2],
        [0, ['t1002', 'dc1', 'm1', 's0'], 0, ['t1003', 'dc1', 'm1', 's0'], 0],
        [0, ['t1004', 'dc1', 'm1', 's0'], 0, ['t1004', 'dc1', 'm1', 's1'], 3],
      ];
      const tb = ['Different datacenter', 'Different machine', 'New millisecond', 'Same millisecond, the sequence'].map((ph) => K.say(ph, -0.5));
      const bars = B.map(([sa, va, sb, vb]) => [place(K.root, idBar(va)), place(K.root, idBar(vb))]);
      const ne = B.map(() => place(K.root, label('≠', { size: 0.95, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', border: PAL.lime })));
      return { src, sl, B, tb, bars, ne, tAll: K.say('Any field differs', -0.2) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1.5, 1.5, p), lerp(9.5, 9, p), lerp(24, 22, p)], [0, 3.6, -2], 40);
      K.fx.dof(0.5, 0.28, 1.8);
      let emit = [0, 0, 0];
      const pos = [V(0, Y + 3.3, 3.5), V(0, Y + 1.5, 3.5)];
      s.B.forEach(([sa, , sb, , df], i) => {
        const t0 = s.tb[i], t1 = s.tb[i + 1] ?? 999, vis = lt > t0 - 0.2 && lt < t1;
        [sa, sb].forEach((si, j) => {
          const bar = s.bars[i][j], k = eIO(P(lt, t0 + j * 0.25, t0 + j * 0.25 + 0.9)), sr = s.src[si];
          if (!vis) { bar.show(0); return; }
          const from = V(sr.x, Y - 1.5 + 6.2, sr.z), to = pos[j];
          bar.at(lerp(from.x, to.x, k), lerp(from.y, to.y, k) + hop(k) * 3, lerp(from.z, to.z, k)).show(lerp(0.4, 1, k) * (1 - P(lt, t1 - 0.3, t1)));
          if (k < 1 && k > 0) emit[si] = Math.max(emit[si], 1 - k);
          // 不同的那一段高亮；最后一组时四段轮流点亮
          const hk = P(lt, t0 + 1.0, t0 + 1.4);
          const roll = i === 3 && lt > s.tAll ? Math.floor((lt - s.tAll) * 2.2) % 4 : -1;
          bar.hi([0, 1, 2, 3].map((q) => (q === df ? lerp(0.5, 1.2, hk) : roll === q ? 1.1 : lerp(0.5, 0.12, hk))));
        });
        const n = s.ne[i]; n.g.position.set(s.bars[i][0].segs[df].cx, Y + 2.85, 3.95); n.show(vis ? eBack(P(lt, t0 + 1.0, t0 + 1.4)) * (1 - P(lt, t1 - 0.3, t1)) : 0);
      });
      s.src.forEach((r, i) => { r.t.blink(lt + i); r.t.load(0.6 + emit[i] * 0.8); });
      s.sl.forEach((l) => l.show(1));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      legend(H, 1420, 330, eOut(P(lt, 0.8, 1.4)) * out);
      const txt = ['DC differs', 'Machine differs', 'Millisecond differs', 'Sequence differs'], cols = [H.COL.pink, H.COL.indigo, H.COL.amber, H.COL.cyan];
      const pa = eOut(P(lt, s.tb[0] + 0.9, s.tb[0] + 1.4)) * out; H.panel(1420, 410, 460, 290, { accent: H.COL.indigo, a: pa });
      s.tb.forEach((t, i) => { const a = eOut(P(lt, t + 0.9, t + 1.4)) * out; H.txt(`${'①②③④'[i]} ${txt[i]}`, 1444, 450 + i * 50, { size: 28, weight: 700, color: cols[i], a }); });
      const b = eOut(P(lt, s.tAll, s.tAll + 0.5)) * out;
      H.txt('Any field differs → ID differs', 1444, 670, { size: 30, weight: 800, color: H.COL.lime, a: b, glow: 12 });
    },
  },

  // ───────── 首领：克隆机器号 ─────────
  twin: {
    mood: 'boss', stage: 'Boss · Cloned Machine ID',
    build(K) {
      place(K.root, island({ r: 14, seed: 27, top: 0x4a2f4e }), 0, 0, 0);
      const T = [-6, 6].map((x, i) => place(K.root, tower({ h: 6, w: 3.2, d: 3.2, color: 0x3b3f82, seed: 140 }), x, Y, -3));
      const tl = [-6, 6].map((x) => place(K.root, label('DC3 · M7', { size: 0.66, color: '#e0e1ff', border: PAL.indigo }), x, Y + 8.4, -3));
      const cl = place(K.root, ring(2.6, { color: PAL.pink, w: 0.14, k: 2.4 }), 6, Y + 0.05, -3);
      const up = place(K.root, idBar(['t1000', 'dc3', 'm7', 's0'])), dn = place(K.root, idBar(['t1000', 'dc3', 'm7', 's0']));
      const eq = [0, 1, 2, 3].map(() => place(K.root, label('=', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red })));
      const lsame = place(K.root, label('✗ The same ID!', { size: 0.95, color: '#ffd1d6', bg: 'rgba(80,10,24,0.92)', border: PAL.red }), 0, Y + 5.6, 3.5);
      const boom = place(K.root, burst({ color: PAL.red, n: 40, spread: 4, up: 3 }), 0, Y + 3, 3.5);
      const reg = place(K.root, silo({ r: 1.4, h: 3.0, color: PAL.amber }), 0, Y, -8.5);
      const rl = place(K.root, label('Registry · Lease', { size: 0.64, color: '#ffe7b0', border: PAL.amber }), 0, Y + 4.4, -8.5);
      const coins = [0, 1].map(() => place(K.root, coin()));
      const cl2 = [place(K.root, label('7', { size: 0.6, color: '#ffe7b0', bg: null, font: MONO }), 0, 0, 0), place(K.root, label('8', { size: 0.6, color: '#ffe7b0', bg: null, font: MONO }), 0, 0, 0)];
      const g1 = place(K.root, idBar(['t1001', 'dc3', 'm7', 's0'])), g2 = place(K.root, idBar(['t1001', 'dc3', 'm8', 's0']));
      const ne = place(K.root, label('≠', { size: 0.95, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }));
      return { T, tl, cl, up, dn, eq, lsame, boom, reg, rl, coins, cl2, g1, g2, ne, tClone: K.say('cloned from one image', -0.4), tCfg: K.say('both set to datacenter three'), tEmit: K.say('In the same millisecond', -0.2), tEq: K.say('Time, datacenter, machine, sequence', -0.1), tSame: K.say('exactly the same', -0.3), tFix: K.say('Strike back', -0.2), tGo: K.say('hands out machine IDs', -0.2) };
    },
    update(s, lt, d, K) {
      const fixed = lt > s.tFix;
      K.fx.mood(0xff2244, fixed ? 0.55 * (1 - P(lt, s.tGo, s.tGo + 1.5)) : 0.55 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 2, p), lerp(12.5, 11, p), lerp(27, 24, p)], [0, lerp(3.4, 2.8, p), lerp(-0.5, 0.5, p)], 38);
      K.fx.dof(0.5, 0.26, 1.8);
      // 克隆：右塔从左塔“复制”出来
      const ck = eBack(P(lt, s.tClone, s.tClone + 0.9));
      s.T[0].g.visible = true; s.T[1].g.visible = ck > 0.02; s.T[1].g.scale.set(Math.max(0.01, ck), Math.max(0.01, ck), Math.max(0.01, ck));
      s.cl.show(pulse(lt, s.tClone, s.tClone + 1.6, 0.3) * (1 + P(lt, s.tClone, s.tClone + 1.6) * 0.4));
      s.T.forEach((t, i) => { t.blink(lt); t.hot(!fixed ? 0.25 * pulse(lt, s.tSame, s.tFix, 0.3) : 0); });
      s.tl[0].show(eOut(P(lt, s.tCfg - 0.3, s.tCfg + 0.2))); s.tl[1].show(eOut(P(lt, s.tCfg - 0.1, s.tCfg + 0.4)));
      s.tl[1].set(lt > s.tFix + 1.6 ? 'DC3 · M8' : 'DC3 · M7', lt > s.tFix + 1.6 ? '#e6ffd6' : '#e0e1ff');
      // 两个 ID 飞到中间，上下对齐比较，然后合体 → 撞
      const P0 = V(0, Y + 3.4, 3.5), P1 = V(0, Y + 1.6, 3.5);
      const fly = (bar, t0, sx, to) => { const k = eIO(P(lt, t0, t0 + 0.9)); bar.at(lerp(sx, to.x, k), lerp(Y + 6.5, to.y, k) + hop(k) * 2, lerp(-3, to.z, k)); return k; };
      if (!fixed) {
        const k0 = fly(s.up, s.tEmit, -6, P0), k1 = fly(s.dn, s.tEmit + 0.15, 6, P1);
        const m = eIO(P(lt, s.tSame, s.tSame + 0.35)); s.dn.g.position.y = lerp(s.dn.g.position.y, P0.y, m);
        const vis = lt > s.tEmit;
        s.up.show(vis ? lerp(0.4, 1, k0) : 0); s.dn.show(vis ? lerp(0.4, 1, k1) * (1 - P(lt, s.tSame + 0.35, s.tSame + 0.5)) : 0);
        const red = P(lt, s.tSame + 0.3, s.tSame + 0.6);
        s.up.hi(1.0, red); s.dn.hi(1.0, red);
        s.eq.forEach((l, i) => { l.g.position.set(s.up.segs[i].cx, Y + 2.95, 3.9); l.show(eBack(P(lt, s.tEq + i * 0.45, s.tEq + i * 0.45 + 0.3)) * (1 - P(lt, s.tSame, s.tSame + 0.3))); });
      } else { s.up.show(1 - P(lt, s.tFix, s.tFix + 0.4)); s.up.hi(1, 1); s.dn.show(0); s.eq.forEach((l) => l.show(0)); }
      s.boom.play(P(lt, s.tSame + 0.35, s.tSame + 1.4));
      s.lsame.show(pulse(lt, s.tSame + 0.4, s.tFix, 0.25));
      K.cam.shake(0.3 * pulse(lt, s.tSame + 0.35, s.tSame + 1.0, 0.1)); K.fx.flash(1, 0.15, 0.25, 0.25 * pulse(lt, s.tSame + 0.35, s.tSame + 0.8, 0.1) + 0.3 * pulse(lt, s.tFix - 0.1, s.tFix + 0.4, 0.15));
      // 反击：注册服务发租约
      const rk = eBack(P(lt, s.tFix, s.tFix + 0.8)); s.reg.g.visible = rk > 0.02; s.reg.g.scale.set(1, Math.max(0.01, rk), 1); s.reg.fill(0.6); s.rl.show(eOut(P(lt, s.tFix + 0.4, s.tFix + 0.9)));
      s.coins.forEach((c, i) => {
        const k = eIO(P(lt, s.tFix + 0.6 + i * 0.2, s.tFix + 1.6 + i * 0.2)), x = lerp(0, i ? 6 : -6, k), y = lerp(Y + 3.6, Y + 6.8, k) + hop(k) * 3, z = lerp(-8.5, -3, k);
        const on = lt > s.tFix + 0.6 && lt < s.tFix + 2.0; c.show(on ? 1 - P(lt, s.tFix + 1.7, s.tFix + 2.0) : 0); c.g.position.set(x, y, z); c.g.rotation.set(0, lt * 4, 0);
        s.cl2[i].g.position.set(x, y + 0.8, z); s.cl2[i].show(on ? 1 - P(lt, s.tFix + 1.7, s.tFix + 2.0) : 0);
      });
      if (lt > s.tGo - 0.4) {
        const k0 = fly(s.g1, s.tGo - 0.4, -6, P0), k1 = fly(s.g2, s.tGo - 0.25, 6, P1);
        s.g1.show(lerp(0.4, 1, k0)); s.g2.show(lerp(0.4, 1, k1));
        const ok = P(lt, s.tGo + 0.6, s.tGo + 1.0); s.g1.hi([0.4, 0.4, 0.6 + ok * 0.6, 0.4], 0, ok * 0.4); s.g2.hi([0.4, 0.4, 0.6 + ok * 0.6, 0.4], 0, ok * 0.4);
        s.ne.g.position.set(s.g1.segs[2].cx, Y + 2.95, 3.9); s.ne.show(eBack(P(lt, s.tGo + 0.6, s.tGo + 1.0)));
      } else { s.g1.show(0); s.g2.show(0); s.ne.show(0); }
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tSame + 0.6, s.tFix - 0.1, 0.3);
      H.card(1330, 400, 530, { tag: 'DETERMINISTIC', title: 'Same input → same ID', lines: [['ID = time|DC|machine|seq', H.COL.mute], ['Not bad luck: guaranteed', H.COL.red]], color: H.COL.red, a, size: 24 });
      const b = eOut(P(lt, s.tGo + 0.4, s.tGo + 1.0)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 400, 530, { tag: 'LEASE', title: 'Exclusive machine IDs', lines: [['Until the old instance stops,', H.COL.ink], ['its ID goes to no one else', H.COL.ink]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 防线：同一毫秒的序列 ─────────
  seq: {
    portrait: { view: { w: 1100, cy: 880 } }, // 竖屏取景
    mood: 'action', stage: 'Defense · One Millisecond',
    build(K) {
      place(K.root, island({ r: 15, seed: 31, tiles: true }), 0, 0, 0);
      const TX = [-7.5, 0, 7.5];
      const tiles = TX.map((x) => { const g = slab(6.8, 4, PAL.indigo); place(K.root, g, x, Y, 0); return g; });
      const tlab = ['1000 ms (illustrative)', '1001 ms', '1002 ms'].map((t, i) => place(K.root, label(t, { size: 0.6, color: '#ffe7b0', bg: null, font: MONO }), TX[i], Y + 0.6, 2.6));
      const tw = place(K.root, tower({ h: 6, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 150 }), 0, Y, -8.5);
      const cnt = place(K.root, label('seq 0', { size: 0.95, color: '#cff6ff', border: PAL.cyan, font: MONO }), 0, 0, 0);
      const rz = place(K.root, label('reset', { size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 0, 0, 0);
      const pile = mesh(new RoundedBoxGeometry(2.2, 1, 1.2, 3, 0.12), mat(0x2a6f8a, { emissive: PAL.cyan, ei: 0.18, rough: 0.3, clearcoat: 1 })); K.root.add(pile);
      const lpile = place(K.root, label('1001 ms: 4096 issued (0…4095)', { size: 0.6, color: '#cff6ff', bg: 'rgba(10,30,50,0.88)', border: PAL.cyan }), 1.6, Y + 5.0, -0.6);
      const gt = place(K.root, gate({ w: 2.8, h: 2.6 }), 3.75, Y, 4.8);
      const lfull = place(K.root, label('Sequence used up · wait', { size: 0.66, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 3.75, Y + 5.2, 5.2);
      const wrong = place(K.root, plate('s0', PAL.red, { w: 1.2, h: 0.8 }));
      const lwrong = place(K.root, label('✗ wrap to 0 = duplicate', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, 0, 0);
      const shatter = place(K.root, burst({ color: PAL.red, n: 20, spread: 1.6, up: 1.6 }), 0, 0, 0);
      const t3 = K.say('Three requests arrive', -0.2), tN = K.say('Next millisecond', -0.1), tZ = K.say('the sequence resets', -0.3), tMax = K.say('Twelve bits top out', -0.2), tUse = K.say('Run out?', -0.8), tNo = K.say('Never wrap back', -0.2), tW = K.say('Wait for the next millisecond');
      // [到达时刻, 时间格, 槽位, 序列]
      const R = [[t3, 0, 0, 0], [t3 + 0.75, 0, 1, 1], [t3 + 1.5, 0, 2, 2], [tZ, 1, 0, 0], [tW + 0.9, 2, 0, 0, true]];
      const bits = R.map(() => place(K.root, bit({ color: PAL.cyan, scale: 1.1 })));
      const plates = R.map((r) => place(K.root, plate('s' + r[3], PAL.cyan, { w: 1.2, h: 0.8 })));
      return { TX, tiles, tlab, tw, cnt, rz, pile, lpile, gt, lfull, wrong, lwrong, shatter, R, bits, plates, t3, tN, tZ, tMax, tUse, tNo, tW, tRej: K.say('or reject clearly') };
    },
    update(s, lt, d, K) {
      const cur = lt < s.tN ? 0 : lt < s.tW + 0.4 ? 1 : 2;
      const camX = keys(lt, [[0, -6.5], [s.tN, -6.5], [s.tN + 1.2, -1], [s.tUse, 0.5], [s.tW + 0.4, 2], [s.tW + 1.6, 4]]);
      K.cam.set([camX - 1, 10.5, 21.5], [camX, 2.4, 0.5], 38);
      K.fx.dof(0.5, 0.26, 1.8);
      s.tw.blink(lt); s.tw.load(0.6 + 0.4 * pulse(lt, s.tMax, s.tMax + 2.6, 0.3));
      s.tiles.forEach((g, i) => g.userData.glow(i === cur ? 1 : 0.2, i === cur ? PAL.cyan : PAL.indigo));
      s.tlab.forEach((l, i) => l.set(l.L.text, i === cur ? '#ffffff' : '#8f8cc0').show(1));
      // 序列计数器
      let sq = 0; for (const r of s.R) if (lt > r[0] + 0.3 && r[1] === cur) sq = r[3] + 1;
      if (cur === 1 && lt > s.tMax) sq = countUp(lt, s.tMax, s.tMax + 2.4, 1, 4096);
      const full = cur === 1 && lt > s.tMax + 2.4;
      s.cnt.g.position.set(s.TX[cur], Y + 6.4, 0); s.cnt.set(full ? 'sequence at 4095' : `next seq ${Math.min(sq, 4095)}`, full ? '#ffb3bd' : '#cff6ff'); s.cnt.show(eOut(P(lt, s.t3 - 0.6, s.t3)));
      s.rz.g.position.set(s.TX[cur] + 3.6, Y + 6.4, 0); s.rz.show(pulse(lt, s.tN + 0.1, s.tN + 1.8, 0.2) + pulse(lt, s.tW + 0.4, s.tW + 2.0, 0.2));
      // 一毫秒 4096 个：堆起来
      const ph = eOut(P(lt, s.tMax, s.tMax + 2.4)) * 3.2;
      s.pile.visible = lt > s.tMax && cur >= 1; s.pile.scale.set(1, Math.max(0.01, ph), 1); s.pile.position.set(1.6, Y + 0.52 + ph / 2, -0.8);
      s.lpile.g.position.set(1.6, Y + 1.3 + ph, -0.8); s.lpile.show(eOut(P(lt, s.tMax + 2.0, s.tMax + 2.5)));
      // 请求：从前方走到当前时间格，领牌
      s.R.forEach((r, i) => {
        const [ta, ti, slot, , blocked] = r, b = s.bits[i], pl = s.plates[i];
        const stop = V(s.TX[ti] - 2.2 + slot * 1.5, Y, 3.6);
        if (blocked) {
          // 被闸门拦下：等到下一毫秒
          const tArr = s.tUse, k = lt - (tArr - 1.2);
          if (k < 0) { b.show(0); pl.show(0); return; }
          const wz = lerp(12, 6.8, eOut(P(k, 0, 1.2)));
          if (lt < ta) { b.at(3.75, Y + (k < 1.2 ? hop((k * 2.6) % 1) * 0.3 : 0), wz).face(Math.PI).tint(lt > tArr ? PAL.amber : PAL.cyan, 0.4).show(eBack(P(k, 0, 0.3))); pl.show(0); return; }
          const k2 = lt - ta, u = eIO(P(k2, 0, 0.9));
          b.at(lerp(3.75, stop.x, u), Y + hop((k2 * 2.6) % 1) * 0.3 * (u < 1 ? 1 : 0), lerp(6.8, stop.z, u)).face(Math.PI).tint(PAL.lime, 0.4).show(1 - P(k2, 2.4, 2.8));
          const pk = eOut(P(k2, 0.9, 1.4)); pl.at(stop.x, lerp(Y + 2.4, Y + 0.52, pk), lerp(stop.z, -0.6, pk)).show(k2 > 0.9 ? 1 : 0).tint(PAL.lime);
          return;
        }
        const k = lt - (ta - 1.2);
        if (k < 0) { b.show(0); pl.show(0); return; }
        const walk = eOut(P(k, 0, 1.2)), leave = P(lt, ta + 0.6, ta + 1.8);
        b.at(stop.x + leave * 3, Y + (walk < 1 || leave > 0 ? hop((k * 2.6) % 1) * 0.3 : 0), lerp(12, stop.z, walk) + leave * 2).face(leave > 0 ? Math.PI / 2 : Math.PI).tint(lt > ta ? PAL.lime : PAL.cyan, 0.4).show(eBack(P(k, 0, 0.3)) * (1 - P(leave, 0.6, 1)));
        const pk = eOut(P(lt, ta, ta + 0.6)); pl.at(stop.x, lerp(Y + 2.4, Y + 0.52, pk) + hop(pk) * 0.8, lerp(stop.z, -0.6, pk)).show(lt > ta ? eBack(P(lt, ta, ta + 0.25)) : 0).tint(PAL.cyan);
      });
      // 闸门：序列满时关闭（红），进入 1002 后打开
      const open = lt > s.tW + 0.7 ? eOut(P(lt, s.tW + 0.7, s.tW + 1.1)) : 0;
      const ga = lt > s.tUse - 1.6 ? 1 : 0; s.gt.g.visible = ga > 0; s.gt.open(open * 0.92).lamp(open > 0.4 ? PAL.lime : PAL.red).color(open > 0.4 ? PAL.lime : PAL.red);
      s.lfull.show(pulse(lt, s.tUse, s.tW + 0.7, 0.25));
      // 错误示范：绕回 0
      const wk = P(lt, s.tNo, s.tNo + 1.6);
      s.wrong.at(3.75, Y + 2.6 + eOut(P(wk, 0, 0.3)) * 0.6, 6.8).show(lt > s.tNo && wk < 0.75 ? eBack(P(wk, 0, 0.2)) : 0).tint(PAL.red, 2.6);
      s.lwrong.g.position.set(3.75, Y + 4.4, 6.8); s.lwrong.show(pulse(lt, s.tNo + 0.1, s.tNo + 1.9, 0.2));
      s.shatter.at(3.75, Y + 3.0, 6.8).play(P(lt, s.tNo + 1.2, s.tNo + 2.2));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tRej - 0.4, s.tRej + 0.2)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'SEQUENCE · 12 BITS', title: 'Out of sequence', lines: [['✓ Wait for the next ms', H.COL.lime], ['✓ Or reject clearly', H.COL.lime], ['✗ Wrap to 0: duplicates', H.COL.red]], color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 首领：时钟回拨 ─────────
  clock: {
    portrait: { view: { w: 1260, cx: 500, cy: 720 }, hud: [1320, 320, 1880, 620] }, // 竖屏取景
    mood: 'boss', stage: 'Boss · Clock Rollback',
    build(K) {
      place(K.root, island({ r: 15, seed: 33, top: 0x4a2f4e }), 0, 0, 0);
      const MS = [997, 998, 999, 1000, 1001, 1002], mx = (ms) => (ms - 999.5) * 3.3;
      const tiles = MS.map((m) => { const g = slab(3.0, 3.6, PAL.indigo); place(K.root, g, mx(m), Y, 0); return g; });
      MS.forEach((m) => place(K.root, label(String(m), { size: 0.58, color: '#ffe7b0', bg: null, font: MONO }), mx(m), Y + 0.6, 2.3));
      const hist = [998, 999, 1000].map((m) => place(K.root, plate('s0', PAL.indigo, { w: 1.1, h: 0.75, size: 0.55 })));
      const tw = place(K.root, tower({ h: 6, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 160 }), -9, Y, -8);
      // 上次发号的旗子
      const flag = new THREE.Group(); place(K.root, flag, mx(1000) + 1.0, Y, -1.4);
      const pole = mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); pole.position.y = 2.1; flag.add(pole);
      const fm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.06), glowMat(PAL.amber, 1.8)); fm.position.set(0.65, 3.7, 0); flag.add(fm);
      const lflag = place(K.root, label('last issued 1000', { size: 0.6, color: '#ffe7b0', border: PAL.amber, font: SANS }), mx(1000) + 1.6, Y + 5.6, -1.4);
      // now 光柱
      const nowG = new THREE.Group(); K.root.add(nowG);
      const colM = glowMat(PAL.cyan, 1.2, { opacity: 0.35, additive: true }); const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5.5, 24, 1, true), colM); col.position.y = 2.75; nowG.add(col);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.5, 8), glowMat(PAL.cyan, 2.6)); core.position.y = 2.75; nowG.add(core);
      const lnow = place(K.root, label('now 1000', { size: 0.72, color: '#cff6ff', border: PAL.cyan, font: MONO }), 0, 0, 0);
      const naive = place(K.root, plate('s0', PAL.cyan, { w: 1.1, h: 0.75, size: 0.55 }));
      const ok = place(K.root, plate('s0', PAL.lime, { w: 1.1, h: 0.75, size: 0.55 }));
      const ldup = place(K.root, label('✗ 998 · s0 already issued', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.92)', border: PAL.red }), mx(998), Y + 3.6, 0.6);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 2.4, up: 2.6 }), mx(998), Y + 1.2, 0);
      const cmp = place(K.root, label('', { size: 0.66, color: '#ffffff', bg: 'rgba(14,16,44,0.9)', border: PAL.amber }), 0, 0, 0);
      const gt = place(K.root, gate({ w: 3.0, h: 3.0 }), -9, Y, -4.2);
      const siren = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), glowMat(PAL.red, 3)); siren.position.set(-9, Y + 6.6, -8); K.root.add(siren);
      const sh = halo(PAL.red, 5, 1.2); sh.position.copy(siren.position); K.root.add(sh);
      const lalarm = place(K.root, label('Refuse + alert', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.92)', border: PAL.red }), -9, Y + 3.6, -4.2);
      const T = { tBack: K.say('pushes the clock back', -0.3), tNaive: K.say('Keep issuing', -0.2), tDup: K.say('duplicate IDs', -0.3), tRe: K.say('The fix', -0.3), tCmp: K.say('compare with the last issue time', 0), tWait: K.say('A small rollback', -0.2), tBig: K.say('A big one', 0.1), tRej: K.say('Refuse to issue', -0.2), tNTP: K.say('NTP reduces drift', -0.2) };
      return { MS, mx, tiles, hist, tw, flag, lflag, nowG, colM, lnow, naive, ok, ldup, boom, cmp, gt, siren, sh, lalarm, ...T };
    },
    update(s, lt, d, K) {
      const good = lt > s.tRe;
      K.fx.mood(0xff2244, good ? 0.5 * (1 - P(lt, s.tWait + 2.4, s.tWait + 3.6)) + 0.4 * pulse(lt, s.tBig, d, 0.4) : 0.55 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d)), big = P(lt, s.tBig, s.tBig + 0.8);
      K.cam.set([lerp(1, -1, p) - eIO(big) * 1.5, 8.2, 20], [lerp(-0.5, -1, p) - eIO(big) * 1.5, 3.4, -2.5], 40);
      K.fx.dof(0.5, 0.28, 1.6);
      // now 的毫秒值
      const wt = s.tWait + 0.2;
      const now = lt < s.tBack ? 1000 : lt < s.tBack + 0.5 ? lerp(1000, 998, eIO(P(lt, s.tBack, s.tBack + 0.5))) : lt < wt ? 998 : lt < s.tBig ? Math.min(1001, 998 + (lt - wt) * 2.5) : 1001;
      const nowI = Math.floor(now + 1e-6);
      let nx = s.mx(Math.min(now, 1001)); if (lt > s.tBig) nx = lerp(s.mx(1001), -12, eIO(big));
      const behind = nowI < 1000 || lt > s.tBig;
      s.nowG.position.set(nx, Y, 1.0); setGlow(s.colM, behind ? PAL.red : PAL.cyan, 1.2);
      s.nowG.children[1].material.color.set(behind ? PAL.red : PAL.cyan).multiplyScalar(2.6);
      s.lnow.g.position.set(nx + eIO(big) * 2.6, Y + (PORTRAIT ? 7.0 : 6.3), 1.0); s.lnow.set(lt > s.tBig + 0.3 ? 'now −5 s (illustrative)' : `now ${nowI}`, behind ? '#ffb3bd' : '#cff6ff'); s.lnow.show(1);
      K.fx.flash(0.6, 0.8, 1, 0.3 * pulse(lt, s.tBack, s.tBack + 0.5, 0.15) + 0.35 * pulse(lt, s.tRe - 0.1, s.tRe + 0.6, 0.2));
      s.MS.forEach((m, i) => s.tiles[i].userData.glow(m === nowI && lt < s.tBig ? 1 : 0.2, m === nowI ? (behind ? PAL.red : PAL.cyan) : PAL.indigo));
      [998, 999, 1000].forEach((m, i) => s.hist[i].at(s.mx(m), Y + 0.52, -0.6).show(1).tint(!good && lt > s.tDup && m === 998 ? PAL.red : PAL.indigo, 1.6));
      s.flag.visible = true; s.lflag.show(1);
      // 错误示范：在 998 再发一个 s0 → 撞上历史
      const nk = P(lt, s.tNaive, s.tDup);
      if (!good && lt > s.tNaive) { const u = eIO(nk); s.naive.at(lerp(-9, s.mx(998), u), lerp(Y + 6.5, Y + 0.52, u) + hop(u) * 2.5, lerp(-8, 0.6, u)).show(1 - P(lt, s.tDup + 0.6, s.tDup + 1.0)).tint(lt > s.tDup ? PAL.red : PAL.cyan, 2.4); } else s.naive.show(0);
      s.boom.play(good ? 0 : P(lt, s.tDup, s.tDup + 1.0)); s.ldup.show(good ? 0 : eOut(P(lt, s.tDup, s.tDup + 0.4)));
      K.cam.shake(0.28 * pulse(lt, s.tDup, s.tDup + 0.7, 0.1));
      // 正确做法：比较 → 等待 → 追平后发号
      const tOpen = wt + 3 / 2.5, closed = good && (nowI <= 1000 || lt > s.tBig);
      const open = good && !closed ? eOut(P(lt, tOpen, tOpen + 0.35)) : 0;
      s.gt.g.visible = good; s.gt.open(open * 0.92).lamp(closed ? PAL.red : PAL.lime).color(closed ? PAL.red : PAL.lime);
      const tEmit = tOpen + 0.2;
      if (good && lt > tEmit) { const u = eIO(P(lt, tEmit, tEmit + 0.9)); s.ok.at(lerp(-9, s.mx(1001), u), lerp(Y + 6.5, Y + 0.52, u) + hop(u) * 2.5, lerp(-8, -0.6, u)).show(1).tint(PAL.lime, 2.4); } else s.ok.show(0);
      const cmpTxt = lt > s.tBig ? 'now far before last → refuse' : nowI <= 1000 ? `now ${nowI} ≤ last 1000 → wait` : 'now 1001 > last 1000 → issue';
      s.cmp.set(cmpTxt, lt > s.tBig || nowI <= 1000 ? '#ffd1d6' : '#e6ffd6'); s.cmp.g.position.set(-9, Y + 4.4, -4.2); s.cmp.show(good ? eOut(P(lt, s.tCmp - 0.2, s.tCmp + 0.3)) * (1 - P(lt, s.tRej + 0.4, s.tRej + 0.8)) : 0);
      const al = lt > s.tRej ? 0.5 + 0.5 * Math.sin(lt * 12) : 0; s.siren.visible = lt > s.tRej - 0.3; setGlow(s.siren.material, PAL.red, 1 + 2.5 * al); s.sh.visible = s.siren.visible; s.sh.scale.setScalar(3 + al * 3);
      s.lalarm.show(eOut(P(lt, s.tRej, s.tRej + 0.4)));
      s.tw.blink(lt); s.tw.hot(lt > s.tRej ? 0.5 + 0.3 * al : 0);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tRe - 0.1, s.tRe + 1.1, 0.2);
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Reload save', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      const w = pulse(lt, s.tDup + 0.4, s.tRe - 0.2, 0.25);
      H.card(1330, 330, 530, { tag: 'CLOCK ROLLBACK', title: 'Back to a used millisecond', lines: [['Same time + same seq → duplicate', H.COL.mute]], color: H.COL.red, a: w, size: 24 });
      const b = eOut(P(lt, s.tNTP, s.tNTP + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 420, 530, { tag: 'NTP', title: 'Less drift ≠ protection', lines: [['Compare with last issue time, always', H.COL.ink], ['Small: wait. Big: refuse and alert', H.COL.mute]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 位预算 ─────────
  budget: {
    portrait: { view: { w: 1100, cy: 740 } }, // 竖屏取景
    mood: 'calm', stage: 'Bit Budget · 64 Bits',
    build(K) {
      place(K.root, island({ r: 16, seed: 41, tiles: true }), 0, 0, -3);
      const row = bitRow(64); K.root.add(row.g);
      const L = [0, 1, 2, 3, 4].map((i) => place(K.root, label('', { size: 0.64, color: '#ffffff', border: ROWC[i] }), 0, 0, 0));
      return { row, L, tSeq: K.say('One machine, four thousand', -0.2), tSec: K.say('four point one million', -0.2), tOK: K.say('far above ten thousand', -0.2), tTime: K.say('Forty-one bits of milliseconds', -0.2), tYr: K.say('sixty-nine point seven years', -0.3), tBud: K.say('Sixty-four bits is a fixed budget', -0.2), tMove: K.say('moving bits between fields', -0.4), tTrade: K.say('Every gain costs something') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 2, p), lerp(7.6, 8.2, p), lerp(29, 28, p)], [0, lerp(3.9, 4.1, p), 0], 39);
      K.fx.dof(0.5, 0.32, 1.6);
      const A = [1, 41, 5, 5, 12], B = [1, 43, 5, 5, 10], mv = eIO(P(lt, s.tMove, s.tMove + 1.6)), by = Y + 4.6;
      const newSlot = (i) => (i <= 41 ? i : i <= 51 ? i + 2 : i <= 53 ? i - 10 : i);
      const cnt = Math.floor(lt * 37) % 4096;
      for (let i = 0; i < 64; i++) {
        const sa = segOf(i, A), sb = segOf(newSlot(i), B), mover = i === 52 || i === 53;
        const xa = rowX(i, A, 1), xb = rowX(newSlot(i), B, 1), u = mover ? eIO(P(lt, s.tMove + (i - 52) * 0.15, s.tMove + 1.2 + (i - 52) * 0.15)) : mv;
        const x = lerp(xa, xb, u), y = by + (mover ? hop(u) * 3.2 : 0);
        const sg = u > 0.5 ? sb : sa;
        let k = 0.75;
        // 序列段：二进制计数在跳；时间段：低位慢慢走
        if (sg === 4) { const bitI = 63 - newSlot(i); k = lt > s.tSeq && lt < s.tBud ? ((cnt >> bitI) & 1 ? 1.1 : 0.3) : 0.75; k += 0.25 * pulse(lt, s.tSeq, s.tOK + 1.0, 0.3); }
        if (sg === 1 && !mover) { const bitI = 41 - i, v = 505000000000 + Math.floor(lt * 1000); k = lt > s.tTime && lt < s.tBud ? (Math.floor(v / 2 ** bitI) % 2 ? 1.05 : 0.3) : 0.75; k += 0.2 * pulse(lt, s.tTime, s.tBud, 0.3); }
        s.row.set(i, x, y, 0, ROWC[sg], k, eBack(P(lt, 0.2 + i * 0.012, 0.5 + i * 0.012)));
      }
      s.row.done();
      const cur = mv > 0.5 ? B : A;
      const names = ['Sign 1', `Timestamp ${cur[1]}`, 'DC 5', 'Machine 5', `Sequence ${cur[4]}`], below = [false, false, true, false, true];
      s.L.forEach((l, i) => { const x = lerp(segMid(i, A, 1), segMid(i, B, 1), mv); l.g.position.set(i === 0 ? x - 0.6 : x, below[i] ? by - 1.15 : by + 1.7, 0.4); l.set(names[i] + (mv > 0.5 && (i === 1 || i === 4) ? ' (illustrative)' : '')); l.show(eOut(P(lt, 0.8, 1.3))); });
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const x0 = 52, w = 560;
      // 吞吐
      const a1 = eOut(P(lt, s.tSeq, s.tSeq + 0.5)) * (1 - eIn(P(lt, s.tBud - 0.4, s.tBud))) * out;
      if (a1 > 0) {
        H.panel(x0, 560, w, 250, { accent: H.COL.cyan, a: a1 });
        H.txt('THROUGHPUT', x0 + 24, 596, { size: 19, weight: 800, f: H.DISP, color: H.COL.cyan, ls: 3, a: a1 });
        H.txt('2¹² = 4096 per millisecond', x0 + 24, 646, { size: 30, weight: 700, a: a1 });
        H.txt('× 1000 ≈ 4.1 million / s (theory)', x0 + 24, 694, { size: 26, weight: 600, color: H.COL.cyan, a: a1 * eOut(P(lt, s.tSec, s.tSec + 0.4)) });
        H.txt('Need > 10,000 / s  ✓', x0 + 24, 740, { size: 26, weight: 600, color: H.COL.lime, a: a1 * eOut(P(lt, s.tOK, s.tOK + 0.4)) });
        H.txt('2⁴¹ ms ≈ 69.7 years', x0 + 24, 786, { size: 26, weight: 600, color: H.COL.amber, a: a1 * eOut(P(lt, s.tYr, s.tYr + 0.4)) });
      }
      const a2 = eOut(P(lt, s.tBud, s.tBud + 0.5)) * out;
      if (a2 > 0) {
        H.panel(x0, 560, w, 250, { accent: H.COL.amber, a: a2 });
        H.txt('BUDGET · ALWAYS 64 IN TOTAL', x0 + 24, 596, { size: 19, weight: 800, f: H.DISP, color: H.COL.amber, ls: 3, a: a2 });
        const b = eOut(P(lt, s.tMove + 1.2, s.tMove + 1.8));
        H.txt('Seq 12 → 10 bits: 1024 per ms', x0 + 24, 648, { size: 26, weight: 600, color: H.COL.cyan, a: a2 * b });
        H.txt('Time 41 → 43 bits: ~279 years', x0 + 24, 696, { size: 26, weight: 600, color: H.COL.amber, a: a2 * b });
        H.txt('Lifetime ↑  throughput ↓ (illustrative)', x0 + 24, 752, { size: 28, weight: 800, a: a2 * eOut(P(lt, s.tTrade - 0.2, s.tTrade + 0.3)) });
      }
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archipelago(K.root, 9);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = Array.from({ length: 14 }, (_, i) => place(K.root, bit({ color: [PAL.lime, PAL.cyan, PAL.amber][i % 3] })));
      K.meta.stars[0].at = K.say('Time,', -0.3); K.meta.stars[1].at = K.say('Machine,', -0.3); K.meta.stars[2].at = K.say('Sequence,', -0.3);
      return { A, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(28, 36, p), lerp(18, 26, p), lerp(36, 46, p)], [0, lerp(5, 6, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      archUpdate(s.A, lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15, a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const a = (i / 14) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 6.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 6.5).face(a + Math.PI).show(1); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.need.cues = (K, s) => [[s.t10 + 0.55, 'pop', 0.5], [s.t10 + 1.05, 'pop', 0.5], [s.t10 + 1.55, 'pop', 0.5], [s.tDup + 0.45, 'pop', 0.5], [s.tDup + 1.0, 'impact', 0.8], [s.tDup + 1.85, 'pop', 0.5], [s.tOK, 'chime', 0.6]];
scenes.multi.cues = (K, s) => [...s.E.map((e) => [e.t + 0.7, 'clink', 0.4]), [s.tF - 0.3, 'ff', 0.6], [s.tC, 'rise', 0.7], [s.tHit, 'impact', 0.9]];
scenes.uuid.cues = (K, s) => [[s.t128 + 1.1, 'clink', 0.7], [s.tNo, 'deny', 0.7], [s.tRand + 1.4, 'whoosh', 0.5], [s.tV7 + 1.1, 'clink', 0.7], [s.tNo2, 'deny', 0.7]];
scenes.ticket.cues = (K, s) => [...s.R.filter((r) => r.served).map((r) => [r.arrive, 'coin', 0.45]), [s.tFail, 'impact', 0.9], [s.tMulti, 'rise', 0.6]];
scenes.bits.cues = (K, s) => [[0.4, 'rise', 0.5], ...s.tS.map((t) => [t, 'select', 0.6]), [s.tHigh, 'chime', 0.5]];
scenes.compose.cues = (K, s) => s.tb.flatMap((t) => [[t, 'packet', 0.5], [t + 1.0, 'pass', 0.5]]);
scenes.twin.cues = (K, s) => [[s.tClone, 'jump', 0.6], [s.tEmit, 'packet', 0.5], ...[0, 1, 2, 3].map((i) => [s.tEq + i * 0.45, 'tick', 0.6]), [s.tSame + 0.35, 'impact', 1], [s.tFix, 'rewind', 0.7], [s.tFix + 0.9, 'coin', 0.6], [s.tFix + 1.1, 'coin', 0.6], [s.tGo + 0.6, 'pass', 0.6]];
scenes.seq.cues = (K, s) => [...s.R.slice(0, 4).map((r) => [r[0], 'pop', 0.5]), [s.tN, 'tick', 0.7], [s.tMax, 'ff', 0.6], [s.tUse, 'deny', 0.6], [s.tNo + 1.2, 'drop', 0.6], [s.tW + 0.7, 'pass', 0.6], [s.R[4][0] + 0.9, 'pop', 0.5]];
scenes.clock.cues = (K, s) => [[s.tBack, 'rewind', 0.7], [s.tDup, 'impact', 1], [s.tRe, 'rewind', 0.7], [s.tCmp, 'lock', 0.6], [s.tWait + 0.2 + 3 / 2.5, 'pass', 0.6], [s.tRej, 'deny', 0.8]];
scenes.budget.cues = (K, s) => [[s.tSeq, 'tick', 0.5], [s.tTime, 'tick', 0.5], [s.tMove, 'jump', 0.6], [s.tMove + 1.2, 'clink', 0.6], [s.tTrade, 'chime', 0.5]];
