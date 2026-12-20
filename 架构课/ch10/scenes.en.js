// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 10 课 · 唯一 ID 与顺序「号码不撞，先后不乱」
// 复用：闯关动画 ch07（need / multi / uuid / ticket / bits / compose / clock 与道具）、ch12（order / seq）、ch28（chaos / seq）；price（顺序的阶梯）、single 后半段（排队、宕机、热备）、local 后半段（分区）、钟塔道具为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, silo, ring, halo, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tag, restyle, ST, camK, inn, fadeOut, belt, coinStack } from '../lib/props.js';

export const meta = {
  no: 10, title: 'Unique IDs & Ordering', en: 'Unique IDs & Ordering', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'No collisions, order kept straight',
  objectives: ['Make sure IDs never collide', 'Guard against clock rollback', 'Choose how much ordering you need'],
  stars: [{ word: 'Ask which kind', sub: 'Unique, ordered, consecutive differ' }, { word: 'Distrust clocks', sub: 'Across machines: roughly ordered' }, { word: 'Order has a price', sub: 'If local is enough, skip global' }],
  events: [
    { type: 'point', text: 'Changing the step causes collisions', at: ['multi', 'Collision!', 0.5] },
    { type: 'point', text: 'Both extremes have a cost', at: ['poles', 'nobody gets a number', 0.2] },
    { type: 'point', text: 'Snowflake ID', at: ['bits', 'Time sits in the high bits', 0.2] },
    { type: 'objective', idx: 0, at: ['bits', 'vEnd', 0.2] },
    { type: 'problem', text: 'Clock rollback', at: ['clock', 'brings a problem', -0.2] },
    { type: 'solved', text: 'Small: wait. Large: refuse', at: ['clock', 'refuse to issue', 1.2] },
    { type: 'objective', idx: 1, at: ['clock', 'vEnd', 0.2] },
    { type: 'warn', text: 'Roughly ordered ≠ global order', at: ['skew', 'only roughly ordered', 0] },
    { type: 'point', text: 'Per-conversation numbers', at: ['local', 'No more comparing two machines', 0] },
    { type: 'problem', text: 'Out of order', at: ['chaos', 'disorder is the danger', -0.2] },
    { type: 'solved', text: 'Number everything at one entrance', at: ['single', 'the result is the same', 0] },
    { type: 'warn', text: 'The sequencer is a new single point', at: ['single', 'If it stops', 0.1] },
    { type: 'objective', idx: 2, at: ['price', 'vEnd', 0.1] },
  ],
};

const Y = 1.2; // 岛面高度
const SEGC = [PAL.amber, PAL.pink, PAL.indigo, PAL.cyan]; // ID 四段：时间 机房 机器 序列
const ROWC = [0x9a98c8, ...SEGC];                          // 64 位条：符号 + 四段
const RED = new THREE.Color(PAL.red);
const BOSS_TOP = 0x4a2f4e;                                 // 首领场景的岛面颜色（全课统一）
const SRV = [0x3b3f82, 0x33437e, 0x463a7e];                // 服务器塔楼颜色（全课统一）

