// 第 24 关 · S3 类对象存储「丢四块，也不怕」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 24, title: 'S3-like Object Storage', en: 'S3-like Object Storage', quest: 'Lose Four, No Problem',
  objectives: ['Keep labels apart from goods', 'Lose a disk, keep the goods', 'Undo an accidental delete'],
  stars: [{ word: 'Separation', sub: 'names → meta, IDs → bytes' }, { word: '8+4', sub: '1.5× space, high durability' }, { word: 'Versioning', sub: 'deletes can be undone' }],
  events: [
    { type: 'objective', idx: 0, at: ['split', 'each side scales on its own', 1.4] },
    { type: 'achieve', text: 'Read & write path open', at: ['upload', 'then use the ID to fetch the bytes', 0.8] },
    { type: 'achieve', text: 'Gear: Append-only file', at: ['store', 'A local index records', -0.3] },
    { type: 'achieve', text: 'Gear: Erasure code 8+4', at: ['ec', 'That\'s eight plus four', 0.2] },
    { type: 'boss', text: 'Boss: Rack Power Failure', at: ['rack', 0.5] },
    { type: 'defeat', text: 'Rack Power Failure', at: ['rack', 'so that no single failure can take five', 1.4] },
    { type: 'objective', idx: 1, at: ['compare', 'vEnd', 0.3] },
    { type: 'boss', text: 'Boss: Dropped Big Upload', at: ['multipart', 0.5] },
    { type: 'defeat', text: 'Dropped Big Upload', at: ['multipart', 'assemble the full object', 0.8] },
    { type: 'warn', text: 'Accidental delete!', at: ['version', 'A delete just inserts', -0.2] },
    { type: 'objective', idx: 2, at: ['version', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { obj: PAL.cyan, data: PAL.cyan, par: PAL.amber, meta: PAL.indigo, ok: PAL.lime, bad: PAL.red, req: PAL.cyan };
const RED_BG = 'rgba(80,10,24,0.88)', LIME_BG = 'rgba(20,60,20,0.85)', AMB_BG = 'rgba(40,30,8,0.85)';
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** 抛物线飞行：a → b，k∈[0,1]，h 为额外抛高 */
const arc = (a, b, k, h = 2) => { const p = lerp3(a, b, k); p[1] += hop(k) * h; return p; };
const wpos = (o) => { const p = new THREE.Vector3(); (o.g || o).getWorldPosition(p); return [p.x, p.y, p.z]; };

// ───────── 本章道具 ─────────
/** 货箱（对象）：深色圆角箱 + 发光腰带 + 顶面光 */
function crate({ color = C.obj, w = 1.6, h = 1.2, d = 1.6 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(0.14, h * 0.2)), mat(0x262b66, { rough: 0.35, clearcoat: 1 })); body.position.y = h / 2; inner.add(body);
  const bm = glowMat(color, 1.8), tm = glowMat(color, 0.6);
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, Math.min(0.12, h * 0.15), d + 0.04), bm); band.position.y = h * 0.5; inner.add(band);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.05, w - 0.3), Math.max(0.05, d - 0.3)), tm); top.rotation.x = -Math.PI / 2; top.position.y = h + 0.006; inner.add(top);
  const o = {
    g, w, h, d,
    at(x, y, z) { if (Array.isArray(x)) g.position.set(...x); else g.position.set(x, y, z); return o; },
    tint(c, k = 1) { setGlow(bm, c, 1.8 * k); setGlow(tm, c, 0.6 * k); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    spin(r) { inner.rotation.y = r; return o; },
    tilt(x = 0, z = 0) { inner.rotation.x = x; inner.rotation.z = z; return o; },
  };
  return o;
}
/** 发光小块（纠删码分片 / 货单卡 / 票据）：自发光塑料 */
function tile(color, w = 0.9, h = 0.9, d = 0.9) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.25, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.18), m);
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); inner.add(b);
  const o = {
    g, m,
    at(x, y, z) { if (Array.isArray(x)) g.position.set(...x); else g.position.set(x, y, z); return o; },
    tint(c, ei = 0.55) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    spin(x = 0, y = 0, z = 0) { inner.rotation.set(x, y, z); return o; },
  };
  return o;
}
/** 桶：敞口的大货槽，上沿发光 */
function bin(w = 8, h = 1.5, d = 5, color = C.obj) {
  const g = new THREE.Group(), wm = mat(0x2b2d62, { rough: 0.4, clearcoat: 0.7 }), t = 0.3;
  const fl = mesh(new RoundedBoxGeometry(w, 0.3, d, 2, 0.1), mat(0x1e2048, { rough: 0.6 })); fl.position.y = 0.15; g.add(fl);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, t], [0, -d / 2, w, t], [w / 2, 0, t, d], [-w / 2, 0, t, d]]) { const m = mesh(new RoundedBoxGeometry(lw, h, ld, 2, 0.1), wm); m.position.set(sx, h / 2, sz); g.add(m); }
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.1], [0, -d / 2, w, 0.1], [w / 2, 0, 0.1, d], [-w / 2, 0, 0.1, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.1, ld), em); e.position.set(sx, h + 0.05, sz); g.add(e); }
  return { g, floor: 0.3, color(c, k = 1.6) { setGlow(em, c, k); } };
}
/** 货架（数据节点）：cols×rows 格子，slot(c,r) 返回局部坐标 */
function rack(cols = 3, rows = 2, { sx = 1.9, sy = 1.6, d = 2.0, color = C.data } = {}) {
  const g = new THREE.Group(), W = cols * sx + 0.3, Hh = rows * sy + 0.25, pm = mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 });
  const base = mesh(new RoundedBoxGeometry(W + 0.5, 0.36, d + 0.5, 3, 0.12), mat(0x24264d, { rough: 0.6 })); base.position.y = 0.18; g.add(base);
  for (let c = 0; c <= cols; c++) for (const sz of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(0.16, Hh, 0.16), pm); p.position.set(-W / 2 + 0.15 + c * sx, 0.36 + Hh / 2, sz * (d / 2 - 0.08)); g.add(p); }
  const strip = glowMat(color, 1.2);
  for (let r = 0; r <= rows; r++) {
    const sl = mesh(new THREE.BoxGeometry(W, 0.12, d), pm); sl.position.set(0, 0.36 + r * sy, 0); g.add(sl);
    const st = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, 0.06), strip); st.position.set(0, 0.4 + r * sy, d / 2 + 0.02); g.add(st);
  }
  const slot = (c, r) => V(-W / 2 + 0.15 + sx * (c + 0.5), 0.42 + r * sy, 0);
  return { g, slot, W, H: Hh + 0.36, wslot(c, r) { const p = slot(c, r); g.updateWorldMatrix(true, false); g.localToWorld(p); return [p.x, p.y, p.z]; }, color(c, k = 1.2) { setGlow(strip, c, k); } };
}
/** 笔记本（客户端） */
function laptop() {
  const g = new THREE.Group(), cm = mat(0x2d3166, { rough: 0.32, clearcoat: 0.9 });
  const base = mesh(new RoundedBoxGeometry(3.6, 0.24, 2.4, 3, 0.09), cm); base.position.y = 0.12; g.add(base);
  const kb = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.1), glowMat(0x6e7bd8, 0.45)); kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.245, 0.25); g.add(kb);
  const lid = new THREE.Group(); lid.position.set(0, 0.24, -1.12); lid.rotation.x = -0.22; g.add(lid);
  const shl = mesh(new RoundedBoxGeometry(3.6, 2.4, 0.16, 3, 0.08), cm); shl.position.y = 1.2; lid.add(shl);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.05), glowMat(0x3a4fb0, 1.0)); scr.position.set(0, 1.2, 0.085); lid.add(scr);
  return { g, glow(c, k = 1) { setGlow(scr.material, c, k); } };
}
/** 锁（IAM 鉴权） */
function lockIcon() {
  const g = new THREE.Group(), m = new THREE.MeshPhysicalMaterial({ color: PAL.amber, metalness: 0.7, roughness: 0.3, emissive: PAL.amber, emissiveIntensity: 0.3, clearcoat: 1 });
  g.add(mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 3, 0.12), m));
  const sh = mesh(new THREE.TorusGeometry(0.38, 0.1, 10, 24, Math.PI), m); sh.position.y = 0.5; g.add(sh);
  const kh = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), new THREE.MeshBasicMaterial({ color: 0x1a1206 })); kh.position.set(0, 0, 0.26); g.add(kh);
  return { g, tint(c, ei = 0.3) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; } };
}
/** 闪电：折线光柱，从 h 高处劈到原点 */
function bolt(h = 12, seed = 1) {
  const path = new THREE.CurvePath(); let prev = V(0, h, 0);
  for (let i = 1; i <= 7; i++) { const y = h * (1 - i / 7), nx = i === 7 ? 0 : (rnd(seed * 9 + i) - 0.5) * 1.6, nz = i === 7 ? 0 : (rnd(seed * 5 + i) - 0.5) * 1.2; const p = V(nx, y, nz); path.add(new THREE.LineCurve3(prev, p)); prev = p; }
  const m = glowMat(0xdfe8ff, 2.4), mesh_ = new THREE.Mesh(new THREE.TubeGeometry(path, 56, 0.09, 6, false), m);
  const g = new THREE.Group(); g.add(mesh_); const hl = halo(0xbfd0ff, 4, 0.9); g.add(hl);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(a) { g.visible = a > 0.02; m.color.setRGB(0.87, 0.91, 1).multiplyScalar(2.4 * a); hl.material.opacity = a; return this; } };
}
/** 浮动小岛群（片头与结算） */
function archipelago(root, seed = 24) {
  place(root, island({ r: 11, seed, tiles: true }), 0, 0, 0);
  const bn = place(root, bin(6, 1.3, 4, C.obj), -2.6, Y, 3);
  const rk = place(root, rack(3, 2, { color: C.data }), 3.6, Y, -2.4);
  const sl = place(root, silo({ r: 1.5, h: 3.4, color: C.meta }), -4.5, Y, -3.8); sl.fill(0.65);
  const boxes = [];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) { if ((c + r) % 3 === 2) continue; const b = place(root, crate({ w: 1.3, h: 1.0, d: 1.3 })); b.at(rk.wslot(c, r)); boxes.push(b); }
  for (let k = 0; k < 3; k++) { const b = place(root, crate({ w: 1.4, h: 1.0, d: 1.4 })); b.at(-4.4 + k * 1.8, Y + 0.3, 3 + (k % 2 ? 0.6 : -0.5)); b.spin(k * 0.4); }
  const islets = [], chunks = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2, R = 21, y = -1.2 + Math.sin(i * 1.7) * 0.9;
    const is = place(root, island({ r: 2.1, seed: seed + i * 3, deco: false, h: 0.8, top: 0x34507a }), Math.cos(a) * R, y, Math.sin(a) * R);
    const ch = place(root, tile(i < 8 ? C.data : C.par, 1.0, 1.0, 1.0));
    islets.push([Math.cos(a) * R, y + 0.8, Math.sin(a) * R, is]); chunks.push(ch);
  }
  return { bn, rk, sl, islets, chunks };
}
function animArch(s, lt) {
  s.chunks.forEach((c, i) => { const [x, y, z] = s.islets[i]; c.at(x, y + 1.2 + Math.sin(lt * 1.4 + i) * 0.25, z).spin(0.3, lt * 0.8 + i, 0.2).show(1); });
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { A: archipelago(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), a = lerp(0.35, 0.9, p);
      K.cam.set([Math.sin(a) * 50 - 12, lerp(30, 20, p), Math.cos(a) * 50], [-9, 0, 2], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      animArch(s.A, lt);
    },
  },

  // ───────── 桶与对象 ─────────
  bucket: {
    portrait: { view: { w: 1600, cx: 660, cy: 660 } },
    mood: 'calm', stage: 'Basics · Buckets & Objects',
    build(K) {
      place(K.root, island({ r: 12, seed: 31, tiles: true }), 0, 0, 0);
      const bn = place(K.root, bin(9.5, 1.4, 5.2, C.obj), -1, Y, 0);
      const nm = place(K.root, label('bucket-to-share', { size: 0.8, color: '#d8f8ff', border: PAL.cyan, font: MONO }), -1, Y + 4.8, -2.6);
      const side = new THREE.Group(); K.root.add(side); side.position.set(-3, -1.6, -15);
      place(side, island({ r: 4.6, seed: 33, deco: false, top: 0x3b4f72 }), 0, 0, 0);
      const gb = place(side, bin(5, 1.1, 3.4, C.obj), 0, Y, 0);
      const gl = place(side, label('bucket-to-share', { size: 0.6, color: '#d8f8ff', font: MONO }), 0, Y + 2.2, 0);
      const gx = place(side, label('✕ Name already taken', { size: 0.65, color: '#ffd1d6', bg: RED_BG, border: PAL.red }), 0, Y + 3.6, 0);
      const keysL = [['photos/2021/cat.jpg', -4.2, 0.4], ['photos/2021/dog.jpg', -1, -0.6], ['photos/2022/a.png', 2.2, 0.5]];
      const items = keysL.map(([k, x, z]) => ({ c: place(K.root, crate({ w: 1.9, h: 1.4, d: 1.9 })), l: place(K.root, label(k, { size: 0.5, color: '#e6faff', font: MONO, bg: 'rgba(14,16,44,0.75)' })), x, z }));
      const nc = place(K.root, crate({ w: 1.9, h: 1.4, d: 1.9, color: C.ok }));
      const patch = place(K.root, tile(PAL.pink, 0.7, 0.7, 0.18));
      const px = place(K.root, label('✕ No in-place edits', { size: 0.62, color: '#ffd1d6', bg: RED_BG, border: PAL.red }), 0, 0, 0);
      const fx = place(K.root, burst({ color: PAL.red, n: 12, size: 0.1, spread: 1.2, up: 1.4 }));
      const T = { bk: K.say('A bucket is a logical container'), un: K.say('globally unique'), ob: K.say('An object is one item'), key: K.say('fetched by its key'), pre: K.say('The slashes in a key'), wh: K.say('Items go in whole'), rep: K.say('replaced whole'), ed: K.say('No editing a corner in place') };
      return { bn, nm, side, gb, gl, gx, items, nc, patch, px, fx, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      const look = eIO(P(lt, T.un - 0.4, T.un + 0.8)) * (1 - eIO(P(lt, T.ob - 0.6, T.ob + 0.4)));
      K.cam.set([lerp(-4, 0, p) - look * 2, lerp(12, 10, p) + look * 4, lerp(21, 18, p)], [lerp(0, 0.5, p) - look * 2, 1.4 + look, -1 - look * 7], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      s.bn.color(C.obj, 1.2 + 1.2 * pulse(lt, T.bk - 0.2, T.bk + 1.4, 0.3));
      s.nm.show(eBack(P(lt, T.bk - 0.3, T.bk + 0.3)));
      // 同名的桶：出现、被拒、碎掉
      const gk = P(lt, T.un - 0.2, T.un + 0.5), gfail = P(lt, T.un + 1.1, T.un + 2.2);
      s.gb.g.visible = gk > 0.01 && gfail < 1; s.gb.g.scale.set(1, Math.max(0.01, eBack(gk) * (1 - eIn(gfail))), 1);
      s.gb.color(lt > T.un + 0.7 ? C.bad : C.obj, 1.6);
      s.gl.show(eOut(gk) * (1 - gfail)); s.gx.show(pulse(lt, T.un + 0.7, T.un + 2.6, 0.25));
      // 三件货依次落进桶
      const drops = [T.ob - 0.1, T.pre - 1.1, T.pre - 0.5];
      const outK = P(lt, T.rep - 0.9, T.rep - 0.1); // 旧货被整件吊走
      s.items.forEach((it, i) => {
        const k = P(lt, drops[i], drops[i] + 0.7), y0 = Y + s.bn.floor;
        let y = lerp(y0 + 9, y0, eIn(k)) + (k >= 1 ? hop(P(lt, drops[i] + 0.7, drops[i] + 1.0)) * 0.25 : 0), a = k > 0 ? 1 : 0;
        if (i === 0) { y += eIn(outK) * 9; a *= 1 - P(outK, 0.7, 1); }
        it.c.at(it.x, y, it.z).spin(it.z * 0.3).show(a);
        it.l.g.position.set(it.x, y + (i === 1 ? 3.1 : 2.3), it.z); it.l.show(k >= 0.9 ? (i === 0 ? 1 - P(outK, 0, 0.3) : 1) : 0);
      });
      // 新货整件放进
      const nk = P(lt, T.rep - 0.1, T.rep + 0.6), it0 = s.items[0];
      s.nc.at(it0.x, lerp(Y + s.bn.floor + 9, Y + s.bn.floor, eIn(nk)), it0.z).spin(it0.z * 0.3).show(nk > 0 ? 1 : 0);
      // 想原地改一角：被弹开
      const pk = P(lt, T.ed - 0.7, T.ed), bk = P(lt, T.ed, T.ed + 0.9);
      const tgt = [it0.x + 1.05, Y + s.bn.floor + 0.9, it0.z + 0.4], src = [it0.x + 5, Y + 5, it0.z + 4];
      const pp = pk < 1 ? arc(src, tgt, eIn(pk), 0.6) : arc(tgt, [tgt[0] + 2.4, Y + 0.4, tgt[2] + 2], eOut(bk), 1.6);
      s.patch.at(pp).spin(bk * 6, 0.4, bk * 3).tint(bk > 0 ? C.bad : PAL.pink).show(pk > 0 ? 1 - P(bk, 0.7, 1) : 0);
      s.fx.at(tgt[0], tgt[1], tgt[2]).play(P(lt, T.ed, T.ed + 0.7));
      s.nc.tint(bk > 0 && bk < 0.5 ? PAL.amber : C.ok);
      s.px.g.position.set(it0.x + 1, Y + 3.6, it0.z + 0.4); s.px.show(pulse(lt, T.ed + 0.1, d - 0.3, 0.25));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, out = 1 - eIn(P(lt, T.wh - 0.6, T.wh - 0.1));
      H.card(1330, 300, 530, { tag: 'BUCKET', title: 'Logical container', lines: [['Globally unique name', H.COL.mute]], color: H.COL.cyan, a: eOut(P(lt, T.bk - 0.2, T.bk + 0.4)) * out });
      H.card(1330, 452, 530, { tag: 'OBJECT', title: 'Data + metadata', lines: [['Fetched by its key', H.COL.mute]], color: H.COL.cyan, a: eOut(P(lt, T.ob - 0.2, T.ob + 0.4)) * out });
      const a3 = eOut(P(lt, T.pre - 0.2, T.pre + 0.4)) * out;
      H.card(1330, 604, 530, { tag: 'KEY', title: 'photos/2021/cat.jpg', lines: [['Slashes are a prefix, not folders', H.COL.mute]], color: H.COL.amber, a: a3 });
      if (a3 > 0.98) H.txt('photos/2021/', 1354, 666, { size: 32, weight: 800, color: H.COL.amber });
      const a4 = eOut(P(lt, T.wh, T.wh + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 300, 530, { tag: 'WRITE', title: 'Whole in, whole out', lines: [['✓ PUT same key: replace whole', H.COL.lime], ['✕ Patch a few bytes in place', H.COL.red]], color: H.COL.cyan, a: a4, size: 24 });
    },
  },

  // ───────── 任务一：元数据与数据分离 ─────────
  split: {
    portrait: { view: { w: 1150, cx: 540, cy: 660 } },
    mood: 'calm', stage: 'Mission 1 · Labels Apart from Goods',
    build(K) {
      const mid = new THREE.Group(); K.root.add(mid);
      place(mid, island({ r: 6, seed: 41, deco: false, tiles: true }), 0, 0, 0);
      const gL = new THREE.Group(), gR = new THREE.Group(); K.root.add(gL, gR); gL.position.set(-15, 0, -1); gR.position.set(15, 0, -1);
      place(gL, island({ r: 7, seed: 42, top: 0x3b3f72 }), 0, 0, 0);
      place(gR, island({ r: 8, seed: 43 }), 0, 0, 0);
      const s1 = place(gL, silo({ r: 1.5, h: 3.4, color: C.meta }), -1.2, Y, -0.8); s1.fill(0.15);
      const s2 = place(gL, silo({ r: 1.3, h: 2.8, color: C.meta }), 2.6, Y, 1.6); s2.fill(0.5);
      const r1 = place(gR, rack(3, 2, { color: C.data }), 0, Y, -2.2);
      const r2 = place(gR, rack(3, 2, { color: C.data }), 0.6, Y, 2.8);
      const lm = place(gL, label('Metadata store · labels', { size: 0.66, color: '#e0e1ff', border: PAL.indigo }), -0.4, Y + 5.4, -0.8);
      const ld = place(gR, label('Data store · bytes', { size: 0.66, color: '#d8f8ff', border: PAL.cyan }), 0, Y + 5.6, -2.2);
      const items = [[-2.2, 0.6], [0, -0.8], [2.2, 0.6]].map(([x, z], i) => ({ c: place(K.root, crate({ w: 1.6, h: 1.3, d: 1.6 })), card: place(K.root, tile(C.meta, 1.2, 0.14, 0.85)), x, z, i }));
      const ol = place(mid, label('Object = label + goods', { size: 0.62, color: '#ffffff' }), 0, Y + 3.6, 0);
      const T = { sp: K.say('keep the shipping label apart from the goods'), meta: K.say('Metadata is a small label'), data: K.say('The real bytes'), id: K.say('fetched by that ID'), ux: K.say('It\'s like UNIX'), grow: K.say('each side scales on its own') };
      // 终点（世界坐标，在岛升起后固定）
      gL.updateMatrixWorld(true); gR.updateMatrixWorld(true);
      const slotW = [r1.wslot(0, 0), r1.wslot(1, 1), r1.wslot(2, 0)];
      const silTop = [-15 - 1.2, Y + 3.7, -1 - 0.8];
      const links = slotW.map((sw, i) => { const b = beam([[silTop[0] + 1.2, silTop[1] - 0.6, silTop[2]], [0, 9 + i * 1.4, -2 - i], [sw[0], sw[1] + 1.4, sw[2]]], { color: PAL.amber, r: 0.06, k: 1.5 }); K.root.add(b.g); return b; });
      const idl = place(K.root, label('Object ID finds the bytes', { size: 0.6, color: '#ffe7b0', bg: AMB_BG, border: PAL.amber }), 0, 11.6, -3);
      return { mid, gL, gR, s1, s2, r1, r2, lm, ld, items, ol, T, slotW, silTop, links, idl };
    },
    update(s, lt, d, K) {
      const T = s.T, w = eIO(P(lt, T.sp - 0.6, T.sp + 1.6));
      K.cam.set([lerp(0, 0, w), lerp(8, 19, w) + P(lt, T.grow, d) * 1.5, lerp(15, 41, w)], [0, lerp(1.6, 2.2, w), lerp(0, -1.5, w)], 38);
      K.fx.dof(0.5, 0.26, 1.8);
      const up = eOut(P(lt, T.sp - 0.3, T.sp + 1.3)), upR = eOut(P(lt, T.sp, T.sp + 1.6));
      s.gL.position.y = lerp(-16, 0, up); s.gL.visible = up > 0.01;
      s.gR.position.y = lerp(-16, 0, upR); s.gR.visible = upR > 0.01;
      const sink = eIn(P(lt, T.data + 1.8, T.data + 3.4)); s.mid.position.y = -sink * 22; s.mid.visible = sink < 0.99;
      s.ol.show((1 - P(lt, T.sp - 0.4, T.sp)) * eOut(P(lt, 0.6, 1.2)));
      s.lm.show(eOut(P(lt, T.meta - 0.3, T.meta + 0.3))); s.ld.show(eOut(P(lt, T.data - 0.3, T.data + 0.3)));
      let nCards = 0;
      s.items.forEach((it) => {
        const kc = P(lt, T.meta + 0.4 + it.i * 0.35, T.meta + 1.4 + it.i * 0.35);
        const cp = kc <= 0 ? [it.x, Y + 1.45, it.z] : arc([it.x, Y + 1.45, it.z], s.silTop, eIO(kc), 4);
        it.card.at(cp).spin(0, kc * 4 + it.i, 0).show(kc < 1 ? 1 : 0); if (kc >= 1) nCards++;
        const kb = P(lt, T.data + 0.3 + it.i * 0.35, T.data + 1.4 + it.i * 0.35), sw = s.slotW[it.i];
        it.c.at(kb <= 0 ? [it.x, Y, it.z] : arc([it.x, Y, it.z], [sw[0], sw[1] - 0.05, sw[2]], eIO(kb), 5)).show(1);
      });
      s.s1.fill(0.15 + nCards * 0.18);
      setGlow(s.s1.g.children[1].material, C.meta, 2.4 + 1.5 * pulse(lt, T.meta + 1.3, T.meta + 2.6, 0.2));
      s.links.forEach((b, i) => b.flow(lt * 0.7).draw(eOut(P(lt, T.id - 0.2 + i * 0.25, T.id + 0.9 + i * 0.25))).alpha(1 - 0.5 * P(lt, T.ux + 1, T.ux + 2)));
      s.idl.show(pulse(lt, T.id + 0.4, T.ux + 0.6, 0.3));
      // 各自扩展：左边多一个元数据库，右边多一排货架
      const g1 = eBack(P(lt, T.grow - 0.2, T.grow + 0.6)), g2 = eBack(P(lt, T.grow + 0.3, T.grow + 1.1));
      s.s2.g.visible = g1 > 0.01; s.s2.g.scale.set(1, Math.max(0.01, g1), 1);
      s.r2.g.visible = g2 > 0.01; s.r2.g.scale.set(1, Math.max(0.01, g2), 1);
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.ux - 0.2, T.ux + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      const x0 = 560, y0 = 250, w = 800;
      H.panel(x0, y0, w, 150, { accent: H.COL.indigo, a });
      H.txt('ANALOGY', x0 + 24, y0 + 40, { size: 20, weight: 800, color: H.COL.indigo, a, ls: 3 });
      H.txt('UNIX: file name → inode → data blocks', x0 + 24, y0 + 86, { size: 28, weight: 700, a });
      H.txt('Object store: bucket + key → metadata → ID → bytes', x0 + 24, y0 + 128, { size: 28, weight: 700, color: H.COL.cyan, a });
    },
  },

  // ───────── 上传与下载 ─────────
  upload: {
    mood: 'action', stage: 'Route · Upload & Download',
    build(K) {
      place(K.root, island({ r: 15, seed: 51, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 4.2, seed: 52, deco: false, top: 0x3b4f72 }), -23, -0.8, 8);
      place(K.root, island({ r: 4, seed: 53, deco: false, top: 0x4a3f6e }), -15, -0.6, -15);
      const lap = place(K.root, laptop(), -23.4, Y - 0.8, 7.5); lap.g.rotation.y = 0.9;
      const lb = place(K.root, gate({ w: 4.4, h: 3.6, color: PAL.cyan }), -12.5, Y, 3); lb.g.rotation.y = Math.PI / 2 - 0.25;
      const api = place(K.root, tower({ w: 3, d: 3, h: 6, color: 0x3a3f7a, seed: 51 }), -4, Y, 0);
      const lk = place(K.root, lockIcon(), -15, Y - 0.6 + 1.6, -15); lk.g.scale.setScalar(1.5);
      const rk = place(K.root, rack(3, 2, { color: C.data }), 8, Y, 5); rk.g.rotation.y = -0.3;
      const sl = place(K.root, silo({ r: 1.6, h: 3.6, color: C.meta }), 8, Y, -6); sl.fill(0.4);
      K.root.updateMatrixWorld(true);
      const L = (t, x, y, z, o = {}) => place(K.root, label(t, { size: 0.6, color: '#e8e8ff', ...o }), x, y, z);
      const labs = [L('Client', -23, Y + 2.6, 8), L('Load balancer', -12.5, Y + 5.6, 3), L('API service · stateless', -4, Y + 8.6, 0), L('IAM', -15, Y + 3.2, -15), L('Data store', 8, Y + 4.6, 5), L('Metadata store', 8, Y + 5.2, -6)];
      const R1 = beam([[-22, Y - 0.4, 7.5], [-18, Y + 1.2, 6], [-14.5, Y + 0.2, 3.6], [-11, Y + 0.2, 2.4], [-5.6, Y + 0.2, 1.6]], { color: PAL.cyan, r: 0.06, k: 1.2 });
      const RI = beam([[-4.6, Y + 4.5, -1.2], [-10, Y + 6, -8], [-14.6, Y + 2.6, -14]], { color: PAL.amber, r: 0.05, k: 1.2 });
      K.root.add(R1.g, RI.g);
      const ub = place(K.root, bit({ color: C.req, scale: 1.2 })), db = place(K.root, bit({ color: C.req, scale: 1.2 }));
      const box = place(K.root, crate({ w: 1.1, h: 0.85, d: 1.1 })), box2 = place(K.root, crate({ w: 1.1, h: 0.85, d: 1.1 }));
      const q = place(K.root, tile(PAL.amber, 0.55, 0.55, 0.55));
      const tk = place(K.root, tile(PAL.amber, 1.0, 0.12, 0.7)), tk2 = place(K.root, tile(PAL.amber, 1.0, 0.12, 0.7));
      const cd = place(K.root, tile(C.meta, 1.1, 0.12, 0.8)), cd2 = place(K.root, tile(C.meta, 1.1, 0.12, 0.8));
      const idL = place(K.root, label('ID 7f3a', { size: 0.5, color: '#ffe7b0', bg: AMB_BG, font: MONO }));
      const okL = L('✓ Write allowed', -15, Y + 4.6, -15, { color: '#e6ffd6', bg: LIME_BG, border: PAL.lime });
      const nmL = place(K.root, label('bucket-to-share/script.txt', { size: 0.5, color: '#e0e1ff', bg: 'rgba(24,24,70,0.85)', font: MONO }));
      const T = { lb: K.say('a load balancer sends the request', -0.5), iam: K.say('First it asks IAM'), data: K.say('the bytes go to the data store'), id: K.say('hands back an object ID'), meta: K.say('Then the metadata store records'), dn: K.say('Download runs in reverse'), q: K.say('use the name to find the ID'), f: K.say('then use the ID to fetch the bytes') };
      const API = [-4.3, Y + 3.2, 2.0], SLOT = rk.wslot(1, 1), SIL = [8, Y + 3.9, -6];
      return { lap, lb, api, lk, rk, sl, labs, R1, RI, ub, db, box, box2, q, tk, tk2, cd, cd2, idL, okL, nmL, T, API, SLOT, SIL };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const k1 = eIO(P(lt, T.data - 0.8, T.data + 0.6)), k2 = eIO(P(lt, T.dn - 0.6, T.dn + 0.6));
      const camA = [[-15, 21, 31], [-9, 1, -3]], camB = [[-1, 22, 33], [1, 1, -2]], camC = [[-8, 27, 41], [-5, 0.5, -3]];
      let cp = lerp3(camA[0], camB[0], k1), ct = lerp3(camA[1], camB[1], k1);
      cp = lerp3(cp, camC[0], k2); ct = lerp3(ct, camC[1], k2);
      K.cam.set(cp, ct, 38); K.fx.dof(0.5, 0.26, 1.8);
      s.labs.forEach((l, i) => l.show(eOut(P(lt, 0.6 + i * 0.25, 1.1 + i * 0.25))));
      s.R1.flow(lt * 0.8).draw(eOut(P(lt, 0.4, 2.0)));
      s.RI.flow(lt * 0.8).draw(pulse(lt, T.iam - 0.3, T.iam + 2.4, 0.3));
      s.api.blink(lt); s.api.load(0.7);
      // 上传精灵：客户端 → 负载均衡 → API，头顶一箱货
      const U = P(lt, T.lb, T.lb + 2.4), uOut = P(lt, T.meta + 1.0, T.meta + 1.6);
      const up = s.R1.at(eIO(U)), uq = s.R1.at(Math.min(1, eIO(U) + 0.02));
      s.ub.at(up.x, up.y + (U < 1 ? hop((lt * 2.4) % 1) * 0.25 : 0), up.z).look(uq.x, uq.z).tint(lt > T.meta + 0.9 ? C.ok : C.req).show(U > 0 ? 1 - uOut : 0);
      let lbOpen = pulse(U, 0.45, 0.8, 0.08);
      // 货：在精灵头顶，直到交给数据存储
      const kd = P(lt, T.data, T.data + 1.0);
      if (kd <= 0) s.box.at(up.x, up.y + 1.0, up.z).show(U > 0 ? 1 : 0);
      else s.box.at(arc([up.x, up.y + 1.0, up.z], s.SLOT, eIO(kd), 4)).show(1);
      // IAM 询问
      const qa = P(lt, T.iam, T.iam + 0.9), qb = P(lt, T.iam + 1.1, T.iam + 1.9);
      const IAMp = [-14.6, Y + 2.2, -14.4];
      if (qa < 1) s.q.at(arc(s.API, IAMp, eIO(qa), 3)).show(qa > 0 ? 1 : 0).tint(PAL.amber);
      else s.q.at(arc(IAMp, s.API, eIO(qb), 3)).show(qb < 1 ? 1 : 0).tint(C.ok);
      s.lk.tint(lt > T.iam + 0.9 ? C.ok : PAL.amber, lt > T.iam + 0.9 ? 0.5 : 0.3);
      s.okL.show(pulse(lt, T.iam + 0.9, T.data + 1.5, 0.25));
      // 对象 ID 票据：数据存储 → API
      const ki = P(lt, T.id - 0.1, T.id + 0.8);
      s.tk.at(ki < 1 ? arc(s.SLOT, s.API, eIO(ki), 3) : [s.API[0], s.API[1] + 0.2, s.API[2]]).spin(0, ki * 5, 0).show(ki > 0 && lt < T.meta + 0.2 ? 1 : 0);
      const tkp = wpos(s.tk); s.idL.g.position.set(tkp[0], tkp[1] + 0.9, tkp[2]); s.idL.show(ki > 0 && lt < T.meta + 0.2 ? 1 : 0);
      // 货单：API → 元数据存储
      const km = P(lt, T.meta, T.meta + 1.0);
      s.cd.at(arc(s.API, s.SIL, eIO(km), 3)).spin(0, km * 4, 0).show(km > 0 && km < 1 ? 1 : 0);
      s.sl.fill(0.4 + 0.2 * P(lt, T.meta + 0.9, T.meta + 1.3));
      // 下载：精灵 → API；名字查 ID；ID 取字节；货顺原路回到客户端
      const D = P(lt, T.dn, T.dn + 2.0), back = P(lt, T.f + 1.0, T.f + 3.0);
      const dpos = back > 0 ? s.R1.at(1 - eIO(back)) : s.R1.at(eIO(D)), dq = back > 0 ? s.R1.at(Math.max(0, 1 - eIO(back) - 0.02)) : s.R1.at(Math.min(1, eIO(D) + 0.02));
      s.db.at(dpos.x, dpos.y + ((D > 0 && D < 1) || (back > 0 && back < 1) ? hop((lt * 2.4) % 1) * 0.25 : 0), dpos.z).look(dq.x, dq.z).tint(back > 0 ? C.ok : C.req).show(D > 0 ? 1 - P(back, 0.9, 1) : 0);
      lbOpen = Math.max(lbOpen, pulse(D, 0.45, 0.8, 0.08), pulse(back, 0.2, 0.55, 0.08));
      s.lb.open(lbOpen * 0.85).lamp(lbOpen > 0.3 ? C.ok : PAL.cyan);
      const kq = P(lt, T.q, T.q + 0.9), kr = P(lt, T.q + 1.0, T.q + 1.9);
      s.cd2.at(arc(s.API, s.SIL, eIO(kq), 3)).spin(0, kq * 4, 0).show(kq > 0 && kq < 1 ? 1 : 0);
      s.nmL.g.position.set(...wpos(s.cd2).map((v, i) => v + (i === 1 ? 1.0 : 0))); s.nmL.show(kq > 0 && kq < 1 ? 1 : 0);
      s.tk2.at(arc(s.SIL, s.API, eIO(kr), 3)).spin(0, kr * 5, 0).show(kr > 0 && kr < 1 ? 1 : 0);
      const kf = P(lt, T.f, T.f + 0.9);
      if (kf <= 0) s.box2.show(0);
      else if (kf < 1) s.box2.at(arc(s.SLOT, s.API, eIO(kf), 4)).show(1);
      else s.box2.at(dpos.x, dpos.y + 1.0, dpos.z).show(1 - P(back, 0.9, 1));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, x0 = 330, y0 = 826;
      const up = [['① Auth', T.iam], ['② Store bytes', T.data], ['③ Get ID', T.id], ['④ Write metadata', T.meta]];
      const dn = [['① Name → ID', T.q], ['② ID → bytes', T.f]];
      const aU = eOut(P(lt, T.iam - 0.6, T.iam)) * (1 - eIn(P(lt, T.dn - 0.6, T.dn - 0.1)));
      const aD = eOut(P(lt, T.dn, T.dn + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      const row = (title, list, a, col) => {
        if (a <= 0) return; let x = x0;
        H.txt(title, x, y0 + 40, { size: 22, weight: 800, color: col, a, ls: 2 }); x += H.measure(title, 22, 800, H.SANS, 2) + 22;
        for (const [t, t0] of list) {
          const on = lt >= t0 - 0.1, w = H.measure(t, 24, 700) + 32;
          H.panel(x, y0 + 8, w, 46, { c: 8, a: a * (on ? 1 : 0.45), accent: on ? col : H.COL.dim, glow: on ? 12 : 0 });
          H.txt(t, x + 16, y0 + 40, { size: 24, weight: 700, a: a * (on ? 1 : 0.5), color: on ? H.COL.ink : H.COL.mute });
          x += w + 14;
        }
      };
      row('UPLOAD PUT', up, aU, H.COL.cyan); row('DOWNLOAD GET', dn, aD, H.COL.lime);
    },
  },

  // ───────── 数据存储内部 ─────────
  store: {
    mood: 'calm', stage: 'Deep Dive · Data Store',
    build(K) {
      place(K.root, island({ r: 15, seed: 61, tiles: true }), 0, 0, 0);
      const router = place(K.root, tower({ w: 2.6, d: 2.6, h: 4.4, color: 0x3a3f7a, seed: 61 }), -13, Y, 5);
      const pl = new THREE.Group(); place(K.root, pl, -13, Y, -5);
      const pillars = Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2; const p = new THREE.Group(); p.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7); pl.add(p);
        { const _m = mesh(new THREE.CylinderGeometry(0.42, 0.52, 2.2, 16), mat(0x3a3570, { rough: 0.4, clearcoat: 0.8 })); _m.position.y = 1.1; p.add(_m); }
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 10), glowMat(PAL.indigo, 1.8)); cap.position.y = 2.45; p.add(cap); return cap; });
      // 三个数据节点，每个上面一条“大文件”长槽
      const NX0 = -7, NL = 12, nodes = [-6, 0, 6].map((z, i) => {
        const g = new THREE.Group(); place(K.root, g, NX0 + NL / 2, Y, z);
        { const _m = mesh(new RoundedBoxGeometry(NL + 1, 0.5, 2.6, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); _m.position.y = 0.25; g.add(_m); }
        const tr = new THREE.Mesh(new THREE.BoxGeometry(NL, 1.4, 1.9), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.06, roughness: 0.05, clearcoat: 1, depthWrite: false })); tr.position.y = 1.2; g.add(tr);
        const em = glowMat(C.data, 1.0); for (const sz of [-0.95, 0.95]) { const e = new THREE.Mesh(new THREE.BoxGeometry(NL, 0.07, 0.07), em); e.position.set(0, 1.9, sz); g.add(e); }
        return { g, em, z };
      });
      const nl = ['Node A', 'Node B', 'Node C'].map((t, i) => place(K.root, label(t, { size: 0.55, color: '#d8f8ff', bg: 'rgba(14,16,44,0.8)' }), NX0 + NL + 1.4, Y + 1.0, nodes[i].z));
      const fl = place(K.root, label('/data/c · a big file, a few GB', { size: 0.58, color: '#ffffff', bg: 'rgba(14,16,44,0.8)', border: PAL.cyan, font: SANS }), NX0 + NL / 2, Y + 3.4, 0);
      const SZ = [4, 12, 2, 8, 6, 3], WD = SZ.map((k) => 0.55 + k * 0.16);
      let off = 0, xo = NX0 + 0.2; const objs = SZ.map((k, i) => { const o = { k, off, x: xo + WD[i] / 2, w: WD[i], c: place(K.root, crate({ w: WD[i] - 0.06, h: 1.0, d: 1.4, color: i % 2 ? C.data : 0x6fc3ff })) }; off += k; xo += WD[i]; return o; });
      const q = place(K.root, tile(PAL.amber, 0.55, 0.55, 0.55));
      const toB = beam([[-13, Y + 5.2, 5], [-10, Y + 6.5, 2.5], [NX0 + 1, Y + 2.2, 0]], { color: PAL.amber, r: 0.06, k: 1.4 }); K.root.add(toB.g);
      const wB = place(K.root, label('→ Write to node B', { size: 0.6, color: '#ffe7b0', bg: AMB_BG, border: PAL.amber }), -13, Y + 7.6, -5);
      const rd = place(K.root, bit({ color: C.req, scale: 1.0 }));
      const ptr = place(K.root, beam([[0, 4, 0], [0, 0, 0]], { color: PAL.lime, r: 0.05, k: 1.1 }));
      const rl = place(K.root, label('', { size: 0.55, color: '#e6ffd6', bg: LIME_BG, border: PAL.lime, font: MONO }));
      const T = { ask: K.say('The routing service asks the placement service'), node: K.say('which node takes this write'), small: K.say('Small objects don\'t get one file each'), app: K.say('one after another'), idx: K.say('A local index records'), rd: K.say('To read, jump straight there') };
      const appT = objs.map((_, i) => T.app - 0.6 + i * 0.55);
      return { router, pillars, nodes, nl, fl, objs, q, toB, wB, rd, ptr, rl, T, appT, NX0 };
    },
    update(s, lt, d, K) {
      const T = s.T, k = eIO(P(lt, T.small - 1.2, T.small + 0.6)), kr = eIO(P(lt, T.rd - 1.0, T.rd + 0.2));
      let cp = lerp3([-21, 17, 24], [-2, 16, 22], k), ct = lerp3([-10, 2, 0], [-1.5, 1.2, 0.5], k);
      cp = lerp3(cp, [2.6, 12, 18], kr); ct = lerp3(ct, [2.6, 1.4, 0], kr);
      K.cam.set(cp, ct, 38); K.fx.dof(0.5, 0.26, 1.8);
      s.router.blink(lt); s.router.load(0.8);
      // 路由 → 放置服务 → 回答“节点 B”
      const qa = P(lt, T.ask, T.ask + 0.9), qb = P(lt, T.node, T.node + 0.8);
      const R = [-13, Y + 4.9, 5], PL = [-13, Y + 3.0, -5];
      if (qa < 1) s.q.at(arc(R, PL, eIO(qa), 2.5)).show(qa > 0 ? 1 : 0); else s.q.at(arc(PL, R, eIO(qb), 2.5)).show(qb < 1 ? 1 : 0);
      s.pillars.forEach((c, i) => setGlow(c.material, PAL.indigo, 1.4 + 1.6 * pulse(lt, T.ask + 0.8 + i * 0.08, T.node + 0.6, 0.15)));
      s.wB.show(pulse(lt, T.node + 0.2, T.small + 1.5, 0.25));
      s.toB.flow(lt).draw(eOut(P(lt, T.node + 0.6, T.node + 1.4)));
      s.nodes.forEach((n, i) => setGlow(n.em, i === 1 && lt > T.node + 0.8 ? C.data : 0x5a6aa0, i === 1 && lt > T.node + 0.8 ? 1.6 : 0.8));
      s.nl.forEach((l, i) => l.show(eOut(P(lt, 0.8 + i * 0.2, 1.3 + i * 0.2))));
      s.fl.show(eOut(P(lt, T.small, T.small + 0.5)));
      // 小对象依次追加进大文件
      const pick = 3;
      s.objs.forEach((o, i) => {
        const t0 = s.appT[i], kk = P(lt, t0, t0 + 0.8), end = [o.x, Y + 0.55, 0];
        let p = kk <= 0 ? [-11.6, Y + 5.2, 4] : arc([-11.6, Y + 5.2, 4], end, eIO(kk), 3);
        const sel = i === pick ? pulse(lt, T.rd + 0.4, d - 0.3, 0.2) : 0;
        p[1] += sel * 1.6;
        o.c.at(p).show(kk > 0 ? 1 : 0).tint(sel > 0.3 ? C.ok : (i % 2 ? C.data : 0x6fc3ff));
      });
      // 读取：查索引 → 直接跳到偏移
      const o = s.objs[pick];
      s.ptr.g.position.set(o.x, Y + 3.2, 0); s.ptr.flow(lt).draw(pulse(lt, T.rd - 0.1, d - 0.3, 0.25));
      s.rl.g.position.set(o.x, Y + 5.6, 0); s.rl.set(`offset ${o.off}K · size ${o.k}K`).show(pulse(lt, T.rd + 0.3, d - 0.3, 0.25));
      const jk = P(lt, T.rd + 0.2, T.rd + 0.9), r0 = [s.NX0 - 1.8, Y, 2.0], r1 = [o.x, Y, 2.0];
      s.rd.at(...arc(r0, r1, eIO(jk), 2.2)).face(Math.PI / 2 - 0.2 * jk).tint(jk >= 1 ? C.ok : C.req).show(eOut(P(lt, T.rd - 0.8, T.rd - 0.3)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.idx - 0.3, T.idx + 0.3)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      const x0 = 1300, y0 = 320, w = 560, rows = s.objs.length;
      H.panel(x0, y0, w, 104 + rows * 44, { accent: H.COL.cyan, a });
      H.txt('Local index (illustrative)', x0 + 24, y0 + 40, { size: 22, weight: 800, color: H.COL.cyan, a, ls: 2 });
      const cols = [['object_id', 24], ['file', 190], ['offset', 340], ['size', 450]];
      cols.forEach(([t, cx]) => H.txt(t, x0 + cx, y0 + 80, { size: 20, weight: 700, color: H.COL.mute, a }));
      s.objs.forEach((o, i) => {
        const ra = a * eOut(P(lt, s.appT[i] + 0.8, s.appT[i] + 1.1)), hi = i === 3 ? pulse(lt, T.rd + 0.2, d - 0.3, 0.2) : 0;
        if (ra <= 0) return;
        const y = y0 + 124 + i * 44;
        if (hi > 0) { H.x.save(); H.x.globalAlpha = hi * a * 0.25; H.x.fillStyle = H.COL.lime; H.x.fillRect(x0 + 12, y - 30, w - 24, 40); H.x.restore(); }
        const col = hi > 0.5 ? H.COL.lime : H.COL.ink;
        H.txt(`obj-${String.fromCharCode(97 + i)}${i + 1}`, x0 + 24, y, { size: 22, weight: 600, f: H.MONO, a: ra, color: col });
        H.txt('/data/c', x0 + 190, y, { size: 22, weight: 600, f: H.MONO, a: ra, color: col });
        H.txt(`${o.off}K`, x0 + 340, y, { size: 22, weight: 600, f: H.MONO, a: ra, color: col });
        H.txt(`${o.k}K`, x0 + 450, y, { size: 22, weight: 600, f: H.MONO, a: ra, color: col });
      });
    },
  },

  // ───────── 任务二：纠删码 8+4 ─────────
  ec: {
    mood: 'action', stage: 'Mission 2 · Erasure Coding',
    build(K) {
      place(K.root, island({ r: 6.5, seed: 71, tiles: true, deco: false }), 0, 0, 0);
      const anvil = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.12, 10, 96), glowMat(PAL.amber, 1.4)); anvil.rotation.x = Math.PI / 2; anvil.position.y = Y + 0.15; K.root.add(anvil);
      const obj = place(K.root, crate({ w: 3, h: 2.4, d: 3 })), re = place(K.root, crate({ w: 3, h: 2.4, d: 3, color: C.ok }));
      const R = 17, isl = [], rims = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2 + Math.PI / 12, y = -1 + Math.sin(i * 2.3) * 0.7;
        const is = place(K.root, island({ r: 2.0, seed: 72 + i * 5, deco: false, h: 0.8, top: 0x34507a }), Math.cos(a) * R, y, Math.sin(a) * R);
        const ped = mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 16), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); ped.position.set(Math.cos(a) * R, y + 0.8 + 0.25, Math.sin(a) * R); K.root.add(ped);
        isl.push([Math.cos(a) * R, y + 1.35, Math.sin(a) * R]); rims.push(is.rim);
      }
      const chunks = Array.from({ length: 12 }, (_, i) => place(K.root, tile(i < 8 ? C.data : C.par, 0.95, 0.95, 0.95)));
      const fx = Array.from({ length: 4 }, () => place(K.root, burst({ color: PAL.red, n: 16, size: 0.12, spread: 1.6, up: 2 })));
      const bolts = Array.from({ length: 4 }, (_, i) => place(K.root, bolt(14, i + 3)));
      const LOST = [2, 5, 9, 11];
      const pulls = isl.map((p, i) => { const b = beam([[p[0], p[1] + 0.5, p[2]], [p[0] * 0.5, 7, p[2] * 0.5], [0, Y + 2.2, 0]], { color: i < 8 ? C.data : C.par, r: 0.06, k: 1.3 }); K.root.add(b.g); return b; });
      const ld = place(K.root, label('Data chunks ×8', { size: 0.6, color: '#d8f8ff', border: PAL.cyan }), -2, Y + 3.6, 1.5);
      const lp = place(K.root, label('Parity chunks ×4', { size: 0.6, color: '#ffe7b0', border: PAL.amber }), 2.2, Y + 5.4, 0);
      const cnt = place(K.root, label('', { size: 0.85, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }), 0, Y + 7.5, 0);
      const T = { cut: K.say('Cut the object into eight data chunks'), par: K.say('then compute four parity chunks'), send: K.say('All twelve go to'), d84: K.say('That\'s eight plus four'), bad: K.say('four chunks die at once', -0.4), any: K.say('Any eight survivors'), re: K.say('can rebuild the original object') };
      return { anvil, obj, re, isl, rims, chunks, fx, bolts, LOST, pulls, ld, lp, cnt, T };
    },
    update(s, lt, d, K) {
      const T = s.T, a = lerp(0.15, 0.55, eIO(P(lt, 0, d))), wide = eIO(P(lt, T.send - 0.8, T.send + 1.0));
      const dist = lerp(22, 46, wide), el = lerp(0.55, 0.78, wide);
      K.cam.set([Math.sin(a) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(a) * Math.cos(el) * dist], [0, lerp(2.4, 0, wide), lerp(0, 1.5, wide)], 38);
      K.fx.dof(0.5, 0.3, 1.6);
      const cut = P(lt, T.cut - 0.2, T.cut + 0.6);
      s.obj.at(0, Y, 0).show(1 - eIn(cut)).spin(lt * 0.2);
      setGlow(s.anvil.material, PAL.amber, 1.0 + 1.4 * pulse(lt, T.par - 0.2, T.par + 1.2, 0.2));
      s.ld.show(pulse(lt, T.cut + 0.5, T.send, 0.25)); s.lp.show(pulse(lt, T.par + 0.6, T.send, 0.25));
      let alive = 12;
      s.chunks.forEach((c, i) => {
        const isP = i >= 8, row = isP ? [-1.65 + (i - 8) * 1.1, Y + 3.4, 0] : [-3.85 + i * 1.1, Y + 1.6, 0];
        const appear = isP ? P(lt, T.par + 0.2 + (i - 8) * 0.18, T.par + 0.7 + (i - 8) * 0.18) : P(lt, T.cut + i * 0.06, T.cut + 0.5 + i * 0.06);
        const fk = P(lt, T.send + i * 0.1, T.send + 1.1 + i * 0.1);
        let p = fk <= 0 ? (isP ? [row[0], lerp(Y + 1.6, row[1], eOut(appear)), row[2]] : row) : arc(row, s.isl[i], eIO(fk), 6);
        const li = s.LOST.indexOf(i), hitT = T.bad + li * 0.28;
        let sc = eBack(appear), col = isP ? C.par : C.data;
        if (li >= 0 && lt > hitT) { const kk = P(lt, hitT, hitT + 0.5); col = C.bad; sc *= 1 - eIn(kk); alive--; }
        if (fk >= 1) p = [p[0], p[1] + 0.6 + Math.sin(lt * 1.6 + i) * 0.15, p[2]];
        c.at(p).spin(0.2, lt * 0.7 + i, 0.15).tint(col, 0.55).show(sc);
      });
      s.LOST.forEach((i, k) => { const hitT = T.bad + k * 0.28, p = s.isl[i];
        s.bolts[k].at(p[0], p[1] + 0.4, p[2]).show(pulse(lt, hitT - 0.12, hitT + 0.3, 0.08));
        s.fx[k].at(p[0], p[1] + 0.9, p[2]).play(P(lt, hitT, hitT + 0.9));
        setGlow(s.rims[i].material, lt > hitT ? C.bad : PAL.cyan, lt > hitT ? 1.4 : 1.05); });
      for (let i = 0; i < 12; i++) if (s.LOST.indexOf(i) < 0 && s.rims[i]) setGlow(s.rims[i].material, PAL.cyan, 1.05);
      // 任意八块汇回中心，重建对象
      s.pulls.forEach((b, i) => b.flow(lt * 1.2).draw(s.LOST.includes(i) ? 0 : eOut(P(lt, T.any + 0.2 + (i % 8) * 0.06, T.any + 1.2 + (i % 8) * 0.06))).alpha(1 - P(lt, T.re + 1.6, T.re + 2.4)));
      const rk = P(lt, T.re - 0.2, T.re + 0.7);
      s.re.at(0, Y, 0).show(eBack(rk)).spin(lt * 0.2);
      const showCnt = pulse(lt, T.bad + 0.4, d - 0.3, 0.25);
      s.cnt.g.position.set(0, Y + lerp(7.5, 9, wide), 0);
      s.cnt.set(rk > 0.5 ? `${alive} left ≥ 8 ✓ Rebuilt` : `${alive} / 12 left`, rk > 0.5 ? '#e6ffd6' : '#ffffff').show(showCnt);
      s.cnt.L.border = rk > 0.5 ? '#9dff6a' : '#3ee8ff';
    },
  },

  // ───────── 首领：机架断电 ─────────
  rack: {
    mood: 'boss', stage: 'Boss · Rack Power Failure',
    build(K) {
      // A：同一个机房，五块挤在 1 号机架
      const A = new THREE.Group(); K.root.add(A);
      place(A, island({ r: 10, seed: 81, tiles: true }), 0, 0, 0);
      const racksA = [-5, 0, 5].map((x) => place(A, rack(2, 3, { sx: 1.35, sy: 1.15, d: 1.6, color: C.data }), x, Y, 0));
      A.updateMatrixWorld(true);
      const slotsA = []; const fillA = [5, 4, 3];
      racksA.forEach((r, ri) => { for (let k = 0; k < fillA[ri]; k++) slotsA.push({ ri, p: r.wslot(k % 2, Math.floor(k / 2)) }); });
      const chA = slotsA.map((_, i) => place(A, tile(i % 3 === 2 ? C.par : C.data, 0.8, 0.8, 0.8)));
      const rlA = ['Rack 1', 'Rack 2', 'Rack 3'].map((t, i) => place(A, label(t, { size: 0.55, color: '#d8f8ff', bg: 'rgba(14,16,44,0.8)' }), -5 + i * 5, Y + 4.7, 0));
      const boltA = place(K.root, bolt(16, 9)); const fxA = place(K.root, burst({ color: PAL.red, n: 30, size: 0.14, spread: 2.4, up: 2.5 }));
      // B：三个机房 × 四个机架（示意），每个机架一块
      const B = new THREE.Group(); K.root.add(B);
      const dcs = [[-15, -1], [0, -7], [15, -1]].map(([x, z], di) => {
        const g = new THREE.Group(); g.position.set(x, 0, z); B.add(g);
        const is = place(g, island({ r: 6.2, seed: 84 + di, deco: false, tiles: true }), 0, 0, 0);
        const rs = [-3.45, -1.15, 1.15, 3.45].map((rx) => place(g, rack(1, 2, { sx: 1.7, sy: 1.35, d: 1.7, color: C.data }), rx, Y, 0));
        const lb = place(g, label(`DC ${di + 1}`, { size: 0.6, color: '#e8e8ff', bg: 'rgba(14,16,44,0.8)' }), 0, Y + 4.4, -1.4);
        return { g, is, rs, lb };
      });
      const chB = Array.from({ length: 12 }, (_, i) => place(B, tile(i < 8 ? C.data : C.par, 1.0, 1.0, 1.0)));
      const ORDER = [0, 4, 8, 1, 5, 9, 2, 6, 10, 3, 7, 11]; // 块 i → 机架序号（三个机房轮流放）
      const boltB = Array.from({ length: 4 }, (_, i) => place(K.root, bolt(18, 20 + i)));
      const fxB = Array.from({ length: 4 }, () => place(K.root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 2 })));
      const cnt = place(K.root, label('', { size: 0.9, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }));
      const T = { hit: K.say('one outage takes all five', -0.2), seven: K.say('Only seven are left'), no: K.say('recovery is impossible'), sp: K.say('So spread the twelve'), win: K.say('so that no single failure can take five', -0.2) };
      return { A, racksA, slotsA, chA, rlA, boltA, fxA, B, dcs, chB, ORDER, boltB, fxB, cnt, T };
    },
    update(s, lt, d, K) {
      const T = s.T, sw = eIO(P(lt, T.sp - 0.4, T.sp + 1.4));
      const bad = lt < T.win + 0.8;
      K.fx.mood(0xff2244, bad ? 0.5 + 0.12 * Math.sin(lt * 2) : 0.55 * (1 - P(lt, T.win + 0.8, T.win + 2.2)));
      K.cam.set(lerp3([3, 11, 22], [0, 27, 31], sw), lerp3([0, 2.2, 0], [0, 0, -3], sw), 40);
      K.fx.dof(0.5, 0.28, 1.8);
      // —— A 段 ——
      s.A.visible = sw < 0.99; s.A.position.y = -eIn(P(lt, T.sp - 0.4, T.sp + 1.2)) * 26;
      const hit = P(lt, T.hit, T.hit + 0.25);
      s.boltA.at(-5, Y + 0.2, 0).show(pulse(lt, T.hit - 0.15, T.hit + 0.45, 0.08));
      s.fxA.at(-5, Y + 2.2, 0).play(P(lt, T.hit, T.hit + 1.1));
      K.fx.flash(1, 0.3, 0.35, 0.25 * pulse(lt, T.hit - 0.05, T.hit + 0.4, 0.1));
      K.cam.shake(0.3 * pulse(lt, T.hit, T.hit + 0.8, 0.15));
      s.racksA.forEach((r, i) => r.color(i === 0 && hit > 0 ? C.bad : C.data, i === 0 && hit > 0 ? 1.6 : 1.2));
      let leftA = 12;
      s.chA.forEach((c, i) => {
        const sl = s.slotsA[i], kin = P(lt, 0.4 + i * 0.08, 1.0 + i * 0.08);
        let p = arc([sl.p[0], sl.p[1] + 6, sl.p[2] + 2], [sl.p[0], sl.p[1] + 0.4, sl.p[2]], eOut(kin), 0);
        let col = i % 3 === 2 ? C.par : C.data, sc = kin > 0 ? 1 : 0;
        if (sl.ri === 0 && lt > T.hit) { const f = P(lt, T.hit + 0.1, T.hit + 1.3); col = C.bad; p = [p[0] + (i % 2 ? 0.6 : -0.6) * f, p[1] - eIn(f) * 5, p[2] + 1.5 * f]; sc *= 1 - P(f, 0.7, 1); leftA--; }
        c.at(p).spin(0, lt * 0.5 + i, 0).tint(col, 0.55).show(sc);
      });
      s.rlA.forEach((l, i) => l.show(eOut(P(lt, 0.8, 1.4)) * (1 - P(lt, T.sp - 0.6, T.sp - 0.2))));
      // —— B 段 ——
      const rise = eOut(P(lt, T.sp, T.sp + 1.4));
      s.B.visible = rise > 0.01; s.B.position.y = lerp(-20, 0, rise);
      const dcHit = T.win; // 整个机房 1 断电
      let leftB = 12;
      s.dcs.forEach((dc, di) => { dc.lb.show(rise); dc.rs.forEach((r) => r.color(di === 0 && lt > dcHit + 0.2 ? C.bad : C.data, di === 0 && lt > dcHit + 0.2 ? 1.6 : 1.2)); });
      s.B.updateMatrixWorld(true);
      s.chB.forEach((c, i) => {
        const ri = s.ORDER[i], dc = s.dcs[Math.floor(ri / 4)], r = dc.rs[ri % 4];
        const lp = r.slot(0, 1); lp.add(r.g.position).add(dc.g.position); // B 的局部坐标
        const kin = P(lt, T.sp + 1.0 + i * 0.12, T.sp + 1.7 + i * 0.12);
        let p = [lp.x, lp.y + 0.4 + (1 - eOut(kin)) * 8, lp.z], col = i < 8 ? C.data : C.par, sc = kin > 0 ? 1 : 0;
        if (Math.floor(ri / 4) === 0 && lt > dcHit + 0.2) { const f = P(lt, dcHit + 0.3, dcHit + 1.3); col = C.bad; p[1] -= eIn(f) * 3; sc *= 1 - P(f, 0.6, 1); leftB--; }
        c.at(p).spin(0, lt * 0.5 + i, 0).tint(col, 0.55).show(sc);
      });
      s.boltB.forEach((b, k) => { const dc = s.dcs[0], r = dc.rs[k]; b.at(dc.g.position.x + r.g.position.x, s.B.position.y + Y, dc.g.position.z).show(pulse(lt, dcHit + k * 0.06 - 0.1, dcHit + 0.5 + k * 0.06, 0.08)); });
      s.fxB.forEach((f, k) => { const dc = s.dcs[0], r = dc.rs[k]; f.at(dc.g.position.x + r.g.position.x, Y + 2.2, dc.g.position.z).play(P(lt, dcHit + 0.1, dcHit + 1.0)); });
      if (lt > dcHit - 0.1 && lt < dcHit + 0.6) { K.fx.flash(1, 0.4, 0.4, 0.2 * pulse(lt, dcHit - 0.05, dcHit + 0.4, 0.1)); K.cam.shake(0.25 * pulse(lt, dcHit, dcHit + 0.6, 0.15)); }
      // 计数牌
      if (lt < T.sp) {
        s.cnt.g.position.set(0, Y + 5.6 + s.A.position.y, 1.5);
        const fail = lt > T.seven - 0.3;
        s.cnt.set(fail ? (lt > T.no - 0.2 ? `${leftA} left < 8 ✕ Unrecoverable` : `${leftA} left < 8`) : `${leftA} / 12 left`, fail ? '#ffd1d6' : '#ffffff').show(pulse(lt, T.hit + 0.4, T.sp - 0.1, 0.25));
        s.cnt.L.border = fail ? '#ff4d5e' : '#3ee8ff';
      } else {
        s.cnt.g.position.set(0, Y + 3.5, 6.5);
        const ok = lt > dcHit + 1.1;
        s.cnt.set(ok ? `DC 1 down: ${leftB} left ≥ 8 ✓` : 'One chunk per rack · four per DC', ok ? '#e6ffd6' : '#ffffff').show(eOut(P(lt, T.sp + 2.2, T.sp + 2.7)) * (1 - eIn(P(lt, d - 0.5, d - 0.1))));
        s.cnt.L.border = ok ? '#9dff6a' : '#3ee8ff';
      }
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.sp + 2.2, s.T.sp + 2.8)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.txt('Illustrative: 3 DCs × 4 racks', 1860, 880, { size: 22, weight: 600, color: H.COL.mute, align: 'right', a });
    },
  },

  // ───────── 三副本 vs 8+4 ─────────
  compare: {
    mood: 'calm', stage: 'Compare · 3 Replicas vs 8+4',
    build(K) {
      place(K.root, island({ r: 12, seed: 91, tiles: true }), 0, 0, 0);
      const pl = (x, col) => { const g = new THREE.Group(); place(K.root, g, x, Y, 0); { const _m = mesh(new RoundedBoxGeometry(3.4, 0.4, 3.4, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); _m.position.y = 0.2; g.add(_m); } const r = place(g, ring(2.1, { color: col, w: 0.08, k: 1.4 }), 0, 0.42, 0); return g; };
      pl(-7, C.data); pl(0.5, C.par);
      const reps = [0, 1, 2].map(() => place(K.root, crate({ w: 2, h: 1.96, d: 2 })));
      const ecs = Array.from({ length: 12 }, (_, i) => place(K.root, tile(i < 8 ? C.data : C.par, 0.96, 0.96, 0.96)));
      // 标尺：1× = 一个对象高 2
      const rule = new THREE.Group(); place(K.root, rule, -3.3, Y + 0.4, -1.4);
      { const _m = mesh(new THREE.CylinderGeometry(0.06, 0.06, 6.6, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); _m.position.y = 3.3; rule.add(_m); }
      const ticks = [[2, '1×'], [3, '1.5×'], [6, '3×']].map(([h, t]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.05, 0.05), glowMat(0xffffff, 0.9, { opacity: 0.6 })); m.position.set(0, h, 0); rule.add(m); return { m, h, l: place(K.root, label(t, { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.8)', font: MONO }), -3.3, Y + 0.4 + h, -1.4) }; });
      const lR = place(K.root, label('3 replicas · +200% extra', { size: 0.6, color: '#d8f8ff', border: PAL.cyan }), -7, Y + 7.6, 0);
      const lE = place(K.root, label('8+4 · +50% extra', { size: 0.6, color: '#ffe7b0', border: PAL.amber }), 0.5, Y + 4.6, 0);
      const rd = place(K.root, bit({ color: C.req, scale: 1.0 }));
      const rbeams = Array.from({ length: 8 }, (_, i) => { const b = beam([[0, 0, 0], [0, 0, 0]], { color: C.data, r: 0.04, k: 1.2 }); K.root.add(b.g); return b; });
      const T = { rep: K.say('Three copies take three times the space'), ec: K.say('Eight plus four takes one and a half times'), dur: K.say('The book estimates'), cost: K.say('The cost: more complex encoding'), span: K.say('reads that span many nodes'), pick: K.say('Latency-sensitive?') };
      // 读取精灵 → 8 个数据块的光线（在 build 里算好端点）
      const ecPos = (i) => { const l = Math.floor(i / 4), j = i % 4; return [0.5 + (j % 2 ? 0.5 : -0.5), Y + 0.4 + 0.5 + l * 1.0, (j < 2 ? -0.5 : 0.5)]; };
      const RD = [2.8, Y, 4.4];
      rbeams.forEach((b, i) => { const e = ecPos(i); const nb = beam([[e[0], e[1], e[2]], [lerp(e[0], RD[0], 0.5), e[1] + 1.2, lerp(e[2], RD[2], 0.5)], [RD[0], RD[1] + 0.6, RD[2]]], { color: C.data, r: 0.04, k: 1.2 }); K.root.remove(b.g); K.root.add(nb.g); rbeams[i] = nb; });
      return { reps, ecs, ticks, lR, lE, rd, rbeams, T, ecPos, RD };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, -1, p), lerp(10, 11, p), lerp(22, 21, p)], [lerp(-1.2, -0.6, p), 3.4, 0], 40);
      K.fx.dof(0.5, 0.3, 1.6);
      s.reps.forEach((c, i) => { const t0 = T.rep - 0.2 + i * 0.45, k = P(lt, t0, t0 + 0.5); c.at(-7, Y + 0.4 + i * 2 + (1 - eIn(k)) * 7, 0).show(k > 0 ? 1 : 0).spin(0); });
      s.ecs.forEach((c, i) => { const t0 = T.ec - 0.3 + i * 0.12, k = P(lt, t0, t0 + 0.45), e = s.ecPos(i); c.at(e[0], e[1] - 0.02 + (1 - eIn(k)) * 6, e[2]).tint(i < 8 ? C.data : C.par, 0.3).show(k > 0 ? 1 : 0); });
      s.ticks.forEach((t, i) => { const a = i === 2 ? eOut(P(lt, T.rep + 1.0, T.rep + 1.5)) : i === 0 ? eOut(P(lt, T.rep, T.rep + 0.5)) : eOut(P(lt, T.ec + 1.2, T.ec + 1.7)); t.m.visible = a > 0.02; t.l.show(a); });
      s.lR.show(eOut(P(lt, T.rep + 1.4, T.rep + 1.9))); s.lE.show(eOut(P(lt, T.ec + 1.6, T.ec + 2.1)));
      // 读取跨多个节点
      const rk = eOut(P(lt, T.span - 0.6, T.span - 0.1));
      s.rd.at(s.RD[0], Y, s.RD[2]).look(0.5, 0).tint(C.req).show(rk * (1 - P(lt, d - 0.6, d - 0.3)));
      s.rbeams.forEach((b, i) => b.flow(lt * 1.2).draw(eOut(P(lt, T.span + i * 0.08, T.span + 0.6 + i * 0.08))).alpha(1 - P(lt, d - 0.6, d - 0.3)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a1 = eOut(P(lt, T.dur - 0.2, T.dur + 0.4)) * out;
      H.card(1330, 300, 530, { tag: 'DURABILITY', title: 'How many nines', lines: [['3 replicas ≈ 6 nines (book estimate)', H.COL.cyan], ['Erasure code: 11 nines (cited model)', H.COL.amber]], color: H.COL.amber, a: a1, size: 24 });
      const a2 = eOut(P(lt, T.cost - 0.2, T.cost + 0.4)) * out;
      H.card(1330, 480, 530, { tag: 'COST', title: 'More complex, slower', lines: [['Encoding and decoding are complex', H.COL.mute], ['Reads span many nodes', H.COL.mute]], color: H.COL.red, a: a2, size: 24 });
      const a3 = eOut(P(lt, T.pick - 0.2, T.pick + 0.4)) * out;
      H.card(1330, 660, 530, { tag: 'CHOOSE', title: 'What matters more?', lines: [['Latency-sensitive → replication', H.COL.cyan], ['Cost-sensitive, large scale → EC', H.COL.amber]], color: H.COL.lime, a: a3, size: 24 });
    },
  },

  // ───────── 首领二：大文件断线 → 分段上传 ─────────
  multipart: {
    portrait: { view: { w: 1100, cx: 540, cy: 680 } },
    mood: 'boss', stage: 'Boss · Dropped Big Upload',
    build(K) {
      place(K.root, island({ r: 5.5, seed: 101, deco: false, top: 0x3b4f72 }), -15, -0.4, 1);
      place(K.root, island({ r: 7, seed: 102, tiles: true }), 14, 0, -1);
      const lap = place(K.root, laptop(), -16.5, Y - 0.4, 0); lap.g.rotation.y = 0.5;
      const rk = place(K.root, rack(2, 2, { color: C.data }), 16.5, Y, -3.4);
      const pad = new THREE.Group(); place(K.root, pad, 13, Y, 1.4); { const _m = mesh(new RoundedBoxGeometry(5.6, 0.3, 2.4, 3, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); _m.position.y = 0.15; pad.add(_m); }
      const padR = place(pad, ring(1.6, { color: PAL.lime, w: 0.06, k: 1.2 }), 0, 0.32, 0);
      const lanes = [-1.6, 0.4, 2.4].map((z) => { const b = beam([[-12.5, Y + 0.6, z], [0, Y + 4.5, z], [10.2, Y + 0.6, z * 0.4 + 0.8]], { color: PAL.cyan, r: 0.06, k: 1.0 }); K.root.add(b.g); return b; });
      const big = place(K.root, crate({ w: 4.2, h: 1.3, d: 1.7 }));
      const bl = place(K.root, label('Big file', { size: 0.6, color: '#ffffff' }));
      const bo = place(K.root, bolt(12, 31)); const fx = place(K.root, burst({ color: PAL.red, n: 30, size: 0.14, spread: 2.4, up: 2.5 }));
      const rs = place(K.root, label('↺ Start over', { size: 0.7, color: '#ffd1d6', bg: RED_BG, border: PAL.red }), -14.5, Y + 4.2, 1);
      const N = 6, PW = 4.2 / N;
      const parts = Array.from({ length: N + 1 }, (_, i) => place(K.root, crate({ w: PW - 0.08, h: 1.3, d: 1.7, color: i === N ? 0x6fc3ff : C.obj })));
      const tick = place(K.root, tile(PAL.amber, 1.2, 0.14, 0.8));
      const tl = place(K.root, label('upload ID', { size: 0.5, color: '#ffe7b0', bg: AMB_BG, font: MONO }));
      const etags = Array.from({ length: N }, () => place(K.root, label('ETag ✓', { size: 0.42, color: '#e6ffd6', bg: LIME_BG, font: MONO })));
      const fxP = place(K.root, burst({ color: PAL.red, n: 16, size: 0.1, spread: 1.4, up: 1.8, seed: 7 }));
      const boP = place(K.root, bolt(9, 41));
      const list = place(K.root, tile(C.meta, 1.2, 0.14, 0.9));
      const ll = place(K.root, label('part numbers + ETags', { size: 0.5, color: '#e0e1ff', bg: 'rgba(24,24,70,0.85)' }));
      const done = place(K.root, crate({ w: 4.2, h: 1.3, d: 1.7, color: C.ok }));
      const sl = place(K.root, label('Illustrative: 6 parts', { size: 0.5, color: '#cfd2ff', bg: 'rgba(14,16,44,0.8)' }), -15, Y + 3.6, 1);
      const T = { go: 0.9, half: K.say('The connection breaks halfway', -0.3), redo: K.say('Start over from zero?'), mp: K.say('Fight back with multipart upload'), init: K.say('First, initiate'), cut: K.say('Split the file into parts'), up: K.say('upload each one on its own'), et: K.say('Each success returns an ETag'), fail: K.say('If a part fails'), retry: K.say('retry only that part'), commit: K.say('Finally, submit the part numbers and ETags'), asm: K.say('assemble the full object') };
      const FAILI = 3;
      // 每块的出发时刻、车道；第 4 块（序号 3）第一次在半路被劈断
      const dep = Array.from({ length: N }, (_, i) => (i === FAILI ? T.fail - 0.95 : T.up - 0.2 + i * 0.42));
      return { lap, rk, pad, lanes, big, bl, bo, fx, rs, parts, tick, tl, etags, fxP, boP, list, ll, done, sl, T, N, PW, dep, FAILI };
    },
    update(s, lt, d, K) {
      const T = s.T, N = s.N;
      K.fx.mood(0xff2244, lt < T.asm + 0.8 ? 0.45 + 0.1 * Math.sin(lt * 2) : 0.5 * (1 - P(lt, T.asm + 0.8, T.asm + 2.2)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, -1, p), lerp(15, 13, p), lerp(30, 27, p)], [lerp(-2, 0, p), 1.6, 0], 38);
      K.fx.dof(0.5, 0.3, 1.6);
      const L1 = s.lanes[1];
      s.lanes.forEach((b, i) => b.flow(lt).draw(i === 1 ? eOut(P(lt, 0.4, 1.2)) : eOut(P(lt, T.up - 0.8, T.up))).color(i === 1 && lt > T.half && lt < T.mp ? C.bad : PAL.cyan, 1.0));
      // A：整个大文件一口气传，半路断线
      const home = [-15, Y - 0.4 + 0.02, 1];
      const kA = P(lt, T.go, T.half + 0.02);
      const ua = lerp(0, 0.5, kA), pa = L1.at(ua);
      const hitA = lt > T.half, fall = P(lt, T.half, T.half + 1.0);
      if (!hitA) s.big.at(pa.x, pa.y - 0.6, pa.z).show(1).tint(C.obj);
      else if (lt < T.redo) s.big.at(pa.x, pa.y - 0.6 - eIn(fall) * 8, pa.z).tilt(fall * 0.6, fall * 0.8).tint(C.bad).show(1 - P(fall, 0.8, 1));
      else s.big.at(home).tilt(0, 0).tint(C.obj).show(eBack(P(lt, T.redo, T.redo + 0.4)) * (1 - P(lt, T.cut - 0.2, T.cut)));
      if (hitA && lt < T.redo) s.big.tilt(fall * 0.6, fall * 0.8); else s.big.tilt(0, 0);
      s.bo.at(pa.x, pa.y - 0.4, pa.z).show(pulse(lt, T.half - 0.1, T.half + 0.4, 0.08));
      s.fx.at(pa.x, pa.y, pa.z).play(P(lt, T.half, T.half + 1.0));
      if (lt < T.mp) { K.fx.flash(1, 0.3, 0.35, 0.22 * pulse(lt, T.half - 0.05, T.half + 0.35, 0.1)); K.cam.shake(0.25 * pulse(lt, T.half, T.half + 0.6, 0.15)); }
      const bp = wpos(s.big); s.bl.g.position.set(bp[0], bp[1] + 2.0, bp[2]); s.bl.show(s.big.g.visible && lt < T.half ? 1 : 0);
      s.rs.show(pulse(lt, T.redo - 0.1, T.mp + 0.2, 0.25));
      // B：初始化 → upload ID
      const ki = P(lt, T.init, T.init + 1.0), SRV = [11.5, Y + 1.4, 0], CLI = [-13.5, Y + 1.2, 1];
      s.tick.at(arc(SRV, CLI, eIO(ki), 4)).spin(0, ki * 6, 0).show(ki > 0 && lt < T.commit ? 1 : 0);
      const tp = wpos(s.tick); s.tl.g.position.set(tp[0], tp[1] + 0.8, tp[2]); s.tl.show(ki > 0 && lt < T.commit ? 1 : 0);
      s.sl.show(pulse(lt, T.cut, T.up + 1.0, 0.25));
      // 分块：从大文件的位置散开成 6 块，再各走一条车道
      const spread = eOut(P(lt, T.cut, T.cut + 0.6));
      const padX = (i) => 13 - 2.1 + i * s.PW * 1.0, stageY = Y + 0.3;
      let arrived = 0;
      for (let i = 0; i <= N; i++) {
        const c = s.parts[i];
        const idx = i === N ? s.FAILI : i, lane = s.lanes[idx % 3];
        const p0 = [home[0] - 2.1 + s.PW * (idx + 0.5) + (idx - 2.5) * 0.35 * spread, home[1], home[2]];
        const t0 = i === N ? T.retry - 0.1 : s.dep[i], k = P(lt, t0, t0 + 1.9);
        let pos = p0, col = C.obj, sc = lt > T.cut ? 1 : 0;
        if (i === N) sc = lt > T.retry - 0.4 ? eBack(P(lt, T.retry - 0.4, T.retry - 0.1)) : 0;
        if (k > 0) { const pp = lane.at(eIO(k)); pos = [pp.x, pp.y - 0.65, pp.z]; }
        if (k >= 1) { pos = [padX(idx) - s.PW / 2 + 0.1, stageY, 1.4]; col = C.ok; }
        if (i === s.FAILI && lt > T.fail) { const f = P(lt, T.fail, T.fail + 0.9); const pp = lane.at(eIO(P(T.fail, t0, t0 + 1.9))); pos = [pp.x, pp.y - 0.65 - eIn(f) * 6, pp.z]; col = C.bad; sc *= 1 - P(f, 0.7, 1); }
        // 组装：各块合拢、消失，换成整件
        const ak = P(lt, T.asm - 0.3, T.asm + 0.3);
        if (k >= 1) { pos[0] = lerp(pos[0], 13 - 2.1 + s.PW * (idx + 0.5), eIO(ak)); sc *= 1 - P(ak, 0.8, 1); if (!(i === s.FAILI)) arrived++; }
        c.at(pos).tint(col).show(sc);
        if (i < N) { const et = s.etags[i], tA = (i === s.FAILI ? T.retry - 0.1 : s.dep[i]) + 1.9; et.g.position.set(13 - 2.1 + s.PW * (i + 0.5), Y + 2.4 + (i % 2) * 0.7, 1.4); et.show(pulse(lt, tA, Math.min(tA + 2.2, T.commit), 0.2)); }
      }
      s.boP.at(...(() => { const t0 = s.dep[s.FAILI]; const pp = s.lanes[s.FAILI % 3].at(eIO(P(T.fail, t0, t0 + 1.9))); return [pp.x, pp.y - 0.6, pp.z]; })()).show(pulse(lt, T.fail - 0.1, T.fail + 0.35, 0.08));
      { const t0 = s.dep[s.FAILI]; const pp = s.lanes[s.FAILI % 3].at(eIO(P(T.fail, t0, t0 + 1.9))); s.fxP.at(pp.x, pp.y - 0.4, pp.z).play(P(lt, T.fail, T.fail + 0.9)); }
      if (lt > T.fail - 0.2 && lt < T.fail + 0.6) K.fx.flash(1, 0.3, 0.35, 0.18 * pulse(lt, T.fail - 0.05, T.fail + 0.35, 0.1));
      // 提交：块号 + ETag 列表飞向服务端
      const kc = P(lt, T.commit, T.commit + 1.1);
      s.list.at(arc(CLI, SRV, eIO(kc), 4)).spin(0, kc * 5, 0).show(kc > 0 && kc < 1 ? 1 : 0);
      const lp = wpos(s.list); s.ll.g.position.set(lp[0], lp[1] + 0.9, lp[2]); s.ll.show(kc > 0 && kc < 1 ? 1 : 0);
      const dk = P(lt, T.asm + 0.1, T.asm + 0.7);
      s.done.at(13, stageY + dk * 0.2, 1.4).show(eBack(dk));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, x0 = 620, y0 = 250;
      const st = [['① Initiate', T.init], ['② Upload parts', T.up], ['③ Retry failed part', T.retry], ['④ Complete → assemble', T.commit]];
      const a = eOut(P(lt, T.init - 0.4, T.init + 0.2)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      let x = x0;
      H.txt('MULTIPART', x, y0 + 40, { size: 22, weight: 800, color: H.COL.cyan, a, ls: 2 }); x += H.measure('MULTIPART', 22, 800, H.SANS, 2) + 22;
      for (const [t, t0] of st) {
        const on = lt >= t0 - 0.1, w = H.measure(t, 24, 700) + 32;
        H.panel(x, y0 + 8, w, 46, { c: 8, a: a * (on ? 1 : 0.45), accent: on ? H.COL.cyan : H.COL.dim, glow: on ? 12 : 0 });
        H.txt(t, x + 16, y0 + 40, { size: 24, weight: 700, a: a * (on ? 1 : 0.5), color: on ? H.COL.ink : H.COL.mute });
        x += w + 14;
      }
    },
  },

  // ───────── 任务三：版本与删除标记 ─────────
  version: {
    mood: 'action', stage: 'Mission 3 · Versioning',
    build(K) {
      place(K.root, island({ r: 11, seed: 111, tiles: true }), 0, 0, 0);
      const base = new THREE.Group(); place(K.root, base, 0, Y, 0);
      { const _m = mesh(new RoundedBoxGeometry(4.4, 0.4, 4.4, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); _m.position.y = 0.2; base.add(_m); }
      const PH = 0.62;
      const mk = (col) => { const g = new THREE.Group(); const b = mesh(new RoundedBoxGeometry(3.4, PH - 0.06, 3.4, 3, 0.1), mat(0x2a2f6a, { rough: 0.35, clearcoat: 1 })); b.position.y = PH / 2; g.add(b);
        const em = glowMat(col, 1.6); const band = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.1, 3.44), em); band.position.y = PH / 2; g.add(band); K.root.add(g); return { g, em }; };
      const plates = [mk(C.obj), mk(C.obj), mk(C.bad)];
      const pl = [['v1 · ID 3c9a', '#d8f8ff'], ['v2 · ID b71e (new)', '#e6ffd6'], ['Delete marker', '#ffd1d6']].map(([t, c], i) => place(K.root, label(t, { size: 0.52, color: c, bg: i === 2 ? RED_BG : 'rgba(14,16,44,0.82)', font: i === 2 ? SANS : MONO, border: i === 2 ? PAL.red : null })));
      const key = place(K.root, label('key: cat.jpg', { size: 0.65, color: '#ffffff', border: PAL.cyan, font: MONO }), 0, Y + 4.6, -1.4);
      const up = place(K.root, bit({ color: C.req, scale: 1.1 })), upBox = place(K.root, crate({ w: 1.0, h: 0.8, d: 1.0 }));
      const get = place(K.root, bit({ color: C.req, scale: 1.1 })), get2 = place(K.root, bit({ color: C.req, scale: 1.1 }));
      const l404 = place(K.root, label('404', { size: 0.9, color: '#ffd1d6', bg: RED_BG, border: PAL.red, font: MONO }));
      const lq = place(K.root, label('?versionId=v1', { size: 0.5, color: '#e6ffd6', bg: 'rgba(14,16,44,0.82)', font: MONO }));
      const got = place(K.root, crate({ w: 1.0, h: 0.8, d: 1.0, color: C.ok }));
      const fx = place(K.root, burst({ color: PAL.red, n: 12, size: 0.1, spread: 1.2, up: 1.6 }));
      const T = { on: K.say('With versioning on'), up: K.say('uploading to the same key', -0.3), nw: K.say('It adds a new version'), id: K.say('with a new object ID'), del: K.say('A delete just inserts', -0.2), mark: K.say('inserts a delete marker'), r404: K.say('A default read returns four oh four', -0.4), old: K.say('the old versions are still there'), ver: K.say('Ask for a version number', -0.3) };
      return { plates, pl, key, up, upBox, get, get2, l404, lq, got, fx, PH, T };
    },
    update(s, lt, d, K) {
      const T = s.T, PH = s.PH, b0 = Y + 0.4, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 3, p), lerp(9, 8, p), lerp(18, 17, p)], [lerp(0, 1, p), 2.4, 0], 38);
      K.fx.dof(0.5, 0.3, 1.6);
      s.key.show(eOut(P(lt, 0.6, 1.2)));
      // 版本叠起来：v1 一开始就在；v2 在“新增一个版本”时落下；删除标记最后落下
      const tIn = [-9, T.nw - 0.3, T.mark - 0.3];
      s.plates.forEach((pp, i) => {
        const k = P(lt, tIn[i], tIn[i] + 0.55), y = b0 + i * PH + (1 - eIn(k)) * 6;
        pp.g.position.set(0, y, 0); pp.g.visible = k > 0;
        const hi = i === 0 ? pulse(lt, T.ver + 0.6, d - 0.3, 0.2) : 0;
        setGlow(pp.em, i === 2 ? C.bad : hi > 0.3 ? C.ok : C.obj, 1.6 + hi);
        s.pl[i].g.position.set(-2.3, y + PH / 2, 1.9); s.pl[i].show(k >= 1 ? (i === 1 ? 1 : 1) : 0);
      });
      // 上传：精灵扛着新货从左边来
      const uk = P(lt, T.up, T.nw - 0.3), ux = lerp(-11, -2.6, eOut(uk));
      s.up.at(ux, Y + (uk < 1 ? hop((lt * 2.4) % 1) * 0.25 : 0), 1.4).face(Math.PI / 2).tint(lt > T.nw + 0.3 ? C.ok : C.req).show(uk > 0 ? 1 - P(lt, T.id + 0.8, T.id + 1.3) : 0);
      const bk = P(lt, T.nw - 0.3, T.nw + 0.2);
      s.upBox.at(bk <= 0 ? [ux, Y + 1.0, 1.4] : arc([ux, Y + 1.0, 1.4], [0, b0 + PH + 0.4, 0], eIO(bk), 2)).show(uk > 0 && bk < 1 ? 1 : 0);
      // 默认读取：撞上删除标记 → 404
      const gk = P(lt, T.r404 - 1.1, T.r404), gx = lerp(11, 2.6, eOut(gk));
      const hit = lt > T.r404;
      s.get.at(gx + (hit ? eOut(P(lt, T.r404, T.r404 + 0.5)) * 1.2 : 0), Y + (gk < 1 ? hop((lt * 2.4) % 1) * 0.25 : 0), 1.4).face(-Math.PI / 2).tint(hit ? C.bad : C.req, hit ? 0.5 : 0.32).squash(hit && lt < T.r404 + 0.15 ? 0.7 : 1).show(gk > 0 ? 1 - P(lt, T.ver - 0.6, T.ver - 0.1) : 0);
      s.l404.g.position.set(3.8, Y + 2.6, 1.4); s.l404.show(pulse(lt, T.r404 + 0.05, T.ver - 0.1, 0.2));
      s.fx.at(2.3, b0 + 2 * PH + 0.3, 1.4).play(P(lt, T.r404, T.r404 + 0.7));
      // 指定版本号：光线照到 v1，取出旧货
      const vk = P(lt, T.ver - 0.6, T.ver);
      s.get2.at(lerp(11, 3.2, eOut(vk)), Y + (vk < 1 ? hop((lt * 2.4) % 1) * 0.25 : 0), 1.4).face(-Math.PI / 2).tint(lt > T.ver + 1.4 ? C.ok : C.req).show(vk > 0 ? 1 : 0);
      s.lq.g.position.set(lerp(11, 3.2, eOut(vk)), Y + 2.1, 1.4); s.lq.show(vk > 0 ? eOut(P(lt, T.ver - 0.4, T.ver)) : 0);
      const gotK = P(lt, T.ver + 0.7, T.ver + 1.4);
      s.got.at(gotK <= 0 ? [1.9, b0 + PH * 0.5, 1.9] : arc([1.9, b0 + PH * 0.2, 1.9], [3.2, Y + 1.0, 1.4], eIO(gotK), 2.4)).show(gotK > 0 ? 1 : 0);
    },
    hud(s, lt, d, H, K) {
      const T = s.T, out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      H.card(1330, 330, 530, { tag: 'VERSION', title: 'No overwrite: new version', lines: [['New object ID · time-ordered', H.COL.mute]], color: H.COL.cyan, a: eOut(P(lt, T.nw, T.nw + 0.5)) * out, size: 23 });
      H.card(1330, 490, 530, { tag: 'DELETE', title: 'Just a delete marker', lines: [['Default read → 404', H.COL.red], ['With version ID → old one still reads', H.COL.lime]], color: H.COL.red, a: eOut(P(lt, T.mark, T.mark + 0.5)) * out, size: 23 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archipelago(K.root, 25);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Separation:', -0.3); K.meta.stars[1].at = K.say('Eight plus four:', -0.3); K.meta.stars[2].at = K.say('Versioning:', -0.3);
      return { A, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), a = lerp(0.6, 1.1, p);
      K.cam.set([Math.sin(a) * 52, lerp(22, 30, p), Math.cos(a) * 52], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      animArch(s.A, lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const aa = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(aa) * r, 16 + rnd(i + 2) * 8, Math.sin(aa) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.bucket.cues = (K, s) => [[s.T.un + 0.7, 'deny', 0.6], [s.T.ob + 0.6, 'drop', 0.5], [s.T.pre - 0.4, 'drop', 0.45], [s.T.pre + 0.2, 'drop', 0.45], [s.T.rep + 0.6, 'drop', 0.5], [s.T.ed, 'deny', 0.7]];
scenes.split.cues = (K, s) => [[s.T.sp - 0.2, 'rise'], ...[0, 1, 2].map((i) => [s.T.meta + 1.4 + i * 0.35, 'pop', 0.45]), ...[0, 1, 2].map((i) => [s.T.data + 1.4 + i * 0.35, 'clink', 0.45]), [s.T.id, 'packet', 0.5], [s.T.grow, 'rise', 0.6]];
scenes.upload.cues = (K, s) => [[s.T.lb + 1.3, 'pass', 0.4], [s.T.iam, 'packet', 0.5], [s.T.iam + 0.9, 'lock', 0.6], [s.T.data + 1.0, 'clink', 0.5], [s.T.id + 0.8, 'coin', 0.5], [s.T.meta + 1.0, 'pop', 0.5], [s.T.q + 0.9, 'packet', 0.4], [s.T.f + 0.9, 'pass', 0.5]];
scenes.store.cues = (K, s) => [[s.T.ask, 'packet', 0.5], [s.T.node + 0.2, 'select', 0.5], ...s.appT.map((t) => [t + 0.8, 'clink', 0.45]), [s.T.rd + 0.9, 'pass', 0.6]];
scenes.ec.cues = (K, s) => [[s.T.cut, 'whoosh', 0.5], ...Array.from({ length: 8 }, (_, i) => [s.T.cut + 0.3 + i * 0.06, 'pop', 0.2]), [s.T.par + 0.3, 'chime', 0.5], [s.T.send + 0.6, 'whoosh', 0.6], ...s.LOST.map((_, k) => [s.T.bad + k * 0.28, 'impact', 0.55]), [s.T.any + 0.4, 'rise', 0.6], [s.T.re + 0.3, 'shield', 0.7]];
scenes.rack.cues = (K, s) => [[0.6, 'drop', 0.4], [s.T.hit, 'impact'], [s.T.seven, 'deny', 0.7], [s.T.sp + 0.2, 'rewind', 0.6], [s.T.sp + 1.4, 'clink', 0.4], [s.T.win, 'impact', 0.8], [s.T.win + 1.1, 'shield', 0.7]];
scenes.compare.cues = (K, s) => [...[0, 1, 2].map((i) => [s.T.rep + 0.3 + i * 0.45, 'drop', 0.5]), ...Array.from({ length: 12 }, (_, i) => [s.T.ec + 0.15 + i * 0.12, 'pop', 0.25]), [s.T.span + 0.2, 'packet', 0.5], [s.T.pick, 'select', 0.6]];
scenes.multipart.cues = (K, s) => [[s.T.half, 'impact'], [s.T.redo, 'rewind', 0.7], [s.T.init + 1.0, 'coin', 0.6], [s.T.cut, 'pop', 0.5], ...s.dep.filter((_, i) => i !== s.FAILI).map((t) => [t + 1.9, 'pass', 0.35]), [s.T.fail, 'deny', 0.8], [s.T.retry + 1.8, 'pass', 0.6], [s.T.commit + 1.1, 'select', 0.6], [s.T.asm + 0.2, 'shield', 0.7]];
scenes.version.cues = (K, s) => [[s.T.nw + 0.25, 'drop', 0.6], [s.T.mark + 0.25, 'drop', 0.7], [s.T.r404, 'deny', 0.8], [s.T.ver + 0.8, 'pass', 0.6]];
