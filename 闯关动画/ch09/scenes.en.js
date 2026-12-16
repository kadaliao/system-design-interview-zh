// 第 9 关 · 网络爬虫「织出一张网」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { PORTRAIT, clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 9, title: 'Web Crawler', en: 'Web Crawler', quest: 'Weave the Web',
  objectives: ['Get the crawl loop turning', 'Install both dedup checks', 'Escape the spider trap'],
  stars: [{ word: 'Loop', sub: 'Seeds roll out a web' }, { word: 'Dedup', sub: 'One for URLs, one for content' }, { word: 'Polite', sub: 'Rate limit per host' }],
  events: [
    { type: 'objective', idx: 0, at: ['extract', 'roll out into a whole web', 1.0] },
    { type: 'achieve', text: 'Route: Breadth First', at: ['bfs', 'then expand outward', 1.2] },
    { type: 'objective', idx: 1, at: ['dedup', 'never blocked forever', 1.2] },
    { type: 'boss', text: 'Boss: The Stampede', at: ['stampede', 0.5] },
    { type: 'achieve', text: 'Item: Politeness Queues', at: ['polite', 'one request at a time', -0.3] },
    { type: 'defeat', text: 'The Stampede', at: ['polite', 'a delay between downloads', 1.6] },
    { type: 'achieve', text: 'Item: Priority Queues', at: ['prio', 'However high the priority', -0.2] },
    { type: 'boss', text: 'Boss: The Spider Trap', at: ['trap', 0.5] },
    { type: 'defeat', text: 'The Spider Trap', at: ['trap', 'stops on that site', 0.2] },
    { type: 'objective', idx: 2, at: ['trap', 'vEnd', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const D2R = Math.PI / 180;
const HOST = { a: PAL.indigo, b: PAL.amber, c: 0x5fb6ff };
const HN = { a: 'a.com', b: 'b.org', c: 'c.net' };
const UPV = new THREE.Vector3(0, 1, 0);
const arcP = (a, b, k, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
const faceTo = (x, z, cp) => Math.atan2(cp[0] - x, cp[2] - z);
/** 队列位次：同一车道里排在前面、还没离开的个数（离开时平滑前移） */
function slotOf(items, it, lt) { let q = 0; for (const o of items) if (o !== it && o.lane === it.lane && o.tIn < it.tIn) q += 1 - eIO(P(lt, o.tOut, o.tOut + 0.45)); return q; }


// ───────── 省显存：同类贴图共用（窗户纹理按行数 × 3 种；地砖一张）；腿的几何体共用 ─────────
const WIN = new Map();
function towerS(o) {
  const t = tower(o), m = t.body.material, k = `${Math.max(4, Math.round((o.h ?? 7) * 1.4))}|${(o.seed ?? 1) % 3}`;
  if (WIN.has(k)) { m.emissiveMap.dispose(); m.emissiveMap = WIN.get(k); } else WIN.set(k, m.emissiveMap);
  return t;
}
let TILE = null;
function islandS(o) {
  const I = island(o);
  if (o.tiles) I.g.traverse((c) => { if (c.isMesh && c.material.map && c.material.blending === THREE.AdditiveBlending) { if (TILE) { c.material.map.dispose(); c.material.map = TILE; } else TILE = c.material.map; } });
  return I;
}
const GEO = new Map();
// ───────── 本章道具 ─────────
function rod(a, b, r, m) {
  const A = V(...a), B = V(...b), d = B.clone().sub(A), L = d.length();
  const gk = `${r}|${L.toFixed(2)}`; if (!GEO.has(gk)) GEO.set(gk, new THREE.CylinderGeometry(r, r * 0.8, L, 6)); const c = mesh(GEO.get(gk), m); c.position.copy(A).add(B).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(UPV, d.normalize()); return c;
}
/** 爬虫小蜘蛛（下载线程 / worker）：脚底在 y=0，正面朝 +z */
function spider({ color = PAL.amber, scale = 1 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const shell = new THREE.MeshPhysicalMaterial({ color: 0x3a3577, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.2, emissive: color, emissiveIntensity: 0.08 });
  const abd = mesh(new THREE.SphereGeometry(0.55, 28, 18), shell); abd.scale.set(1, 0.72, 1.2); abd.position.set(0, 0.92, -0.38); inner.add(abd);
  const head = mesh(new THREE.SphereGeometry(0.4, 24, 16), shell); head.scale.set(1, 0.85, 1); head.position.set(0, 0.86, 0.42); inner.add(head);
  const em = glowMat(color, 2.2);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 48), em); band.rotation.x = Math.PI / 2; band.scale.set(1, 1.2, 1); band.position.set(0, 1.02, -0.38); inner.add(band);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), em); e.position.set(sx * 0.16, 0.98, 0.76); inner.add(e); }
  const legM = mat(0x2a2758, { rough: 0.4, clearcoat: 0.6 });
  const legs = [];
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
    const lg = new THREE.Group(); lg.position.set(side * 0.3, 0.88, 0.25 - k * 0.28); inner.add(lg);
    lg.add(rod([0, 0, 0], [0.6, 0.4, 0], 0.055, legM)); lg.add(rod([0.6, 0.4, 0], [1.05, -0.88, 0], 0.045, legM));
    legs.push({ lg, side, k, b: -0.8 + k * 0.53 });
  }
  const fg = floorGlow(color, 2.4, 0.3); g.add(fg);
  g.scale.setScalar(scale);
  const o = {
    g,
    at(x, y = 0, z = 0) { g.position.set(x, y, z); return o; },
    face(a) { inner.rotation.y = a; return o; },
    look(x, z) { inner.rotation.y = Math.atan2(x - g.position.x, z - g.position.z); return o; },
    walk(ph = 0, amt = 1) { for (const L of legs) { const r = L.b + Math.sin(ph * 6.283 + L.k * 1.57 + (L.side > 0 ? 0 : 3.14)) * 0.3 * amt; L.lg.rotation.set(0, L.side > 0 ? r : Math.PI - r, Math.sin(ph * 6.283 + L.k) * 0.12 * amt * L.side); } return o; },
    tint(c) { setGlow(em, c, 2.2); shell.emissive.set(c); fg.material.color.set(c).multiplyScalar(0.3); return o; },
    squash(k = 1) { inner.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k)); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(scale * Math.max(0.001, s)); return o; },
  };
  o.walk(0, 0); return o;
}
/** 网页：一张立着的 HTML 纸片，页眉发光 */
function page(color = PAL.cyan, sc = 1) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const pm = new THREE.MeshPhysicalMaterial({ color: 0xdcd9ff, roughness: 0.35, clearcoat: 0.6, emissive: 0x6a68b0, emissiveIntensity: 0.15 });
  const sheet = mesh(new RoundedBoxGeometry(1.0, 1.3, 0.1, 2, 0.04), pm); sheet.position.y = 0.65; inner.add(sheet);
  const em = glowMat(color, 1.8), lm = glowMat(0x5d5a9e, 1.0);
  for (const sz of [1, -1]) {
    const hd = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.17), em); hd.position.set(0, 1.08, 0.056 * sz); if (sz < 0) hd.rotation.y = Math.PI; inner.add(hd);
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(i % 2 ? 0.5 : 0.72, 0.07), lm); l.position.set((i % 2 ? -0.11 : 0) * sz, 0.84 - i * 0.17, 0.056 * sz); if (sz < 0) l.rotation.y = Math.PI; inner.add(l); }
  }
  g.scale.setScalar(sc);
  const o = {
    g, inner,
    at(x, y = 0, z = 0) { g.position.set(x, y, z); return o; },
    face(a, tilt = 0) { inner.rotation.set(0, a, tilt); return o; },
    tint(c) { setGlow(em, c, 1.8); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(sc * Math.max(0.001, s)); return o; },
  };
  return o;
}
/** 图片 / 视频小方块（非 HTML） */
function media(kind, color) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, emissive: color, emissiveIntensity: 0.25 });
  g.add(mesh(new RoundedBoxGeometry(0.95, 0.95, 0.2, 2, 0.08), m));
  const gm = glowMat(0xffffff, 1.4);
  for (const sz of [1, -1]) {
    let ic;
    if (kind === 'img') { ic = new THREE.Mesh(new THREE.CircleGeometry(0.3, 3), gm); ic.rotation.z = Math.PI / 2; ic.position.set(0, -0.05, 0.11 * sz); }
    else { ic = new THREE.Mesh(new THREE.CircleGeometry(0.26, 3), gm); ic.position.set(0.04, 0, 0.11 * sz); }
    if (sz < 0) ic.rotation.y = Math.PI; g.add(ic);
  }
  return { g, m, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, tint(c) { m.color.set(c); m.emissive.set(c); } };
}
/** 小浮岛网站：岛 + 几栋楼 */
function site(root, x, z, { r = 4.2, seed = 1, y = -0.6, towers = 2, name = null, color = PAL.indigo, top = 0x34506e } = {}) {
  place(root, islandS({ r, seed, top, deco: r > 3.5 }), x, y, z);
  const T = [];
  for (let i = 0; i < towers; i++) { const a = rnd(seed * 7 + i) * 6.28, dd = i ? r * 0.42 : 0; T.push(place(root, towerS({ w: 1.9, d: 1.9, h: 2.6 + rnd(seed + i) * 2.4, color: 0x3b3f82, seed: seed * 10 + i }), x + Math.cos(a) * dd, y + 1.2, z + Math.sin(a) * dd)); }
  const lb = name ? place(root, label(name, { size: 0.6, color: '#e6e4ff', border: color, font: MONO }), x, y + 1.6, z + r * 0.8) : null;
  return { T, lb, x, z, y, top: y + 1.2, r };
}
/** 传送带（队列），沿局部 x；顶面在 Y+0.42 */
function belt(root, x, z, len, { color = PAL.cyan, w = 2, rot = 0 } = {}) {
  const g = new THREE.Group(); place(root, g, x, Y, z); g.rotation.y = rot;
  const b = mesh(new RoundedBoxGeometry(len, 0.4, w, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); b.position.y = 0.2; g.add(b);
  const edgeM = glowMat(color, 1.4);
  for (const sd of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), edgeM); e.position.set(0, 0.42, sd * (w / 2 - 0.05)); g.add(e); }
  const n = Math.max(2, Math.round(len / 0.75)), st = [];
  const sm = glowMat(color, 0.6);
  for (let k = 0; k < n; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, w * 0.82), sm); m.position.y = 0.42; g.add(m); st.push(m); }
  return { g, len, run(t, sp = 0.9) { st.forEach((m, k) => { m.position.x = -len / 2 + 0.05 + ((k * 0.75 + t * sp) % (n * 0.75)) * (len - 0.1) / (n * 0.75); }); }, color(c, k = 1.4) { setGlow(edgeM, c, k); } };
}
/** 计时环（下载间隔） */
function timer(r = 1.5, n = 18, color = PAL.amber) {
  const g = new THREE.Group(), segs = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; const m = glowMat(color, 0.4); const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.16), m); s.position.set(Math.sin(a) * r, 0.06, Math.cos(a) * r); s.rotation.y = a; g.add(s); segs.push(m); }
  return { g, set(k, a = 1) { g.visible = a > 0.01; segs.forEach((m, i) => setGlow(m, color, i < Math.round(clamp(k) * n) ? 2.4 * a : 0.3 * a)); } };
}
/** 数据包 */
function packet(color) { const g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), glowMat(color, 2.4))); g.add(halo(color, 2, 0.8)); return { g, show(s) { g.visible = s > 0.01; } }; }
/** 带权转盘：parts=[[占比, 颜色]]；指针在 +z 方向 */
function wheel(r, parts) {
  const g = new THREE.Group(), disc = new THREE.Group(); g.add(disc);
  const ped = mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.65, 0.8, 32), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.y = 0.4; g.add(ped);
  disc.position.y = 0.92;
  const bs = mesh(new THREE.CylinderGeometry(r + 0.18, r + 0.18, 0.22, 64), mat(0x24264d, { rough: 0.4, clearcoat: 0.7 })); bs.position.y = -0.12; disc.add(bs);
  let a0 = 0; const cent = [], sm = [];
  for (const [f, c] of parts) {
    const L = f * 6.283; const m = glowMat(c, 0.9); const s = new THREE.Mesh(new THREE.CircleGeometry(r, 48, a0, L), m); s.rotation.x = -Math.PI / 2; s.position.y = 0.01; disc.add(s); sm.push([m, c]);
    const dv = new THREE.Mesh(new THREE.BoxGeometry(r, 0.06, 0.07), glowMat(0xffffff, 1.2)); dv.position.set(Math.cos(a0) * r / 2, 0.03, -Math.sin(a0) * r / 2); dv.rotation.y = a0; disc.add(dv);
    cent.push(a0 + L / 2); a0 += L;
  }
  const hub = mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 24), mat(0x403b80, { clearcoat: 1 })); hub.position.y = 0.1; disc.add(hub);
  const pm = glowMat(0xffffff, 2.2);
  const ptr = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 4), pm); ptr.rotation.x = -Math.PI / 2; ptr.position.set(0, 1.25, r + 0.35); g.add(ptr);
  const post = mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 8), mat(0x2b2846)); post.position.set(0, 0.6, r + 0.75); g.add(post);
  return { g, disc, cent, spin(th) { disc.rotation.y = th; }, hi(i, k) { sm.forEach(([m, c], j) => setGlow(m, c, j === i ? 0.9 + 1.4 * k : 0.9)); } };
}

// ───────── 共用：网络群岛（片头 / 通关） ─────────
function web(root) {
  place(root, islandS({ r: 9, seed: 2, tiles: true }), 0, 0, 0);
  const hq = place(root, towerS({ w: 3, d: 3, h: 6.5, color: 0x3b3f82, seed: 91 }), 0, Y, -1.5);
  const S = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.35, r = 26 + rnd(i * 3 + 1) * 6, y = -2.5 + rnd(i + 5) * 5; S.push(site(root, Math.sin(a) * r, Math.cos(a) * r, { r: 3.4 + rnd(i) * 1.8, seed: 20 + i, y, towers: 1 + (i % 3) })); }
  const top = (i) => (i < 0 ? [0, Y + 0.3, 0] : [S[i].x, S[i].top + 0.3, S[i].z]);
  // 三只蜘蛛各织一条链；另有几条交叉链接
  const chains = [[-1, 0, 1, 2], [-1, 3, 4], [-1, 5, 6, 7]];
  const E = [];
  chains.forEach((ch, ci) => { for (let k = 0; k < ch.length - 1; k++) E.push({ a: ch[k], b: ch[k + 1], chain: ci, step: k }); });
  for (const [a, b] of [[2, 3], [4, 5], [7, 0], [1, 6]]) E.push({ a, b, chain: -1, step: 0 });
  for (const e of E) { const A = top(e.a), B = top(e.b), M = [(A[0] + B[0]) / 2, Math.max(A[1], B[1]) + 4 + V(A[0] - B[0], 0, A[2] - B[2]).length() * 0.1, (A[2] + B[2]) / 2]; e.bm = beam([A, M, B], { color: PAL.cyan, r: 0.09, k: 1.8, dash: 10 }); root.add(e.bm.g); }
  const sp = chains.map(() => place(root, spider({ color: PAL.amber, scale: 1.3 })));
  return { hq, S, E, chains, sp, top };
}
/** 片头/通关的网：tEdge(e) 返回该边开始织的时刻 */
function webTick(W, lt, tEdge, dur = 1.3) {
  W.hq.blink(lt); for (const s of W.S) for (const t of s.T) t.blink(lt + s.x);
  for (const e of W.E) { const t0 = tEdge(e); e.bm.draw(eOut(P(lt, t0, t0 + dur))).flow(lt * 0.8); }
  W.sp.forEach((sp, ci) => {
    const es = W.E.filter((e) => e.chain === ci);
    let cur = null; for (const e of es) if (lt >= tEdge(e)) cur = e;
    if (!cur) { sp.at(0, Y, 0).face(ci * 2.1).walk(lt * 1.5, 0.5).show(1); return; }
    const u = eOut(P(lt, tEdge(cur), tEdge(cur) + dur)), p = cur.bm.at(u), q = cur.bm.at(Math.min(1, u + 0.02));
    sp.at(p.x, p.y - 0.25, p.z).look(q.x, q.z).walk(lt * 3, u < 1 ? 1 : 0.4).show(1);
  });
}