// ───────── 道具 ─────────
/** 钟塔：会发号的服务器，正面一面大钟。hand(v, color)：v 每走 1 格转 60° */
function clockTower({ h = 6, w = 3.4, seed = 1, color = SRV[0] } = {}) {
  const t = tower({ h, w, d: w, color, seed });
  const r = w * 0.4, f = new THREE.Group(); f.position.set(0, h * 0.64, w / 2 + 0.06); t.g.add(f);
  const dm = mesh(new THREE.CylinderGeometry(r + 0.14, r + 0.14, 0.2, 40), mat(0x15163a, { rough: 0.4, clearcoat: 0.8 })); dm.rotation.x = Math.PI / 2; f.add(dm);
  const em = glowMat(PAL.amber, 1.8); const rim = new THREE.Mesh(new THREE.TorusGeometry(r + 0.08, 0.06, 8, 48), em); rim.position.z = 0.12; f.add(rim);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, m = new THREE.Mesh(new THREE.BoxGeometry(0.06, k % 3 ? 0.14 : 0.26, 0.04), em); m.position.set(Math.sin(a) * (r - 0.16), Math.cos(a) * (r - 0.16), 0.13); m.rotation.z = -a; f.add(m); }
  const hm = glowMat(PAL.cyan, 2.4), mk = (len, wd) => { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(wd, len, 0.05), hm); b.position.y = len / 2 - 0.1; g.add(b); g.position.z = 0.16; f.add(g); return g; };
  const big = mk(r * 0.92, 0.1), small = mk(r * 0.6, 0.15);
  return Object.assign(t, { hand(v, c = PAL.cyan) { big.rotation.z = -v * Math.PI / 3; small.rotation.z = -v * Math.PI / 36 - 1.1; setGlow(hm, c, 2.4); setGlow(em, c === PAL.red ? PAL.red : PAL.amber, 1.8); return t; } });
}
/** 把道具换成哑光材质：大平面的清漆会把背光反射成一团白光 */
const matte = (o) => { (o.g || o).traverse((m) => { if (m.material?.isMeshPhysicalMaterial) { m.material = m.material.clone(); m.material.roughness = 0.85; m.material.clearcoat = 0; } }); return o; };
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
/** 时间格 / 平台（ch07 的 slab，改名避免和公共库混）：带发光边框的厚板，userData.glow(k) */
function pad(w, d, color) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(w, 0.5, d, 3, 0.15), mat(0x23244a, { rough: 0.9, clearcoat: 0 })); base.position.y = 0.25; g.add(base);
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
/** 主城群岛（片头 / 结算共用）：中心钟塔 + 四座发号塔，号码牌沿光路汇到钟塔顶 */
function archipelago(root, seed = 7) {
  place(root, island({ r: 11, seed, tiles: true }), 0, 0, 0);
  const ped = mesh(new THREE.CylinderGeometry(3.4, 4, 0.8, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(0, Y + 0.4, 0); root.add(ped);
  const ck = place(root, clockTower({ h: 8, w: 4.4, seed: 77 }), 0, Y + 0.8, 0);
  const sats = [[-20, -7], [-13, 13], [15, 12], [21, -8]].map(([x, z], i) => {
    place(root, island({ r: 5, seed: seed + 10 + i, top: 0x3b5a6e, deco: false }), x, -1.5, z);
    const t = place(root, tower({ h: 5 + (i % 2) * 1.5, w: 2.6, d: 2.6, color: SRV[i % 3], seed: seed * 5 + i }), x, Y - 1.5, z);
    const bm = beam([V(x, Y - 1.5 + t.top + 0.8, z), V(x * 0.55, Y + 14, z * 0.55), V(0, Y + 11.4, 0)], { color: SEGC[i], r: 0.07, k: 1.6 }); root.add(bm.g);
    return { t, bm, col: SEGC[i] };
  });
  const pl = sats.flatMap((s, j) => [0, 1, 2].map((k) => ({ j, k, p: place(root, plate(null, s.col, { w: 1.1, h: 0.7 })) })));
  return { ck, sats, pl };
}
function archUpdate(A, lt) {
  A.ck.hand(lt * 0.5); A.ck.blink(lt);
  for (const s of A.sats) { s.t.blink(lt); s.bm.flow(lt * 0.8).draw(1); }
  for (const { j, k, p } of A.pl) { const u = (lt * 0.2 + k / 3 + j * 0.13) % 1, q = A.sats[j].bm.at(u); p.at(q.x, q.y - 0.35, q.z).show(Math.min(1, u * 6, (1 - u) * 5)); }
}

// 交易所场景的配色（ch28）
const C = { buy: PAL.cyan, sell: PAL.amber, ok: PAL.lime, bad: PAL.red, seq: PAL.indigo };
const TXT = { buy: '#cff6ff', sell: '#ffe7b0', ok: '#e6ffd6', bad: '#ffd1d6', seq: '#e0e1ff' };
const BG = { buy: 'rgba(8,40,60,0.85)', sell: 'rgba(48,34,8,0.86)', ok: 'rgba(20,60,20,0.86)', bad: 'rgba(80,10,24,0.88)', seq: 'rgba(28,26,80,0.86)' };
const xtag = (text, kind, size = 0.62, font = SANS) => label(text, { size, color: TXT[kind], bg: BG[kind], border: C[kind], font });
/** 排序器：竖立的光环拱门 + 底座 */
function seqArch(r = 1.8) {
  const g = new THREE.Group();
  const ped = mesh(new RoundedBoxGeometry(r * 2 + 0.8, 0.5, 1.6, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); ped.position.y = 0.25; g.add(ped);
  const ringM = mesh(new THREE.TorusGeometry(r, 0.28, 16, 64), mat(0x34306e, { rough: 0.35, clearcoat: 0.9 })); ringM.position.y = r + 0.5; g.add(ringM);
  const em = glowMat(C.seq, 1.8); const inner = new THREE.Mesh(new THREE.TorusGeometry(r - 0.28, 0.06, 8, 64), em); inner.position.y = r + 0.5; g.add(inner);
  const tk = []; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.12), em); m.position.set(Math.cos(a) * (r + 0.3), r + 0.5 + Math.sin(a) * (r + 0.3), 0.2); m.rotation.z = a + Math.PI / 2; g.add(m); tk.push(m); }
  return { g, glow(k, c = C.seq) { setGlow(em, c, 1.2 + 1.6 * k); }, spin(lt) { tk.forEach((m, k) => (m.visible = ((k + Math.floor(lt * 8)) % 12) < 9)); } };
}
/** 日志记录块（事件日志里的一格） */
function logTile(color) {
  const g = new THREE.Group(); const em = glowMat(color, 1.4);
  const b = mesh(new RoundedBoxGeometry(1.15, 0.36, 1.5, 2, 0.08), mat(0x23244a, { rough: 0.4, clearcoat: 0.8 })); b.position.y = 0.18; g.add(b);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 1.3), em); top.position.y = 0.38; g.add(top);
  return { g, glow(k, c = color) { setGlow(em, c, 0.4 + 1.6 * k); }, show(a) { g.visible = a > 0.01; g.scale.setScalar(Math.max(0.001, a)); } };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { A: archipelago(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-10, -4, p), lerp(24, 19, p), lerp(62, 54, p)], [lerp(-17, -15, p), 5, 0], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      archUpdate(s.A, lt);
    },
  },

  // ───────── 唯一、连续、有序 ─────────
  words: {
    mood: 'calm', stage: 'Terms · Unique, consecutive, ordered',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 3, tiles: true }), 0, 0, 0);
      const tw = place(R, tower({ h: 5.5, w: 3.2, d: 3.2, color: SRV[0], seed: 71 }), -1.5, Y, -9.4);
      const zs = [-4.4, 0, 4.4], xN = (n) => -6.6 + (n - 10) * 1.75;
      const rows = zs.map((z) => { const g = pad(11.4, 2.6, PAL.indigo); place(R, g, -2.2, Y, z); return g; });
      const r1 = [10, 12, 15].map((n) => place(R, plate(String(n), PAL.cyan)));
      const gaps = [11, 13, 14].map((n) => ({ r: place(R, ring(0.55, { color: PAL.amber, w: 0.07, k: 1.8 }), xN(n), Y + 0.55, zs[0]), l: place(R, label(String(n), { size: 0.56, color: '#ffd89a', bg: null, font: MONO }), xN(n), Y + 1.0, zs[0]) }));
      const r2 = [30, 10, 20].map((n) => place(R, plate(String(n), PAL.cyan)));
      const ord = ['1st', '2nd', '3rd'].map((t, i) => place(R, label(t, { size: 0.5, color: '#bdb9e8', bg: null }), -5.6 + i * 3.2, Y + 0.6, zs[1] + 1.0));
      const r3 = [10, 10, 11].map((n) => place(R, plate(String(n), PAL.cyan)));
      const vx = 7.4;
      const v1 = tag(R, '✓ Unique  ✓ Ordered  ✗ Gaps', 'warn', 0.62, vx, Y + 1.0, zs[0]), v2 = tag(R, '✓ Unique  ✗ Unordered', 'warn', 0.62, vx, Y + 1.0, zs[1]), v3 = tag(R, '✗ Collision', 'bad', 0.78, vx, Y + 1.0, zs[2]);
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 2, up: 2.4 }), xN(10), Y + 1.4, zs[2]);
      const T = { u: K.say('Unique means no repeats', -0.2), c: K.say('Consecutive means no gaps', -0.2), o: K.say('Ordered means comparing', -0.2), a: K.say('Ten, twelve, fifteen', -0.4), gap: K.say('but not consecutive', -0.2), b: K.say('Thirty, ten, twenty', -0.3), no: K.say('yet out of order', -0.2), x: K.say('Ten, ten, eleven', -0.4) };
      return { tw, rows, r1, gaps, r2, ord, r3, v1, v2, v3, boom, zs, xN, T };
    },
    update(s, lt, d, K) {
      const { T, zs, xN } = s, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(3, 0, p), lerp(17, 15.5, p), lerp(25, 22.5, p)], [lerp(1.6, 0.6, p), 1.6, -0.6], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      s.tw.blink(lt); s.tw.load(0.6 + 0.4 * Math.sin(lt * 5) ** 2);
      const rest = Y + 0.52;
      const drop = (pl, t0, x, z, yy = rest) => { const k = P(lt, t0, t0 + 0.5); pl.at(x, lerp(yy + 6, yy, eIn(k)), z).show(lt > t0 ? 1 : 0); };
      const ok1 = P(lt, T.gap - 1.2, T.gap - 0.7), ga = inn(lt, T.gap);
      [10, 12, 15].forEach((n, i) => { drop(s.r1[i], T.a + i * 0.5, xN(n), zs[0]); s.r1[i].tint(ok1 > 0.5 ? PAL.lime : PAL.cyan); });
      s.gaps.forEach((g, i) => { g.r.show(ga * (0.88 + 0.12 * Math.sin(lt * 5 + i))); g.l.show(ga); });
      s.v1.show(inn(lt, T.gap - 0.4));
      const bad = P(lt, T.no, T.no + 0.4);
      s.r2.forEach((pl, i) => { drop(pl, T.b + i * 0.45, -5.6 + i * 3.2, zs[1]); pl.tint(bad > 0.5 ? PAL.amber : PAL.cyan); });
      s.ord.forEach((l, i) => l.show(inn(lt, T.b + i * 0.45 + 0.3)));
      s.v2.show(inn(lt, T.no));
      // 10 砸在 10 上
      const tc = T.x + 1.0, hot = lt > tc;
      drop(s.r3[0], T.x, xN(10), zs[2]);
      if (!hot) { drop(s.r3[1], T.x + 0.5, xN(10), zs[2], rest + 1.0); s.r3[1].inner.rotation.z = 0; }
      else { const k = P(lt, tc, tc + 0.9); s.r3[1].at(xN(10) - eOut(k) * 1.4, rest + 1.0 + hop(k) - eIn(P(lt, tc + 0.5, tc + 1.2)), zs[2] + eOut(k) * 0.8).show(1 - P(lt, tc + 1.4, tc + 1.8)); s.r3[1].inner.rotation.z = eOut(k) * 0.8; }
      drop(s.r3[2], T.x + 1.2, xN(11), zs[2]);
      s.r3[0].tint(hot ? PAL.red : PAL.cyan, 2 + hot); s.r3[1].tint(hot ? PAL.red : PAL.cyan, 2 + hot); s.r3[2].tint(PAL.cyan);
      s.boom.play(P(lt, tc, tc + 1.0)); s.v3.show(inn(lt, tc, 0.3));
      s.rows[0].userData.glow(ok1 > 0.5 ? 0.9 : 0.5, ok1 > 0.5 ? PAL.lime : PAL.indigo); s.rows[1].userData.glow(0.5 + 0.4 * bad, bad > 0.5 ? PAL.amber : PAL.indigo); s.rows[2].userData.glow(hot ? 1 : 0.5, hot ? PAL.red : PAL.indigo);
      K.cam.shake(0.18 * pulse(lt, tc, tc + 0.5, 0.1));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = inn(lt, T.u) * (1 - eIn(P(lt, T.gap - 1.0, T.gap - 0.5)));
      const lines = [[T.u, 'Unique: no repeats'], [T.c, 'Consecutive: no gaps'], [T.o, 'Ordered: size tells the order']].filter(([t]) => lt >= t).map(([, t]) => [t, H.COL.ink]);
      H.card(1330, 320, 530, { tag: 'THREE WORDS', title: 'Three different things', lines, color: H.COL.indigo, a, size: 26 });
    },
  },

  // ───────── 朴素做法：多主自增 ─────────
  multi: {
    mood: 'action', stage: 'Naive way · Multi-master increment',
    build(K) {
      place(K.root, island({ r: 15, seed: 5, tiles: true }), 0, 0, 0);
      const A = place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.cyan }), 9, Y, -3.4), B = place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.indigo }), 9, Y, 3.4);
      const Cs = place(K.root, silo({ r: 1.3, h: 3.0, color: PAL.lime }), -0.5, Y, -8);
      [A, B, Cs].forEach(matte);
      const la = place(K.root, label('A: 1, 3, 5 … step 2', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), 8.6, Y + 6.4, -3.4);
      const lb = place(K.root, label('B: 2, 4, 6 … step 2', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 8.6, Y + 0.2, 5.8);
      const lc = place(K.root, label('Add C · step 3?', { size: 0.6, color: '#e6ffd6', border: PAL.lime }), -0.5, Y + 4.4, -8);
      const belt = pad(13, 2.2, PAL.cyan); place(K.root, belt, -1.6, Y, 0);
      const stripes = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 1.9), glowMat(PAL.cyan, 0.8)); K.root.add(m); return m; });
      const tA = K.say('each one counts on its own', -0.5), tF = Math.max(K.say('A has reached', -0.2), tA + 4.4), t20 = K.say('B is still issuing twenty', 0.2), t23 = K.say('B\'s next number', -0.3), tHit = K.say('Collision!', -0.15);
      const E = [];
      [1, 2, 3, 4, 5].forEach((n, i) => E.push({ n, src: i % 2, t: tA + i * 0.85 }));
      [97, 99, 101].forEach((n, i) => E.push({ n, src: 0, t: tF + i * 0.85 }));
      E.push({ n: 20, src: 1, t: Math.max(t20, tF + 3 * 0.85) });
      E.push({ n: 23, src: 1, t: t23, hold: true });
      E.forEach((e) => (e.p = place(K.root, plate(String(e.n), e.src ? PAL.indigo : PAL.cyan, { w: 1.25 }))));
      const ghost = place(K.root, plate('23', PAL.cyan, { w: 1.25 }));
      const gl = place(K.root, label('A already issued 23', { size: 0.58, color: '#cff6ff', bg: 'rgba(10,30,50,0.85)', border: PAL.cyan }), 0, 0, 0);
      const l20 = place(K.root, label('20 came later, yet 20 < 101', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 0, 0, 0);
      const lhit = place(K.root, label('✗ Collision!', { size: 0.85, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 4.2, Y + 3.6, 0);
      const ff = place(K.root, label('▸▸ Fast forward', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 8.6, Y + 7.8, -3.4);
      const boom = place(K.root, burst({ color: PAL.red, n: 28, spread: 2.4, up: 2.6 }), 4.2, Y + 1.2, 0);
      return { A, B, Cs, la, lb, lc, belt, stripes, E, ghost, gl, l20, lhit, ff, boom, tA, tF, t20, t23, tHit, tC: K.say('Add a third machine', -0.2), tGh: K.say('A issued that long ago', -0.4), tCmp: K.say('Size says nothing') };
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
      s.A.color(PAL.cyan, 2.4 + emitA * 2); s.B.color(PAL.indigo, 2.4 + emitB * 2);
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
      const lines = [['✓ Same step: no collisions', H.COL.lime]];
      if (lt > s.tCmp) lines.push(['✗ Size ≠ order', H.COL.red]);
      if (lt > s.tC) lines.push(['✗ New machine, new step', H.COL.red]);
      if (lt > s.tHit + 0.6) lines.push(['✗ Hard across data centers', H.COL.red]);
      H.card(52, 330, 400, { tag: 'MULTI-MASTER', title: 'Own start, step k', lines, color: H.COL.cyan, a: eOut(P(lt, s.tA + 1.5, s.tA + 2.1)) * out, size: 25 });
    },
  },

  // ───────── 两个极端：UUID ↔ 票据服务器 ─────────
  poles: {
    mood: 'action', stage: 'Two extremes · No coordination vs central',
    build(K) {
      const R = K.root, LX = -15, RX = 15;
      place(R, island({ r: 11, seed: 12, tiles: true }), LX, 0, 0); place(R, island({ r: 10.5, seed: 14, tiles: true }), RX, 0, 0);
      const pL = tag(R, 'No coordination', 'ext', 0.9, LX, Y + 0.4, 7.5), pR = tag(R, 'Fully central', 'warn', 0.9, RX, Y + 0.4, 7.5);
      // 左：UUID
      const tws = [-6, 0, 6].map((x, i) => place(R, tower({ h: 4.2 + (i % 2), w: 2.6, d: 2.6, color: SRV[i], seed: 90 + i }), LX + x, Y, -5.6));
      place(R, socket(6.4), LX - 3.2, Y, 3.2);
      const lsk = tag(R, '64-bit integer', 'name', 0.6, LX - 3.2, Y + 0.1, 5.0);
      const mini = Array.from({ length: 9 }, (_, i) => place(R, rod(i + 1)));
      const r1 = place(R, rod(11)), lover = tag(R, 'UUID 128 bits · twice as wide', 'bad', 0.66, LX + 1.6, Y + 2.5, 3.2);
      const sorts = [rod(21), rod(22), rod(23)].map((r) => place(R, r));
      const vals = ['f3a9…', '07c1…', 'b25e…'], ord = [1, 2, 0]; // 按值排序后：②07c1 ③b25e ①f3a9
      const sl = vals.map((v, i) => tag(R, `${'①②③'[i]} ${v}`, 'ext', 0.58, 0, 0, 0, MONO));
      const lsort = tag(R, 'Sorted: ② ③ ①, not creation order', 'bad', 0.6, LX + 1.2, Y + 6.9, 0.5);
      // 右：票据服务器
      const tw = place(R, tower({ h: 6.5, w: 4.2, d: 4.2, color: 0x4a3a7e, seed: 31 }), RX, Y, 0);
      const disp = mesh(new RoundedBoxGeometry(2.4, 1.2, 0.8, 3, 0.15), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })); disp.position.set(RX, Y + 2.0, 2.4); R.add(disp);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.1), glowMat(PAL.amber, 2.6)); slot.position.set(RX, Y + 2.0, 2.82); R.add(slot);
      const cnt = place(R, label('№ 1000', { size: 0.85, color: '#ffe7b0', border: PAL.amber, font: MONO }), RX, Y + 8.2, 0);
      const sparks = place(R, burst({ color: PAL.red, n: 40, spread: 4, up: 4 }), RX, Y + 6, 0);
      const lfail = tag(R, '✗ Single point of failure', 'bad', 0.95, RX, Y + 8.2, 0);
      const T = { u: K.say('One is the UUID', -0.5), gen: K.say('Every machine makes its own', -0.3), w: K.say('The cost: one hundred', -0.4), x2: K.say('twice the width', -0.2), rnd: K.say('Random versions do not', -0.3), tk: K.say('The other is the ticket', -0.3), one: K.say('one machine numbers everything', -0.3), good: K.say('Short, ordered numbers', -0.2), sp: K.say('a single point', -0.1), fail: K.say('When it stops', 0.1), all: K.say('nobody gets a number') };
      const dirs = [-2.1, -0.75, 0.75, 2.1], Q = [];
      for (let i = 0; i < 16; i++) { const arrive = T.tk + 1.2 + i * 0.62; Q.push({ a: dirs[i % 4] + (rnd(i) - 0.5) * 0.25, arrive, served: arrive < T.fail - 0.1, n: 1001 + i }); }
      const q = [0, 0, 0, 0]; Q.forEach((r, i) => { if (!r.served) r.q = q[i % 4]++; });
      Q.forEach((r) => { r.b = place(R, bit({ color: PAL.cyan, scale: 1.1 })); r.p = place(R, plate(String(r.n), PAL.amber, { w: 1.25, h: 0.8, size: 0.55 })); r.qm = tag(R, '?', 'bad', 0.72); });
      return { LX, RX, pL, pR, tws, lsk, mini, r1, lover, sorts, sl, ord, lsort, tw, slot, cnt, sparks, lfail, Q, T };
    },
    update(s, lt, d, K) {
      const { T, LX, RX } = s;
      const cam = camK(lt, [[0, [-3, 19, 47], [0, 3.6, 0]], [T.u, [-4, 17, 43], [-2, 3.6, 0]], [T.u + 1.4, [LX + 1, 10, 24], [LX + 2.2, 3.6, 0]], [T.tk - 0.2, [LX + 3.5, 9.4, 23], [LX + 2.6, 3.6, 0]], [T.tk + 1.2, [RX - 7, 14, 25], [RX + 2.8, 3.6, 0]], [d, [RX + 4, 13, 24], [RX + 3, 3.6, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 2.0);
      s.pL.show(pulse(lt, 0.8, T.u + 0.9, 0.35)); s.pR.show(pulse(lt, 1.2, T.u + 0.9, 0.35));
      // ── UUID ──
      s.tws.forEach((t, i) => { t.blink(lt + i); t.load(0.7 + 0.3 * Math.sin(lt * 4 + i * 2) ** 2); });
      s.mini.forEach((r, i) => { const j = i % 3, u = (lt * 0.42 + i * 0.37) % 1, on = lt < T.rnd; r.at(LX + [-6, 0, 6][j] + (rnd(i) - 0.5) * 2 * u, Y + 5.4 + u * 4, -5.6 + u * 1.5).show(on ? Math.min(1, u * 5, (1 - u) * 4) * 0.27 : 0); r.g.rotation.y = 0.3 * (j - 1); });
      s.lsk.show(inn(lt, T.w) * (1 - P(lt, T.rnd, T.rnd + 0.4)));
      const k1 = eIO(P(lt, T.w, T.w + 1.1)), out = P(lt, T.rnd - 0.2, T.rnd + 0.4);
      s.r1.at(LX, lerp(Y + 5.5, Y + 0.85, k1) + hop(k1) * 2 + eIn(out) * 3, lerp(-5.6, 3.2, k1)).over(lt > T.x2).show(lt > T.w ? lerp(0.3, 1, k1) * (1 - out) : 0);
      s.lover.show(pulse(lt, T.x2, T.rnd, 0.25));
      const sa = pulse(lt, T.rnd + 0.1, T.tk + 0.4, 0.3), sk = eIO(P(lt, T.rnd + 0.9, T.rnd + 1.7));
      s.sorts.forEach((r, i) => { const yy = Y + 5.2 - lerp(i, s.ord.indexOf(i), sk) * 1.4; r.at(LX + 2.0, yy, 0.8).show(sa * 0.78); s.sl[i].g.position.set(LX - 5.2, yy, 0.8); s.sl[i].show(sa); });
      s.lsort.show(pulse(lt, T.rnd + 1.5, T.tk + 0.3, 0.25));
      // ── 票据服务器 ──
      const dead = lt > T.fail, dk = P(lt, T.fail, T.fail + 0.6);
      s.tw.hot(dk).load(dead ? 0.08 + 0.3 * pulse(lt, T.fail, T.fail + 0.5, 0.1) : 0.9); s.tw.blink(dead ? lt * 4 : lt);
      setGlow(s.slot.material, dead ? PAL.red : PAL.amber, dead ? 1.2 : 2.6);
      s.sparks.play(P(lt, T.fail, T.fail + 1.4));
      K.cam.shake(0.3 * pulse(lt, T.fail, T.fail + 0.8, 0.1)); K.fx.flash(1, 0.15, 0.25, 0.22 * pulse(lt, T.fail, T.fail + 0.4, 0.1));
      let last = 1000;
      for (const r of s.Q) {
        const ca = Math.cos(r.a), sn = Math.sin(r.a), stopR = 3.8 + (r.served ? 0 : r.q * 1.5), k = lt - (r.arrive - 1.4); r.qm.show(0);
        if (k < 0) { r.b.show(0); r.p.show(0); continue; }
        if (lt < r.arrive || !r.served) {
          const rr = lerp(10, stopR, eOut(P(k, 0, 1.4))), x = RX + sn * rr, z = ca * rr, tq = Math.max(r.arrive, T.fail), red = !r.served && lt > tq;
          r.b.at(x, Y + (k < 1.4 ? hop((k * 2.6) % 1) * 0.3 : 0), z).look(RX, 0).tint(red ? PAL.red : PAL.cyan, red ? 0.45 : 0.32).show(eBack(P(k, 0, 0.3))); r.p.show(0);
          if (red) { r.qm.g.position.set(x, Y + 2.0 + Math.sin(lt * 4 + r.n) * 0.1, z); r.qm.show(inn(lt, tq, 0.4)); }
          continue;
        }
        last = r.n; // 取到号：号码牌从出票口弹到头顶，然后离开
        const k2 = lt - r.arrive, aa = r.a + 0.5 * eIO(P(k2, 0.6, 1.6)), rr = lerp(stopR, 10, eIO(P(k2, 0.6, 2.6))), x = RX + Math.sin(aa) * rr, z = Math.cos(aa) * rr, mv = k2 > 0.6, pk = eOut(P(k2, 0, 0.45));
        r.b.at(x, Y + (mv ? hop((k2 * 2.6) % 1) * 0.3 : 0), z).look(mv ? RX + (x - RX) * 2 : RX, mv ? z * 2 : 0).tint(k2 > 0.3 ? PAL.lime : PAL.cyan, 0.4).show(1 - P(k2, 2.2, 2.6));
        r.p.at(lerp(RX, x, pk), lerp(Y + 2.0, Y + 1.25, pk) + hop(pk) * 1.6, lerp(2.9, z, pk)).show(1 - P(k2, 2.2, 2.6)); r.p.g.rotation.y = r.a;
      }
      s.cnt.set(`№ ${last}`); s.cnt.show(inn(lt, T.tk + 0.6) * (1 - P(lt, T.fail, T.fail + 0.3))); s.lfail.show(inn(lt, T.fail + 0.2));
    },
    hud(s, lt, d, H) {
      const T = s.T, l1 = [['✓ Each makes its own, scales freely', H.COL.lime]], l2 = [['✓ Short, in order of issue', H.COL.lime]];
      if (lt > T.x2) l1.push(['✗ 128 bits, twice a 64-bit integer', H.COL.red]);
      if (lt > T.rnd + 0.5) l1.push(['✗ Random: not sorted by time', H.COL.red]);
      if (lt > T.sp) l2.push(['✗ It stops, all numbering stops', H.COL.red]);
      H.card(1330, 640, 530, { tag: 'UUID', title: 'No coordination', lines: l1, color: H.COL.pink, a: inn(lt, T.gen + 0.6) * (1 - eIn(P(lt, T.tk - 0.5, T.tk - 0.1))), size: 24 });
      H.card(1330, 640, 530, { tag: 'TICKET SERVER', title: 'One machine for all', lines: l2, color: H.COL.amber, a: inn(lt, T.good) * fadeOut(lt, d), size: 24 });
    },
  },

  // ───────── 雪花算法：位分配 + 为什么不重复 ─────────
  bits: {
    mood: 'calm', stage: 'Middle road · Snowflake', portrait: { view: { w: 1220 }, hud: [1320, 610, 1870, 860] },
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 21, tiles: true }), 0, 0, -1);
      const fl = place(R, flake(PAL.cyan, 2.4), 0, Y + 10.4, -13);
      const row = bitRow(64); R.add(row.g);
      const counts = [1, 41, 5, 5, 12], below = [false, false, true, false, true];
      const L = ['Sign · 1 bit', 'Timestamp · 41 bits (ms)', 'DC · 5 bits', 'Machine · 5 bits', 'Sequence · 12 bits'].map((n, i) => place(R, label(n, { size: 0.64, color: '#ffffff', border: ROWC[i] })));
      const zero = place(R, label('0', { size: 0.62, color: '#ffffff', bg: null, font: MONO }));
      const hi = place(R, label('High', { size: 0.56, color: '#a9a6d6', bg: null })), lo = place(R, label('Low', { size: 0.56, color: '#a9a6d6', bg: null }));
      const tS = ['one sign bit', 'forty-one bits', 'five for the data center', 'five for the machine', 'twelve for a sequence'].map((ph) => K.say(ph, -0.15));
      // 两个号码上下对比：每次只有一段不同
      const B = [[1, 'Different data center', ['t1000', 'dc1', 'm1', 's0'], ['t1000', 'dc2', 'm1', 's0']], [2, 'Different machine', ['t1000', 'dc1', 'm1', 's0'], ['t1000', 'dc1', 'm2', 's0']], [0, 'Different millisecond', ['t1000', 'dc1', 'm1', 's0'], ['t1001', 'dc1', 'm1', 's0']], [3, 'Different sequence', ['t1000', 'dc1', 'm1', 's0'], ['t1000', 'dc1', 'm1', 's1']]];
      const up = place(R, idBar(B[0][2])), dn = place(R, idBar(B[0][3]));
      const ne = place(R, label('≠', { size: 0.9, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }));
      return { fl, row, counts, L, below, zero, hi, lo, tS, B, up, dn, ne, tSplit: K.say('splits sixty-four bits', -0.3), tHigh: K.say('Time sits in the high bits', -0.2), tBig: K.say('sort roughly by time', -0.2), tAny: K.say('Change any one of the four', -0.5), tPre: K.say('machine numbers must never repeat', -0.2), tFull: K.say('a millisecond\'s four thousand', -0.2) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), dq = eIO(P(lt, s.tAny - 0.4, s.tAny + 0.7));
      K.cam.set([lerp(-2, 2, p), lerp(8.6, 9.4, dq), lerp(27.5, 27, p)], [lerp(-0.4, 0.4, p), lerp(4.0, 4.4, dq), 0], 40);
      K.fx.dof(0.5, 0.32, 1.5);
      s.fl.g.rotation.set(0, Math.sin(lt * 0.5) * 0.3, lt * 0.15);
      const sep = eIO(P(lt, s.tSplit, s.tSplit + 1.2)), by = lerp(Y + 3.2, Y + 6.2, dq), c = s.counts, hiT = pulse(lt, s.tHigh, s.tAny, 0.3);
      const cyc = Math.max(0.6, (s.tPre - s.tAny - 0.5) / 4), ci = clamp(Math.floor((lt - s.tAny - 0.4) / cyc), 0, 3), df = s.B[ci][0];
      for (let i = 0; i < 64; i++) {
        const sg = segOf(i, c), a0 = segStart(sg, c), t0 = s.tS[sg] + (i - a0) * 0.015, lit = lt >= s.tS[sg];
        const k = lit ? 0.8 + 0.45 * pulse(lt, s.tS[sg], s.tS[sg] + 1.2, 0.2) + (sg === 1 ? 0.35 * hiT * (0.6 + 0.4 * Math.sin(lt * 5 - i * 0.3)) : 0) : 0.3;
        s.row.set(i, rowX(i, c, sep), by + hop(P(lt, t0, t0 + 0.4)) * 0.8 + (sg === 1 ? hiT * 0.35 : 0), 0, lit ? ROWC[sg] : 0x8f8dc0, k, eBack(P(lt, 0.3 + i * 0.022, 0.65 + i * 0.022)));
      }
      s.row.done();
      s.L.forEach((l, i) => { const x = segMid(i, c, sep); l.g.position.set(i === 0 ? x - 0.6 : x, s.below[i] ? by - 1.15 : by + 1.75, 0.4); l.show(eOut(P(lt, s.tS[i], s.tS[i] + 0.4))); });
      s.zero.g.position.set(rowX(0, c, sep), by + 0.36, 0.45); s.zero.show(inn(lt, s.tS[0] + 0.3));
      const ea = inn(lt, s.tSplit, 0.6);
      s.hi.g.position.set(rowX(0, c, sep) - 1.2, by, 0.4); s.hi.show(ea); s.lo.g.position.set(rowX(63, c, sep) + 1.2, by, 0.4); s.lo.show(ea);
      // 对比：只有一段不同
      const b = s.B[ci], bk = eBack(P(lt, s.tAny, s.tAny + 0.6)), ph = lt - s.tAny - 0.4 - ci * cyc, hk = P(ph, 0.1, 0.35);
      s.up.set(b[2]).at(0, Y + 2.3, 5).show(bk); s.dn.set(b[3]).at(0, Y + 0.5, 5).show(bk);
      const ks = [0, 1, 2, 3].map((q) => (q === df ? lerp(0.5, 0.85, hk) : 0.12));
      s.up.hi(ks); s.dn.hi(ks);
      s.ne.g.position.set(s.up.segs[df].cx, Y + 1.85, 5.6); s.ne.show(bk > 0.9 ? eBack(hk) : 0);
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.tBig) * (1 - eIn(P(lt, s.tAny - 0.6, s.tAny - 0.2)));
      H.card(1330, 660, 530, { tag: 'ORDER', title: 'Time first → rough order', lines: [['Later time, larger number', H.COL.ink]], color: H.COL.amber, a, size: 24 });
      const out = fadeOut(lt, d), b = inn(lt, s.tAny + 0.6) * out;
      const ci = clamp(Math.floor((lt - s.tAny - 0.4) / Math.max(0.6, (s.tPre - s.tAny - 0.5) / 4)), 0, 3);
      H.card(52, 640, 440, { tag: 'UNIQUE', title: 'One field is enough', lines: [[s.B[ci][1], [H.COL.amber, H.COL.pink, H.COL.indigo, H.COL.cyan][s.B[ci][0]]]], color: H.COL.lime, a: b, size: 26 });
      const lines = [['Machine number: never shared', H.COL.ink]]; if (lt > s.tFull) lines.push(['0–4095 used up: wait for next ms', H.COL.ink]);
      H.card(1330, 620, 530, { tag: 'PRECONDITION', title: 'What uniqueness needs', lines, color: H.COL.amber, a: inn(lt, s.tPre) * out, size: 24 });
    },
  },

  // ───────── 首领：时钟回拨 ─────────
  clock: {
    mood: 'action', stage: 'Problem · Clock rollback', portrait: { view: { w: 1100 }, hud: [1320, 320, 1870, 660] },
    build(K) {
      place(K.root, island({ r: 15, seed: 33, top: BOSS_TOP }), 0, 0, 0);
      const MS = [997, 998, 999, 1000, 1001, 1002], mx = (ms) => (ms - 999.5) * 3.3;
      const tiles = MS.map((m) => { const g = pad(3.0, 3.6, PAL.indigo); place(K.root, g, mx(m), Y, 0); return g; });
      MS.forEach((m) => place(K.root, label(String(m), { size: 0.58, color: '#ffe7b0', bg: null, font: MONO }), mx(m), Y + 0.6, 2.3));
      const hist = [998, 999, 1000].map((m) => place(K.root, plate('s0', PAL.indigo, { w: 1.1, h: 0.75, size: 0.55 })));
      const tw = place(K.root, clockTower({ h: 6, seed: 160 }), -9, Y, -8);
      // 上次发号的旗子
      const flag = new THREE.Group(); place(K.root, flag, mx(1000) + 1.0, Y, -1.4);
      const pole = mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); pole.position.y = 2.1; flag.add(pole);
      const fm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.06), glowMat(PAL.amber, 1.8)); fm.position.set(0.65, 3.7, 0); flag.add(fm);
      const lflag = place(K.root, label('Last issued 1000', { size: 0.6, color: '#ffe7b0', border: PAL.amber, font: SANS }), mx(1000) + 1.6, Y + 5.6, -1.4);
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
      const lalarm = place(K.root, label('Refuse + alarm', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.92)', border: PAL.red }), -9, Y + 3.6, -4.2);
      const T = { tBack: K.say('steps back two milliseconds', -0.3), tNaive: K.say('Keep issuing', -0.2), tDup: K.say('hand out duplicates', -0.3), tRe: K.say('The fix', -0.3), tCmp: K.say('compare with the last issue time', 0), tWait: K.say('A small rollback', -0.2), tBig: K.say('A large one', 0.1), tRej: K.say('refuse to issue', -0.2), tNTP: K.say('NTP sync', -0.2) };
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
      let nx = s.mx(Math.min(lt > wt ? nowI + eIO(P(now - nowI, 0.6, 1)) : now, 1001)); if (lt > s.tBig) nx = lerp(s.mx(1001), -12, eIO(big));
      const behind = nowI < 1000 || lt > s.tBig;
      s.nowG.position.set(nx, Y, 1.0); setGlow(s.colM, behind ? PAL.red : PAL.cyan, 1.2);
      s.nowG.children[1].material.color.set(behind ? PAL.red : PAL.cyan).multiplyScalar(2.6);
      s.lnow.g.position.set(nx + eIO(big) * 2.6, Y + (6.3), 1.0); s.lnow.set(lt > s.tBig + 0.3 ? 'now −5 s (example)' : `now ${nowI}`, behind ? '#ffb3bd' : '#cff6ff'); s.lnow.show(1);
      K.fx.flash(0.6, 0.8, 1, 0.3 * pulse(lt, s.tBack, s.tBack + 0.5, 0.15) + 0.35 * pulse(lt, s.tRe - 0.1, s.tRe + 0.6, 0.2));
      s.MS.forEach((m, i) => s.tiles[i].userData.glow(m === nowI && lt < s.tBig ? 1 : 0.2, m === nowI && lt < s.tBig ? (behind ? PAL.red : PAL.cyan) : PAL.indigo));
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
      const cmpTxt = lt > s.tBig ? 'now far behind → refuse' : nowI <= 1000 ? `now ${nowI} ≤ last 1000 → wait` : 'now 1001 > last 1000 → issue';
      s.cmp.set(cmpTxt, lt > s.tBig || nowI <= 1000 ? '#ffd1d6' : '#e6ffd6'); s.cmp.g.position.set(-9, Y + 4.4, -4.2); s.cmp.show(good ? eOut(P(lt, s.tCmp - 0.2, s.tCmp + 0.3)) * (1 - P(lt, s.tRej + 0.4, s.tRej + 0.8)) : 0);
      const al = lt > s.tRej ? 0.5 + 0.5 * Math.sin(lt * 12) : 0; s.siren.visible = lt > s.tRej - 0.3; setGlow(s.siren.material, PAL.red, 1 + 2.5 * al); s.sh.visible = s.siren.visible; s.sh.scale.setScalar(3 + al * 3);
      s.lalarm.show(eOut(P(lt, s.tRej, s.tRej + 0.4)));
      s.tw.hot(lt > s.tRej ? 0.5 + 0.3 * al : 0); s.tw.hand((lt > s.tBig ? lerp(1001, 996, eIO(big)) : now) - 1000, behind ? PAL.red : PAL.cyan);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tRe - 0.1, s.tRe + 1.1, 0.2);
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Again, done the right way', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      const w = pulse(lt, s.tDup + 0.4, s.tRe - 0.2, 0.25);
      H.card(1330, 330, 530, { tag: 'CLOCK ROLLBACK', title: 'Back to a used moment', lines: [['Same time + same sequence → repeat', H.COL.mute]], color: H.COL.red, a: w, size: 24 });
      const b = eOut(P(lt, s.tNTP, s.tNTP + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 420, 530, { tag: 'NTP', title: 'Less drift ≠ protection', lines: [['Compare with last time, every ID', H.COL.ink], ['Small: wait. Large: refuse + alarm', H.COL.mute]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 多台机器：时钟不一致 ─────────
  skew: {
    mood: 'action', stage: 'Many machines · Clocks disagree',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 51, tiles: true }), 0, 0, 0);
      const s1 = place(R, clockTower({ w: 3.8, h: 7, color: SRV[0], seed: 161 }), -8, Y, -4.5), s2 = place(R, clockTower({ w: 3.8, h: 7, color: SRV[1], seed: 162 }), 8, Y, -4.5);
      const ck = [-8, 8].map((x) => tag(R, '12:00:05.000', 'warn', 0.78, x, Y + 8.9, -4.5, MONO));
      const sl = [tag(R, 'Server 1', 'name', 0.58, -8, Y + 0.1, -1.6), tag(R, 'Server 2', 'name', 0.58, 8, Y + 0.1, -1.6)];
      const shelf = new THREE.Group(); place(R, shelf, 0, Y, 5);
      const sb = mesh(new RoundedBoxGeometry(9, 0.5, 2.6, 3, 0.15), mat(0x23244a, { rough: 0.9, clearcoat: 0 })); sb.position.y = 0.25; shelf.add(sb);
      const sm = glowMat(PAL.indigo, 1.6);
      for (const sx of [-2.2, 2.2]) { const r = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.1, 48), sm); r.rotation.x = -Math.PI / 2; r.position.set(sx, 0.52, 0); shelf.add(r); }
      const arr = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 4), glowMat(PAL.indigo, 2)); arr.rotation.z = -Math.PI / 2; arr.position.set(4.0, 0.7, 0); shelf.add(arr);
      const shL = place(R, label('Sorted by ID, smallest first', { size: 0.6, color: '#dcdaff', bg: null }), 0, Y + 0.6, 7.4);
      const A = place(R, bit({ color: PAL.cyan, scale: 1.2 })), B = place(R, bit({ color: PAL.indigo, scale: 1.2 }));
      const lA = tag(R, 'Alice', 'name', 0.7, -12, Y + 2.2, 4), lB = tag(R, 'Bob', 'name', 0.7, 12, Y + 2.2, 4);
      const q = place(R, bit({ color: PAL.cyan })), r = place(R, bit({ color: PAL.cyan })), ql = tag(R, 'Ask', 'name', 0.6), rl = tag(R, 'Answer', 'name', 0.6);
      const zap = place(R, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2.4 }), -2.2, Y + 1.2, 5);
      const T = { clk: K.say('server two\'s clock', -0.2), lag: K.say('zero point eight seconds slow', 0), ask: K.say('Alice asks first', -0.4), ans: K.say('Bob answers after', -0.2), small: K.say('the smaller ID', 0), cut: K.say('jumps ahead', 0), dev: K.say('Clocks always drift', -0.2), glob: K.say('only roughly ordered', -0.1) };
      return { s1, s2, ck, sl, shL, A, B, lA, lB, q, r, ql, rl, zap, sm, T };
    },
    update(s, lt, d, K) {
      const T = s.T, wrong = P(lt, T.cut, T.cut + 0.4);
      K.fx.mood(0xff2244, 0.32 * wrong);
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 3, p), lerp(13, 12, p), lerp(28, 25.5, p)], [0, 3.6, 0.2], 40);
      K.fx.dof(0.5, 0.28, 1.8);
      // 问题在 05.000 盖戳，回答晚 0.5 秒盖戳；服务器 2 慢 0.8 秒
      const tQ = T.ask, tR = T.ans + 0.2, real = keys(lt, [[tQ - 1.8, 4.4], [tQ + 1.2, 5.0], [tR + 1.2, 5.5], [tR + 7.2, 6.6]], (u) => u);
      const fmt = (v) => `12:00:0${v.toFixed(3)}`, lag = eIO(P(lt, T.lag - 0.2, T.lag + 0.6)), off = 0.8 * lag;
      s.ck[0].set(fmt(real)).show(inn(lt, T.clk - 0.4)); s.ck[1].set(fmt(real - off)).show(inn(lt, T.clk - 0.4)); restyle(s.ck[1], lag > 0.5 ? 'bad' : 'warn');
      s.s1.hand(real).blink(lt); s.s2.hand(real - off, lag > 0.5 ? PAL.red : PAL.cyan).blink(lt); s.s2.hot(lag * 0.35);
      s.sl[0].show(1); s.sl[1].set(lag > 0.5 ? 'Server 2 · 0.8 s slow (example)' : 'Server 2').show(1); restyle(s.sl[1], lag > 0.5 ? 'bad' : 'name');
      s.A.at(-12, Y, 4).face(0.6).tint(PAL.cyan).show(1); s.B.at(12, Y, 4).face(-0.6).tint(PAL.indigo).show(1); s.lA.show(1); s.lB.show(1);
      const cut = P(lt, T.cut - 0.5, T.cut + 0.1), SX = 2.2;
      const go = (b, l, t0, x0, doorX, slotX, txt, id, red) => {
        const k = lt - t0; if (k < 0) { b.show(0); l.show(0); return; }
        let x, z, y = Y;
        if (k < 1.0) { const e = eIO(k); x = lerp(x0, doorX, e); z = lerp(4, -1.4, e); y += hop((k * 2.6) % 1) * 0.3; }
        else if (k < 1.4) { x = doorX; z = -1.4; }
        else { const e = eIO(P(k, 1.4, 2.3)); x = lerp(doorX, slotX, e); z = lerp(-1.4, 5, e); y += hop(e) * 1.4 + 0.5 * e; }
        b.at(x, y, z).face(0).tint(red ? PAL.red : PAL.cyan, 0.45).show(eBack(P(k, 0, 0.3)));
        l.g.position.set(x, y + 1.9, z); l.set(k > 1.2 ? `${txt} · ID ${id}` : txt).show(1); restyle(l, red ? 'bad' : 'name');
      };
      go(s.q, s.ql, tQ, -12, -7, lerp(-SX, SX, eIO(cut)), 'Ask', '05.000', false);
      go(s.r, s.rl, tR, 12, 7, -SX, 'Answer', '04.700', wrong > 0.5);
      if (cut > 0 && cut < 1) { s.q.g.position.y += hop(cut) * 1.2; s.ql.g.position.y += hop(cut) * 1.2; }
      s.zap.play(P(lt, T.cut, T.cut + 0.9)); K.cam.shake(0.2 * pulse(lt, T.cut, T.cut + 0.8, 0.15));
      setGlow(s.sm, wrong > 0.5 ? PAL.red : PAL.indigo, 1.6 + wrong);
      s.shL.show(inn(lt, tQ + 1.4));
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.T.dev) * fadeOut(lt, d);
      H.card(52, 715, 500, { tag: 'CLOCK SKEW', title: 'Timestamp ≠ true order', lines: [['Truth: ask first, then answer', H.COL.ink], ['By ID: ans 04.700 < ask 05.000', H.COL.red]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 局部顺序：会话内 / 分区内 ─────────
  local: {
    mood: 'action', stage: 'Solution · Order locally',
    build(K) {
      const R = K.root, QX = 33;
      place(R, island({ r: 14, seed: 52, tiles: true }), 0, 0, 0); place(R, island({ r: 12, seed: 58, tiles: true }), QX, 0, 0);
      const disp = (x, z, sc, col) => {
        const g = new THREE.Group(); place(R, g, x, Y, z);
        const b = mesh(new RoundedBoxGeometry(2.6, 3.2, 2.0, 3, 0.3), mat(0x2e2b5e, { rough: 0.4, clearcoat: 0.8 })); b.position.y = 1.6; g.add(b);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), glowMat(col, 1.6)); scr.position.set(0, 2.4, 1.01); g.add(scr);
        const sl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.05), glowMat(col, 2.2)); sl.position.set(0, 1.2, 1.02); g.add(sl);
        return { g, scr, col, sc };
      };
      const dAB = disp(-2.5, -3.5, 1, PAL.lime), dAC = disp(9, -5, 0.8, PAL.amber);
      const nAB = tag(R, '', 'ok', 0.62, -2.5, Y + 4.6, -3.5), nAC = tag(R, '', 'warn', 0.58, 9, Y + 4.0, -5);
      const shelf = (x, z, n, w) => { const g = new THREE.Group(); place(R, g, x, Y, z); const b = mesh(new RoundedBoxGeometry(n * w, 0.45, 2.4, 3, 0.15), mat(0x23244a, { rough: 0.9, clearcoat: 0 })); b.position.y = 0.22; g.add(b); const m = glowMat(PAL.indigo, 1.4); for (let i = 0; i < n; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 40), m); r.rotation.x = -Math.PI / 2; r.position.set((i - (n - 1) / 2) * w, 0.47, 0); g.add(r); } return m; };
      const mAB = shelf(-2.5, 5, 3, 3.2); shelf(9, 3, 2, 2.7);
      const T = { own: K.say('let each conversation number', -0.3), n: K.say('one, two, three', -0.2), cmp: K.say('No more comparing two machines', -0.2), q: K.say('Message queues work the same', -0.4), inP: K.say('ordered within a partition', -0.2), no: K.say('no promise between', -0.1), par: K.say('Conversations never wait', -0.2), add: K.say('scale by adding machines', -0.3) };
      // [会话, 等候位 x, z, 文本, 会话内序号]
      const M = [['AB', -10.4, 3.0, 'Ask', 1], ['AB', 3.6, 0.6, 'Answer', 2], ['AB', -11.4, 0.2, 'Ask again', 3], ['AC', 12.4, -2.0, 'Ask', 1], ['AC', 12.9, 0.2, 'Answer', 2]], tm = [T.n, T.n + 0.7, T.n + 1.4, T.cmp + 0.6, T.cmp + 1.3];
      const items = M.map(([cv, x0, z0, txt, n], i) => ({ cv, x0, z0, t0: 0.5 + i * 0.22, txt, n, t: tm[i], b: place(R, bit({ color: PAL.cyan, scale: 0.95 })), l: tag(R, txt, 'name', 0.58) }));
      // 分区：每台机器握一条只追加的日志，各排各的
      const PZ = [-5, 0, 5], parts = PZ.map((z, i) => {
        const g = new THREE.Group(); place(R, g, QX, 0, z);
        const sv = place(g, tower({ h: 2.6, w: 2.0, d: 2.0, color: SRV[i], seed: 300 + i, roof: false }), -6.6, Y, 0), bl = place(g, belt(10.5, [PAL.cyan, PAL.pink, PAL.lime][i]), -4.6, Y, 0);
        const t0 = i < 2 ? T.q - 1.5 : T.add + 0.7, gap = [0.95, 1.5, 0.45][i];
        const ps = Array.from({ length: 6 }, (_, k) => ({ t: t0 + k * gap, p: place(g, plate(String(k), [PAL.cyan, PAL.pink, PAL.lime][i], { w: 1.15, h: 0.8, size: 0.56 })) }));
        return { g, sv, bl, ps, l: tag(R, `Partition ${i}`, i === 2 ? 'ok' : 'name', 0.56, QX - 6.6, Y + 3.5, z) };
      });
      const cvL = [tag(R, 'Chat A·B', 'name', 0.6, -2.5, Y + 0.4, 6.9), tag(R, 'Chat A·C', 'ext', 0.6, 9, Y + 0.4, 4.9)];
      const gL = tag(R, 'Order between two chats doesn\'t matter', 'info', 0.62, 3.4, Y + 6.4, -4); const tg = K.say('need no global order', -0.2), ts = K.say('Chat only needs', 0);
      const noL = tag(R, 'Between partitions: no promise', 'warn', 0.66, QX + 0.6, Y + 3.4, -2.5);
      return { dAB, dAC, nAB, nAC, mAB, items, parts, noL, cvL, gL, tg, ts, QX, T };
    },
    update(s, lt, d, K) {
      const { T, QX } = s;
      const cam = camK(lt, [[0, [-5, 15, 28], [0, 2.6, 0]], [T.q - 0.4, [3, 14, 26], [2, 2.6, 0]], [T.q + 1.0, [QX - 4, 14, 23], [QX + 1.5, 1.8, 0]], [d, [QX + 2, 13, 22], [QX + 1.5, 1.8, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 1.8);
      for (const [D, t] of [[s.dAB, T.own], [s.dAC, T.cmp - 0.3]]) { const k = eBack(P(lt, t, t + 0.6)); D.g.visible = k > 0.02; D.g.scale.set(D.sc, D.sc * Math.max(0.01, k), D.sc); }
      let nAB = 1, nAC = 1; const fl = { AB: 0, AC: 0 };
      for (const it of s.items) {
        const k = lt - it.t, AB = it.cv === 'AB', dx = AB ? -2.5 : 9, dz = AB ? -1.2 : -3.0, sx = AB ? -2.5 + (it.n - 2) * 3.2 : 9 + (it.n - 1.5) * 2.7, sz = AB ? 5 : 3;
        if (k >= 0) { if (AB) nAB = Math.max(nAB, it.n + 1); else nAC = Math.max(nAC, it.n + 1); fl[it.cv] = Math.max(fl[it.cv], pulse(k, -0.05, 0.4, 0.08)); }
        let x, z, y = Y;
        if (k < -1.2) { x = it.x0; z = it.z0; y += Math.abs(Math.sin(lt * 2.2 + it.n)) * 0.12; }
        else if (k < 0) { const e = eIO(P(k, -1.2, 0)); x = lerp(it.x0, dx, e); z = lerp(it.z0, dz, e); y += hop(((k + 1.2) * 2.6) % 1) * 0.3; }
        else if (k < 0.3) { x = dx; z = dz; }
        else { const e = eIO(P(k, 0.3, 1.1)); x = lerp(dx, sx, e); z = lerp(dz, sz, e); y += hop(P(k, 0.3, 1.1)) * 1.4 + 0.45 * e; }
        it.b.at(x, y, z).face(0).tint(k > 0 ? (AB ? PAL.lime : PAL.amber) : AB ? PAL.cyan : PAL.pink, 0.4).show(eBack(P(lt, it.t0, it.t0 + 0.4)));
        it.l.g.position.set(x, y + 1.8, z); it.l.set(k > 0 ? `#${it.n} ${it.txt}` : it.txt).show(inn(lt, it.t0)); restyle(it.l, k > 0 ? (AB ? 'ok' : 'warn') : AB ? 'name' : 'ext');
      }
      s.nAB.set(`Chat A·B · next #${nAB}`).show(inn(lt, T.own + 0.3)); s.nAC.set(`Chat A·C · next #${nAC}`).show(inn(lt, T.cmp));
      setGlow(s.dAB.scr.material, PAL.lime, 0.9 + 0.7 * fl.AB); setGlow(s.dAC.scr.material, PAL.amber, 0.9 + 0.7 * fl.AC);
      setGlow(s.mAB, lt > T.n + 2.4 ? PAL.lime : PAL.indigo, 1.5);
      s.parts.forEach((pt, i) => {
        const up = i < 2 ? 1 : eBack(P(lt, T.add, T.add + 0.6)); pt.g.visible = up > 0.02; pt.g.scale.set(1, Math.max(0.01, up), 1);
        pt.sv.load(0.8); pt.bl.flow(lt, 0); pt.l.show(i < 2 ? inn(lt, T.q + 0.5) : inn(lt, T.add + 0.4)); pt.l.set(i < 2 ? `Partition ${i}` : 'Partition 2 · new');
        pt.ps.forEach(({ t, p }, k) => { const u = P(lt, t, t + 0.4); p.at(-3.8 + k * 1.75, lerp(Y + 3.4, Y + 0.45, eIn(u)), 0).show(lt > t ? eBack(P(lt, t, t + 0.2)) : 0); p.tint([PAL.cyan, PAL.pink, PAL.lime][i], 2 + 1.2 * pulse(lt, T.inP + k * 0.12, T.inP + k * 0.12 + 0.35, 0.1)); });
      });
      s.cvL.forEach((l, i) => l.show(inn(lt, s.ts + i * 0.5))); s.gL.show(pulse(lt, s.tg, T.own, 0.3));
      s.noL.show(pulse(lt, T.no, T.add + 0.2, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T, l = [['Inside a chat/partition: strict', H.COL.lime], ['Between them: no comparison', H.COL.ink]]; if (lt > T.par) l.push(['No waiting: scales in parallel', H.COL.cyan]);
      H.card(1330, 640, 530, { tag: 'LOCAL ORDER', title: 'Each has its own queue', lines: l, color: H.COL.lime, a: inn(lt, T.no) * fadeOut(lt, d), size: 24 });
    },
  },

  // ───────── 首领：乱序 ─────────
  chaos: {
    mood: 'action', stage: 'Problem · Out of order',
    build(K) { return twoMachines(K, false); },
    update(s, lt, d, K) { twoMachinesUpdate(s, lt, d, K, false); },
    hud(s, lt, d, H) {
      const a = inn(lt, s.T.tX - 0.2, 0.6) * fadeOut(lt, d);
      H.card(680, 690, 560, { tag: 'NONDETERMINISM', title: 'Same input, different result', lines: [['A: buy → cancel  ⇒ trade', H.COL.ink], ['B: cancel → buy  ⇒ no match', H.COL.ink]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 排序器：单点定序，与它的代价 ─────────
  single: {
    mood: 'action', stage: 'Solution · The sequencer',
    build(K) { return twoMachines(K, true); },
    update(s, lt, d, K) { twoMachinesUpdate(s, lt, d, K, true); },
    hud(s, lt, d, H) {
      const T = s.T, l = [['All input, one entrance', H.COL.ink]]; if (lt > T.tStop) l.push(['It stops, everything stops', H.COL.red]); if (lt > T.tHa) l.push(['Hot standby takes over', H.COL.lime]); if (lt > T.tMax) l.push(['Throughput cap = its speed', H.COL.amber]);
      H.card(52, 560, 480, { tag: 'COST', title: 'Price of global order', lines: l, color: H.COL.amber, a: inn(lt, T.tCost + 0.3) * fadeOut(lt, d), size: 25 });
    },
  },

  // ───────── 取舍：顺序的阶梯 ─────────
  price: {
    mood: 'calm', stage: 'Trade-off · A staircase of ordering',
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 81, tiles: true }), 0, 0, 0);
      const cols = [PAL.pink, PAL.cyan, PAL.lime, PAL.amber], X = (i) => -10.2 + i * 6.8, hh = (i) => 0.9 + i * 1.35;
      const steps = cols.map((c, i) => {
        const g = new THREE.Group(); place(R, g, X(i), Y, 0); const h = hh(i);
        const b = mesh(new RoundedBoxGeometry(6.2, h, 6.4, 3, 0.16), mat([0x3a2d5c, 0x27406a, 0x2a5350, 0x4d3d4e][i], { rough: 0.9, clearcoat: 0 })); b.position.y = h / 2; g.add(b);
        const em = glowMat(c, 1.5); for (const [a, w, x, z] of [[6.22, 0.08, 0, 3.2], [6.22, 0.08, 0, -3.2], [0.08, 6.4, 3.1, 0], [0.08, 6.4, -3.1, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, 0.08, w), em); m.position.set(x, h + 0.01, z); g.add(m); }
        return { g, em, c };
      });
      const top = (i) => Y + hh(i);
      const names = ['UUID', 'Snowflake', 'Per-chat IDs', 'Sequencer'].map((t, i) => place(R, label(t, { size: 0.74, color: '#ffffff', border: cols[i] }), X(i), top(i) + 4.6, -1.4));
      const str = ['No repeats', 'Rough order', 'In-chat order', 'Global order'].map((t, i) => place(R, label(t, { size: 0.58, color: '#e6e4ff', bg: null }), X(i), top(i) + 3.75, -1.4));
      const cost = ['No coordination', 'Manage IDs & clocks', 'One queue per chat', 'Single point + cap'].map((t, i) => tag(R, t, i === 3 ? 'bad' : i === 0 ? 'ok' : 'warn', 0.56, X(i), top(i) - 0.55, 3.4));
      const props = [rod(31), flake(PAL.cyan, 1.2), null, seqArch(1.2)];
      props[0] = place(R, props[0], X(0), top(0) + 1.7, -1.4); props[1] = place(R, props[1], X(1), top(1) + 1.8, -1.4); props[3] = place(R, props[3], X(3), top(3), -1.4);
      const nums = [1, 2, 3].map((n) => place(R, plate(`#${n}`, PAL.lime, { w: 1.25, h: 0.95 })));
      const stacks = [1, 2, 3, 6].map((n, i) => ({ n, s: coinStack(R, X(i) + 2.2, top(i), 1.7, n) }));
      const hero = place(R, bit({ color: PAL.cyan, scale: 1.25 }));
      const T = { t: [K.say('Only need no repeats', -0.3), K.say('Rough time order', -0.3), K.say('Order within a conversation', -0.3), K.say('Global order', -0.3)], c: [K.say('no coordination', -0.2), K.say('manage machine numbers', -0.2), K.say('each conversation forms', -0.2), K.say('a single point', -0.2)], end: K.say('a throughput cap', 0.2) };
      return { steps, names, str, cost, props, nums, stacks, hero, X, top, T };
    },
    update(s, lt, d, K) {
      const { T, X, top } = s, p = eIO(P(lt, 0, d));
      const cam = camK(lt, [[0, [-5, 11, 31], [-1, 4.2, 0]], [T.t[0], [-6, 10, 28], [-2, 4.2, 0]], [T.t[3], [3, 10.5, 28], [0.4, 4.6, 0]], [d, [2, 12, 30.5], [0, 4.6, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.34, 1.5);
      const cur = T.t.reduce((a, t, i) => (lt > t ? i : a), -1);
      s.steps.forEach((st, i) => { const r = eOut(P(lt, 0.3 + i * 0.25, 1.1 + i * 0.25)); st.g.scale.y = Math.max(0.01, r); setGlow(st.em, st.c, 0.5 + (i === cur ? 1.3 : i < cur ? 0.6 : 0)); });
      const on = (i) => eBack(P(lt, T.t[i], T.t[i] + 0.6));
      s.props[0].show(on(0) * 0.4); s.props[0].g.scale.y *= 1.8; s.props[0].g.rotation.y = Math.sin(lt * 0.8) * 0.3;
      s.props[1].g.visible = on(1) > 0.01; s.props[1].g.scale.setScalar(Math.max(0.001, on(1))); s.props[1].g.rotation.z = lt * 0.4;
      s.nums.forEach((n, i) => n.at(X(2) - 1.6 + i * 1.6, top(2) + 1.5 + Math.sin(lt * 2 + i) * 0.08, -1.2).show(eBack(P(lt, T.t[2] + i * 0.25, T.t[2] + 0.4 + i * 0.25))));
      s.props[3].g.visible = on(3) > 0.01; s.props[3].g.scale.setScalar(Math.max(0.001, on(3))); s.props[3].glow(0.5); s.props[3].spin(lt);
      s.names.forEach((l, i) => l.show(inn(lt, T.t[i]))); s.str.forEach((l, i) => l.show(inn(lt, T.t[i] + 0.3))); s.cost.forEach((l, i) => l.show(inn(lt, T.c[i])));
      s.stacks.forEach(({ n, s: st }, i) => st.count(Math.ceil(n * P(lt, T.c[i], T.c[i] + 0.7) - 1e-6)));
      // 精灵逐级往上跳
      let x = X(0) - 4.6, y = Y, z = 4.2; s.hero.squash(1);
      T.t.forEach((t, i) => { const u = P(lt, t - 0.1, t + 0.6); if (u <= 0) return; const px = i ? X(i - 1) - 1.7 : X(0) - 4.6, py = i ? top(i - 1) : Y, pz = i ? 1.8 : 4.2; x = lerp(px, X(i) - 1.7, eIO(u)); y = lerp(py, top(i), eIO(u)) + hop(u) * 1.8; z = lerp(pz, 1.8, eIO(u)); });
      s.hero.at(x, y, z).face(0.2).tint(cur < 0 ? PAL.cyan : [PAL.pink, PAL.cyan, PAL.lime, PAL.amber][cur], 0.4).show(1);
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.T.end, 0.6) * fadeOut(lt, d + 0.3);
      H.txt('More order costs more', 960, 200, { size: 46, weight: 800, align: 'center', color: H.COL.amber, a, glow: 20 });
      H.txt('Coin counts are illustrative', 1840, 880, { size: 22, weight: 600, align: 'right', color: H.COL.ink, a: inn(lt, s.T.c[0]) * fadeOut(lt, d) });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archipelago(K.root, 9);
      const bits = Array.from({ length: 14 }, (_, i) => place(K.root, bit({ color: [PAL.lime, PAL.cyan, PAL.amber][i % 3] })));
      K.meta.stars[0].at = K.say('ask which kind', -0.3); K.meta.stars[1].at = K.say('clocks cannot be trusted', -0.3); K.meta.stars[2].at = K.say('order has a price', -0.3);
      return { A, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(24, 32, p), lerp(18, 26, p), lerp(38, 48, p)], [0, lerp(5, 6, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      archUpdate(s.A, lt);
      s.bits.forEach((b, i) => { const a = (i / 14) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 7.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 7.5).face(a + Math.PI).show(1); });
    },
  },
};

// ───────── 乱序 / 排序器：两台机器（来自 ch28） ─────────
function machine(root, x, z, name) {
  place(root, island({ r: 5.2, seed: x > 0 ? 51 : 52, deco: false, tiles: true }), x, 0, z);
  const ped = mesh(new THREE.CylinderGeometry(2.0, 2.3, 0.6, 6), mat(0x2b2a5a, { rough: 0.9, clearcoat: 0 })); ped.position.set(x, Y + 0.3, z); root.add(ped);
  const rg = ring(2.4, { color: PAL.indigo, w: 0.1, k: 1.6 }); place(root, rg, x, Y + 0.62, z);
  const step = mesh(new RoundedBoxGeometry(1.6, 1.0, 1.6, 3, 0.1), mat(0x45325a, { rough: 0.9, clearcoat: 0 })); step.position.set(x + 0.6, Y + 1.1, z - 0.4); root.add(step);
  const sell = place(root, bit({ color: C.sell, scale: 0.9 }), x + 0.6, Y + 1.6, z - 0.4);
  const nm = place(root, label(name, { size: 0.72, color: '#f4f1ff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo }), x, Y + 5.6, z - 1.5);
  const sl = place(root, label('Sell 100 @ 100.10', { size: 0.5, color: TXT.sell, bg: 'rgba(10,12,36,0.78)', font: MONO }), x + 0.6, Y + 3.1, z - 0.4);
  return { x, z, sell, nm, sl, rg, spot: V(x + 0.6, Y + 1.6, z - 0.4) };
}
function twoMachines(K, fixed) {
  const MA = machine(K.root, -10, -2, 'Machine A'), MB = machine(K.root, 10, -2, 'Machine B');
  place(K.root, island({ r: fixed ? 8 : 4.6, seed: 57, deco: false }), 0, 0, fixed ? 14.2 : 12);
  const T = fixed
    ? { t0: K.say('Every order goes through it', -0.4), tNum: K.say('an increasing number'), tLog: K.say('enters the event log'), tA: K.say('process strictly by number'), tSame: K.say('Same ordered input'), tRp: K.say('any number of replays'), tEq: K.say('the result is the same'), tCost: K.say('all input squeezes', -0.3), tStop: K.say('If it stops', 0), tHa: K.say('add a hot standby', -0.2), tMax: K.say('Its speed caps', -0.1) }
    : { t0: K.say('The same two messages'), tA: K.say('Machine A handles the buy'), tB: K.say('Machine B handles the cancel'), tX: K.say('Same input') };
  // 路径：源 → 机器（无排序器时各走各的；有排序器时先过排序器和日志）
  const LOGZ = 5.2, LX = (k) => -4.5 + k * 1.8;
  const pathTo = (M, via) => beam(via ? [[M.x * 0.12, Y + 0.5, LOGZ - 0.9], [M.x * 0.45, Y + 2.4, 3.0], [M.x * 0.85, Y + 1.2, 1.2], [M.spot.x - Math.sign(M.x) * 0.2, Y + 1.4, M.spot.z + 1.6]] : [[0, Y + 0.3, 10.4], [M.x * 0.45, Y + 2.6, 6.4], [M.x * 0.85, Y + 1.2, 2.2], [M.spot.x - Math.sign(M.x) * 0.2, Y + 1.4, M.spot.z + 1.6]], { color: fixed ? PAL.indigo : PAL.cyan, r: 0.07, k: 1.2 });
  const pA = pathTo(MA, fixed), pB = pathTo(MB, fixed); K.root.add(pA.g, pB.g);
  // 消息：每台机器各收到一份买单、一份撤单
  const mk = (col, s = 1.1) => place(K.root, bit({ color: col, scale: s }));
  const msg = { aBuy: mk(C.buy), aCan: mk(C.seq), bBuy: mk(C.buy), bCan: mk(C.seq) };
  const ml = { buy: place(K.root, xtag('Buy 100', 'buy', 0.55)), can: place(K.root, xtag('Cancel (seller)', 'seq', 0.55)) };
  // 时刻表：到达顺序
  const A = fixed ? { buy: T.tA + 0.2, can: T.tA + 1.6 } : { buy: T.tA - 0.1, can: T.tA + 1.6 };
  const B = fixed ? { buy: T.tA + 0.2, can: T.tA + 1.6 } : { buy: T.tB + 1.5, can: T.tB - 0.1 };
  const res = {
    aFill: place(K.root, xtag('Traded ✓', 'ok', 0.66)), aCanX: place(K.root, xtag(fixed ? 'Cancel: already traded' : 'Cancel failed', fixed ? 'seq' : 'bad', 0.58)),
    bFill: place(K.root, xtag(fixed ? 'Traded ✓' : 'Cancelled', fixed ? 'ok' : 'seq', 0.66)), bCanX: place(K.root, xtag(fixed ? 'Cancel: already traded' : 'Buy: no match', fixed ? 'seq' : 'sell', 0.58)),
  };
  const neq = place(K.root, label(fixed ? '=' : '≠', { size: 2.2, color: fixed ? '#c9ff9e' : '#ff8090', bg: null, weight: 900 }), 0, Y + 3.6, -2);
  const neqL = place(K.root, label(fixed ? 'Same result' : 'Different results', { size: 0.66, color: fixed ? TXT.ok : TXT.bad, bg: fixed ? BG.ok : BG.bad, border: fixed ? PAL.lime : PAL.red }), 0, Y + 1.6, -2);
  const fxA = place(K.root, burst({ color: PAL.lime, n: 20, spread: 1.6, up: 2 })), fxB = place(K.root, burst({ color: fixed ? PAL.lime : PAL.indigo, n: 20, spread: 1.6, up: 2 }));
  const o = { MA, MB, T, pA, pB, msg, ml, A, B, res, neq, neqL, fxA, fxB, fixed };
  if (fixed) {
    o.arch = place(K.root, seqArch(1.6), 0, Y, 8.4);
    o.tiles = Array.from({ length: 6 }, (_, k) => place(K.root, logTile([PAL.cyan, PAL.amber, PAL.lime, C.buy, C.seq, PAL.lime][k]), LX(k), Y, LOGZ));
    { const rail = mesh(new RoundedBoxGeometry(11.2, 0.16, 2.0, 2, 0.06), mat(0x1d1f3e, { rough: 0.4 })); rail.position.set(0, Y + 0.08, LOGZ); K.root.add(rail); }
    o.tl = ['#98', '#99', '#100', '#101', '#102', '#103'].map((t, k) => place(K.root, label(t, { size: 0.5, color: k === 2 || k === 5 ? TXT.ok : '#e0e1ff', bg: 'rgba(10,12,36,0.8)', font: MONO }), LX(k), Y + 0.9, LOGZ + 0.9));
    o.logL = place(K.root, label('Event log', { size: 0.6, color: TXT.seq, bg: BG.seq, border: PAL.indigo }), -6.6, Y + 0.6, LOGZ + 0.6);
    o.seqL = place(K.root, label('Sequencer', { size: 0.62, color: TXT.seq, bg: BG.seq, border: PAL.indigo }), 3.0, Y + 3.2, 8.4);
    o.out = place(K.root, bit({ color: C.ok, scale: 0.6 }));
    o.rp = place(K.root, label('Replay ×1', { size: 0.6, color: TXT.ok, bg: BG.ok, border: PAL.lime, font: SANS }), 0, Y + 5.6, -2);
    o.inB = mk(C.buy); o.inC = mk(C.seq);
    // 代价：所有输入排在一个口前；停机时没人过得去；热备接手后继续
    o.stand = place(K.root, seqArch(1.6), 4.9, Y, 8.6); o.standL = tag(K.root, 'Hot standby takes over', 'ok', 0.62, 4.9, Y + 4.9, 8.6);
    o.stopL = tag(K.root, '✗ Everything stops', 'bad', 0.85, 0, Y + 5.2, 8.4);
    o.sv = []; { let t = T.tCost + 0.3; for (let k = 0; k < 12; k++) { if (t > T.tStop - 0.1 && t < T.tHa + 1.0) t = T.tHa + 1.0; o.sv.push(t); t += 0.62; } }
    o.qb = o.sv.map((t, k) => ({ a: T.tCost - 0.9 + k * 0.28, b: mk(k % 3 === 1 ? C.seq : C.buy, 0.95) }));
  }
  return o;
}
function twoMachinesUpdate(s, lt, d, K, fixed) {
  const { T, MA, MB, A, B, res } = s;
  if (!fixed) K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
  else K.fx.mood(0xff2244, 0.5 * (1 - P(lt, T.tA, T.tA + 2)));
  const travel = 1.8;
  // 一条消息沿路径到某台机器；到达后按结果处理
  const moveOn = (b, path, tArr, col, kind, M, other) => {
    const t0 = tArr - travel, u = eIO(P(lt, t0, tArr));
    if (lt < t0 - 0.05) { b.show(0); return null; }
    const p = path.at(Math.min(u, 1));
    if (lt < tArr) { b.at(p.x, p.y - 0.4 + hop((lt * 2.4) % 1) * 0.2, p.z).look(M.spot.x, M.spot.z).tint(col).squash(1).show(1); return p; }
    const k = lt - tArr;
    if (kind === 'fill') { const kk = P(k, 0, 0.35); b.at(lerp(p.x, M.spot.x - Math.sign(M.x) * 0.5, kk), p.y - 0.4, lerp(p.z, M.spot.z + 0.6, kk)).tint(C.ok, 0.5).show(1 - P(k, 0.3, 0.5)); }
    else if (kind === 'reject') { b.at(p.x, p.y - 0.4 + hop(P(k, 0, 0.5)) * 0.8, p.z + eOut(P(k, 0, 0.6)) * 1.5).tint(fixed ? C.seq : C.bad, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.4, 1.9)); }
    else if (kind === 'cancel') { const kk = P(k, 0, 0.35); b.at(lerp(p.x, M.spot.x, kk), p.y - 0.4, lerp(p.z, M.spot.z + 0.6, kk)).tint(C.seq, 0.5).show(1 - P(k, 0.3, 0.5)); }
    else if (kind === 'rest') { b.at(M.spot.x, M.spot.y - 0.5 + 0.0, M.spot.z + 0.0).look(M.spot.x, M.spot.z + 4).tint(C.buy).squash(1).show(1); }
    return p;
  };
  // 甲：先买后撤（两版一样）
  moveOn(s.msg.aBuy, s.pA, A.buy, C.buy, 'fill', MA);
  moveOn(s.msg.aCan, s.pA, A.can, C.seq, 'reject', MA);
  // 乙：无排序器时先撤后买；有排序器时与甲相同
  if (fixed) { moveOn(s.msg.bBuy, s.pB, B.buy, C.buy, 'fill', MB); moveOn(s.msg.bCan, s.pB, B.can, C.seq, 'reject', MB); }
  else { moveOn(s.msg.bCan, s.pB, B.can, C.seq, 'cancel', MB); const r = moveOn(s.msg.bBuy, s.pB, B.buy, C.buy, lt > B.buy ? 'rest' : 'x', MB); }
  // 卖单的命运
  const aGone = P(lt, A.buy + 0.25, A.buy + 0.5), bGone = P(lt, (fixed ? B.buy : B.can) + 0.25, (fixed ? B.buy : B.can) + 0.5);
  MA.sell.at(MA.spot.x, MA.spot.y - 0.5, MA.spot.z).face(0).tint(aGone > 0 ? C.ok : C.sell, 0.4).show(1 - aGone);
  MB.sell.at(MB.spot.x, MB.spot.y - 0.5, MB.spot.z).face(0).tint(bGone > 0 ? (fixed ? C.ok : C.seq) : C.sell, 0.4).show(fixed ? 1 - bGone : 1 - bGone);
  MA.sl.show(1 - aGone); MB.sl.show(1 - bGone);
  s.fxA.at(MA.spot.x, MA.spot.y + 0.2, MA.spot.z).play(P(lt, A.buy + 0.3, A.buy + 1.1));
  s.fxB.at(MB.spot.x, MB.spot.y + 0.2, MB.spot.z).play(P(lt, (fixed ? B.buy : B.can) + 0.3, (fixed ? B.buy : B.can) + 1.1));
  const endA = fixed ? 1 - P(lt, T.tCost - 0.3, T.tCost + 0.2) : 1 - eIn(P(lt, d - 0.6, d - 0.2));
  res.aFill.g.position.set(MA.x, Y + 4.2, MA.z + 1.2); res.aFill.show(eBack(P(lt, A.buy + 0.4, A.buy + 0.8)) * endA);
  res.aCanX.g.position.set(MA.x, Y + 3.1, MA.z + 2.6); res.aCanX.show(eBack(P(lt, A.can + 0.3, A.can + 0.7)) * endA);
  res.bFill.g.position.set(MB.x, Y + 4.2, MB.z + 1.2); res.bFill.show(eBack(P(lt, (fixed ? B.buy : B.can) + 0.4, (fixed ? B.buy : B.can) + 0.8)) * endA);
  res.bCanX.g.position.set(MB.x, Y + 3.1, MB.z + 2.6); res.bCanX.show(eBack(P(lt, (fixed ? B.can : B.buy) + 0.3, (fixed ? B.can : B.buy) + 0.7)) * endA);
  const tCmp = fixed ? T.tSame : T.tX - 0.3;
  s.neq.show(eBack(P(lt, tCmp, tCmp + 0.5)) * endA); s.neqL.show(eOut(P(lt, tCmp + 0.3, tCmp + 0.7)) * endA);
  // 消息名牌（只标在去甲的那一对上，出发前在源头）
  const tagAt = (l, b, t0, t1) => { l.g.position.set(b.g.position.x, b.g.position.y + 1.5, b.g.position.z); l.show(b.g.visible ? pulse(lt, t0, t1, 0.25) : 0); };
  s.pA.flow(lt * 0.8).draw(eOut(P(lt, 0.6, 2.0))); s.pB.flow(lt * 0.8).draw(eOut(P(lt, 0.8, 2.2)));
  if (!fixed) {
    tagAt(s.ml.buy, s.msg.aBuy, T.t0, A.buy); tagAt(s.ml.can, s.msg.bCan, T.t0 + 0.6, B.can);
    K.cam.shake(0.22 * pulse(lt, T.tX - 0.2, T.tX + 0.8, 0.2));
  } else {
    // 排序器：入站消息先过拱门拿到序号，写进日志，再分发
    const LX = (k) => -4.5 + k * 1.8, LOGZ = 5.2;
    const inMove = (b, t0, k, col) => { const u = P(lt, t0, t0 + 1.2), u2 = P(lt, t0 + 1.2, t0 + 1.8); const x = lerp(0, LX(k), eIO(u2)), z = u < 1 ? lerp(11.5, 8.4, eIO(u)) : lerp(8.4, LOGZ, eIO(u2)); b.at(x, Y + 0.2 + hop(u2) * 1.6, z).face(Math.PI).tint(col).squash(1).show(lt > t0 ? 1 - P(u2, 0.8, 1) : 0); };
    inMove(s.inB, T.t0, 3, C.buy); inMove(s.inC, T.t0 + 0.7, 4, C.seq);
    s.tiles.forEach((tl, k) => { const tk = k < 3 ? -1 : k === 3 ? T.t0 + 1.8 : k === 4 ? T.t0 + 2.5 : A.buy + 1.2; tl.show(k < 3 ? 1 : eBack(P(lt, tk, tk + 0.35))); const scan = Math.max(0, ...[0, 1, 2].map((r) => pulse(lt, T.tRp + r * 0.7 + k * 0.1, T.tRp + r * 0.7 + k * 0.1 + 0.25, 0.08))); tl.glow(0.5 + scan); });
    s.tl.forEach((l, k) => { const tk = k < 3 ? 0.5 : k === 3 ? T.t0 + 1.8 : k === 4 ? T.t0 + 2.5 : A.buy + 1.2; l.show(eOut(P(lt, tk, tk + 0.4)) * endA); });
    const dead = P(lt, T.tStop - 0.1, T.tStop + 0.2), hk = eBack(P(lt, T.tHa, T.tHa + 0.7));
    s.arch.glow(dead > 0.5 ? 0.3 : Math.max(pulse(lt, T.t0 + 0.8, T.t0 + 2.2, 0.2), pulse(lt, T.tCost, T.tStop, 0.3)), dead > 0.5 ? PAL.red : C.seq); s.arch.spin(dead > 0.5 ? T.tStop : lt);
    s.stand.g.visible = hk > 0.02; s.stand.g.scale.set(1, Math.max(0.01, hk), 1); s.stand.glow(0.6, PAL.lime); s.stand.spin(lt); s.standL.show(inn(lt, T.tHa + 0.3));
    s.stopL.show(pulse(lt, T.tStop, T.tHa + 0.6, 0.25));
    s.qb.forEach((q, k) => {
      const k0 = lt - q.a; if (k0 < 0) { q.b.show(0); return; }
      const t = s.sv[k], ahead = s.sv.slice(0, k).reduce((a, v) => a + 1 - eIO(P(lt, v, v + 0.4)), 0), ha = t > T.tHa, gx = ha ? 4.9 : 0;
      const zq = lerp(23, 10.4 + ahead * 1.05, eOut(P(k0, 0, 0.9))), u = eIO(P(lt, t, t + 0.6)), wait = dead > 0.5 && lt < t;
      q.b.at(lerp(0, gx, eIO(P(lt, t, t + 0.35))), Y + (k0 < 0.9 ? hop((k0 * 2.6) % 1) * 0.3 : wait ? Math.abs(Math.sin(lt * 9 + k)) * 0.12 : 0), lerp(zq, 7.2, u)).face(Math.PI).tint(wait ? PAL.red : u > 0.4 ? C.ok : k % 3 === 1 ? C.seq : C.buy, 0.4).squash(1).show(eBack(P(k0, 0, 0.3)) * (1 - P(u, 0.75, 1)));
    });
    MA.nm.show(endA); MB.nm.show(endA); s.logL.show(eOut(P(lt, T.tLog - 0.3, T.tLog + 0.3)) * endA); s.seqL.show(eOut(P(lt, 0.8, 1.4)));
    tagAt(s.ml.buy, s.inB, T.t0 + 0.2, T.t0 + 1.4); tagAt(s.ml.can, s.inC, T.t0 + 0.9, T.t0 + 2.1);
    if (lt > T.t0 + 1.0 && lt < T.t0 + 1.8) s.ml.buy.set('#101 Buy'); else s.ml.buy.set('Buy 100');
    if (lt > T.t0 + 1.7 && lt < T.t0 + 2.6) s.ml.can.set('#102 Cancel'); else s.ml.can.set('Cancel (seller)');
    // 出站成交也编号：从甲飞回日志
    { const t0 = A.buy + 0.4, u = P(lt, t0, t0 + 0.8); s.out.at(lerp(MA.spot.x, LX(5), eIO(u)), Y + 0.4 + hop(u) * 2.6, lerp(MA.spot.z, LOGZ, eIO(u))).tint(C.ok, 0.5).show(u > 0 && u < 1 ? 1 : 0); }
    const rpN = Math.min(3, 1 + Math.floor(Math.max(0, lt - T.tRp) / 0.7));
    s.rp.set(`Replay ×${rpN} · same result`); s.rp.show(inn(lt, T.tRp, 0.4) * endA);
    if (lt > T.tRp) { const fl = Math.max(...[0, 1, 2].map((r) => pulse(lt, T.tRp + r * 0.7 + 0.5, T.tRp + r * 0.7 + 0.8, 0.08))); MA.rg.color(PAL.lime, 1.6 + fl * 1.6); MB.rg.color(PAL.lime, 1.6 + fl * 1.6); }
    else { MA.rg.color(PAL.indigo, 1.6); MB.rg.color(PAL.indigo, 1.6); }
  }
  // 镜头
  const p = eIO(P(lt, 0, d));
  if (!fixed) K.cam.set([lerp(-3, 3, p), lerp(15, 13.5, p), lerp(26, 24, p)], [0, 1.6, 1.0], 42);
  else { const c = camK(lt, [[0, [3, 16, 27], [0, 1.6, 1.8]], [T.tCost - 0.6, [-2, 14.8, 25.6], [0, 1.6, 1.8]], [T.tCost + 0.9, [-13, 11, 24], [0.6, 2.2, 10]], [d, [-11, 10.5, 25], [1.2, 2.4, 10]]]); K.cam.set(c[0], c[1], 42); }
  K.fx.dof(0.5, 0.26, 2.0);
}

// ───────── 音效节拍 ─────────
scenes.words.cues = (K, s) => [...[0, 1, 2].map((i) => [s.T.a + i * 0.5 + 0.5, 'pop', 0.5]), [s.T.gap, 'tick', 0.5], ...[0, 1, 2].map((i) => [s.T.b + i * 0.45 + 0.5, 'pop', 0.5]), [s.T.no, 'deny', 0.5], [s.T.x + 0.5, 'pop', 0.5], [s.T.x + 1.0, 'impact', 0.8]];
scenes.multi.cues = (K, s) => [...s.E.map((e) => [e.t + 0.7, 'clink', 0.4]), [s.tF - 0.3, 'ff', 0.6], [s.tC, 'rise', 0.7], [s.tHit, 'impact', 0.9]];
scenes.poles.cues = (K, s) => [[s.T.u, 'whoosh', 0.4], [s.T.w + 1.0, 'clink', 0.7], [s.T.x2, 'deny', 0.6], [s.T.rnd + 0.9, 'whoosh', 0.5], [s.T.tk, 'whoosh', 0.4], ...s.Q.filter((r) => r.served).map((r) => [r.arrive, 'coin', 0.4]), [s.T.fail, 'impact', 0.9]];
scenes.bits.cues = (K, s) => [[0.4, 'rise', 0.5], ...s.tS.map((t) => [t, 'select', 0.6]), [s.tHigh, 'chime', 0.5], [s.tAny, 'packet', 0.5], [s.tPre, 'lock', 0.5], [s.tFull, 'tick', 0.6]];
scenes.clock.cues = (K, s) => [[s.tBack, 'rewind', 0.7], [s.tDup, 'impact', 1], [s.tRe, 'rewind', 0.7], [s.tCmp, 'lock', 0.6], [s.tWait + 0.2 + 3 / 2.5, 'pass', 0.6], [s.tRej, 'deny', 0.8]];
scenes.skew.cues = (K, s) => [[s.T.lag, 'rewind', 0.5], [s.T.ask, 'packet', 0.5], [s.T.ask + 1.1, 'tick', 0.6], [s.T.ans + 0.2, 'packet', 0.5], [s.T.ans + 1.3, 'tick', 0.6], [s.T.cut, 'impact', 0.7]];
scenes.local.cues = (K, s) => [[s.T.own, 'rise', 0.5], ...s.items.map((it) => [it.t, 'clink', 0.5]), [s.T.q, 'whoosh', 0.5], [s.T.inP, 'chime', 0.5], [s.T.add, 'rise', 0.6], ...[0, 1, 2].map((k) => [s.T.add + 1.1 + k * 0.45, 'pop', 0.4])];
scenes.chaos.cues = (K, s) => [[s.A.buy + 0.3, 'pass', 0.6], [s.A.can + 0.1, 'deny', 0.6], [s.B.can + 0.3, 'pop', 0.6], [s.B.buy + 0.1, 'drop', 0.5], [s.T.tX, 'impact', 0.8]];
scenes.single.cues = (K, s) => [[s.T.t0 + 1.0, 'clink', 0.6], [s.T.t0 + 1.7, 'clink', 0.6], [s.A.buy + 0.3, 'pass', 0.5], [s.A.can + 0.1, 'tick', 0.5], [s.T.tSame, 'chime', 0.4], [s.T.tRp, 'rewind', 0.6], ...s.sv.slice(0, 3).map((t) => [t, 'tick', 0.4]), [s.T.tStop, 'impact', 0.8], [s.T.tHa, 'rise', 0.6], [s.T.tHa + 0.8, 'pass', 0.5]];
scenes.price.cues = (K, s) => [...s.T.t.map((t) => [t, 'jump', 0.5]), ...s.T.c.map((t) => [t, 'coin', 0.5]), [s.T.end, 'chime', 0.6]];