// ───────── 共用：抓取循环岛 ─────────
const R = 10;
const TH = { fr: -135, dl: -90, pa: -45, cs: 0, st: 45, ex: 90, uf: 135, us: 180 };
const rp = (deg, r = R) => [Math.sin(deg * D2R) * r, Math.cos(deg * D2R) * r];
const RP = (deg, y = Y + 0.08, r = R) => { const [x, z] = rp(deg, r); return [x, y, z]; };
const qAng = (k) => TH.fr + 9 - k * 6.5;
function base(root) {
  place(root, islandS({ r: 16, seed: 9, tiles: true }), 0, 0, 0);
  const track = mesh(new THREE.RingGeometry(R - 1.2, R + 1.2, 128), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 }), false); track.rotation.x = -Math.PI / 2; track.position.y = Y + 0.03; root.add(track);
  const loop = beam(Array.from({ length: 48 }, (_, i) => RP(i * 7.5, Y + 0.1)), { color: PAL.cyan, r: 0.07, k: 1.3, closed: true, dash: 60 }); root.add(loop.g);
  const lab = (t, x, y, z, col = PAL.indigo) => place(root, label(t, { size: 0.62, color: '#ecebff', border: col }), x, y, z);
  const mkGate = (deg, name, color) => { const [x, z] = rp(deg); const g = place(root, gate({ w: 3.6, h: 3.0, color, bars: 3 }), x, Y, z); g.g.rotation.y = deg * D2R - Math.PI / 2; return { g, l: lab(name, x, Y + 4.7, z, color), x, z }; };
  const B = { loop };
  const [fx, fz] = rp(TH.fr); B.fr = belt(root, fx, fz, 5.4, { color: PAL.cyan, w: 2.3, rot: TH.fr * D2R }); B.frL = lab('URL Frontier', fx - 1.5, Y + 2.2, fz - 1.5, PAL.cyan);
  // 下载器停机坪 + 两只蜘蛛
  B.pad = [-13.4, Y + 0.25, 0];
  const pad = mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.25, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); pad.position.set(-13.4, Y + 0.12, 0); root.add(pad);
  const pr = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.06, 8, 6), glowMat(PAL.amber, 2)); pr.rotation.x = Math.PI / 2; pr.rotation.z = Math.PI / 6; pr.position.set(-13.4, Y + 0.27, 0); root.add(pr);
  B.dlL = lab('Downloader', -13.4, Y + 3.4, 0, PAL.amber);
  B.sp = [0, 1].map(() => place(root, spider({ color: PAL.amber, scale: 1.15 })));
  B.home = [[-13.6, Y + 0.25, -1.3], [-13.6, Y + 0.25, 1.3]];
  // DNS 小岛 + 两个网站
  B.dns = site(root, -18, -18.5, { r: 3.2, seed: 41, towers: 0, top: 0x3b4f72 });
  B.dnsS = place(root, silo({ r: 1.0, h: 2.2, color: PAL.indigo }), -18, B.dns.top, -18.5);
  B.dnsL = lab('DNS Resolver', -18, B.dns.top + 3.6, -18.5);
  B.sites = [site(root, -29, -7.5, { r: 4.4, seed: 43, towers: 2, name: 'a.com' }), site(root, -29, 8, { r: 4.4, seed: 47, towers: 2, name: 'b.org' })];
  B.pa = mkGate(TH.pa, 'Parser', PAL.cyan);
  B.cs = mkGate(TH.cs, 'Content seen?', PAL.indigo);
  const [sx, sz] = rp(TH.st, 13.4); B.store = place(root, silo({ r: 1.6, h: 3.4, color: PAL.indigo }), sx, Y, sz); B.stP = [sx, Y + 3.8, sz]; B.stL = lab('Content Storage', sx, Y + 5.2, sz);
  const [ex, ez] = rp(TH.ex); B.ext = place(root, tank({ r: 1.35, h: 2.2, color: PAL.lime }), ex, Y, ez); B.exL = lab('Link Extractor', ex, Y + 3.6, ez, PAL.lime);
  B.uf = mkGate(TH.uf, 'URL Filter', PAL.amber);
  B.us = mkGate(TH.us, 'URL seen?', PAL.indigo);
  const [ux, uz] = rp(TH.us, 13.6); B.ustore = place(root, silo({ r: 1.1, h: 2.4, color: PAL.indigo }), ux, Y, uz);
  B.bin = place(root, ring(1.2, { color: PAL.red, w: 0.14, k: 2 }), ...(() => { const [x, z] = rp(TH.uf, 14); return [x, Y, z]; })());
  B.gates = [B.pa, B.cs, B.uf, B.us];
  return B;
}
function baseTick(B, lt, show) {
  B.loop.flow(lt * 1.2); B.fr.run(lt, 0.8);
  for (const k of ['frL', 'dlL', 'dnsL', 'stL', 'exL']) B[k].show(show[k] ?? 0);
  for (const n of ['pa', 'cs', 'uf', 'us']) B[n].l.show(show[n] ?? 0);
  for (const s of B.sites) for (const t of s.T) t.blink(lt + s.z);
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const W = web(K.root);
      const tS = K.say('a few seed URLs', -0.4), tW = K.say('weave a whole web', -1.0);
      const seedL = [0, 3, 5].map((i) => place(K.root, label('Seed', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), W.S[i].x, W.S[i].top + 3.4, W.S[i].z));
      return { W, tS, tW, seedL };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-52, -40, p), lerp(42, 32, p), lerp(54, 46, p)], [0, -1, 0], 34);
      K.fx.dof(0.5, 0.3, 2.0);
      webTick(s.W, lt, (e) => (e.chain < 0 ? s.tW + 1.2 + e.a * 0.15 : e.step === 0 ? s.tS + e.chain * 0.35 : s.tW + e.step * 0.9 + e.chain * 0.3), 1.2);
      s.seedL.forEach((l, i) => l.show(pulse(lt, s.tS + 0.9 + i * 0.35, d - 0.4, 0.3)));
    },
  },

  brief: {
    mood: 'calm', stage: 'Mission Briefing',
    build(K) {
      place(K.root, islandS({ r: 12, seed: 5, tiles: true }), 0, 0, 0);
      const st = place(K.root, silo({ r: 2.5, h: 5.6, color: PAL.indigo, layers: 4 }), 0, Y, -1);
      const stL = place(K.root, label('Content Storage', { size: 0.7, color: '#ecebff', border: PAL.indigo }), 0, Y + 6.9, 1.6);
      const fr = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.1, 10, 80), glowMat(PAL.lime, 1.6)); fr.rotation.x = Math.PI / 2; fr.position.set(0, Y + 8.2, -1); K.root.add(fr);
      const frL = place(K.root, label('HTML only', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 4.6, Y + 8.6, -1);
      const S = []; for (let i = 0; i < 5; i++) { const a = (-64 + i * 32) * D2R; S.push(site(K.root, Math.sin(a) * 22, -Math.cos(a) * 19 - 4, { r: 3.6, seed: 60 + i, y: -1.6 + rnd(i) * 2.4, towers: 2 })); }
      const tMonth = K.say('one billion pages a month'), tAvg = K.say('about four hundred pages per second'), tPeak = K.say('peaks of eight hundred', -0.2), tHtml = K.say('We collect HTML only'), t5 = K.say('keep pages for five years'), tPB = K.say('At about five hundred kilobytes');
      // 抓取流：峰值后发射间隔减半；“只采集 HTML”时混入图片 / 视频
      const L = []; let t = 0.4, i = 0;
      while (t < K.vEnd + 0.6) { const nonHtml = t > tHtml - 1.8 && t < tHtml + 4 && i % 3 === 1; L.push({ t, src: i % 5, kind: nonHtml ? (i % 2 ? 'img' : 'vid') : 'html' }); t += t < tPeak ? 0.5 : 0.25; i++; }
      const items = L.map((r) => (r.kind === 'html' ? page(PAL.cyan, 0.9) : media(r.kind, r.kind === 'img' ? PAL.amber : PAL.indigo)));
      items.forEach((o) => K.root.add(o.g));
      const fx = L.map((r) => (r.kind === 'html' ? null : place(K.root, burst({ color: PAL.red, n: 12, size: 0.12, spread: 1.4, up: 1.5 }))));
      const rays = S.map((sx) => { const b = beam([[sx.x, sx.top + 0.5, sx.z], [sx.x * 0.5, Y + 13, (sx.z - 1) * 0.5], [0, Y + 8.4, -1]], { color: PAL.cyan, r: 0.05, k: 0.9, dash: 8 }); K.root.add(b.g); return b; });
      return { st, stL, fr, frL, S, L, items, fx, rays, tMonth, tAvg, tPeak, tHtml, t5, tPB };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), cp = [lerp(-4, 4, p), lerp(17, 15, p), lerp(30, 27, p)];
      K.cam.set(cp, [lerp(2.5, 3.5, p), 4, -4], 42);
      K.fx.dof(0.5, 0.28, 2.0);
      s.rays.forEach((b) => b.draw(eOut(P(lt, 0.2, 1.4))).flow(lt * (lt > s.tPeak ? 2.4 : 1.2)));
      for (const sx of s.S) for (const t of sx.T) t.blink(lt + sx.x);
      const top = [0, Y + 8.4, -1];
      let stored = 0, bounce = 0;
      s.L.forEach((r, i) => {
        const o = s.items[i], f = s.fx[i], sx = s.S[r.src], k = P(lt, r.t, r.t + 1.7);
        if (f) f.play(0);
        if (lt < r.t) { o.show(0); return; }
        const src = [sx.x, sx.top + 0.6, sx.z], mid = [sx.x * 0.5, Y + 13, (sx.z - 1) * 0.5];
        if (k < 1) { // 沿抛物线飞向储罐
          const u = k, a = [lerp(lerp(src[0], mid[0], u), lerp(mid[0], top[0], u), u), lerp(lerp(src[1], mid[1], u), lerp(mid[1], top[1], u), u), lerp(lerp(src[2], mid[2], u), lerp(mid[2], top[2], u), u)];
          o.g.position.set(...a); o.g.rotation.set(0, lt * 2 + i, 0); o.show(eBack(P(k, 0, 0.15))); if (o.tint && r.kind !== 'html') o.tint(r.kind === 'img' ? PAL.amber : PAL.indigo);
          return;
        }
        const k2 = lt - r.t - 1.7;
        if (r.kind === 'html') { stored++; o.g.position.set(0, top[1] - eIn(P(k2, 0, 0.5)) * 3.5, -1); o.g.rotation.set(0, lt * 2, 0); o.show(1 - P(k2, 0.3, 0.5)); return; }
        bounce = Math.max(bounce, pulse(k2, 0, 0.8, 0.15));
        const dir = r.src < 2 ? -1 : 1;
        o.tint(PAL.red); o.g.position.set(dir * eOut(P(k2, 0, 1)) * 4.5, top[1] + hop(P(k2, 0, 0.6)) * 1.6 - Math.max(0, k2 - 0.6) ** 2 * 7, -1 + eOut(P(k2, 0, 1)) * 2); o.g.rotation.set(k2 * 6, 0, k2 * 4); o.show(1 - P(k2, 0.9, 1.3));
        f.at(dir * 1.5, top[1], 0).play(P(k2, 0, 0.8));
      });
      s.st.fill(0.12 + 0.8 * eIO(P(lt, 0.8, d - 0.5)));
      setGlow(s.fr.material, bounce > 0.3 ? PAL.red : PAL.lime, 1.6 + bounce * 1.2);
      s.stL.show(eOut(P(lt, 0.6, 1.2))); s.frL.show(eOut(P(lt, s.tHtml - 0.3, s.tHtml + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2)), A = (t) => eOut(P(lt, t - 0.2, t + 0.4)) * out;
      H.card(1360, 236, 500, { tag: 'SCALE', title: '1 billion pages / month', lines: [['For a search engine index', H.COL.mute]], color: H.COL.cyan, a: A(s.tMonth), size: 23 });
      H.card(1360, 380, 500, { tag: 'QPS', title: 'Avg ≈ 400 pages / s', lines: [['Peak 800', H.COL.amber]], color: H.COL.amber, a: A(s.tAvg), size: 23 });
      H.card(1360, 524, 500, { tag: 'CONTENT', title: 'HTML only', lines: [['No images, no video', H.COL.mute]], color: H.COL.lime, a: A(s.tHtml), size: 23 });
      H.card(1360, 668, 500, { tag: 'STORAGE', title: '5 years ≈ 30 PB', lines: [['At about 500 KB per page', H.COL.mute]], color: H.COL.indigo, a: A(s.tPB), size: 23 });
    },
  },

  // ───────── 任务一：抓取循环（前半圈） ─────────
  pipe: {
    mood: 'action', stage: 'Mission 1 · The Crawl Loop',
    build(K) {
      const B = base(K.root);
      const tSeed = K.say('Seed URLs go into', -0.2), tTake = K.say('The downloader takes one out'), tDns = K.say('asks the DNS resolver', -0.2), tGet = K.say('and fetches the page', -0.4);
      const tParse = K.say('The parser checks the format'), tBad = K.say('Malformed pages'), tOk = K.say('Good ones move on', -0.2);
      const bits = [0, 1, 2].map(() => place(K.root, bit({ color: PAL.cyan, scale: 1.2 })));
      const pages = [page(PAL.red, 1.5), page(PAL.cyan, 1.5)]; pages.forEach((pg) => K.root.add(pg.g));
      const pk = place(K.root, packet(PAL.indigo));
      const ipL = place(K.root, label('IP address ✓', { size: 0.6, color: '#e0e1ff', border: PAL.indigo, font: SANS }), -18, B.dns.top + 2.4, -16.2);
      const seedL = place(K.root, label('Seed URL', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, 0, 0);
      const badL = place(K.root, label('Malformed ✕ dropped', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const boom = place(K.root, burst({ color: PAL.red, n: 26, size: 0.14, spread: 2, up: 2.5 }));
      const tGo = [tGet, tGet + 0.3];
      // 页面沿环走：spider0 带回畸形页（先到解析器），spider1 带回正常页
      const dep = tGo.map((t) => t + 2.35);
      const arrBad = Math.max(dep[0] + 0.9, tBad - 0.5), arrOk = dep[1] + 1.0;
      return { B, tSeed, tTake, tDns, tGet, tParse, tBad, tOk, bits, pages, pk, ipL, seedL, badL, boom, tGo, dep, arrBad, arrOk };
    },
    update(s, lt, d, K) {
      const B = s.B;
      const cv = keys(lt, [[0, [3, 14, 5, -11, 0, -5]], [s.tTake + 1.5, [2, 15, 6, -13, 0, -4]], [s.tGet - 0.2, [0, 18, 9, -20, 0, -2]], [s.tGet + 2.4, [0, 18, 9, -20, 0, -2]], [s.tParse - 0.2, [5, 16, 21, -7, 0.5, 2.5]], [d, [6, 17, 25, -5, 0.5, 6]]]);
      const cp = cv.slice(0, 3); K.cam.set(cp, cv.slice(3), 40);
      K.fx.dof(0.5, 0.3, 2.0);
      baseTick(B, lt, { frL: 1, dlL: eOut(P(lt, s.tTake - 0.4, s.tTake + 0.2)), dnsL: eOut(P(lt, s.tDns - 0.4, s.tDns + 0.2)), pa: eOut(P(lt, s.tParse - 0.6, s.tParse)), cs: eOut(P(lt, s.tOk, s.tOk + 0.5)) });
      // 种子：从天上落进队列
      const ride = [null, null];
      s.bits.forEach((b, i) => {
        const tD = s.tSeed + i * 0.35; if (lt < tD) { b.show(0); return; }
        const fall = P(lt, tD, tD + 0.6);
        let slot = i; if (i === 2) slot = lerp(2, 0, eIO(P(lt, s.tTake + 0.3, s.tTake + 1.1)));
        const qa = qAng(slot), [qx, , qz] = RP(qa);
        if (i < 2) {
          const tL = s.tTake + i * 0.6;
          if (lt >= tL) {
            const k = P(lt, tL, tL + 1.0), a = lerp(qa, TH.dl, eIO(k)), [x, , z] = RP(a);
            if (k < 1) { b.at(x, lerp(Y + 0.42, Y + 0.08, k) + hop((lt * 2.6) % 1) * 0.25, z).face(a * D2R + Math.PI / 2).tint(PAL.cyan).show(1); return; }
            const k2 = P(lt, tL + 1.0, tL + 1.45), h = s.B.home[i];
            if (k2 < 1) { b.at(...arcP([x, Y + 0.08, z], [h[0], h[1] + 1.2, h[2]], k2, 1.4)).face(-Math.PI / 2).show(1); return; }
            ride[i] = b; return;
          }
        }
        b.at(qx, Y + 0.42 + (1 - eIn(fall)) * 8, qz).face(qa * D2R + Math.PI / 2).tint(PAL.cyan).squash(fall >= 1 && lt - tD - 0.6 < 0.12 ? 0.75 : 1).show(1);
      });
      const sp = s.seedL; sp.g.position.set(...RP(qAng(1), Y + 2.4)); sp.show(pulse(lt, s.tSeed + 0.4, s.tTake + 0.4, 0.3));
      // 蜘蛛：下载往返
      B.sp.forEach((spd, i) => {
        const h = B.home[i], st = B.sites[i], tg = [st.x + 1.8, st.top, st.z + (i ? -0.6 : 0.6)], t0 = s.tGo[i];
        const out = P(lt, t0, t0 + 0.8), stay = lt >= t0 + 0.8 && lt < t0 + 1.15, back = P(lt, t0 + 1.15, t0 + 1.95);
        let pos = h, ph = lt * 0.6, amt = 0.2, look = [h[0] + 3, h[2]];
        if (lt >= t0 && lt < t0 + 0.8) { pos = arcP(h, tg, eIO(out), 5); look = [tg[0], tg[2]]; amt = 0.3; }
        else if (stay) { pos = tg; ph = lt * 4; amt = 1; look = [tg[0] - 2, tg[2]]; }
        else if (lt >= t0 + 1.15 && back < 1) { pos = arcP(tg, h, eIO(back), 5); look = [h[0], h[2]]; amt = 0.3; }
        spd.at(...pos).look(...look).walk(ph, amt).show(1);
        const rb = ride[i]; if (rb) { rb.at(pos[0], pos[1] + 1.25, pos[2]).face(0).show(lt < t0 + 0.8 ? 0.8 : 0); }
        // 页面
        const pg = s.pages[i];
        if (lt < t0 + 1.0) { pg.show(0); return; }
        if (lt < t0 + 1.95) { pg.at(pos[0], pos[1] + 1.35, pos[2]).face(faceTo(pos[0], pos[2], cp)).show(eBack(P(lt, t0 + 0.95, t0 + 1.25)) * 0.75); return; }
        const dp = s.dep[i];
        if (lt < dp) { pg.at(...arcP([h[0], h[1] + 1.35, h[2]], RP(TH.dl, Y + 0.1), P(lt, t0 + 1.95, dp), 1)).face(faceTo(h[0], h[2], cp)).show(0.75); return; }
        if (i === 0) { // 畸形页
          const a = lerp(TH.dl, TH.pa - 0.5, eIO(P(lt, dp, s.arrBad))), [x, , z] = RP(a);
          const shake = lt > s.tBad - 0.2 ? Math.sin(lt * 50) * 0.08 : 0;
          pg.at(x + shake, Y + 0.1, z).face(faceTo(x, z, cp), 0.18).tint(PAL.red).show(0.9 * (1 - P(lt, s.tBad + 0.25, s.tBad + 0.45)));
          return;
        }
        let a = lerp(TH.dl, TH.pa - 8, eIO(P(lt, dp, s.arrOk)));
        if (lt > s.tOk) a = lerp(TH.pa - 8, TH.cs - 7, eIO(P(lt, s.tOk, s.tOk + 1.6)));
        const [x, , z] = RP(a); pg.at(x, Y + 0.1 + hop((lt * 2) % 1) * 0.15, z).face(faceTo(x, z, cp)).tint(PAL.cyan).show(0.9);
      });
      const [gx, , gz] = RP(TH.pa);
      s.boom.at(gx, Y + 1, gz).play(P(lt, s.tBad + 0.25, s.tBad + 1.2));
      s.badL.g.position.set(gx, Y + 3.0, gz + 1.0); s.badL.show(pulse(lt, s.tBad, s.tBad + 2.0, 0.25));
      const okPass = pulse(lt, s.tOk + 0.2, s.tOk + 1.2, 0.15), badHit = pulse(lt, s.tBad - 0.3, s.tBad + 0.8, 0.15);
      B.pa.g.open(okPass * 0.9).lamp(badHit > 0.3 ? PAL.red : okPass > 0.3 ? PAL.lime : PAL.cyan).color(badHit > 0.3 ? PAL.red : PAL.cyan);
      B.cs.g.open(0).lamp(PAL.indigo); B.uf.g.open(0).lamp(PAL.amber); B.us.g.open(0).lamp(PAL.indigo);
      // DNS 问路
      const q1 = P(lt, s.tDns, s.tDns + 0.7), q2 = P(lt, s.tDns + 0.9, s.tDns + 1.6), pd = [B.pad[0], Y + 1.6, B.pad[2]], dn = [-18, B.dns.top + 2.6, -18.5];
      s.pk.g.visible = lt > s.tDns && q2 < 1; s.pk.g.position.set(...(q1 < 1 ? arcP(pd, dn, eIO(q1), 3) : arcP(dn, pd, eIO(q2), 3)));
      s.ipL.show(pulse(lt, s.tDns + 0.7, s.tGet + 1.2, 0.25));
      B.dnsS.color(pulse(lt, s.tDns + 0.6, s.tDns + 1.1, 0.1) > 0.3 ? PAL.lime : PAL.indigo);
    },
  },

  // ───────── 任务一：链接回流（后半圈） ─────────
  extract: {
    mood: 'action', stage: 'Mission 1 · Links Flow Back',
    build(K) {
      const B = base(K.root);
      const tPass = K.say('If the content is new', -0.5), tStore = K.say('it goes into content storage', -0.2), tExt = K.say('the link extractor', -0.8), tPick = K.say('picks out the new links', 0.2);
      const tFilt = K.say('The URL filter drops', -0.4), tSeen = K.say('then we check again', 0.2), tNew = K.say('Unseen ones go back', -0.3), tLoop = K.say('Round and round', -0.4), tNet = K.say('roll out into a whole web', -0.4);
      const pg = page(PAL.cyan, 1.5), cpy = page(PAL.cyan, 1.2); K.root.add(pg.g, cpy.g);
      const q0 = place(K.root, bit({ color: PAL.cyan, scale: 1.2 }));
      const L = [0, 1, 2, 3].map(() => place(K.root, bit({ color: PAL.cyan, scale: 1.2 })));
      const blkL = place(K.root, label('Blacklisted ✕', { size: 0.6, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const seenL = place(K.root, label('Already seen ✕', { size: 0.6, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const newL = place(K.root, label('New links ×4', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), ...RP(TH.ex, Y + 4.8));
      const fall = place(K.root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.2, up: 1.5 }));
      // 一圈又一圈：循环里的流量（bit 在 提取器→下载器 段，页面在 下载器→提取器 段）
      const M = 14, cb = Array.from({ length: M }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.85 }))), cpg = Array.from({ length: M }, () => { const p = page(PAL.cyan, 0.75); K.root.add(p.g); return p; });
      // 外围更多网站：一张网
      const N = 9, web = [];
      for (let i = 0; i < N; i++) { const a = (i / N) * 6.283 + 0.5, r = 27 + rnd(i * 5) * 5, st = site(K.root, Math.sin(a) * r, Math.cos(a) * r, { r: 3.2 + rnd(i + 2) * 1.4, seed: 70 + i, y: -3 + rnd(i + 9) * 3, towers: 1 + (i % 2) }); const b = beam([[B.pad[0], Y + 0.5, 0], [(B.pad[0] + st.x) / 2, 10, st.z / 2], [st.x, st.top + 0.4, st.z]], { color: PAL.cyan, r: 0.07, k: 1.4, dash: 10 }); K.root.add(b.g); web.push({ st, b }); }
      const netL = place(K.root, label('A few seeds → a whole web', { size: 0.75, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, Y + 2.2, 0);
      return { B, tPass, tStore, tExt, tPick, tFilt, tSeen, tNew, tLoop, tNet, pg, cpy, q0, L, blkL, seenL, newL, fall, M, cb, cpg, web, netL };
    },
    update(s, lt, d, K) {
      const B = s.B;
      s.blkL.show(0); s.seenL.show(0);
      const cv = keys(lt, [[0, [21, 17, 24, 5, 0, 3]], [s.tExt, [24, 17, 16, 6, 0, 0]], [s.tFilt + 0.5, [22, 18, 6, 3, 0, -5]], [s.tNew + 1.6, [12, 20, 6, -3, 0, -7]], [s.tLoop + 2.5, [0, 58, 40, 0, 0, -3]], [d, [-4, 60, 42, 0, 0, -3]]]);
      const cp = cv.slice(0, 3); K.cam.set(cp, cv.slice(3), lt > s.tLoop ? lerp(40, 46, eIO(P(lt, s.tLoop, s.tLoop + 2.5))) : 40);
      K.fx.dof(0.5, lt > s.tLoop ? 0.45 : 0.3, 2.0);
      const fin = eIO(P(lt, s.tLoop, s.tLoop + 1.0)), lf = 1 - fin;
      baseTick(B, lt, { frL: eOut(P(lt, s.tNew, s.tNew + 0.5)) * lf, stL: eOut(P(lt, s.tStore - 0.6, s.tStore)) * lf, exL: eOut(P(lt, s.tExt - 0.4, s.tExt + 0.2)) * lf, cs: eOut(P(lt, 0, 0.6)) * (1 - P(lt, s.tStore + 1, s.tStore + 1.5)), uf: eOut(P(lt, s.tFilt - 0.6, s.tFilt)) * lf, us: eOut(P(lt, s.tSeen - 0.8, s.tSeen - 0.2)) * lf });
      // 页面：过「内容见过？」→ 存储 → 提取器
      let a = TH.cs - 7;
      a = lerp(a, TH.st, eIO(P(lt, s.tPass, s.tPass + 1.6)));
      a = lerp(a, TH.ex, eIO(P(lt, s.tExt, s.tExt + 0.9)));
      const [px, , pz] = RP(a), inTank = P(lt, s.tPick - 0.4, s.tPick);
      s.pg.at(px, Y + 0.1 + (lt > s.tExt + 0.9 ? 0.4 : 0), pz).face(faceTo(px, pz, cp)).show((1 - inTank) * 0.95 * lf);
      const ck = P(lt, s.tStore, s.tStore + 0.8);
      s.cpy.at(...arcP(RP(TH.st, Y + 0.6), s.B.stP, eIO(ck), 2.5)).face(faceTo(px, pz, cp)).show(ck > 0 && ck < 1 ? 0.8 * (1 - P(ck, 0.8, 1)) : 0);
      B.store.fill(0.35 + 0.2 * eOut(P(lt, s.tStore + 0.7, s.tStore + 1.2)) + 0.3 * fin);
      const csPass = pulse(lt, s.tPass + 0.1, s.tPass + 1.0, 0.15);
      B.cs.g.open(csPass * 0.9).lamp(csPass > 0.3 ? PAL.lime : PAL.indigo);
      B.ext.color(pulse(lt, s.tPick - 0.4, s.tPick + 0.6, 0.15) > 0.3 ? PAL.cyan : PAL.lime);
      s.newL.show(pulse(lt, s.tPick + 0.2, s.tFilt + 0.4, 0.25) * lf);
      // 新链接：4 个 bit
      let ufOpen = 0, ufRed = 0, usOpen = 0, usRed = 0;
      const BL = 1, SN = 2; // 第 1 个上黑名单，第 2 个见过
      s.L.forEach((b, j) => {
        const t0 = s.tPick + j * 0.08; if (lt < t0) { b.show(0); return; }
        let ang = lerp(TH.ex + 3, TH.ex + 22 - j * 5, eOut(P(lt, t0, t0 + 0.6)));
        let y = Y + 0.08;
        const tf = s.tFilt + 0.5 + j * 0.35; // 过滤器
        ang = lerp(ang, TH.uf - 4, eIO(P(lt, s.tFilt - 0.4 + (3 - j) * 0.05, tf)));
        if (j === BL && lt > tf) {
          ufRed = Math.max(ufRed, pulse(lt, tf - 0.1, tf + 0.9, 0.12));
          const k = lt - tf, r = lerp(R, 14, eOut(P(k, 0.2, 0.9))), [x, z] = rp(TH.uf - 4, r);
          b.at(x, Y + 0.08 + hop(P(k, 0.2, 0.9)) * 1.6 - P(k, 0.9, 1.5) * 2.5, z).face(0).tint(PAL.red, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.0, 1.5));
          s.blkL.g.position.set(x, Y + 2.4, z); s.blkL.show(pulse(k, 0, 2.2, 0.2));
          s.fall.at(...rp(TH.uf - 4, 14).flatMap((v, ii) => (ii === 0 ? [v, Y] : [v]))).play(P(k, 0.9, 1.7));
          return;
        }
        if (lt > tf) { ufOpen = Math.max(ufOpen, pulse(lt, tf - 0.15, tf + 0.6, 0.12)); ang = lerp(TH.uf - 4, TH.us - 5 - (j === 0 ? 0 : j === 2 ? 4 : 8), eIO(P(lt, tf, Math.max(tf + 1.0, s.tSeen - 0.6)))); }
        const ts = s.tSeen + (j === SN ? 0 : 99);
        if (j === SN && lt > ts) {
          usRed = Math.max(usRed, pulse(lt, ts - 0.1, ts + 0.9, 0.12));
          const k = lt - ts; ang = TH.us - 9 - eOut(P(k, 0, 0.8)) * 8;
          const [x, , z] = RP(ang); B.ustore.color(PAL.red);
          b.at(x, Y + 0.08 + hop(P(k, 0, 0.6)) * 1.2, z).face(0).tint(PAL.red, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.3, 1.8));
          s.seenL.g.position.set(x, Y + 2.4, z); s.seenL.show(pulse(k, 0, 2.2, 0.2));
          return;
        }
        if (j !== SN && lt > s.tNew) { // 回到待抓队列
          const tq = s.tNew + (j === 0 ? 0 : 0.35);
          if (lt > tq) { usOpen = Math.max(usOpen, pulse(lt, tq, tq + 0.8, 0.12)); ang = lerp(ang, 360 + qAng(j === 0 ? 1 : 2), eIO(P(lt, tq, tq + 1.6))); y = lerp(Y + 0.08, Y + 0.42, P(lt, tq + 1.2, tq + 1.6)); }
        }
        const [x, , z] = RP(ang);
        b.at(x, y + hop((lt * 2.4 + j * 0.3) % 1) * 0.2, z).face(ang * D2R + Math.PI / 2).tint(PAL.cyan).squash(1).show(eBack(P(lt, t0, t0 + 0.4)) * lf);
      });
      if (usRed <= 0) B.ustore.color(PAL.indigo);
      B.uf.g.open(ufOpen * 0.9).lamp(ufRed > 0.3 ? PAL.red : ufOpen > 0.3 ? PAL.lime : PAL.amber).color(ufRed > 0.3 ? PAL.red : PAL.amber);
      B.us.g.open(usOpen * 0.9).lamp(usRed > 0.3 ? PAL.red : usOpen > 0.3 ? PAL.lime : PAL.indigo).color(usRed > 0.3 ? PAL.red : PAL.indigo);
      B.pa.g.open(0).lamp(PAL.cyan);
      { const [x, , z] = RP(qAng(0), Y + 0.42); s.q0.at(x, Y + 0.42, z).face(qAng(0) * D2R + Math.PI / 2).tint(PAL.cyan).show(lf); }
      B.sp.forEach((sp, i) => sp.at(...B.home[i]).face(Math.PI / 2).walk(lt * 0.6, 0.2).show(1));
      // 一圈又一圈
      s.cb.forEach((b, m) => {
        const ang = (((m / s.M) * 360 + (lt - s.tLoop) * 36) % 360 + 360) % 360, isPg = ang > 270 || ang < 90;
        const [x, , z] = RP(ang), vis = fin;
        b.at(x, Y + 0.08 + hop((lt * 2.4 + m * 0.3) % 1) * 0.2, z).face(ang * D2R + Math.PI / 2).tint(PAL.cyan).show(isPg ? 0 : vis);
        s.cpg[m].at(x, Y + 0.1, z).face(ang * D2R + Math.PI / 2).show(isPg ? vis * 0.9 : 0);
      });
      for (const g of B.gates) if (fin > 0) g.g.lamp(PAL.lime);
      s.web.forEach((w, i) => { const t0 = s.tLoop + 0.6 + i * 0.3; w.b.draw(eOut(P(lt, t0, t0 + 1.0))).flow(lt); for (const t of w.st.T) t.load(0.25 + 1.0 * P(lt, t0 + 0.8, t0 + 1.2)).blink(lt + i); });
      s.netL.show(eOut(P(lt, s.tNet, s.tNet + 0.5)));
    },
  },

  // ───────── 路线：广度优先 ─────────
  bfs: {
    portrait: { view: { w: 1200, cx: 560, cy: 740 } },
    mood: 'calm', stage: 'Route · Breadth First',
    build(K) {
      place(K.root, islandS({ r: 15, seed: 14, deco: true }), 0, 0, 0);
      const mk = (x, y, z, big = false) => {
        const g = new THREE.Group(); place(K.root, g, x, y, z);
        const r = big ? 0.95 : 0.72;
        g.add(mesh(new THREE.CylinderGeometry(r, r * 1.1, 0.35, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 }))).position.y = 0.18;
        const tm = glowMat(PAL.indigo, 0.8); const tp = new THREE.Mesh(new THREE.CircleGeometry(r * 0.85, 6), tm); tp.rotation.x = -Math.PI / 2; tp.position.y = 0.37; g.add(tp);
        return { g, tm, x, y, z };
      };
      const N = [[mk(0, Y, 0)]];
      const L1 = [45, 135, 225, 315], L2 = Array.from({ length: 8 }, (_, k) => 22.5 + k * 45), L3 = Array.from({ length: 12 }, (_, k) => 15 + k * 30);
      const lay = [[4.6, L1], [8.8, L2], [12.6, L3]];
      const par = [];
      lay.forEach(([r, As], li) => { N.push(As.map((a) => mk(Math.sin(a * D2R) * r, Y, Math.cos(a * D2R) * r))); });
      const E = [];
      const near = (prev, a) => { let best = 0, bd = 1e9; prev.forEach((pa, i) => { const dd = Math.abs(((a - pa + 540) % 360) - 180); if (dd < bd) { bd = dd; best = i; } }); return best; };
      const As = [[0], L1, L2, L3];
      for (let li = 1; li < 4; li++) As[li].forEach((a, i) => { const pi = li === 1 ? 0 : near(As[li - 1], a); const A = N[li - 1][pi], Bn = N[li][i]; const b = beam([[A.x, Y + 0.4, A.z], [(A.x + Bn.x) / 2, Y + 0.9, (A.z + Bn.z) / 2], [Bn.x, Y + 0.4, Bn.z]], { color: PAL.indigo, r: 0.05, k: 1.0, dash: 6 }); K.root.add(b.g); E.push({ b, li, A, Bn }); });
      // 深分支：从第一圈的一个节点一路往外、往下钻
      const D = [N[1][0]]; const dA = 50;
      [[8.4, 0], [11.2, -0.4], [14.0, -1.6], [16.6, -4.2], [18.8, -7.4], [20.6, -10.8], [22.0, -14.5]].forEach(([r, dy], j) => D.push(mk(Math.sin((dA + j * 3) * D2R) * r, Y + dy, Math.cos((dA + j * 3) * D2R) * r)));
      const dPts = D.map((n) => [n.x, n.y + 0.45, n.z]);
      const dfs = beam(dPts, { color: PAL.red, r: 0.09, k: 2.2, dash: 10 }); K.root.add(dfs.g);
      const dEdge = beam(dPts, { color: PAL.indigo, r: 0.045, k: 0.9, dash: 6 }); K.root.add(dEdge.g);
      const waves = [0, 1, 2].map(() => place(K.root, ring(1, { color: PAL.cyan, w: 0.18, k: 2.2 })));
      const tL0 = K.say('We usually go breadth first', -0.3), tL1 = K.say('crawl this nearby ring', -0.2), tL2 = K.say('then expand outward', -0.2), tL3 = tL2 + 1.1;
      const tGraph = K.say('Pages are nodes', -0.3), tEdgeS = K.say('links are edges', -0.3), tD = K.say('Depth first', -0.2), tImp = K.say('ignores which pages matter', -0.3);
      const nodeL = place(K.root, label('Page = node', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), N[2][1].x, Y + 2.0, N[2][1].z);
      const edgeL = place(K.root, label('Link = edge', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), (N[1][3].x + N[2][6].x) / 2 - 1, Y + 1.8, (N[1][3].z + N[2][6].z) / 2);
      const dL = place(K.root, label('Depth first: dives to the bottom', { size: 0.65, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const imp = [N[3][2], N[3][7], N[2][5]].map((n) => { const c = place(K.root, coin()); return { c, n }; });
      const impL = place(K.root, label('Important or not? All the same', { size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), N[3][2].x, Y + 3.4, N[3][2].z);
      const bfsL = place(K.root, label('Breadth first: ring by ring', { size: 0.65, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, Y + 2.6, 0);
      return { N, E, D, dfs, dEdge, waves, tL0, tL1, tL2, tL3, tGraph, tEdgeS, tD, tImp, nodeL, edgeL, dL, imp, impL, bfsL, lay };
    },
    update(s, lt, d, K) {
      const dive = pulse(lt, s.tD - 0.2, s.tImp - 0.3, 0.9);
      const p = eIO(P(lt, 0, d));
      const base = [lerp(-8, -4, p), 25, lerp(24, 22, p)], dv = [0, 18, 31];
      K.cam.set(base.map((v, i) => lerp(v, dv[i], dive)), [lerp(0, 9, dive), lerp(0, -4, dive), lerp(0.5, 9, dive)], lerp(40, 46, dive));
      K.fx.dof(0.5, 0.35, 1.8);
      const tl = [s.tL0, s.tL1, s.tL2, s.tL3];
      const vis = (li, i) => tl[li] + i * 0.05;
      s.N.forEach((row, li) => row.forEach((n, i) => { const t0 = vis(li, i), k = P(lt, t0, t0 + 0.5); setGlow(n.tm, k <= 0 ? PAL.indigo : k < 1 ? PAL.cyan : PAL.lime, k <= 0 ? 0.8 : k < 1 ? 2.4 : 1.5); n.g.position.y = n.y + hop(k) * 0.5; }));
      s.E.forEach((e) => { const t0 = tl[e.li] - 0.3; e.b.flow(lt * 0.8).draw(1).color(lt > t0 ? PAL.lime : PAL.indigo, lt > t0 ? 1.4 : 1.0); });
      s.waves.forEach((w, i) => { const t0 = tl[i + 1] - 0.4, k = P(lt, t0, t0 + 0.9), r0 = i ? s.lay[i - 1][0] : 0.5, r1 = s.lay[i][0]; w.show(k > 0 && k < 1 ? 1 : 0); w.g.scale.setScalar(Math.max(0.01, lerp(r0, r1, eOut(k)))); w.g.position.y = Y + 0.05; w.color(PAL.cyan, 2.2 * (1 - k)); });
      // 深分支
      const dk = P(lt, s.tD, s.tD + 3.2);
      s.dfs.draw(eOut(dk)).flow(lt * 2).alpha(1 - P(lt, s.tImp - 0.6, s.tImp + 0.2));
      s.dEdge.draw(1).flow(lt * 0.8);
      s.D.forEach((n, j) => { if (j === 0) return; const t0 = s.tD + (j / (s.D.length - 1)) * 3.2, on = lt > t0 && lt < s.tImp + 0.2; setGlow(n.tm, on ? PAL.red : PAL.indigo, on ? 2.2 : 0.8); });
      const last = s.D[s.D.length - 1]; s.dL.g.position.set(last.x - 1, last.y + 2.4, last.z); s.dL.show(pulse(lt, s.tD + 2.2, s.tImp, 0.3));
      s.nodeL.show(pulse(lt, s.tGraph, s.tL0 + 0.6, 0.3)); s.edgeL.show(pulse(lt, s.tEdgeS, s.tL0 + 0.8, 0.3));
      s.bfsL.show(pulse(lt, s.tL1 + 0.2, s.tD - 0.2, 0.3));
      s.imp.forEach(({ c, n }, i) => { c.g.position.set(n.x, Y + 1.6 + Math.sin(lt * 2 + i) * 0.15, n.z); c.g.rotation.set(0, lt * 2 + i, 0); c.show(eBack(P(lt, s.tImp + i * 0.15, s.tImp + 0.5 + i * 0.15))); });
      s.impL.show(eOut(P(lt, s.tImp + 0.5, s.tImp + 1.0)) * (1 - eIn(P(lt, d - 0.6, d - 0.2))));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, K.say('fix that gap', -0.2), K.say('fix that gap', 0.4))) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1340, 236, 520, { tag: 'TODO', title: 'BFS ignores importance', lines: [['Priority fixes this later', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 任务二：两道去重 ─────────
  dedup: {
    portrait: { view: { w: 1350, cx: 424, cy: 760 } },
    mood: 'calm', stage: 'Mission 2 · Two Dedup Checks',
    build(K) {
      place(K.root, islandS({ r: 16, seed: 22, tiles: true }), 0, 0, 0);
      const road = mesh(new RoundedBoxGeometry(28, 0.3, 8.6, 3, 0.12), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 }), false); road.position.set(0, Y + 0.12, 0); K.root.add(road);
      const lab = (t, x, y, z, c) => place(K.root, label(t, { size: 0.62, color: '#ecebff', border: c }), x, y, z);
      const us = place(K.root, gate({ w: 7.6, h: 3.4, color: PAL.indigo, bars: 3 }), -7, Y, 0); us.g.rotation.y = Math.PI / 2;
      const cs = place(K.root, gate({ w: 7.6, h: 3.4, color: PAL.indigo, bars: 3 }), 5, Y, 0); cs.g.rotation.y = Math.PI / 2;
      const usL = lab('① URL seen?', -7, Y + 5.1, 0, PAL.indigo), csL = lab('② Content seen?', 5, Y + 5.1, 0, PAL.indigo);
      const pad = mesh(new THREE.CylinderGeometry(2.0, 2.2, 0.22, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); pad.position.set(-1, Y + 0.3, 0); K.root.add(pad);
      const sp = place(K.root, spider({ color: PAL.amber, scale: 0.85 }), -1, Y + 0.4, -3.2);
      const padL = lab('Download', -1, Y + 2.0, -4.6, PAL.amber);
      const st = place(K.root, silo({ r: 1.7, h: 3.6, color: PAL.indigo }), 11.2, Y, -1.2); const stL = lab('Content Storage', 11.2, Y + 5.3, -1.2, PAL.indigo);
      const lanes = [-2.3, 2.3];
      const bA = place(K.root, bit({ color: PAL.cyan, scale: 1.05 })), bB = place(K.root, bit({ color: PAL.cyan, scale: 1.05 })), bC = place(K.root, bit({ color: PAL.cyan, scale: 1.05 }));
      const uA = place(K.root, label('a.com/news?utm=x', { size: 0.58, color: '#cff6ff', font: MONO })), uB = place(K.root, label('mirror.cn/news', { size: 0.58, color: '#cff6ff', font: MONO })), uC = place(K.root, label('a.com/news?utm=x', { size: 0.58, color: '#cff6ff', font: MONO }));
      const pA = page(PAL.cyan, 1.3), pB = page(PAL.cyan, 1.3), pC = page(PAL.lime, 1.3); K.root.add(pA.g, pB.g, pC.g);
      const hA = place(K.root, label('hash #7f3a', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber, font: MONO })), hB = place(K.root, label('hash #7f3a', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber, font: MONO })), hC = place(K.root, label('hash #c21e · new content', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime, font: MONO }));
      const newL = place(K.root, label('Both URLs are new ✓', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), -7, Y + 6.3, 0);
      const dupL = place(K.root, label('Duplicate content ✕', { size: 0.65, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const recL = place(K.root, label(PORTRAIT ? 'Last fetch: yesterday' : 'Seen · last fetched: yesterday', { size: 0.6, color: '#e0e1ff', bg: 'rgba(14,16,44,0.9)', border: PAL.indigo }), -7, Y + 6.3, 0);
      const okL = place(K.root, label('Has a time → recrawl when due ✓', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), -7, Y + 6.3, 0);
      const dayL = place(K.root, label('Next day (illustrative)', { size: 0.75, color: '#ffe7b0', border: PAL.amber }), ...(PORTRAIT ? [3, Y + 8.2, -4.6] : [-1, Y + 4.6, -4.6]));
      const boom = place(K.root, burst({ color: PAL.red, n: 18, size: 0.13, spread: 1.6, up: 2 }));
      const tA = K.say('two different URLs', -0.6), tDl = K.say('Once downloaded', -0.3), tHash = K.say('with identical hashes', -0.4), tCmp = K.say('So after downloading', -0.2), tDup = K.say('we also compare content hashes', 0.1);
      const tDay = K.say('the same URL may change tomorrow', -0.3), tRec = K.say('seen record keeps a fetch time', -0.2), tAllow = K.say('crawled again later', -0.2), tEnd = K.say('never blocked forever', -0.3);
      return { us, cs, usL, csL, sp, padL, st, stL, lanes, bA, bB, bC, uA, uB, uC, pA, pB, pC, hA, hB, hC, newL, dupL, recL, okL, dayL, boom, tA, tDl, tHash, tCmp, tDup, tDay, tRec, tAllow, tEnd };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), cp = [lerp(-1.5, 1.5, p), 18, 21];
      K.cam.set(cp, [lerp(1.0, 2.0, p), 0.2, -1.2], 42);
      K.fx.dof(0.5, 0.3, 2.0);
      const z = s.lanes, ga = s.tA + 1.7, part2 = lt > s.tDay - 0.4;
      let usOpen = 0, usC = PAL.indigo, csOpen = 0, csRed = 0, spHop = 0;
      // 第一段：A、B 两个网址
      [[s.bA, s.uA, s.pA, s.hA, z[0], 0], [s.bB, s.uB, s.pB, s.hB, z[1], 0.25]].forEach(([b, u, pg, h, lz, off], i) => {
        const t0 = s.tA + off; u.show(0); h.show(0);
        if (lt < t0) { b.show(0); pg.show(0); return; }
        let x = lerp(-15, -8.6, eOut(P(lt, t0, ga)));
        if (lt > ga) { usOpen = Math.max(usOpen, pulse(lt, ga, ga + 1.4, 0.15)); usC = PAL.lime; x = lerp(-8.6, -1.6, eIO(P(lt, ga + 0.2, Math.max(ga + 1.4, s.tDl)))); }
        const td = Math.max(ga + 1.4, s.tDl) + off;
        if (lt < td) { b.at(x, Y + 0.27 + hop((lt * 2.4) % 1) * 0.25, lz).face(Math.PI / 2).tint(PAL.cyan).show(eBack(P(lt, t0, t0 + 0.3))); u.g.position.set(x, Y + 1.9, lz); u.show(1); pg.show(0); return; }
        b.show(1 - P(lt, td, td + 0.2)); b.at(-1.6, Y + 0.27, lz);
        spHop = Math.max(spHop, pulse(lt, td - 0.1, td + 0.5, 0.1));
        // 页面
        let px = -1.2;
        const tm = s.tCmp + off * 2.4;
        if (lt > tm) px = lerp(-1.2, 3.4, eIO(P(lt, tm, tm + 1.0)));
        let py = Y + 0.27, show = eBack(P(lt, td, td + 0.35)), tilt = 0, pz = lz;
        if (i === 0 && lt > tm + 1.0) { csOpen = Math.max(csOpen, pulse(lt, tm + 0.9, tm + 2.0, 0.15)); const k = P(lt, tm + 1.0, tm + 2.2); const q = arcP([3.4, Y + 0.27, lz], [11.2, Y + 3.8, -1.2], eIO(k), 3); px = q[0]; py = q[1]; pz = q[2]; show = 1 - P(k, 0.85, 1); }
        if (i === 1 && lt > s.tDup) { csRed = Math.max(csRed, pulse(lt, s.tDup - 0.1, s.tDup + 1.2, 0.15)); const k = lt - s.tDup; px = 3.4 - eOut(P(k, 0, 0.6)) * 2.2; py = Y + 0.27 + hop(P(k, 0, 0.6)) * 1.3; tilt = k * 2; show = 1 - P(k, 0.9, 1.2); s.boom.at(px, Y + 1, lz).play(P(k, 0.9, 1.8)); s.dupL.g.position.set(3.4, Y + 3.1, lz + 0.5); s.dupL.show(pulse(k, 0.1, 2.6, 0.2)); }
        pg.at(px, py, pz).face(faceTo(px, pz, cp), tilt).tint(i === 1 && lt > s.tDup ? PAL.red : PAL.cyan).show(show);
        h.g.position.set(px, py + 2.0, pz); h.show(lt > s.tHash ? Math.min(show, pulse(lt, s.tHash, s.tDay, 0.3)) * (i === 1 ? 1 - P(lt, s.tDup - 0.1, s.tDup + 0.2) : 1) : 0);
      });
      if (lt < s.tDup) { s.dupL.show(0); s.boom.play(0); }
      s.newL.show(pulse(lt, ga + 0.1, ga + 2.4, 0.25));
      // 第二段：同一个网址，第二天
      { const b = s.bC, u = s.uC, pg = s.pC, h = s.hC, lz = z[0];
        const t0 = s.tRec - 1.2, ta = s.tAllow;
        if (lt < t0) { b.show(0); u.show(0); pg.show(0); h.show(0); }
        else {
          let x = lerp(-15, -8.6, eOut(P(lt, t0, t0 + 1.2)));
          if (lt > ta) { usOpen = Math.max(usOpen, pulse(lt, ta, ta + 1.3, 0.15)); usC = PAL.lime; x = lerp(-8.6, -1.6, eIO(P(lt, ta + 0.2, ta + 1.2))); }
          const td = ta + 1.25;
          if (lt < td) { b.at(x, Y + 0.27 + hop((lt * 2.4) % 1) * 0.25, lz).face(Math.PI / 2).tint(PAL.cyan).show(eBack(P(lt, t0, t0 + 0.3))); u.g.position.set(x, Y + 1.9, lz); u.show(1); pg.show(0); h.show(0); }
          else {
            b.show(0); u.show(0); spHop = Math.max(spHop, pulse(lt, td - 0.1, td + 0.5, 0.1));
            const k = P(lt, td + 0.3, td + 1.3), k2 = P(lt, td + 1.3, td + 2.3);
            let q = [lerp(-1.2, 3.4, eIO(k)), Y + 0.27, lz]; if (k2 > 0) q = arcP([3.4, Y + 0.27, lz], [11.2, Y + 3.8, -1.2], eIO(k2), 3);
            if (k >= 1) csOpen = Math.max(csOpen, pulse(lt, td + 1.2, td + 2.2, 0.15));
            pg.at(...q).face(faceTo(q[0], q[2], cp)).show(eBack(P(lt, td, td + 0.35)) * (1 - P(k2, 0.85, 1)));
            h.g.position.set(q[0], q[1] + 2.0, q[2]); h.show(eOut(P(lt, td + 0.2, td + 0.6)) * (1 - P(k2, 0.8, 1)));
          }
        }
      }
      s.recL.show(pulse(lt, s.tRec, s.tAllow + 0.1, 0.25)); s.okL.show(pulse(lt, s.tAllow, d - 0.3, 0.3)); s.dayL.show(pulse(lt, s.tDay, d - 0.3, 0.3));
      s.us.open(usOpen * 0.9).lamp(usOpen > 0.3 ? usC : PAL.indigo);
      s.cs.open(csOpen * 0.9).lamp(csRed > 0.3 ? PAL.red : csOpen > 0.3 ? PAL.lime : PAL.indigo).color(csRed > 0.3 ? PAL.red : PAL.indigo);
      s.sp.at(-1, Y + 0.4 + hop(spHop) * 0.6, -3.2).face(0).walk(lt * (spHop > 0 ? 3 : 0.6), spHop > 0 ? 1 : 0.2);
      s.st.fill(0.3 + 0.15 * P(lt, s.tCmp + 2.0, s.tCmp + 2.4) + 0.15 * P(lt, s.tAllow + 3.3, s.tAllow + 3.7));
      s.usL.show(eOut(P(lt, 0.4, 1.0))); s.csL.show(eOut(P(lt, 0.6, 1.2))); s.padL.show(eOut(P(lt, 0.8, 1.4))); s.stL.show(eOut(P(lt, 1.0, 1.6)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a1 = eOut(P(lt, s.tDup + 0.6, s.tDup + 1.2)) * out, a2 = eOut(P(lt, s.tEnd - 0.4, s.tEnd + 0.2)) * out;
      H.card(1360, 590, 500, { tag: 'TWO CHECKS', title: 'Each has its own job', lines: [['① URL dedup: fewer downloads', H.COL.ink], ['② Content dedup: less to store', H.COL.ink]], color: H.COL.indigo, a: a1, size: 23 });
      H.card(1360, 770, 500, { tag: 'RECRAWL', title: 'Seen + fetch time', lines: [['No URL is blocked forever', H.COL.lime]], color: H.COL.lime, a: a2, size: 23 });
    },
  },

  // ───────── 核心部件：URL Frontier ─────────
  frontier: {
    portrait: { view: { w: 1150, cx: 540, cy: 720 } },
    mood: 'calm', stage: 'Core Part · URL Frontier',
    build(K) {
      place(K.root, islandS({ r: 17, seed: 31, tiles: true }), 0, 0, 0);
      const F = frontierRig(K);
      const tTwo = K.say('It has two layers', -0.3), tF = K.say('Front queues handle priority', -0.2), tB = K.say('Back queues handle politeness', -0.2), tAll = K.say('Every URL passes through both', -0.2), tW = K.say('before a download thread gets it', -0.3);
      const hero = place(K.root, bit({ color: HOST.b, scale: 1.15 }));
      const crown = mesh(new THREE.ConeGeometry(0.26, 0.4, 5), glowMat(PAL.amber, 2.6)); crown.position.y = 1.08; hero.g.children[0].add(crown);
      const tag = place(K.root, label('★ High priority', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }));
      const tag2 = place(K.root, label('host b.org → b2', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber, font: SANS }));
      const path = [[tF - 1.8, [-18, -1.2]], [tF - 0.4, [-12.4, 2.4]], [tF + 0.6, [-8.4, -3.6]], [tB - 0.9, [-3.0, -3.6]], [tB, [0.0, 1.5]], [tB + 0.9, [3.2, 0]], [tAll + 0.2, [5.4, 0]], [tAll + 1.6, [8.9, 0]]];
      return { F, tTwo, tF, tB, tAll, tW, hero, tag, tag2, path };
    },
    update(s, lt, d, K) {
      const F = s.F, hx = keys(lt, s.path.map(([t, v]) => [t, v]))[0];
      const cp = [lerp(-5, 3, eIO(P(lt, s.tF - 1, s.tW))), 11, 19.5];
      K.cam.set(cp, [lerp(-4.5, 3, eIO(P(lt, s.tF - 1, s.tW))), 0.8, -1.6], 44);
      K.fx.dof(0.5, 0.32, 2.0);
      frontierTick(F, lt, { front: eOut(P(lt, s.tF - 0.3, s.tF + 0.3)), back: eOut(P(lt, s.tB - 0.3, s.tB + 0.3)) });
      const [x, z] = keys(lt, s.path.map(([t, v]) => [t, v]));
      const moving = s.path.some(([t], i) => i < s.path.length - 1 && lt > t && lt < s.path[i + 1][0]);
      const tw = s.tW + 0.2, kk = P(lt, tw, tw + 1.1);
      if (lt < s.path[0][0]) s.hero.show(0);
      else if (kk <= 0) s.hero.at(x, Y + 0.42 + (moving ? hop((lt * 2.6) % 1) * 0.35 : 0), z).look(x + 1, z).tint(HOST.b).show(eBack(P(lt, s.path[0][0], s.path[0][0] + 0.4)));
      else { const sp = F.sp[1]; s.hero.at(sp.g.position.x, sp.g.position.y + 1.25, sp.g.position.z).face(0).show(0.8); }
      s.tag.g.position.set(x, Y + 2.4, z); s.tag.show(lt > s.tF - 0.4 && lt < s.tB + 0.6 ? pulse(lt, s.tF - 0.4, s.tB + 0.6, 0.25) : 0);
      s.tag2.g.position.set(x, Y + 2.4, z); s.tag2.show(pulse(lt, s.tB + 0.7, s.tW + 0.2, 0.25));
      // 选择器 / 路由器 响应
      F.wh.spin(-Math.PI / 2 - F.wh.cent[0] - (1 - eOut(P(lt, s.tB - 0.9, s.tB - 0.1))) * 12);
      F.wh.hi(0, pulse(lt, s.tB - 0.2, s.tB + 0.8, 0.15));
      const rOpen = pulse(lt, s.tB + 0.6, s.tB + 1.4, 0.15); F.rt.open(rOpen * 0.9).lamp(rOpen > 0.3 ? PAL.lime : PAL.indigo);
      // 下载线程：b2 的蜘蛛带着它出发
      F.sp.forEach((sp, i) => { const h = F.home[i]; if (i === 1 && kk > 0) { sp.at(...arcP(h, [h[0] + 12, h[1] - 3, h[2] - 2], eIn(kk), 3)).face(Math.PI / 2).walk(lt * 3, 0.5).show(1 - P(kk, 0.8, 1)); } else sp.at(...h).face(-Math.PI / 2).walk(lt * 0.6, 0.2).show(1); });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tAll - 0.2, s.tAll + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1360, 680, 500, { tag: 'URL FRONTIER', title: 'Two layers, both needed', lines: [['Front · priority: who first', H.COL.amber], ['Back · politeness: when', H.COL.cyan]], color: H.COL.cyan, a, size: 23 });
    },
  },

  // ───────── 首领：一窝蜂 ─────────
  stampede: {
    mood: 'boss', stage: 'Boss · The Stampede',
    build(K) {
      place(K.root, islandS({ r: 13, seed: 33, tiles: true }), -3, 0, 1);
      const bl = belt(K.root, -6.2, 3, 13, { color: PAL.cyan, w: 2.2 });
      const bL = place(K.root, label('One FIFO queue', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), -8, Y + 0.2, 5.4);
      const hostsQ = 'aaaaaaaaaabaca'.split('');
      const Q = hostsQ.map((h) => ({ h, b: place(K.root, bit({ color: HOST[h], scale: 0.95 })) }));
      const A = site(K.root, 13.5, -7, { r: 6, seed: 35, towers: 1, top: 0x3b4f72 });
      const big = place(K.root, towerS({ w: 3.6, d: 3.6, h: 8.5, color: 0x3b3f82, seed: 351 }), 13.5, A.top, -7.8);
      const aL = place(K.root, label('a.com', { size: 0.7, color: '#e0e1ff', border: PAL.indigo, font: MONO }), 9.5, A.top + 0.4, -3.2);
      const Bs = site(K.root, 17, 9, { r: 3.4, seed: 36, towers: 1, name: 'b.org', color: PAL.amber });
      const Cs = site(K.root, 6, -17, { r: 3.2, seed: 37, towers: 1, name: 'c.net', color: HOST.c });
      const SP = Array.from({ length: 8 }, () => place(K.root, spider({ color: PAL.amber, scale: 0.95 })));
      const home = Array.from({ length: 8 }, (_, k) => [3.0 + (k >= 4 ? 1.9 : 0), Y, -0.6 + (k % 4) * 1.75]);
      const land = Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * 6.283 + 0.4, r = 3.2 + (k % 2) * 0.9; return [13.5 + Math.cos(a) * r, A.top, -7.8 + Math.sin(a) * r * 0.8 + 0.6]; });
      const tQ = K.say('first in, first out queue', -0.4), tCl = K.say('bunch up together', -0.4), tR = K.say('Every download thread charges', -0.2), tX = K.say('it gets crushed', -0.3), tM = K.say('The more threads', -0.3);
      const clL = place(K.root, label('Same site, bunched up', { size: 0.62, color: '#e0e1ff', bg: 'rgba(30,24,80,0.9)', border: PAL.indigo }), -1.8, Y + 2.6, 3);
      const xL = place(K.root, label('Crushed!', { size: 0.9, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 8.5, A.top + 6.5, -6.5);
      const boom = [0, 1, 2].map((i) => place(K.root, burst({ color: PAL.red, n: 30, size: 0.16, spread: 3.5, up: 3.5, seed: 50 + i }), 13.5, A.top + 6 + i, -7.8));
      return { bl, bL, Q, A, big, aL, Bs, Cs, SP, home, land, tQ, tCl, tR, tX, tM, clL, xL, boom };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.15 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d)), foc = eIO(P(lt, s.tR, s.tR + 1.6));
      K.cam.set([lerp(-2, 3, p), lerp(14, 17, foc), lerp(22, 24, p)], [lerp(-2, 4, foc), lerp(1, 3.5, foc), 0], lerp(42, 46, foc));
      K.fx.dof(0.5, 0.32, 2.0);
      s.bl.run(lt, 0.6);
      const take = (k) => (k < 4 ? s.tR + k * 0.08 : s.tM + 0.3 + (k - 4) * 0.08);
      const headX = 0;
      // 队列：前 8 个依次被拿走
      s.Q.forEach((q, i) => {
        const gone = i < 8 ? take(i) : 99;
        let slot = i; for (let j = 0; j < Math.min(i, 8); j++) slot -= eIO(P(lt, take(j) + 0.3, take(j) + 0.8));
        if (lt > gone) { q.b.show(0); return; }
        const x = headX - slot * 1.05, cl = q.h === 'a' ? pulse(lt, s.tCl, s.tR, 0.3) : 0;
        q.b.at(x, Y + 0.42 + cl * hop((lt * 2 + i * 0.13) % 1) * 0.4, 3).face(Math.PI / 2).tint(HOST[q.h], 0.32 + cl * 0.5).show(x > -12.6 ? 1 : 0);
      });
      s.bL.show(eOut(P(lt, s.tQ, s.tQ + 0.5))); s.clL.show(pulse(lt, s.tCl + 0.2, s.tR + 0.4, 0.3));
      // 蜘蛛冲向 a.com，并在楼下不停地砸
      let hits = 0;
      s.SP.forEach((sp, k) => {
        const h = s.home[k], t0 = take(k), pop = k < 4 ? 1 : eBack(P(lt, s.tM - 0.3, s.tM + 0.2));
        if (lt < t0 + 0.3) { sp.at(...h).face(-Math.PI / 2 + 0.6).walk(lt * 0.8, 0.3).show(pop); return; }
        const k1 = P(lt, t0 + 0.3, t0 + 1.3), L = s.land[k];
        if (k1 < 1) { sp.at(...arcP(h, L, eIO(k1), 6)).look(L[0], L[2]).walk(lt * 3, 0.4).show(1); return; }
        const kk = lt - t0 - 1.3, hp = hop((kk * 2.2 + k * 0.17) % 1);
        hits += hp > 0.9 ? 1 : 0;
        sp.at(L[0], L[1] + hp * 0.9, L[2]).look(13.5, -7.8).walk(lt * 4, 1).squash(hp < 0.15 ? 0.8 : 1).show(1);
      });
      const n = s.SP.filter((_, k) => lt > take(k) + 1.3).length;
      const heat = clamp(n / 6);
      s.big.hot(heat).load(0.5 + heat * 0.8); s.big.blink(lt * (1 + heat * 3));
      K.cam.shake(0.08 * heat + 0.25 * pulse(lt, s.tM + 1.5, s.tM + 2.8, 0.2));
      s.boom.forEach((b, i) => { const t0 = s.tR + 1.4 + i * 1.3 + (i === 2 ? s.tM - s.tR : 0); b.play(P(lt, t0, t0 + 1.1)); });
      K.fx.flash(1, 0.2, 0.3, 0.18 * pulse(lt, s.tX, s.tX + 0.6, 0.15) + 0.2 * pulse(lt, s.tM + 1.6, s.tM + 2.2, 0.15));
      s.xL.show(eOut(P(lt, s.tX, s.tX + 0.4)) * (1 - eIn(P(lt, d - 0.5, d - 0.2))));
      for (const st of [s.Bs, s.Cs]) for (const t of st.T) t.blink(lt);
      s.aL.show(1);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tR + 1.0, s.tR + 1.6)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      const n = s.SP.filter((_, k) => lt > (k < 4 ? s.tR + k * 0.08 : s.tM + 0.3 + (k - 4) * 0.08) + 1.3).length;
      H.card(40, 380, 480, { tag: 'HOST LOAD · ILLUSTRATIVE', title: `${n} threads hit a.com`, lines: [], color: H.COL.red, a, size: 23 });
      H.statBar(64, 510, 430, 'a.com load', clamp(n / 6), { color: H.COL.red, a });
    },
  },

  // ───────── 装备一：礼貌队列 ─────────
  polite: {
    portrait: { view: { w: 1150, cx: 540, cy: 740 } },
    mood: 'boss', stage: 'Item 1 · Politeness Queues',
    build(K) {
      place(K.root, islandS({ r: 15, seed: 38, tiles: true }), -3, 0, 0);
      const inB = belt(K.root, -11.5, 0, 8, { color: PAL.cyan, w: 2.2 });
      const rt = place(K.root, gate({ w: 3.0, h: 3.2, color: PAL.indigo, bars: 3 }), -6.6, Y, 0); rt.g.rotation.y = Math.PI / 2;
      const rtL = place(K.root, label('Queue Router', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), -6.6, Y + 5.0, 0);
      const LZ = { a: -4.6, b: 0, c: 4.6 }, HX = 3.4;
      const lanes = ['a', 'b', 'c'].map((h) => ({ h, bl: belt(K.root, 0, LZ[h], 7, { color: HOST[h], w: 2.0 }) }));
      const laneL = ['a', 'b', 'c'].map((h, i) => place(K.root, label(`b${i + 1} · only ${HN[h]}`, { size: 0.56, color: '#ecebff', border: HOST[h] }), -2.2, Y + 0.2, LZ[h] + 1.7));
      const sp = ['a', 'b', 'c'].map((h) => place(K.root, spider({ color: HOST[h], scale: 1.05 })));
      const home = ['a', 'b', 'c'].map((h) => [6.0, Y, LZ[h]]);
      const tmr = ['a', 'b', 'c'].map((h) => place(K.root, timer(1.45, 18, HOST[h]), 6.0, Y, LZ[h]));
      const HS = ['a', 'b', 'c'].map((h, i) => site(K.root, 16, LZ[h] * 2.0, { r: 3.4, seed: 80 + i, towers: 1, name: HN[h], color: HOST[h] }));
      const rob = HS.map((st) => place(K.root, label('robots.txt ✓', { size: 0.55, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime, font: MONO }), st.x - 2.6, st.top + 1.4, st.z + 1.6));
      const gap = place(K.root, label('Delay', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 6.0, Y + 2.8, LZ.a);
      const tRt = K.say('The queue router', -0.6), tMap = K.say('checks a mapping table', -0.2), tOne = K.say('One queue holds one host', -0.3), tW = K.say('with just one worker', -0.6), tOnce = K.say('one request at a time', -0.2), tGap = K.say('a delay between downloads', -0.2), tRob = K.say('robots.txt', -0.5);
      // 入口网址：a 扎堆
      const hs = 'aaaabacabcab'.split('');
      const it = hs.map((h, i) => ({ h, lane: h, r: tRt + 0.2 + i * 0.42, b: place(K.root, bit({ color: HOST[h], scale: 0.95 })) }));
      it.forEach((o) => (o.tIn = o.r + 0.75));
      const cyc = 3.5, go = 0.9, stay = 0.4;
      const trips = { a: [], b: [], c: [] };
      for (const h of ['a', 'b', 'c']) { let tn = tW + { a: 0, b: 0.7, c: 1.4 }[h]; for (const o of it.filter((q) => q.h === h)) { const s0 = Math.max(tn, o.tIn + 0.2); o.tOut = s0; trips[h].push(s0); tn = s0 + cyc; } }
      return { inB, rt, rtL, LZ, HX, lanes, laneL, sp, home, tmr, HS, rob, gap, it, trips, cyc, go, stay, tRt, tMap, tOne, tW, tOnce, tGap, tRob };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 * (1 - P(lt, s.tGap + 1.4, s.tGap + 3.0)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(0, 2, p), 18, lerp(21, 20, p)], [lerp(1.5, 2.5, p), 0, 1.2], 46);
      K.fx.dof(0.5, 0.34, 2.0);
      s.inB.run(lt, 1.4); s.lanes.forEach((l) => l.bl.run(lt, 0.5));
      let rOpen = 0;
      s.it.forEach((o) => {
        const b = o.b, lz = s.LZ[o.h];
        if (lt < o.r) { const x = -6.6 - (o.r - lt) * 2.4; b.at(x, Y + 0.42 + hop((lt * 2.4 + o.r) % 1) * 0.2, 0).face(Math.PI / 2).tint(HOST[o.h]).show(x > -15.4 ? 1 : 0); return; }
        if (lt < o.tIn) { rOpen = Math.max(rOpen, pulse(lt, o.r - 0.1, o.r + 0.4, 0.1)); const slot = slotOf(s.it, o, o.tIn); const k = eIO(P(lt, o.r, o.tIn)); b.at(lerp(-6.6, s.HX - slot * 1.05, k), Y + 0.42 + hop(k) * 0.8, lerp(0, lz, k)).face(Math.PI / 2).tint(HOST[o.h]).show(1); return; }
        if (lt < o.tOut) { const slot = slotOf(s.it, o, lt); b.at(s.HX - slot * 1.05, Y + 0.42, lz).face(Math.PI / 2).tint(HOST[o.h]).show(1); return; }
        const k = P(lt, o.tOut, o.tOut + 0.3); if (k < 1) { b.at(...arcP([s.HX, Y + 0.42, lz], [6.0, Y + 1.3, lz], k, 0.8)).face(Math.PI / 2).show(1); return; }
        // 骑在蜘蛛背上去主机
        const q = P(lt, o.tOut + 0.3, o.tOut + 0.3 + s.go); if (q < 1) { const sp = s.sp[['a', 'b', 'c'].indexOf(o.h)].g.position; b.at(sp.x, sp.y + 1.25, sp.z).face(Math.PI / 2).show(0.75); return; }
        b.show(0);
      });
      s.rt.open(rOpen * 0.9).lamp(rOpen > 0.3 ? PAL.lime : PAL.indigo);
      s.rtL.show(eOut(P(lt, s.tRt - 0.3, s.tRt + 0.3)));
      s.laneL.forEach((l) => l.show(eOut(P(lt, s.tOne, s.tOne + 0.5))));
      ['a', 'b', 'c'].forEach((h, i) => {
        const sp = s.sp[i], H0 = s.home[i], st = s.HS[i], L = [st.x - 1.6, st.top, st.z];
        let pos = H0, look = [H0[0] + 2, H0[2]], amt = 0.2, ph = lt * 0.6, cool = -1, here = 0;
        for (const s0 of s.trips[h]) {
          const t1 = s0 + 0.3, t2 = t1 + s.go, t3 = t2 + s.stay, t4 = t3 + s.go, t5 = s0 + s.cyc;
          if (lt >= t1 && lt < t2) { pos = arcP(H0, L, eIO(P(lt, t1, t2)), 4); look = [L[0], L[2]]; amt = 0.4; ph = lt * 3; }
          else if (lt >= t2 && lt < t3) { pos = L; amt = 1; ph = lt * 4; here = 1; }
          else if (lt >= t3 && lt < t4) { pos = arcP(L, H0, eIO(P(lt, t3, t4)), 4); look = [H0[0], H0[2]]; amt = 0.4; ph = lt * 3; }
          else if (lt >= t4 && lt < t5) cool = P(lt, t4, t5);
        }
        sp.at(...pos).look(...look).walk(ph, amt).show(1);
        s.tmr[i].set(cool >= 0 ? cool : 0, cool >= 0 ? 1 : 0.35);
        for (const t of st.T) t.load(0.5 + here * 0.6).blink(lt + i);
        s.rob[i].show(pulse(lt, s.tRob, d - 0.3, 0.3));
      });
      const firstCool = s.trips.a[0] + 0.3 + s.go * 2 + s.stay;
      s.gap.show(pulse(lt, Math.max(s.tGap, firstCool), d - 0.3, 0.3));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const b = eOut(P(lt, s.tOnce + 0.4, s.tOnce + 1.0)) * out;
      const a = eOut(P(lt, s.tMap, s.tMap + 0.5)) * out * (1 - b);
      H.card(40, 640, 450, { tag: 'MAPPING TABLE', title: 'Host → queue', lines: [['a.com → b1', H.COL.indigo], ['b.org → b2', H.COL.amber], ['c.net → b3', '#5fb6ff']], color: H.COL.indigo, a, size: 24 });
      H.card(40, 640, 470, { tag: 'POLITENESS', title: 'One at a time + delay', lines: [['One request per host at once', H.COL.mute]], color: H.COL.lime, a: b, size: 22 });
    },
  },

  // ───────── 装备二：优先级 ─────────
  prio: {
    portrait: { view: { w: 1150, cx: 540, cy: 740 } },
    mood: 'calm', stage: 'Item 2 · Priority Queues',
    build(K) {
      place(K.root, islandS({ r: 17, seed: 41, tiles: true }), 0, 0, 0);
      const pz = place(K.root, towerS({ w: 2.6, d: 2.6, h: 3.4, color: 0x463a7e, seed: 411 }), -12.5, Y, -2.2);
      const pzL = place(K.root, label('Prioritizer', { size: 0.62, color: '#ecebff', border: PAL.amber }), -12.5, Y + 5.4, -2.2);
      const FZ = [-3.8, 0, 3.8], FC = [PAL.amber, PAL.cyan, PAL.indigo], FHX = -2.6;
      const fb = FZ.map((z, i) => belt(K.root, -5.6, z, 6.4, { color: FC[i], w: 2.0 }));
      const fL = ['f1 · high', 'f2 · mid', 'f3 · low'].map((t, i) => place(K.root, label(t, { size: 0.58, color: '#ecebff', border: FC[i] }), -9.6, Y + 0.3, FZ[i] + 1.3));
      const wh = wheel(2.3, [[0.6, PAL.amber], [0.3, PAL.cyan], [0.1, PAL.indigo]]); place(K.root, wh, 2.4, Y, 0);
      const whL = place(K.root, label('Selector · weighted random', { size: 0.6, color: '#ecebff', border: PAL.amber }), 2.4, Y + 3.4, -2.6);
      const BZ = [-3.8, 0, 3.8], BH = ['a', 'b', 'c'], BHX = 11.4;
      const bb = BZ.map((z, i) => belt(K.root, 9.2, z, 5, { color: HOST[BH[i]], w: 2.0 }));
      const sp = BZ.map((z, i) => place(K.root, spider({ color: HOST[BH[i]], scale: 1.0 })));
      const home = BZ.map((z) => [13.6, Y, z]);
      const tmr = BZ.map((z, i) => place(K.root, timer(1.35, 18, HOST[BH[i]]), 13.6, Y, z));
      const tS = K.say('The prioritizer scores URLs', -0.3), tSel = K.say('The selector picks', -0.2), tProb = K.say('more likely to be picked', -0.3), tChosen = K.say('Once picked', -0.3), tWait = K.say("waits for its host's delay", -0.3), tNo = K.say('However high the priority', -0.2);
      // 网址：预先排在前置队列里的，加上打分器新送来的
      const items = [];
      const add = (lane, tIn, h, hero = false) => { const o = { lane: 'f' + lane, fl: lane, tIn, tOut: 999, h, hero, b: place(K.root, bit({ color: HOST[h], scale: 0.95 })) }; items.push(o); return o; };
      const pre = [[0, 'b', true], [0, 'a'], [0, 'c'], [1, 'a'], [1, 'b'], [2, 'c'], [2, 'a']];
      pre.forEach(([l, h, hero], i) => add(l, -10 + i * 0.01, h, hero));
      const news = [[0, 'c'], [1, 'b'], [2, 'a'], [0, 'a'], [1, 'c']];
      news.forEach(([l, h], i) => { const o = add(l, tS + 1.2 + i * 0.75, h); o.fromPz = true; });
      // 转盘：5 次（f1 f1 f2 f1 f3，示意）
      const seq = [0, 0, 1, 0, 2]; const spins = seq.map((l, k) => ({ l, t: tSel + 0.3 + k * 1.7 }));
      const back = [];
      spins.forEach((sv) => { const o = items.filter((q) => q.fl === sv.l && q.tIn < sv.t && q.tOut === 999).sort((a, b) => a.tIn - b.tIn)[0]; if (o) { o.tOut = sv.t + 1.0; sv.o = o; back.push(o); } });
      const pre2 = [['b', -10], ['b', -9.99], ['a', -9.98], ['c', -9.97]].map(([h, t]) => ({ lane: 'b' + h, h, tIn: t, tOut: 999, b: place(K.root, bit({ color: HOST[h], scale: 0.95 })) }));
      const bItems = [...pre2];
      back.forEach((o) => { const q = { lane: 'b' + o.h, h: o.h, tIn: o.tOut + 0.9, tOut: 999, src: o, hero: o.hero }; bItems.push(q); });
      // 后置队列：每个主机一只蜘蛛，按间隔取
      const cyc = 3.4, trips = { a: [], b: [], c: [] };
      for (const h of ['a', 'b', 'c']) { let tn = { a: tSel - 1.4, b: tNo + 1.2 - 2 * cyc, c: tSel - 0.6 }[h]; for (const q of bItems.filter((x) => x.h === h).sort((a, b) => a.tIn - b.tIn)) { const s0 = Math.max(tn, q.tIn + 0.2); q.tOut = s0; trips[h].push(s0); tn = s0 + cyc; } }
      const crown = mesh(new THREE.ConeGeometry(0.24, 0.38, 5), glowMat(PAL.amber, 2.6)); crown.position.y = 1.06; items[0].b.g.children[0].add(crown);
      const heroL = place(K.root, label(PORTRAIT ? '★ Still waits' : '★ High priority · still waits', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }));
      const scoreL = [0, 1, 2].map((i) => place(K.root, label(['High PageRank', 'Updated often', 'Low PageRank'][i], { size: 0.56, color: '#ecebff', bg: 'rgba(14,16,44,0.88)', border: FC[[0, 1, 2][i]] })));
      const gapL = place(K.root, label('Host delay running', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), ...(PORTRAIT ? [13.6, Y + 0.6, 2.6] : [13.6, Y + 2.8, 0]));
      return { pz, pzL, FZ, FC, FHX, fb, fL, wh, whL, BZ, BH, BHX, bb, sp, home, tmr, items, spins, bItems, trips, cyc, heroL, scoreL, gapL, tS, tSel, tProb, tChosen, tWait, tNo };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1.5, 2, p), 15, lerp(20, 19, p)], [lerp(-0.5, 2.5, p), 0.5, 0.6], 44);
      K.fx.dof(0.5, 0.32, 2.0);
      s.fb.forEach((b) => b.run(lt, 0.5)); s.bb.forEach((b) => b.run(lt, 0.5));
      s.pz.blink(lt);
      // 前置队列
      let pzHi = 0;
      s.items.forEach((o, i) => {
        const fz = s.FZ[o.fl];
        if (o.fromPz && lt < o.tIn) { // 从左边走来，经过打分器
          const t0 = o.tIn - 2.0; if (lt < t0) { o.b.show(0); return; }
          const k = P(lt, t0, o.tIn); const pts = [[-18, -0.5], [-12.5, 1.6], [-9.0, fz]];
          const xz = k < 0.55 ? [lerp(pts[0][0], pts[1][0], eIO(k / 0.55)), lerp(pts[0][1], pts[1][1], eIO(k / 0.55))] : [lerp(pts[1][0], pts[2][0], eIO((k - 0.55) / 0.45)), lerp(pts[1][1], pts[2][1], eIO((k - 0.55) / 0.45))];
          if (k > 0.45 && k < 0.65) pzHi = 1;
          o.b.at(xz[0], Y + 0.42 + hop((lt * 2.6) % 1) * 0.3, xz[1]).look(xz[0] + 1, xz[1]).tint(HOST[o.h]).show(eBack(P(k, 0, 0.15)));
          return;
        }
        if (lt < o.tOut - 1.0) { const slot = slotOf(s.items, o, lt); o.b.at(s.FHX - slot * 1.05, Y + 0.42, fz).face(Math.PI / 2).tint(HOST[o.h]).show(1); return; }
        const k = P(lt, o.tOut - 1.0, o.tOut + 0.9); // 被选中：跳过转盘落进后置队列
        if (k < 1) { const bz = s.BZ[s.BH.indexOf(o.h)]; o.b.at(...arcP([s.FHX, Y + 0.42, fz], [7.4, Y + 0.42, bz], eIO(k), 4.5)).face(Math.PI / 2).tint(HOST[o.h]).show(1); return; }
        o.b.show(0);
      });
      // 打分标签：跟着刚过打分器的那几个
      s.scoreL.forEach((l, i) => { const o = s.items.filter((q) => q.fromPz)[i]; const k = P(lt, o.tIn - 2.0, o.tIn); const x = lerp(-12.5, -9, P(k, 0.55, 1)), z = lerp(1.6, s.FZ[o.fl], P(k, 0.55, 1)); l.g.position.set(x, Y + 2.3, z); l.show(pulse(k, 0.4, 1.0, 0.12)); });
      setGlow(s.pz.band.material, PAL.amber, 2.2 + pzHi * 2);
      // 转盘
      let th = -Math.PI / 2 - s.wh.cent[0] + 0.15, hiI = -1, hiK = 0;
      s.spins.forEach((sv, k) => { const tgt = -Math.PI / 2 - s.wh.cent[sv.l] + (rnd(k) - 0.5) * 0.4 - (k + 1) * 6.283 * 2; const prev = k ? -Math.PI / 2 - s.wh.cent[s.spins[k - 1].l] + (rnd(k - 1) - 0.5) * 0.4 - k * 6.283 * 2 : th; if (lt > sv.t - 0.8) th = lerp(prev, tgt, eOut(P(lt, sv.t - 0.8, sv.t))); const hk = pulse(lt, sv.t, sv.t + 1.0, 0.12); if (hk > hiK) { hiK = hk; hiI = sv.l; } });
      s.wh.spin(th); s.wh.hi(hiI, hiK);
      // 后置队列
      s.bItems.forEach((q) => {
        const bz = s.BZ[s.BH.indexOf(q.h)];
        if (q.src && lt < q.tIn) return; // 还在空中，由前置那边画
        const b = q.src ? q.src.b : q.b;
        if (lt < q.tOut) { const slot = slotOf(s.bItems, q, lt); b.at(s.BHX - slot * 1.05, Y + 0.42, bz).face(Math.PI / 2).tint(HOST[q.h]).show(1); if (q.hero) { s.heroL.g.position.set(s.BHX - slot * 1.05, Y + 2.3, bz); } return; }
        const k = P(lt, q.tOut, q.tOut + 0.3); const i = s.BH.indexOf(q.h);
        if (k < 1) { b.at(...arcP([s.BHX, Y + 0.42, bz], [13.6, Y + 1.25, bz], k, 0.8)).face(Math.PI / 2).show(1); return; }
        const sp = s.sp[i].g.position; const away = P(lt, q.tOut + 0.3, q.tOut + 1.2); b.at(sp.x, sp.y + 1.25, sp.z).face(Math.PI / 2).show(away < 1 ? 0.75 : 0);
      });
      const hero = s.bItems.find((q) => q.hero);
      s.heroL.show(hero ? pulse(lt, Math.max(hero.tIn, s.tChosen), Math.min(hero.tOut, d - 0.3), 0.3) : 0);
      s.BH.forEach((h, i) => {
        const sp = s.sp[i], H0 = s.home[i], far = [H0[0] + 9, H0[1] - 2, H0[2] - 1];
        let pos = H0, amt = 0.2, ph = lt * 0.6, cool = -1, vis = 1;
        for (const s0 of s.trips[h]) { const t1 = s0 + 0.3, t2 = t1 + 0.9, t3 = t2 + 0.9, t5 = s0 + s.cyc; if (lt >= t1 && lt < t2) { pos = arcP(H0, far, eIn(P(lt, t1, t2)), 3); vis = 1 - P(lt, t2 - 0.3, t2); amt = 0.5; ph = lt * 3; } else if (lt >= t2 && lt < t3) { pos = arcP(far, H0, eOut(P(lt, t2, t3)), 3); vis = P(lt, t2, t2 + 0.3); amt = 0.5; ph = lt * 3; } else if (lt >= t3 && lt < t5) cool = P(lt, t3, t5); }
        sp.at(...pos).face(Math.PI / 2).walk(ph, amt).show(vis);
        s.tmr[i].set(cool >= 0 ? cool : 0, cool >= 0 ? 1 : 0.35);
      });
      s.gapL.show(pulse(lt, s.tWait, d - 0.3, 0.3));
      s.whL.show(eOut(P(lt, s.tSel - 0.3, s.tSel + 0.3))); s.pzL.show(eOut(P(lt, s.tS - 0.4, s.tS + 0.2)));
      s.fL.forEach((l) => l.show(eOut(P(lt, s.tS + 0.8, s.tS + 1.4))));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tProb, s.tProb + 0.5)) * (1 - eIn(P(lt, s.tNo - 0.6, s.tNo - 0.2)));
      H.card(1380, 720, 480, { tag: 'WEIGHTED · ILLUSTRATIVE', title: 'f1 60% · f2 30% · f3 10%', lines: [['More likely ≠ every time', H.COL.amber]], color: H.COL.amber, a, size: 23 });
      const b = eOut(P(lt, s.tNo + 0.3, s.tNo + 0.9)) * out;
      H.card(1380, 720, 480, { tag: 'RULE', title: 'Rate limit beats priority', lines: [['Who goes first ≠ when', H.COL.mute]], color: H.COL.cyan, a: b, size: 23 });
    },
  },

  // ───────── 首领：蜘蛛陷阱 ─────────
  trap: {
    mood: 'boss', stage: 'Boss · The Spider Trap',
    build(K) {
      const CX = 4, CZ = -1;
      place(K.root, islandS({ r: 9, seed: 44, top: 0x4a2f4e }), CX, 0, CZ);
      place(K.root, islandS({ r: 7, seed: 45, tiles: true }), -13, -0.6, 4);
      const qb = belt(K.root, -13, 4, 9, { color: PAL.cyan, w: 2.0 }); qb.g.position.y = Y - 0.6;
      const qL = place(K.root, label('Frontier', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), -13, Y + 1.4, 6.4);
      const us = place(K.root, gate({ w: 3.0, h: 3.0, color: PAL.indigo, bars: 3 }), -6.6, Y - 0.6, 4); us.g.rotation.y = Math.PI / 2;
      const usL = place(K.root, label('URL seen?', { size: 0.58, color: '#e0e1ff', border: PAL.indigo }), -6.6, Y + 3.6, 4);
      const tStart = K.say('Take an endless calendar', -0.2), tLink = K.say('Every page links to', -0.2), tSeen = K.say("URL dedup can't stop it", -0.3), tGrow = K.say('The queue keeps growing', -0.3);
      const tLen = K.say('A URL length limit alone', -0.3), tShort = K.say('short URLs can go on', -0.3), tDepth = K.say('a depth limit', -0.3), tBud = K.say('a per-site crawl budget', -0.3), tStop = K.say('When the budget runs out', 0.2), tHalt = K.say('stops on that site', -0.2);
      const NB = 6, dt1 = 0.8, n1 = Math.max(4, Math.floor((tBud - tStart) / dt1)), dt2 = (tStop - tBud) / NB;
      const T = []; for (let k = 0; k <= n1; k++) T.push(tStart + k * dt1); for (let k = 1; k <= NB; k++) T.push(tBud + k * dt2);
      const NT = T.length;
      const tilePos = (k) => { const a = k * 0.62; return [CX + Math.sin(a) * 3.6, Y + 0.3 + k * 0.82, CZ + Math.cos(a) * 3.6, a]; };
      const tiles = T.map((_, k) => { const g = new THREE.Group(); const [x, y, z, a] = tilePos(k); place(K.root, g, x, y, z); g.rotation.y = a + Math.PI / 2; const m = new THREE.MeshPhysicalMaterial({ color: 0x3a3577, roughness: 0.35, clearcoat: 1, emissive: PAL.pink, emissiveIntensity: 0.12 }); g.add(mesh(new RoundedBoxGeometry(2.4, 0.3, 1.6, 2, 0.08), m)); const em = glowMat(PAL.pink, 1.6); const e = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.06, 0.06), em); e.position.set(0, 0.16, 0.8); g.add(e); return { g, m, em }; });
      const H0 = (NT + 2) * 0.82; const col = mesh(new THREE.CylinderGeometry(0.5, 0.7, (NT + 2) * 0.82, 12), mat(0x2b2846, { rough: 0.5 })); col.position.set(CX, Y + (NT + 2) * 0.41, CZ); K.root.add(col);
      const cal = (k) => { const m = 11 + k, y = 2026 + Math.floor(m / 12), mo = (m % 12) + 1; return `/cal/${y}/${String(mo).padStart(2, '0')}`; };
      const urlL = place(K.root, label(cal(0), { size: 0.6, color: '#ffd6f1', bg: 'rgba(70,14,60,0.88)', border: PAL.pink, font: MONO }));
      const sp = place(K.root, spider({ color: PAL.amber, scale: 0.85 }));
      const depL = place(K.root, label('Depth 1', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber, font: SANS }));
      const coins = Array.from({ length: NB }, () => place(K.root, coin()));
      const bar = new THREE.Group(); K.root.add(bar);
      const bm = glowMat(PAL.lime, 2.2); const br = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.14, 10, 80), bm); br.rotation.x = Math.PI / 2; bar.add(br);
      const disk = new THREE.Mesh(new THREE.CircleGeometry(4.6, 64), glowMat(PAL.lime, 0.6, { opacity: 0.18, additive: true, side: THREE.DoubleSide })); disk.rotation.x = -Math.PI / 2; bar.add(disk);
      const barL = place(K.root, label('Depth cap + budget spent: stop', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }));
      // 每一步往队列里加一个链接
      const Q = Array.from({ length: Math.min(NT, 26) }, () => place(K.root, bit({ color: PAL.pink, scale: 0.85 })));
      const seenL = place(K.root, label('New URL ✓ passes', { size: 0.56, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), -6.6, Y + 4.7, 4);
      return { H0, col, CX, CZ, qb, qL, us, usL, T, NT, n1, NB, tilePos, tiles, cal, urlL, sp, depL, coins, bar, bm, barL, Q, seenL, tStart, tLink, tSeen, tGrow, tLen, tShort, tDepth, tBud, tStop, tHalt };
    },
    update(s, lt, d, K) {
      const won = P(lt, s.tHalt, s.tHalt + 1.2);
      K.fx.mood(0xff2244, 0.55 * (1 - won) + 0.1 * Math.sin(lt * 2) * (1 - won));
      let k = 0; for (let i = 0; i < s.NT; i++) if (lt >= s.T[i]) k = i;
      const stepK = lt < s.T[0] ? 0 : k + clamp((lt - s.T[k]) / 0.35);
      const [sx0, sy0, sz0] = s.tilePos(Math.min(k, s.NT - 1)), [sx1, sy1, sz1] = s.tilePos(Math.min(k + 1, s.NT - 1));
      const mv = lt < s.T[0] ? 0 : clamp((lt - s.T[k]) / 0.35), moving = k < s.NT - 1 && lt > s.T[k] && mv < 1 && lt < s.T[s.NT - 1];
      // 镜头：先拍全景（含队列），再跟着蜘蛛往上，最后拉远
      const hy = s.tilePos(k)[1];
      const up = eIO(P(lt, s.tLen - 1.0, s.tLen + 0.6)) * (1 - eIO(P(lt, s.tHalt, s.tHalt + 2.0)));
      const wide = [-4, 15 + Math.min(hy, 6) * 0.6, 30], wT = [-3, 3 + Math.min(hy, 6) * 0.6, 0];
      const upP = [s.CX - 10, hy + 6, s.CZ + 20], upT = [s.CX, hy + 1, s.CZ];
      const endP = [-10, 14 + hy * 0.5, 48], endT = [0, hy * 0.6, 0];
      const fin = eIO(P(lt, s.tHalt, s.tHalt + 2.0));
      const cp = [0, 1, 2].map((i) => lerp(lerp(wide[i], upP[i], up), endP[i], fin)), ct = [0, 1, 2].map((i) => lerp(lerp(wT[i], upT[i], up), endT[i], fin));
      K.cam.set(cp, ct, lerp(40, 46, fin));
      { const hh = Math.max(1, s.tilePos(Math.min(k + 1, s.NT - 1))[1] - Y + 1.2); s.col.scale.y = hh / s.H0; s.col.position.y = Y + hh / 2; }
      K.fx.dof(0.5, 0.34, 2.0);
      // 台阶：随蜘蛛往上一块块长出来；结束后变灰
      s.tiles.forEach((t, i) => { const t0 = i === 0 ? -1 : s.T[i - 1] + 0.1; const sh = eBack(P(lt, t0, t0 + 0.35)); t.g.visible = sh > 0.01; t.g.scale.setScalar(Math.max(0.01, sh)); const grey = P(lt, s.tHalt + (s.NT - i) * 0.03, s.tHalt + 0.4 + (s.NT - i) * 0.03); t.m.emissive.set(grey > 0.5 ? 0x222244 : PAL.pink); setGlow(t.em, grey > 0.5 ? 0x555577 : PAL.pink, i === k ? 2.6 : 1.4); });
      const px = lerp(sx0, sx1, eIO(mv)), py = lerp(sy0, sy1, eIO(mv)) + hop(mv) * 1.0 + 0.15, pz = lerp(sz0, sz1, eIO(mv));
      const stopped = lt > s.T[s.NT - 1] + 0.4;
      s.sp.at(px, py, pz).look(s.CX + Math.sin(k * 0.62 + 1.5) * 9, s.CZ + Math.cos(k * 0.62 + 1.5) * 9).walk(lt * (moving ? 4 : 0.8), moving ? 1 : 0.3).show(lt > s.T[0] - 0.6 ? 1 : 0);
      s.urlL.set(s.cal(Math.min(k + 1, s.NT))); s.urlL.g.position.set(sx1, sy1 + 1.9, sz1); s.urlL.show(lt > s.tLink && !stopped ? 1 : 0);
      s.depL.set(`Depth ${k + 1}`); s.depL.g.position.set(px, py + 2.3, pz); s.depL.show(pulse(lt, s.tDepth, s.tHalt + 1.5, 0.3));
      // 预算币：绕着蜘蛛转，每一步花掉一枚
      s.coins.forEach((c, i) => { const spent = lt > s.tBud && lt >= s.T[s.n1 + 1 + (s.NB - 1 - i)] ; const a = lt * 1.6 + (i / s.NB) * 6.283; c.g.position.set(px + Math.cos(a) * 1.8, py + 1.0 + Math.sin(lt * 3 + i) * 0.15, pz + Math.sin(a) * 1.8); c.g.rotation.set(0, a, 0); c.show(eBack(P(lt, s.tBud + i * 0.08, s.tBud + 0.4 + i * 0.08)) * (spent ? 0 : 1)); });
      // 深度上限：在最后一级台阶上方
      const [, topY] = s.tilePos(s.NT - 1), bk = eBack(P(lt, s.tDepth, s.tDepth + 0.6));
      s.bar.position.set(s.CX, topY + 1.9, s.CZ); s.bar.visible = bk > 0.02; s.bar.scale.setScalar(Math.max(0.01, bk));
      setGlow(s.bm, stopped ? PAL.lime : PAL.amber, 2.2 + pulse(lt, s.tStop, s.tStop + 0.8, 0.1) * 2);
      s.barL.g.position.set(s.CX, topY + 3.4, s.CZ); s.barL.show(eOut(P(lt, s.tHalt - 0.2, s.tHalt + 0.3)));
      // 队列：每爬一级，多一个链接
      const qN = s.Q.length;
      let usOpen = 0;
      s.Q.forEach((b, i) => {
        const t0 = s.T[i] + 0.3; if (lt < t0) { b.show(0); return; }
        const k1 = P(lt, t0, t0 + 1.1), k2 = P(lt, t0 + 1.1, t0 + 1.6);
        const tp = s.tilePos(i), gateP = [-4.8, Y - 0.18, 4], tail = [-9.2 - i * 0.62, Y - 0.18, 4];
        if (k1 < 1) { b.at(...arcP([tp[0], tp[1] + 0.3, tp[2]], gateP, eIO(k1), 2)).face(-Math.PI / 2).tint(PAL.pink).show(eBack(P(k1, 0, 0.2))); return; }
        if (k2 < 1) usOpen = Math.max(usOpen, pulse(k2, 0, 1, 0.2));
        const x = lerp(gateP[0], tail[0], eIO(k2)), dropOff = tail[0] < -17.3 ? (tail[0] + 17.3) * 0.6 : 0;
        b.at(x, Y - 0.18 + (k2 >= 1 ? dropOff : 0), 4 + (i % 2 ? 0.35 : -0.35)).face(-Math.PI / 2).tint(won > 0.5 ? PAL.cyan : PAL.pink).show(1);
      });
      s.us.open(usOpen * 0.9).lamp(usOpen > 0.3 ? PAL.lime : PAL.indigo);
      s.seenL.show(pulse(lt, s.tSeen, s.tLen, 0.3)); s.usL.show(1 - up); s.qL.show(1 - up);
      s.qb.run(lt, 0.6);
      K.cam.shake(0.12 * pulse(lt, s.tGrow, s.tLen, 0.4) * (1 - won));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      let k = 0; for (let i = 0; i < s.NT; i++) if (lt >= s.T[i]) k = i;
      const qa = eOut(P(lt, s.tGrow - 0.2, s.tGrow + 0.4)) * out;
      if (qa > 0) { H.panel(40, 400, 440, 110, { accent: H.COL.pink, a: qa }); H.txt('Frontier', 66, 442, { size: 22, color: H.COL.mute, a: qa }); H.txt(`+${lt >= s.T[0] + 1.6 ? Math.min(k + 1, s.Q.length) : 0} calendar pages`, 66, 488, { size: 34, weight: 800, color: lt > s.tHalt ? H.COL.lime : '#ffd6f1', a: qa }); }
      const la = pulse(lt, s.tLen, s.tDepth + 0.2, 0.3) * out;
      H.card(40, 530, 440, { tag: 'URL LENGTH', title: 'Not too long: passes', lines: [[`${s.cal(k + 1)} · ${s.cal(k + 1).length} chars`, H.COL.mute]], color: H.COL.red, a: la, size: 22 });
      const ba = eOut(P(lt, s.tBud, s.tBud + 0.5)) * out;
      if (ba > 0) { const left = s.NB - s.T.filter((t, i) => i > s.n1 && lt >= t).length; H.card(40, 530, 440, { tag: 'BUDGET · ILLUSTRATIVE', title: left > 0 ? `${left} pages left` : 'Spent: stop this site', lines: [], color: left > 0 ? H.COL.amber : H.COL.lime, a: ba, size: 22 }); H.statBar(64, 660, 400, 'Budget', left / s.NB, { color: left > 0 ? H.COL.amber : H.COL.red, a: ba }); }
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const W = web(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = Array.from({ length: 12 }, () => place(K.root, bit({ color: PAL.cyan })));
      K.meta.stars[0].at = K.say('Loop:', -0.3); K.meta.stars[1].at = K.say('Dedup:', -0.3); K.meta.stars[2].at = K.say('Politeness:', -0.3);
      return { W, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(40, 52, p), lerp(30, 40, p), lerp(40, 50, p)], [0, lerp(0, 2, p), 0], 34);
      K.fx.dof(0.5, 0.35, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      webTick(s.W, lt, () => -10, 1);
      s.W.sp.forEach((sp, i) => { const a = (i / 3) * 6.283 + lt * 0.5; sp.at(Math.cos(a) * 4, Y + hop((lt * 1.6 + i * 0.3) % 1) * 0.8, Math.sin(a) * 4 + 1).face(a + Math.PI).walk(lt * 3, 1).show(1); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 12; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const e = s.W.E[i % s.W.E.length], u = ((lt * 0.15 + i * 0.37) % 1), q = e.bm.at(u); b.at(q.x, q.y - 0.3, q.z).face(0).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── Frontier 两层机器（frontier 场景用） ─────────
function frontierRig(K) {
  const r = K.root, F = {};
  F.pz = place(r, towerS({ w: 2.6, d: 2.6, h: 3.4, color: 0x463a7e, seed: 311 }), -12.4, Y, -1.4);
  F.pzL = place(r, label('Prioritizer', { size: 0.6, color: '#ecebff', border: PAL.amber }), -12.4, Y + 5.4, -1.4);
  F.FZ = [-3.6, 0, 3.6]; const FC = [PAL.amber, PAL.cyan, PAL.indigo];
  F.fb = F.FZ.map((z, i) => belt(r, -5.8, z, 6, { color: FC[i], w: 2.0 }));
  F.wh = wheel(1.6, [[0.6, PAL.amber], [0.3, PAL.cyan], [0.1, PAL.indigo]]); place(r, F.wh, -0.4, Y, -0.2);
  F.rt = place(r, gate({ w: 3.0, h: 3.0, color: PAL.indigo, bars: 3 }), 2.6, Y, 0); F.rt.g.rotation.y = Math.PI / 2;
  F.BZ = [-3.6, 0, 3.6]; const BH = ['a', 'b', 'c'];
  F.bb = F.BZ.map((z, i) => belt(r, 6.8, z, 5, { color: HOST[BH[i]], w: 2.0 }));
  F.sp = F.BZ.map((z, i) => place(r, spider({ color: HOST[BH[i]], scale: 1.0 })));
  F.home = F.BZ.map((z) => [11.2, Y, z]);
  F.gF = place(r, label(PORTRAIT ? 'Front · who first' : 'Front queues · priority: who first', { size: 0.66, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -6.4, Y + 2.4, -5.8);
  F.gB = place(r, label(PORTRAIT ? 'Back · when' : 'Back queues · politeness: when', { size: 0.66, color: '#cff6ff', bg: 'rgba(10,40,60,0.88)', border: PAL.cyan }), 7.0, Y + 2.4, -5.8);
  F.lbl = [['Selector', -0.4, -2.6], ['Router', 2.6, 2.6]].map(([t, x, z]) => place(r, label(t, { size: 0.56, color: '#ecebff', border: PAL.indigo }), x, Y + 3.8, z));
  // 静置的队列内容
  F.fill = [];
  const fpat = [['b', 'a'], ['c', 'a', 'b'], ['a', 'c']], bpat = [['a', 'a'], ['b'], ['c', 'c']];
  fpat.forEach((row, li) => row.forEach((h, k) => F.fill.push({ b: place(r, bit({ color: HOST[h], scale: 0.9 })), x: -3.4 - k * 1.05 - (li === 0 ? 1.05 : 0), z: F.FZ[li], h })));
  bpat.forEach((row, li) => row.forEach((h, k) => F.fill.push({ b: place(r, bit({ color: HOST[h], scale: 0.9 })), x: 8.8 - k * 1.05 - (li === 1 ? 1.05 : 0), z: F.BZ[li], h })));
  return F;
}
function frontierTick(F, lt, { front, back }) {
  F.fb.forEach((b) => b.run(lt, 0.5)); F.bb.forEach((b) => b.run(lt, 0.5)); F.pz.blink(lt);
  F.gF.show(front); F.gB.show(back); F.pzL.show(front); F.lbl[0].show(front); F.lbl[1].show(back);
  F.fill.forEach((f, i) => f.b.at(f.x, Y + 0.42 + Math.max(0, Math.sin(lt * 2 + i)) * 0.06, f.z).face(Math.PI / 2).tint(HOST[f.h]).show(1));
}

// ───────── 音效节拍 ─────────
scenes.title.cues = (K, s) => [[s.tS, 'rise', 0.6], [s.tW, 'chime', 0.5]];
scenes.brief.cues = (K, s) => [...s.L.filter((r, i) => r.kind !== 'html').map((r) => [r.t + 1.7, 'deny', 0.5]), [s.tPeak, 'ff', 0.5], [s.tPB, 'chime', 0.5]];
scenes.pipe.cues = (K, s) => [[s.tSeed, 'drop', 0.6], [s.tTake + 1.4, 'pop', 0.5], [s.tDns, 'packet', 0.6], [s.tDns + 0.9, 'packet', 0.5], [s.tGo[0], 'jump', 0.6], [s.tGo[1], 'jump', 0.5], [s.tGo[0] + 1.95, 'coin', 0.5], [s.tBad + 0.25, 'deny', 0.7], [s.tOk + 0.3, 'pass', 0.6]];
scenes.extract.cues = (K, s) => [[s.tPass + 0.2, 'pass', 0.5], [s.tStore + 0.7, 'drop', 0.5], [s.tPick, 'pop', 0.7], [s.tFilt + 0.85, 'deny', 0.6], [s.tSeen, 'deny', 0.6], [s.tNew, 'pass', 0.5], [s.tLoop, 'rise', 0.7], [s.tNet, 'chime', 0.6]];
scenes.bfs.cues = (K, s) => [[s.tL0, 'pop', 0.5], [s.tL1, 'chime', 0.5], [s.tL2, 'chime', 0.5], [s.tL3, 'chime', 0.5], [s.tD, 'drop', 0.6], [s.tImp, 'coin', 0.5]];
scenes.dedup.cues = (K, s) => [[s.tA + 1.7, 'pass', 0.5], [s.tDl, 'pop', 0.5], [s.tHash, 'select', 0.6], [s.tCmp + 1.0, 'pass', 0.5], [s.tDup, 'deny', 0.7], [s.tAllow, 'pass', 0.6], [s.tAllow + 2.6, 'chime', 0.5]];
scenes.frontier.cues = (K, s) => [[s.tF - 0.4, 'select', 0.5], [s.tB - 0.5, 'tick', 0.6], [s.tB + 0.7, 'pass', 0.5], [s.tW + 0.2, 'jump', 0.6]];
scenes.stampede.cues = (K, s) => [[s.tR + 0.3, 'jump', 0.7], [s.tR + 1.4, 'impact', 0.8], [s.tX, 'impact', 0.7], [s.tM + 0.3, 'jump', 0.7], [s.tM + 1.6, 'impact', 0.9]];
scenes.polite.cues = (K, s) => [...Object.values(s.trips).flat().map((t) => [t + 0.3, 'jump', 0.35]), [s.tMap, 'select', 0.5], [s.tRob, 'chime', 0.5]];
scenes.prio.cues = (K, s) => [...s.spins.flatMap((sv) => [[sv.t - 0.8, 'tick', 0.4], [sv.t, 'select', 0.55]]), [s.tNo, 'lock', 0.6]];
scenes.trap.cues = (K, s) => [...s.T.slice(1).map((t) => [t, 'tick', 0.35]), [s.tDepth, 'shield', 0.7], [s.tBud, 'coin', 0.6], [s.tStop, 'lock', 0.8]];
