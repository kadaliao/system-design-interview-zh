// Level 18 · Google Maps (English)
import { THREE, PAL, V, island, tower, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, noise1, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 18, title: 'Google Maps', en: 'Google Maps', quest: 'Slice the World, Find the Way',
  objectives: ['Fetch only on-screen tiles', 'Never search the whole world', 'Reroute only those affected'],
  stars: [{ word: 'Tiles', sub: 'Image views, routing computes' }, { word: 'Hierarchy', sub: 'Long trips go high first' }, { word: 'Rerouting', sub: 'Notify only the affected' }],
  events: [
    { type: 'achieve', text: 'Item: Image Tiles', at: ['tiles', 'so the total grows fourfold', 0.4] },
    { type: 'objective', idx: 0, at: ['viewport', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Global Road Network', at: ['graph', 'Watch out, here comes the boss', 0.2] },
    { type: 'defeat', text: 'Global Road Network', at: ['rtile', 'The rest are never touched', 0.6] },
    { type: 'achieve', text: 'Item: Routing Tiles', at: ['rtile', 'Memory and bandwidth', 0.2] },
    { type: 'warn', text: 'Long trip: too many tiles', at: ['hier', 'too many small tiles', 0] },
    { type: 'achieve', text: 'Item: Hierarchy', at: ['hier', 'Near the end', 0.4] },
    { type: 'objective', idx: 1, at: ['hier', 'vEnd', 0.3] },
    { type: 'achieve', text: 'Route Delivered', at: ['nav', 'picks routes', 0.4] },
    { type: 'boss', text: 'Boss: Sudden Accident', at: ['reroute', 0.5] },
    { type: 'defeat', text: 'Sudden Accident', at: ['reroute', 'Everyone else', 0.1] },
    { type: 'warn', text: 'Trap: Coarse False Alarm', at: ['coarse', 'the route actually passes', 0] },
    { type: 'objective', idx: 2, at: ['coarse', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const out = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const red = { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red };
const good = { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime };
const warm = { color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber };

// ───────── 纹理：世界地图（最小缩放级别 = 整个世界）与路网 ─────────
const CONT = [[0.22, 0.30, 0.15, 1], [0.27, 0.70, 0.11, 2], [0.57, 0.27, 0.18, 3], [0.60, 0.65, 0.12, 4], [0.84, 0.73, 0.085, 5], [0.85, 0.35, 0.09, 6], [0.44, 0.87, 0.05, 7], [0.74, 0.09, 0.05, 8]];
function blob(p, cx, cy, r, s) {
  for (let k = 0; k <= 128; k++) {
    const a = (k / 128) * Math.PI * 2, rr = r * (1 + 0.22 * Math.sin(3 * a + s * 1.7) + 0.13 * Math.sin(5 * a + s * 2.9) + 0.07 * Math.sin(9 * a + s * 0.7));
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.9; k ? p.lineTo(px, py) : p.moveTo(px, py);
  }
  p.closePath();
}
const WORLD = canvasTex(2048, 2048, (x, S) => {
  const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#14205a'); g.addColorStop(1, '#1b2c6e'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(120,160,255,0.10)'; x.lineWidth = 2;
  for (let i = 1; i < 16; i++) { x.beginPath(); x.moveTo((i * S) / 16, 0); x.lineTo((i * S) / 16, S); x.moveTo(0, (i * S) / 16); x.lineTo(S, (i * S) / 16); x.stroke(); }
  const land = new Path2D(); for (const [cx, cy, r, s] of CONT) blob(land, cx * S, cy * S, r * S, s);
  x.lineWidth = 16; x.strokeStyle = 'rgba(201,162,122,0.95)'; x.stroke(land);
  x.fillStyle = '#2f6b5e'; x.fill(land);
  x.save(); x.clip(land);
  for (let i = 0; i < 90; i++) { const px = rnd(i * 3 + 1) * S, py = rnd(i * 3 + 2) * S, r = 24 + rnd(i * 3 + 3) * 70; x.fillStyle = i % 3 ? 'rgba(74,156,112,0.55)' : 'rgba(126,112,176,0.5)'; x.beginPath(); x.ellipse(px, py, r, r * 0.7, rnd(i) * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 18; i++) { const px = rnd(i * 5 + 40) * S, py = rnd(i * 5 + 41) * S, r = 10 + rnd(i * 5 + 42) * 26; x.fillStyle = '#2b4f9e'; x.beginPath(); x.ellipse(px, py, r, r * 0.6, rnd(i + 9) * 3, 0, 7); x.fill(); }
  x.lineCap = 'round';
  for (let k = 0; k < 2; k++) for (let i = 0; i < S / 24; i++) {
    const p = i * 24 + 12; x.beginPath();
    for (let q = 0; q <= 40; q++) { const t = (q / 40) * S, j = noise1(q * 0.6 + i * 3.7, k + 9) * 7; if (k) x.lineTo(p + j, t); else x.lineTo(t, p + j); }
    const art = i % 4 === 0; x.strokeStyle = art ? 'rgba(240,226,180,0.55)' : 'rgba(220,214,255,0.2)'; x.lineWidth = art ? 3 : 1.6; x.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const [a, b] = [CONT[i % CONT.length], CONT[(i * 3 + 1) % CONT.length]];
    const ax = a[0] * S + (rnd(i) - 0.5) * a[2] * S, ay = a[1] * S + (rnd(i + 1) - 0.5) * a[2] * S, bx = a[0] * S + (rnd(i + 2) - 0.5) * a[2] * S * 1.6, by = a[1] * S + (rnd(i + 3) - 0.5) * a[2] * S * 1.6;
    x.beginPath(); x.moveTo(ax, ay); x.bezierCurveTo(ax + (rnd(i + 4) - 0.5) * 400, ay + (rnd(i + 5) - 0.5) * 400, bx + (rnd(i + 6) - 0.5) * 400, by, bx, by);
    x.strokeStyle = 'rgba(60,30,10,0.6)'; x.lineWidth = 11; x.stroke(); x.strokeStyle = '#ffc04d'; x.lineWidth = 6; x.stroke(); void b;
  }
  for (const [cx, cy, r] of CONT) for (let i = 0; i < 60; i++) { const a = rnd(i * 7 + cx * 99) * 6.28, d = Math.pow(rnd(i * 11 + cy * 77), 2) * r * S * 0.5; x.fillStyle = `rgba(255,226,160,${0.5 + rnd(i) * 0.5})`; x.fillRect(cx * S + Math.cos(a) * d, cy * S + Math.sin(a) * d, 6, 6); }
  x.restore();
});
/** 路网纹理：step 越小越细；hw = 高速条数 */
function roadTex(w, h, { step = 40, hw = 2, seed = 1, base = '#1d2050', streets = 0.5 } = {}) {
  return canvasTex(w, h, (x) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 9000; i++) { x.fillStyle = rnd(i + seed) < 0.5 ? 'rgba(60,140,110,0.28)' : 'rgba(140,120,200,0.18)'; const s2 = step * (0.6 + rnd(i * 3 + seed) * 1.2); x.fillRect(rnd(i * 5 + seed) * w, rnd(i * 7 + seed) * h, s2, s2 * 0.8); }
    x.lineCap = 'round';
    if (streets > 0) for (let k = 0; k < 2; k++) for (let p = step / 2; p < (k ? w : h); p += step) {
      x.beginPath(); const L = k ? h : w;
      for (let q = 0; q <= 24; q++) { const t = (q / 24) * L, j = noise1(q * 0.7 + p * 0.13, seed + k) * step * 0.12; if (k) x.lineTo(p + j, t); else x.lineTo(t, p + j); }
      x.strokeStyle = `rgba(205,210,255,${streets})`; x.lineWidth = 2.4; x.stroke();
    }
    for (let i = 0; i < hw; i++) {
      const y0 = h * (0.2 + 0.6 * rnd(i * 13 + seed)), y1 = h * (0.2 + 0.6 * rnd(i * 17 + seed + 1));
      x.beginPath(); x.moveTo(-10, y0); x.bezierCurveTo(w * 0.35, y0 + (rnd(i + seed) - 0.5) * h * 0.5, w * 0.65, y1 + (rnd(i + seed + 2) - 0.5) * h * 0.5, w + 10, y1);
      x.strokeStyle = 'rgba(50,25,8,0.7)'; x.lineWidth = 16; x.stroke(); x.strokeStyle = '#ffc04d'; x.lineWidth = 9; x.stroke();
    }
  });
}

// ───────── 道具 ─────────
/** 地图瓦片：深色底座 + 贴图顶面（按 UV 切出世界的一块）+ 发光边 */
function mapTile(size, tex, u0, v0, du, dv, { edge = PAL.cyan, th = 0.32 } = {}) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(size, th, size, 2, Math.min(0.08, th / 3)), mat(0x1c1d3a, { rough: 0.5, clearcoat: 0.6 })); base.position.y = th / 2; g.add(base);
  const geo = new THREE.PlaneGeometry(size * 0.96, size * 0.96), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * du, 1 - v0 - dv + uv.getY(i) * dv);
  const m = new THREE.MeshBasicMaterial({ map: tex });
  const top = new THREE.Mesh(geo, m); top.rotation.x = -Math.PI / 2; top.position.y = th + 0.01; g.add(top);
  const em = glowMat(edge, 1.4), e = size / 2;
  for (const [sx, sz, lw, ld] of [[0, e, size, 0.07], [0, -e, size, 0.07], [e, 0, 0.07, size], [-e, 0, 0.07, size]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.07, ld), em); b.position.set(sx, th + 0.02, sz); g.add(b); }
  const o = {
    g, m, em,
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    lit(k) { m.color.setScalar(0.12 + 0.88 * clamp(k)); return o; },
    edge(c, k = 1.4) { setGlow(em, c, k); return o; },
  };
  return o;
}
/** 定位图钉 */
function pin(color = PAL.red, s = 1) {
  const g = new THREE.Group(), m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.25, clearcoat: 1 });
  const head = mesh(new THREE.SphereGeometry(0.55, 24, 16), m); head.position.y = 1.75; g.add(head);
  const cone = mesh(new THREE.ConeGeometry(0.42, 1.3, 20), m); cone.rotation.x = Math.PI; cone.position.y = 0.95; g.add(cone);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glowMat(0xffffff, 1.6)); dot.position.set(0, 1.8, 0.42); g.add(dot);
  g.add(floorGlow(color, 2.4, 0.8)); g.scale.setScalar(s);
  return { g, m, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k * s)); }, color(c) { m.color.set(c); m.emissive.set(c); } };
}
/** 手机 */
function phone(s = 1) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(2.4, 4.2, 0.4, 4, 0.3), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 3.7), new THREE.MeshBasicMaterial({ map: WORLD })); scr.position.z = 0.21; g.add(scr);
  const uv = scr.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.12 + uv.getX(i) * 0.2, 0.55 + uv.getY(i) * 0.33);
  g.children.forEach((m) => (m.position.y += 2.1)); g.scale.setScalar(s);
  return { g, scr };
}
/** 数据包 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), glowMat(color, 2.4)); g.add(c); g.add(halo(color, s * 4, 0.8));
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return this; } };
}
/** 平面发光框（屏幕取景框 / 父瓦片范围） */
function frame(w, d, color, k = 2.2, fill = 0.08) {
  const g = new THREE.Group(), em = glowMat(color, k);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.12], [0, -d / 2, w, 0.12], [w / 2, 0, 0.12, d], [-w / 2, 0, 0.12, d]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(lw + 0.12, 0.12, ld), em); b.position.set(sx, 0, sz); g.add(b); }
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), glowMat(color, 0.5, { opacity: fill, additive: true, side: THREE.DoubleSide })); f.rotation.x = -Math.PI / 2; g.add(f);
  return { g, em, f, show(s) { g.visible = s > 0.01; g.scale.set(Math.max(0.001, s), 1, Math.max(0.001, s)); return this; }, color(c, kk = k) { setGlow(em, c, kk); setGlow(f.material, c, 0.5); return this; } };
}
/** 带地图贴面的大浮岛顶 */
function texDisc(r, tex, y) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.55, 0.55, 0.6) })); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; }

// ───────── 路网（节点 = 路口，边 = 道路）：实例化绘制，每帧由函数重设 ─────────
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _S = V(), _A = V(), _B = V(), _D = V(), _X = V(1, 0, 0), _C = new THREE.Color();
function roadNet(root, { cols = 28, rows = 20, sp = 1.2, seed = 3 } = {}) {
  const N = cols * rows, base = [], E = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; base.push([(c - (cols - 1) / 2) * sp + (rnd(seed * 100 + i) - 0.5) * 0.4 * sp, (r - (rows - 1) / 2) * sp + (rnd(seed * 200 + i) - 0.5) * 0.4 * sp, c, r]); }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (c < cols - 1 && rnd(seed * 300 + i) > 0.09) E.push([i, i + 1]);
    if (r < rows - 1 && rnd(seed * 400 + i) > 0.09) E.push([i, i + cols]);
  }
  const nIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  const eIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.06, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), E.length);
  root.add(nIM, eIM); nIM.frustumCulled = false; eIM.frustumCulled = false;
  const adj = Array.from({ length: N }, () => []);
  for (const [a, b] of E) { const w = Math.hypot(base[a][0] - base[b][0], base[a][1] - base[b][1]); adj[a].push([b, w]); adj[b].push([a, w]); }
  const o = {
    N, E, base, adj, cols, rows, nIM, eIM,
    /** pos(i) → [x,y,z]；ncol(i) → [hex, 强度, 缩放]；ecol(k,a,b) → [hex, 强度] 或 null（隐藏） */
    set(pos, ncol, ecol) {
      const PS = [];
      for (let i = 0; i < N; i++) {
        const p = pos(i); PS.push(p); const [c, k, s] = ncol(i);
        _S.setScalar(Math.max(0.001, s)); _Q.identity(); _A.set(p[0], p[1], p[2]); _M.compose(_A, _Q, _S); nIM.setMatrixAt(i, _M); nIM.setColorAt(i, _C.set(c).multiplyScalar(k));
      }
      E.forEach(([a, b], k) => {
        const ec = ecol(k, a, b); _A.set(...PS[a]); _B.set(...PS[b]);
        if (!ec) { _S.setScalar(0.0001); _M.compose(_A, _Q.identity(), _S); eIM.setMatrixAt(k, _M); eIM.setColorAt(k, _C.set(0)); return; }
        _D.subVectors(_B, _A); const len = _D.length(); _D.normalize(); _Q.setFromUnitVectors(_X, _D); _S.set(len, 1, 1); _A.add(_B).multiplyScalar(0.5);
        _M.compose(_A, _Q, _S); eIM.setMatrixAt(k, _M); eIM.setColorAt(k, _C.set(ec[0]).multiplyScalar(ec[1]));
      });
      nIM.instanceMatrix.needsUpdate = true; eIM.instanceMatrix.needsUpdate = true; nIM.instanceColor.needsUpdate = true; eIM.instanceColor.needsUpdate = true;
      return PS;
    },
  };
  return o;
}
/** Dijkstra（确定性；allowed 限制可走节点） */
function dijkstra(net, s, allowed = null) {
  const N = net.N, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N); dist[s] = 0;
  for (;;) {
    let u = -1, best = Infinity; for (let i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0) break; done[u] = 1;
    for (const [v, w] of net.adj[u]) { if (allowed && !allowed(v)) continue; if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; } }
  }
  return { dist, prev, path(g) { const p = []; for (let v = g; v >= 0; v = prev[v]) p.unshift(v); return p[0] === s ? p : []; } };
}
const NET = { cols: 28, rows: 20, sp: 1.2, S: 10 * 28 + 3, G: 17 * 28 + 25 }; // 起点 (c3,r10)，终点 (c25,r17)

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      place(K.root, island({ r: 15, seed: 18, deco: true }), 0, 0, 0);
      const world = place(K.root, mapTile(19, WORLD, 0, 0, 1, 1, { edge: PAL.cyan }), 0, Y, 0);
      // 悬浮的瓦片金字塔（z0 / z1 / z2）
      const pyr = [];
      for (let L = 0; L < 3; L++) { const n = 2 ** L, s = 3.6 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pyr.push({ L, t: place(K.root, mapTile(s * 0.94, WORLD, i / n, j / n, 1 / n, 1 / n, { th: 0.18, edge: PAL.amber })), x: (i - (n - 1) / 2) * s, z: (j - (n - 1) / 2) * s }); }
      const p1 = place(K.root, pin(PAL.red, 1.1)), p2 = place(K.root, pin(PAL.lime, 1.1));
      const rt = beam([[-5.2, Y + 0.6, 3.6], [-2.5, Y + 0.6, 1.2], [0.5, Y + 0.6, 2.4], [3.2, Y + 0.6, -0.8], [5.6, Y + 0.6, -3.4]], { color: PAL.lime, r: 0.12, k: 2.2 }); K.root.add(rt.g);
      const cars = Array.from({ length: 5 }, (_, i) => place(K.root, bit({ color: [PAL.cyan, PAL.lime, PAL.amber][i % 3], scale: 0.7 })));
      return { world, pyr, p1, p2, rt, cars };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(-3, 0, p), lerp(3.5, 2.5, p), 0], lerp(-38, -12, p), lerp(34, 30, p), lerp(46, 40, p), 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.world.lit(1);
      s.pyr.forEach((r, i) => { const y = 5.2 + (2 - r.L) * 1.3 + Math.sin(lt * 1.2 + r.L) * 0.2; r.t.g.position.set(11 + r.x, y, -9 + r.z); r.t.g.rotation.y = lt * 0.15; r.t.show(eBack(P(lt, 0.6 + r.L * 0.5 + i * 0.02, 1.2 + r.L * 0.5 + i * 0.02))).lit(1); });
      s.p1.g.position.set(-5.2, Y + 0.3 + Math.sin(lt * 2) * 0.15, 3.6); s.p1.show(eBack(P(lt, 1.2, 1.8)));
      s.p2.g.position.set(5.6, Y + 0.3 + Math.sin(lt * 2 + 1) * 0.15, -3.4); s.p2.show(eBack(P(lt, 1.6, 2.2)));
      s.rt.draw(eOut(P(lt, 1.8, 4.5))).flow(lt * 0.8);
      s.cars.forEach((c, i) => { const u = ((lt * 0.07 + i / 5) % 1), q = s.rt.at(u), q2 = s.rt.at(Math.min(1, u + 0.01)); c.at(q.x, Y + 0.5 + hop((lt * 2 + i * 0.3) % 1) * 0.2, q.z).look(q2.x, q2.z).show(P(lt, 4, 4.6) * (u < 0.95 ? 1 : 0)); });
    },
  },

  // ───────── 全景：三条链路 ─────────
  three: {
    mood: 'calm', stage: 'Overview · Three Pipelines',
    build(K) {
      place(K.root, island({ r: 5.5, seed: 21, deco: false, top: 0x3b4f72 }), 0, 0, 12);
      const ph = place(K.root, phone(1), 0, Y, 12); ph.g.rotation.y = 0; ph.g.rotation.x = -0.15;
      // 左：位置上报 → Cassandra → Kafka → 下游
      place(K.root, island({ r: 5.5, seed: 22, deco: true }), -15, 0, 0);
      const cas = place(K.root, silo({ r: 1.7, h: 3.8, color: PAL.pink }), -15, Y, 0);
      place(K.root, island({ r: 4.2, seed: 23, deco: true }), -17, -0.4, -14);
      const down = [place(K.root, tower({ h: 4.5, w: 2.2, d: 2.2, color: 0x3b3f82, seed: 181 }), -18.5, Y - 0.4, -14.5), place(K.root, tower({ h: 3.5, w: 2.2, d: 2.2, color: 0x463a7e, seed: 182 }), -15.5, Y - 0.4, -13)];
      const pLoc = beam([[-1.2, Y + 3, 11.5], [-6, Y + 4.5, 8], [-11.5, Y + 3.2, 3], [-14.2, Y + 2.6, 1]], { color: PAL.cyan, r: 0.08, k: 1.6 });
      const pK = beam([[-15, Y + 4, 0], [-16.5, Y + 4.5, -6], [-17, Y + 3.2, -12]], { color: PAL.pink, r: 0.08, k: 1.6 });
      // 中：图像瓦片
      place(K.root, island({ r: 6, seed: 24, tiles: true }), 0, 0, -8);
      const stack = [];
      for (let L = 0; L < 3; L++) { const n = 2 ** L, s = 5 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) stack.push({ L, t: place(K.root, mapTile(s * 0.92, WORLD, i / n, j / n, 1 / n, 1 / n, { th: 0.2, edge: PAL.amber }), (i - (n - 1) / 2) * s, Y + 0.2 + (2 - L) * 1.6, -8 + (j - (n - 1) / 2) * s) }); }
      const pTile = beam([[0, Y + 4.4, 11.4], [0, Y + 6.5, 4], [0, Y + 5.8, -4]], { color: PAL.amber, r: 0.08, k: 1.6 });
      // 右：路由瓦片（小路网）
      place(K.root, island({ r: 6, seed: 25, deco: true }), 15, 0, 0);
      const rn = new THREE.Group(); place(K.root, rn, 15, Y + 0.05, 0);
      const net = roadNet(rn, { cols: 7, rows: 6, sp: 1.3, seed: 7 });
      const rpath = dijkstra(net, 0, null).path(41);
      const pR = beam(rpath.map((i) => [15 + net.base[i][0], Y + 0.45, net.base[i][1]]), { color: PAL.lime, r: 0.1, k: 2.2 });
      const pNav = beam([[1.2, Y + 3, 11.5], [6, Y + 4.5, 8], [11.5, Y + 3.2, 3], [13.6, Y + 2, 1.5]], { color: PAL.lime, r: 0.08, k: 1.6 });
      K.root.add(pLoc.g, pK.g, pTile.g, pR.g, pNav.g);
      const L1 = place(K.root, label('① Location · batched', { size: 0.75, color: '#cff6ff', border: PAL.cyan }), -8, Y + 6.6, 7);
      const Lc = place(K.root, label('Cassandra', { size: 0.65, color: '#ffe0f4', border: PAL.pink, font: MONO }), -15, Y + 5.6, 0);
      const Lk = place(K.root, label('Kafka → downstream', { size: 0.6, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), -16.5, Y + 6.2, -7);
      const L2 = place(K.root, label('② View · image tiles', { size: 0.75, color: '#ffe7b0', border: PAL.amber }), 0, Y + 6.6, -8);
      const L3 = place(K.root, label('③ Route · routing tiles', { size: 0.75, color: '#e6ffd6', border: PAL.lime }), 15, Y + 3.8, 0);
      // 位置点 → 攒成一批 → 上传
      const tB = K.say('Phones collect positions'), tUp = K.say('upload them together'), tC = K.say('write them into Cassandra'), tK = K.say('and Kafka streams');
      const batches = [{ t0: tB - 0.4, up: tUp - 0.1 }, { t0: tUp + 0.6, up: tK - 0.2 }];
      const dots = batches.map(() => Array.from({ length: 5 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glowMat(PAL.cyan, 2.2)); K.root.add(m); return m; }));
      const pks = batches.map(() => place(K.root, packet(PAL.cyan, 0.8)));
      const kp = Array.from({ length: 4 }, () => place(K.root, packet(PAL.pink, 0.4)));
      return { ph, cas, down, pLoc, pK, pTile, pR, pNav, stack, net, L1, Lc, Lk, L2, L3, batches, dots, pks, kp, tB, tUp, tC, tK, tTwo: K.say('The other two'), tView: K.say('Viewing the map'), tFind: K.say('Finding a route'), tQ: K.say('The book estimates') };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tTwo - 0.8, s.tTwo + 1.4));
      K.cam.set([lerp(-3, 0, k), lerp(15, 25, k), lerp(33, 40, k)], [lerp(-7.5, 0, k), lerp(3, 1.5, k), lerp(5.5, -1, k)], lerp(36, 38, k));
      K.fx.dof(0.5, 0.24, 2.0);
      s.pLoc.draw(eOut(P(lt, 0.6, 2.0))).flow(lt * 0.8); s.pK.draw(eOut(P(lt, s.tK - 0.4, s.tK + 0.8))).flow(lt * 0.8);
      s.L1.show(eOut(P(lt, 0.8, 1.4))); s.Lc.show(eOut(P(lt, s.tC - 0.2, s.tC + 0.3))); s.Lk.show(eOut(P(lt, s.tK - 0.2, s.tK + 0.3)));
      // 一批位置点
      let fill = 0.15;
      s.batches.forEach((b, bi) => {
        const pk = s.pks[bi];
        s.dots[bi].forEach((m, i) => {
          const ta = b.t0 + i * 0.32, merge = P(lt, b.up - 0.35, b.up);
          m.visible = lt > ta && lt < b.up; const pop = eBack(P(lt, ta, ta + 0.3));
          m.position.set(lerp(-1.6 + i * 0.8, 0, eIO(merge)), Y + 5.6 + hop(P(lt, ta, ta + 0.4)) * 0.4, 12.2); m.scale.setScalar(Math.max(0.001, pop * (1 - merge * 0.6)));
        });
        const u = P(lt, b.up, b.up + 1.6);
        if (lt > b.up && u < 1) { const q = s.pLoc.at(eIO(u)); pk.at(q.x, q.y + 0.4, q.z).show(eBack(P(lt, b.up, b.up + 0.3))); } else pk.show(0);
        if (lt > b.up + 1.6) fill += 0.3;
      });
      s.cas.fill(Math.min(0.85, fill)); s.cas.color(pulse(lt, s.batches[0].up + 1.5, s.batches[0].up + 2.2, 0.2) + pulse(lt, s.batches[1].up + 1.5, s.batches[1].up + 2.2, 0.2) > 0.3 ? PAL.white : PAL.pink);
      s.kp.forEach((p, i) => { const t0 = s.tK + 0.3 + i * 0.7, u = P(lt, t0, t0 + 1.3); if (u > 0 && u < 1) { const q = s.pK.at(u); p.at(q.x, q.y + 0.3, q.z).show(1); } else p.show(0); });
      for (const t of s.down) t.blink(lt);
      // 中、右两条链路
      const a2 = eOut(P(lt, s.tView - 0.3, s.tView + 0.5)), a3 = eOut(P(lt, s.tFind - 0.3, s.tFind + 0.5));
      s.pTile.draw(a2).flow(lt * 0.8); s.L2.show(a2);
      s.stack.forEach((r, i) => { r.t.lit(0.25 + 0.75 * a2).edge(PAL.amber, 0.5 + 1.2 * a2); r.t.g.position.y = Y + 0.2 + (2 - r.L) * 1.6 + a2 * Math.sin(lt * 1.5 + r.L) * 0.15; });
      s.pNav.draw(a3).flow(lt * 0.8); s.L3.show(a3); s.pR.draw(eOut(P(lt, s.tFind, s.tFind + 1.4))).flow(lt);
      s.net.set((i) => [s.net.base[i][0], 0.1, s.net.base[i][1]], () => [PAL.indigo, 0.6 + 1.2 * a3, 1], () => [0x8b8dfc, 0.35 + 0.5 * a3]);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tQ - 0.2, s.tQ + 0.4)) * (1 - eIn(P(lt, s.tTwo, s.tTwo + 0.5)));
      H.card(1330, 330, 530, { tag: 'LOCATION UPDATES', title: '~200K QPS', lines: [['Peak ~1M (book estimate)', H.COL.ink], ['Batching cuts request count', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 任务一：图像瓦片金字塔 ─────────
  tiles: {
    mood: 'action', stage: 'Objective 1 · Slice the World',
    build(K) {
      place(K.root, island({ r: 13, seed: 26, tiles: true }), 0, 0, 0);
      const S = 11, lv = [];
      for (let L = 0; L < 4; L++) { const n = 2 ** L, s = S / n, arr = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) arr.push({ i, j, t: place(K.root, mapTile(s * 0.985, WORLD, i / n, j / n, 1 / n, 1 / n, { th: 0.34, edge: PAL.amber })) }); lv.push({ n, s, arr }); }
      place(K.root, island({ r: 4.2, seed: 27, deco: false, top: 0x3b4f72 }), -16, -1.2, 9);
      const ph = place(K.root, phone(0.9), -16, Y - 1.2, 9); ph.g.rotation.y = 0.7;
      const dl = beam([[0, Y + 1, 3], [-6, Y + 5, 7], [-12, Y + 3.5, 9], [-15.4, Y + 1.8, 9]], { color: PAL.cyan, r: 0.1, k: 1.8 }); K.root.add(dl.g);
      const lPB = place(K.root, label('Whole world map ≈ 70 PB (book estimate)', { size: 0.75, ...warm }), 0, Y + 4.2, 0);
      const lNo = place(K.root, label('✕ Won\'t fit', { size: 0.8, ...red }), -16, Y + 4.4, 9);
      const lz = place(K.root, label('', { size: 0.85, color: '#ffffff', border: PAL.amber, font: MONO }), 0, Y + 3.2, 6.4);
      const cut = new THREE.Group(); K.root.add(cut);
      for (let k = 1; k < 8; k++) for (const ax of [0, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(ax ? 0.07 : S, 0.07, ax ? S : 0.07), glowMat(PAL.cyan, 3)); b.position.set(ax ? -S / 2 + (k * S) / 8 : 0, 0, ax ? 0 : -S / 2 + (k * S) / 8); cut.add(b); }
      const tPB = K.say('about seventy petabytes'), tNo = K.say('downloading the whole map is impossible'), tCut = K.say('we cut the world'), tZ0 = K.say('At the lowest zoom level'), tUp = K.say('Each zoom level up'), t4 = K.say('so the total grows');
      const tL = [tZ0, tUp + 0.6, tUp + 2.2, t4 + 0.6]; // 各级出现时刻
      return { lv, S, ph, dl, lPB, lNo, lz, cut, tPB, tNo, tCut, tZ0, tUp, t4, tL };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-7, 3, p), lerp(17, 15, p), lerp(22, 19, p)], [lerp(-3, 0.5, p), 1.4, lerp(1.5, 0.5, p)], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const cur = s.tL.reduce((c, t, i) => (lt >= t ? i : c), 0);
      s.lv.forEach((L, li) => {
        const t0 = s.tL[li], gapK = li === 0 ? 0 : eBack(P(lt, t0, t0 + 0.7)), on = li === cur;
        const gap = li === 0 ? 0 : 0.22 * L.n ** 0.15 * gapK;
        L.arr.forEach((r, k) => {
          if (!on) { r.t.show(0); return; }
          const x = (r.i - (L.n - 1) / 2) * (L.s + gap), z = (r.j - (L.n - 1) / 2) * (L.s + gap);
          const wave = li === 0 ? 0 : hop(P(lt, t0 + (r.i + r.j) * 0.03, t0 + 0.5 + (r.i + r.j) * 0.03)) * 0.8;
          r.t.g.position.set(x, Y + 0.05 + wave + (li === 0 ? hop(P(lt, s.tZ0, s.tZ0 + 0.8)) * 1.2 : 0), z); r.t.show(1).lit(1).edge(PAL.amber, li === 0 && lt < s.tZ0 ? 0.3 : (0.9 + 1.2 * pulse(lt, t0, t0 + 1.0, 0.2)) / (1 + li * 0.6));
        });
      });
      // 70 PB 下载失败
      const bad = P(lt, s.tNo, s.tNo + 0.5);
      s.dl.draw(eOut(P(lt, s.tPB + 0.2, s.tNo))).flow(lt * 1.2).color(bad > 0 ? PAL.red : PAL.cyan, 1.8).alpha(1 - P(lt, s.tCut, s.tCut + 0.6));
      s.lPB.show(eOut(P(lt, s.tPB - 0.3, s.tPB + 0.3)) * (1 - P(lt, s.tZ0 - 0.4, s.tZ0)));
      s.lNo.show(pulse(lt, s.tNo + 0.3, s.tZ0, 0.3));
      K.cam.shake(0.15 * pulse(lt, s.tNo + 0.2, s.tNo + 0.9, 0.15));
      // 切割线扫过
      const ck = P(lt, s.tCut, s.tCut + 1.4); s.cut.visible = ck > 0 && ck < 1; s.cut.position.set(0, Y + 0.45 + (1 - eOut(ck)) * 3, 0); s.cut.scale.set(1, 1, 1);
      s.cut.children.forEach((b) => setGlow(b.material, PAL.cyan, 3 * (1 - ck)));
      const n = s.lv[cur].n ** 2;
      s.lz.set(`z${cur} · ${n} tile${n > 1 ? 's' : ''}`, '#ffffff'); s.lz.g.position.set(0, Y + 2.4, s.S / 2 + 1.6 + cur * 0.25); s.lz.show(lt > s.tZ0 ? eBack(P(lt, s.tZ0, s.tZ0 + 0.4)) : 0);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tZ0 - 0.2, s.tZ0 + 0.4)) * out(lt, d);
      if (a <= 0) return;
      const rows = [['z0', 1, 'whole world · 256×256'], ['z1', 4, ''], ['z2', 16, ''], ['z3', 64, '']];
      H.panel(1380, 330, 470, 330, { accent: H.COL.amber, a });
      H.txt('ZOOM LEVELS', 1404, 372, { size: 20, weight: 800, f: H.DISP, color: H.COL.amber, ls: 3, a });
      rows.forEach(([z, n, note], i) => {
        const b = eOut(P(lt, s.tL[i], s.tL[i] + 0.4)) * a; if (b <= 0) return;
        H.txt(z, 1404, 428 + i * 54, { size: 30, weight: 800, f: H.MONO, color: H.COL.amber, a: b });
        H.txt(`${n}`, 1480, 428 + i * 54, { size: 30, weight: 800, a: b });
        if (note) H.txt(note, 1590, 428 + i * 54, { size: 22, color: H.COL.mute, a: b }); else if (i) H.txt('× 4', 1590, 428 + i * 54, { size: 24, weight: 700, color: H.COL.lime, a: b });
      });
      const c = eOut(P(lt, s.t4, s.t4 + 0.5)) * a;
      H.txt('Each level up: total × 4', 1404, 636, { size: 24, weight: 700, color: H.COL.lime, a: c });
    },
  },

  // ───────── 屏幕只要十几张 ─────────
  viewport: {
    mood: 'calm', stage: 'Objective 1 · Only What\'s On Screen',
    build(K) {
      place(K.root, island({ r: 14.5, seed: 28 }), 0, 0, 0);
      const n = 8, s = 2.3, tiles = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) tiles.push({ i, j, x: (i - 3.5) * s, z: (j - 3.5) * s, t: place(K.root, mapTile(s * 0.96, WORLD, i / n, j / n, 1 / n, 1 / n, { th: 0.28, edge: PAL.indigo }), (i - 3.5) * s, Y, (j - 3.5) * s) });
      place(K.root, island({ r: 4.5, seed: 29, deco: true }), 16, -1, -12);
      const cdn = place(K.root, tower({ h: 6.5, w: 3, d: 3, color: 0x2f3c74, seed: 183 }), 16, Y - 1, -12);
      const lcdn = place(K.root, label('CDN edge node', { size: 0.75, color: '#cff6ff', border: PAL.cyan }), 16, Y + 7.8, -12);
      const fr = place(K.root, frame(4 * s + 0.3, 3 * s + 0.3, PAL.cyan, 1.5, 0.0));
      const lscr = place(K.root, label('Screen: 4 × 3 = 12 tiles (illustrative)', { size: 0.65, color: '#cff6ff', border: PAL.cyan }), 0, 0, 0);
      const tId = K.say('into tile IDs'), tCdn = K.say('from the nearest CDN'), tPan = K.say('Drag right'), tCache = K.say('Everything else comes from the local cache');
      const view = (c0) => tiles.filter((r) => r.i >= c0 && r.i < c0 + 4 && r.j >= 3 && r.j < 6);
      const first = view(2), fetch = new Map();
      first.forEach((r, k) => fetch.set(r, tCdn + 0.2 + k * 0.14));
      tiles.filter((r) => r.i === 6 && r.j >= 3 && r.j < 6).forEach((r, k) => fetch.set(r, tPan + 0.9 + k * 0.2));
      const ids = first.map((r) => place(K.root, label(`3/${r.i}/${r.j}`, { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.8)', font: MONO }), r.x, Y + 1.0, r.z));
      const lc = place(K.root, label('Local cache ✓', { size: 0.7, ...good }), 0, 0, 0);
      const lnew = place(K.root, label('New column ← CDN', { size: 0.7, ...warm }), 6 * 0 + (6 - 3.5) * s, Y + 2.6, (6.4 - 3.5) * s);
      return { tiles, s, cdn, lcdn, fr, lscr, tId, tCdn, tPan, tCache, fetch, first, ids, lc, lnew, tCompat: K.say('once the numbering scheme') };
    },
    update(s, lt, d, K) {
      const pan = eIO(P(lt, s.tPan, s.tPan + 1.0)), c0 = 2 + pan;
      const fx = (c0 + 1.5 - 3.5) * s.s, fz = (4 - 3.5) * s.s;
      const p = eIO(P(lt, 0, d));
      K.cam.set([fx - 4, lerp(20, 18, p), fz + 17], [fx + 3, 1.0, fz - 4.5], 40);
      K.fx.dof(0.5, 0.26, 1.8);
      s.cdn.blink(lt);
      s.lcdn.show(eOut(P(lt, s.tCdn - 0.6, s.tCdn)));
      s.fr.g.position.set(fx, Y + 1.35, fz); s.fr.show(eOut(P(lt, 0.3, 1.0)));
      s.lscr.g.position.set(fx - 1.2, Y + 1.5, fz + 1.5 * s.s + 1.1); s.lscr.show(eOut(P(lt, 0.8, 1.4)) * (1 - P(lt, s.tPan - 0.4, s.tPan)));
      s.tiles.forEach((r) => {
        const tf = s.fetch.get(r);
        if (tf === undefined) { r.t.g.position.set(r.x, Y, r.z); r.t.show(1).lit(0.08).edge(PAL.indigo, 0.25); return; }
        const k = P(lt, tf, tf + 0.9);
        if (lt < tf) { r.t.g.position.set(r.x, Y, r.z); r.t.show(1).lit(0.08).edge(PAL.indigo, 0.25); return; }
        const src = V(16, Y + 6, -12), x = lerp(src.x, r.x, eIO(k)), z = lerp(src.z, r.z, eIO(k)), y = lerp(src.y, Y, eIO(k)) + hop(k) * 5;
        r.t.g.position.set(x, y, z); r.t.show(1).lit(0.3 + 0.7 * P(k, 0.6, 1));
        const inView = r.i >= Math.round(c0) && r.i < Math.round(c0) + 4, cached = lt > s.tCache - 0.3 && inView && r.i < 6;
        r.t.edge(cached ? PAL.lime : inView ? PAL.cyan : PAL.indigo, cached ? 1.4 + 0.8 * pulse(lt, s.tCache - 0.3, s.tCache + 1.5, 0.3) : inView ? 1.4 : 0.5);
      });
      s.ids.forEach((l, k) => l.show(pulse(lt, s.tId - 0.2 + k * 0.05, s.tCdn + 1.6, 0.25)));
      s.lc.g.position.set((4 - 3.5) * s.s, Y + 2.2, (4 - 3.5) * s.s); s.lc.show(pulse(lt, s.tCache - 0.2, s.tCompat - 0.2, 0.3));
      s.lnew.show(pulse(lt, s.tPan + 0.6, s.tCache + 0.4, 0.3));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tCompat - 0.2, s.tCompat + 0.4)) * out(lt, d);
      H.card(1330, 340, 530, { tag: 'TILE ID', title: 'z / x / y', lines: [['Client computes: stay compatible', H.COL.ink], ['Or server API: one extra request', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
    },
  },

  // ───────── 首领：全球路网 ─────────
  graph: {
    mood: 'boss', stage: 'Objective 2 · Find a Route',
    build(K) {
      place(K.root, island({ r: 22, seed: 30, deco: false, top: 0x283a5a }), 0, 0, 0);
      const ng = new THREE.Group(); place(K.root, ng, 0, Y + 0.05, 0);
      const net = roadNet(ng, NET);
      const D = dijkstra(net, NET.S), maxD = Math.max(...D.dist.filter((x) => x < Infinity));
      // 远处更多大陆：全球路网
      const far = [];
      const FT = roadTex(1024, 1024, { step: 28, hw: 4, seed: 5, base: '#22244e', streets: 0.45 });
      for (let i = 0; i < 7; i++) { const a = -2.6 + i * 0.75, r = 52 + rnd(i) * 14, R = 14 + rnd(i + 3) * 6; const g = new THREE.Group(); place(K.root, g, Math.cos(a) * r, -3 - rnd(i + 5) * 4, Math.sin(a) * r * 0.8 - 8); g.add(island({ r: R, seed: 40 + i, deco: false, top: 0x283a5a }).g); const disc = texDisc(R - 0.7, FT, 1.22); g.add(disc); far.push({ g, disc }); }
      const sv = place(K.root, tower({ h: 7, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 184 }), 0, Y, -17.5);
      const pS = place(K.root, pin(PAL.cyan, 0.9)), pG = place(K.root, pin(PAL.lime, 0.9));
      const lN = place(K.root, label('Intersection = node', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 0, 0, 0);
      const lE = place(K.root, label('Road = edge', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 0, 0, 0);
      const lW = place(K.root, label('The whole world\'s roads in memory', { size: 1.4, ...red }), 0, Y + 14, -6);
      const wv = place(K.root, ring(1, { color: PAL.amber, w: 0.025, k: 1.6 }), 0, Y + 0.2, 0);
      const tNode = K.say('Intersections are nodes'), tEdge = K.say('roads are edges'), tSrch = K.say('we search with'), tBoss = K.say('Watch out, here comes the boss'), tWave = K.say('ring by ring'), tBig = K.say('The bigger the graph');
      const tA = tSrch - 0.2, tEnd = K.vEnd - 0.2, spd = maxD / (tEnd - tA);
      return { net, D, maxD, far, sv, pS, pG, lN, lE, lW, wv, tNode, tEdge, tSrch, tBoss, tWave, tBig, tA, spd };
    },
    update(s, lt, d, K) {
      const boss = P(lt, s.tBoss - 0.3, s.tBoss + 0.6);
      K.fx.mood(0xff2244, 0.55 * boss + 0.12 * boss * Math.sin(lt * 2));
      const z = eIO(P(lt, s.tBig - 1.2, s.tBig + 3.2)), st = eIO(P(lt, 0, s.tSrch + 1));
      const sb = s.net.base[NET.S];
      K.cam.set([lerp(lerp(sb[0] - 6, sb[0] - 2, st), -10, z), lerp(lerp(9, 14, st), 62, z), lerp(lerp(sb[1] + 12, sb[1] + 18, st), 74, z)], [lerp(sb[0] + lerp(1, 6, st), 0, z), lerp(1.5, 0, z), lerp(sb[1], -6, z)], lerp(40, 42, z));
      K.fx.dof(0.5, lerp(0.24, 0.4, z), lerp(2.0, 1.0, z));
      const r = Math.max(0, (lt - s.tA) * s.spd);
      const ap = eOut(P(lt, 0.2, 1.6));
      let cnt = 0;
      s.net.set((i) => [s.net.base[i][0], 0.08, s.net.base[i][1]], (i) => {
        const dd = s.D.dist[i]; if (i === NET.S) return [PAL.cyan, 3, 1.6];
        if (i === NET.G) return [PAL.lime, 3, 1.6];
        if (dd <= r) { cnt++; const fr = r - dd < 1.4; return [fr ? 0xffffff : PAL.amber, fr ? 2.4 : 1.4, 1.1]; }
        return [PAL.indigo, 0.9, ap];
      }, (k, a, b) => { const on = Math.max(s.D.dist[a], s.D.dist[b]) <= r; return [on ? PAL.amber : 0x8b8dfc, on ? 1.0 : 0.45 * ap]; });
      s.wv.g.position.set(sb[0], Y + 0.15, sb[1]); s.wv.show(lt > s.tA && r < s.maxD * 0.6 ? r : 0); s.wv.color(PAL.amber, 1.6 * (1 - P(r, s.maxD * 0.3, s.maxD * 0.6)));
      s.pS.g.position.set(sb[0], Y, sb[1]); s.pS.show(eBack(P(lt, 0.5, 1.0)));
      const gb = s.net.base[NET.G]; s.pG.g.position.set(gb[0], Y, gb[1]); s.pG.show(eBack(P(lt, 0.7, 1.2)));
      const nb = s.net.base[NET.S - 1], eb = s.net.base[NET.S + 1].map((v, k) => (v + s.net.base[NET.S + 2][k]) / 2);
      s.lN.g.position.set(nb[0] + 1, Y + 1.6, nb[1] - 2.4); s.lN.show(pulse(lt, s.tNode - 0.2, s.tSrch + 0.6, 0.3));
      s.lE.g.position.set(eb[0] + 0.6, Y + 1.0, eb[1] + 1.4); s.lE.show(pulse(lt, s.tEdge - 0.2, s.tSrch + 0.6, 0.3));
      s.far.forEach((f, i) => { const k = P(lt, s.tBig + 0.6 + i * 0.25, s.tBig + 1.4 + i * 0.25); f.disc.material.color.setRGB(lerp(0.4, 1.4, k), lerp(0.4, 0.75, k), lerp(0.45, 0.4, k)); });
      const over = P(lt, s.tBig + 0.5, K.vEnd);
      s.sv.hot(over).load(0.5 + over * 0.6).blink(lt * (1 + over * 3));
      s.lW.show(eOut(P(lt, s.tBig + 1.2, s.tBig + 1.8)));
      K.cam.shake(0.25 * pulse(lt, s.tBoss, s.tBoss + 1.2, 0.2) + 0.12 * over);
      s.cnt = cnt;
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tWave - 0.2, s.tWave + 0.4)) * out(lt, d);
      if (a <= 0) return;
      const n = s.cnt ?? 0, over = P(lt, s.tBig + 0.5, d - 1);
      H.panel(1380, 560, 480, 170, { accent: H.COL.red, a });
      H.txt('Intersections expanded', 1404, 606, { size: 22, color: H.COL.mute, a });
      H.txt(over > 0.4 ? `${n} …and rising` : String(n), 1404, 652, { size: 38, weight: 800, f: H.MONO, color: over > 0.4 ? H.COL.red : H.COL.ink, a });
      H.statBar(1404, 706, 430, 'Memory', clamp(0.15 + 0.85 * P(n, 0, 560) + over * 0.3), { color: over > 0.3 ? H.COL.red : H.COL.amber, a });
    },
  },

  // ───────── 反击：路由瓦片 ─────────
  rtile: {
    mood: 'action', stage: 'Item · Routing Tiles',
    build(K) {
      const ng = new THREE.Group(); place(K.root, ng, 0, Y, 0);
      const net = roadNet(ng, NET);
      const TC = 7, TR = 5, ts = 4 * NET.sp;
      const tileOf = (i) => [Math.floor(net.base[i][2] / 4), Math.floor(net.base[i][3] / 4)];
      const route = [[0, 2], [1, 2], [2, 2], [3, 2], [3, 3], [4, 3], [5, 3], [5, 4], [6, 4]];
      const tKey = (c, r) => r * TC + c, rIdx = new Map(route.map(([c, r], k) => [tKey(c, r), k]));
      const D = dijkstra(net, NET.S, (v) => rIdx.has(tKey(...tileOf(v))));
      const path = D.path(NET.G);
      const slabs = [];
      for (let r = 0; r < TR; r++) for (let c = 0; c < TC; c++) { const m = mesh(new RoundedBoxGeometry(ts - 0.15, 0.5, ts - 0.15, 2, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }, true)); K.root.add(m); const f = frame(ts - 0.1, ts - 0.1, PAL.indigo, 1.0, 0.05); K.root.add(f.g); slabs.push({ c, r, m, f }); }
      const pS = place(K.root, pin(PAL.cyan, 0.9)), pG = place(K.root, pin(PAL.lime, 0.9));
      const tCut = K.say('Cut the road network'), tRef = K.say('let each tile keep references'), tGo = K.say('The search starts from the origin tile'), tOnly = K.say('It loads only'), tRest = K.say('The rest are never touched'), tMem = K.say('Memory and bandwidth');
      const tLoad = route.map((_, k) => tGo + 0.2 + k * ((tRest - tGo - 0.6) / route.length));
      const lCnt = place(K.root, label('', { size: 0.85, color: '#e6ffd6', border: PAL.lime, font: SANS }), 0, Y + 6, -9);
      const lRef = place(K.root, label('↔ neighbor references', { size: 0.65, ...warm }), 0, 0, 0);
      const lOff = place(K.root, label('not loaded', { size: 0.6, color: '#a9a6d6', bg: 'rgba(14,16,44,0.7)' }), 0, 0, 0);
      // 最终路线（瓦片拆开、加载后的位置：间隙 1.1，抬高到 y = Y + 0.5）
      const rb = beam((path.length > 1 ? path : [NET.S, NET.G]).map((i) => { const q = net.base[i]; const [c, r] = tileOf(i); return [q[0] + (c - 3) * 1.1, Y + 1.1, q[1] + (r - 2) * 1.1]; }), { color: PAL.cyan, r: 0.2, k: 3.0 }); K.root.add(rb.g);
      return { net, TC, TR, ts, tileOf, route, rIdx, tKey, D, path, slabs, pS, pG, tCut, tRef, tGo, tOnly, tRest, tMem, tLoad, lCnt, lRef, lOff, rb };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 2, p), lerp(30, 28, p), lerp(34, 33, p)], [lerp(-1, 2.5, p), 0, lerp(1, 2, p)], lerp(40, 44, p));
      K.fx.dof(0.5, 0.3, 1.6);
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, s.tRest, s.tRest + 1.5)));
      const split = eIO(P(lt, s.tCut, s.tCut + 1.2)), gap = 1.1 * split;
      const loadK = (c, r) => { const k = s.rIdx.get(s.tKey(c, r)); return k === undefined ? 0 : eBack(P(lt, s.tLoad[k], s.tLoad[k] + 0.5)); };
      const tilePos = (c, r) => { const l = loadK(c, r); return [(c - 3) * gap, -split * 1.2 + l * 1.6, (r - 2) * gap]; };
      const rest = P(lt, s.tRest, s.tRest + 0.8);
      s.slabs.forEach((t) => {
        const [ox, oy, oz] = tilePos(t.c, t.r), l = loadK(t.c, t.r);
        const cx = (t.c * 4 - 12) * NET.sp + ox, cz = (t.r * 4 - 8) * NET.sp + oz;
        t.m.position.set(cx, Y - 0.35 + oy, cz); t.m.visible = split > 0.02; t.m.scale.setScalar(Math.max(0.001, split));
        t.f.g.position.set(cx, Y + 0.0 + oy, cz); t.f.show(split); t.f.color(l > 0.05 ? PAL.lime : PAL.indigo, l > 0.05 ? 2.2 : 0.8 * (1 - rest * 0.6));
      });
      const tp = (i) => { const [c, r] = s.tileOf(i); const [ox, oy, oz] = tilePos(c, r); return [s.net.base[i][0] + ox, 0.1 + oy, s.net.base[i][1] + oz]; };
      const routeT = (i) => s.rIdx.has(s.tKey(...s.tileOf(i)));
      const PS = s.net.set(tp, (i) => {
        if (i === NET.S) return [PAL.cyan, 3, 1.6]; if (i === NET.G) return [PAL.lime, 3, 1.6];
        const [c, r] = s.tileOf(i), l = loadK(c, r);
        if (l > 0.05) { const k = s.rIdx.get(s.tKey(c, r)), lit = lt > s.tLoad[k] + 0.3; return [lit ? PAL.amber : PAL.indigo, lit ? 1.4 : 1.0, 1.1]; }
        return [PAL.indigo, lerp(0.9, 0.25, Math.max(split * 0.5, rest)), 1];
      }, (k, a, b) => {
        const ta = s.tileOf(a), tb = s.tileOf(b), cross = ta[0] !== tb[0] || ta[1] !== tb[1];
        const la = loadK(...ta) > 0.05, lb = loadK(...tb) > 0.05;
        if (cross) { if (split < 0.5) return [0x8b8dfc, 0.45]; const ref = pulse(lt, s.tRef - 0.2, s.tGo + 0.4, 0.3); return la && lb ? [PAL.lime, 2.2] : [PAL.amber, 0.25 + 1.6 * ref]; }
        return la && lb ? [PAL.amber, 0.9] : [0x8b8dfc, lerp(0.45, 0.12, Math.max(split * 0.4, rest))];
      });
      // 最终路线
      const rk = P(lt, s.tLoad[s.tLoad.length - 1] + 0.5, s.tLoad[s.tLoad.length - 1] + 2.0);
      s.rb.draw(eOut(rk)).flow(lt);
      const sp = PS[NET.S], gp = PS[NET.G];
      s.pS.g.position.set(sp[0], Y + sp[1], sp[2]); s.pS.show(1); s.pG.g.position.set(gp[0], Y + gp[1], gp[2]); s.pG.show(1);
      const nL = s.tLoad.filter((t) => lt >= t).length;
      s.lCnt.set(`Loaded ${nL} / 35 tiles`, nL ? '#e6ffd6' : '#cfd0ff'); s.lCnt.g.position.set(0, Y + 5.5, -14); s.lCnt.show(eOut(P(lt, s.tGo - 0.3, s.tGo + 0.3)));
      const rb = s.net.base[NET.S]; s.lRef.g.position.set(rb[0] + 3.2, Y + 1.6, rb[1] - 3.6); s.lRef.show(pulse(lt, s.tRef - 0.1, s.tGo + 0.6, 0.3));
      s.lOff.g.position.set(8.5, Y - 0.4, -9.6); s.lOff.show(eOut(P(lt, s.tRest - 0.2, s.tRest + 0.4)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tMem - 0.3, s.tMem + 0.3)) * out(lt, d);
      if (a <= 0) return;
      H.panel(1380, 560, 480, 170, { accent: H.COL.lime, a });
      H.txt('Only tiles on the way (illustrative)', 1404, 604, { size: 22, color: H.COL.mute, a });
      H.statBar(1404, 652, 430, 'Whole graph', 1, { color: H.COL.red, a: a * 0.7 });
      H.statBar(1404, 700, 430, 'Routing tiles', 9 / 35, { color: H.COL.lime, a });
    },
  },

  // ───────── 装备：分层 ─────────
  hier: {
    mood: 'action', stage: 'Item · Hierarchical Tiles',
    build(K) {
      const TX = [roadTex(1536, 512, { step: 22, hw: 1, seed: 11, streets: 0.55 }), roadTex(1536, 512, { step: 56, hw: 2, seed: 12, streets: 0.45 }), roadTex(1536, 512, { step: 200, hw: 3, seed: 13, streets: 0.0, base: '#232355' })];
      const LY = [0, 3.6, 7.2], LZ = [9, 0, -9], layers = [];
      for (let L = 0; L < 3; L++) {
        const s = 2 * 2 ** L, cols = 12 / 2 ** L, rows = Math.max(1, 4 / 2 ** L), arr = [];
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) arr.push({ i, j, x: -12 + (i + 0.5) * s, z: LZ[L] - 4 + (j + 0.5) * s, t: place(K.root, mapTile(s * 0.95, TX[L], i / cols, j / rows, 1 / cols, 1 / rows, { th: 0.3, edge: PAL.indigo }), -12 + (i + 0.5) * s, LY[L], LZ[L] - 4 + (j + 0.5) * s) });
        layers.push({ s, cols, rows, arr });
      }
      const names = [['Fine · streets', PAL.cyan], ['Middle', PAL.indigo], ['High · highways', PAL.amber]].map(([t, c], L) => place(K.root, label(t, { size: 0.7, color: '#ffffff', border: c }), -15.8, LY[L] + 0.6, LZ[L]));
      // 只用细层的路线：13 块
      const fine = []; for (let i = 0; i <= 5; i++) fine.push([i, 1]); for (let i = 5; i <= 11; i++) fine.push([i, 2]);
      // 分层路线（细 → 中 → 高 → 中 → 细）
      const pts = [[-11, LY[0] + 0.5, 8], [-10.5, LY[0] + 0.6, 6.5], [-10, LY[1] + 0.5, -1], [-8, LY[2] + 0.5, -8.5], [8, LY[2] + 0.5, -8.5], [10, LY[1] + 0.5, -1], [10.8, LY[0] + 0.6, 7.5], [11, LY[0] + 0.5, 10]];
      const rt = beam(pts.map((q, k) => (k === 2 || k === 5 ? [q[0], q[1] + 1.2, q[2]] : q)), { color: PAL.lime, r: 0.16, k: 2.6 }); K.root.add(rt.g);
      const fb = beam([...fine.map(([i, j]) => [-12 + (i + 0.5) * 2, 0.75, 9 - 4 + (j + 0.5) * 2])], { color: PAL.amber, r: 0.1, k: 2.0 }); K.root.add(fb.g);
      const car = place(K.root, bit({ color: PAL.lime, scale: 1.1 }));
      const pS = place(K.root, pin(PAL.cyan, 0.8), -11, 0.3, 8), pG = place(K.root, pin(PAL.lime, 0.8), 11, 0.3, 10);
      const tMany = K.say('too many small tiles'), tH = K.say('Second item'), tLv = K.say('pick a layer by distance'), tUp = K.say('For long hauls'), tDown = K.say('Near the end');
      const lHw = place(K.root, label('Like taking the highway', { size: 0.7, ...warm }), 0, LY[2] + 2.2, -9);
      const lMany = place(K.root, label('', { size: 0.85, ...red }), 2, 2.6, 4.5);
      return { layers, names, fine, rt, fb, car, pS, pG, tMany, tH, tLv, tUp, tDown, lHw, lMany, tRun: [tUp - 0.6, tDown + 2.2] };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 4, p), lerp(23, 21, p), lerp(34, 32, p)], [lerp(-1, 1, p), 1.6, 1.0], 40);
      K.fx.dof(0.5, 0.32, 1.6);
      const fineOn = (i, j) => { const k = s.fine.findIndex(([a, b]) => a === i && b === j); return k < 0 ? -1 : s.tMany + 0.2 + k * 0.18; };
      const fadeFine = P(lt, s.tH - 0.2, s.tH + 0.6);
      const [r0, r1] = s.tRun, u = eIO(P(lt, r0, r1));
      // 分层路线经过的瓦片：按车到达的时刻点亮
      const hierTiles = [[0, 0, 1, 0.0], [1, 0, 0, 0.22], [2, 0, 0, 0.35], [2, 1, 0, 0.5], [2, 2, 0, 0.62], [1, 5, 0, 0.78], [0, 11, 2, 0.98]];
      s.layers.forEach((Lr, L) => Lr.arr.forEach((r) => {
        const tf = L === 0 ? fineOn(r.i, r.j) : -1, fOn = tf > 0 && lt > tf ? 1 - fadeFine : 0;
        const h = hierTiles.find(([l, i, j]) => l === L && i === r.i && j === r.j), hOn = h && lt > s.tUp - 0.8 ? P(u, h[3] - 0.1, h[3]) : 0;
        r.t.show(eBack(P(lt, 0.2 + L * 0.4, 0.8 + L * 0.4))).lit(0.35 + 0.65 * Math.max(fOn, hOn, L === 2 ? 0.5 : 0.3));
        r.t.edge(hOn > 0.5 ? PAL.lime : fOn > 0.5 ? PAL.amber : PAL.indigo, hOn > 0.5 || fOn > 0.5 ? 2.2 : 0.7);
        r.t.g.position.y = [0, 3.6, 7.2][L] + (fOn > 0 ? 0.15 : 0) + hOn * 0.25;
      }));
      s.names.forEach((n, L) => n.show(eOut(P(lt, 0.6 + L * 0.4, 1.2 + L * 0.4))));
      s.fb.draw(eOut(P(lt, s.tMany + 0.2, s.tMany + 0.2 + 13 * 0.18))).flow(lt).alpha(1 - fadeFine);
      const nf = s.fine.filter(([i, j]) => lt > fineOn(i, j)).length;
      s.lMany.set(`Fine layer only: ${nf} tiles`); s.lMany.show(pulse(lt, s.tMany + 0.3, s.tH + 0.4, 0.3));
      s.rt.draw(lt > r0 ? Math.max(0.002, u) : 0).flow(lt);
      const q = s.rt.at(u), q2 = s.rt.at(Math.min(1, u + 0.01));
      s.car.at(q.x, q.y - 0.1 + hop((lt * 2.4) % 1) * 0.2, q.z).look(q2.x, q2.z).show(lt > r0 - 0.4 ? eBack(P(lt, r0 - 0.4, r0)) : 0);
      s.pS.show(eBack(P(lt, 0.6, 1.1))); s.pG.show(eBack(P(lt, 0.8, 1.3)));
      s.lHw.show(pulse(lt, s.tUp + 0.2, s.tDown + 0.4, 0.3));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tDown + 0.4, s.tDown + 1.0)) * out(lt, d);
      H.card(1330, 600, 530, { tag: 'HIERARCHY (ILLUSTRATIVE)', title: '13 fine tiles → 7 layered', lines: [['Same roads, several layers;', H.COL.mute], ['pick a layer by distance', H.COL.mute]], color: H.COL.lime, a, size: 22 });
    },
  },

  // ───────── 一次导航请求 ─────────
  nav: {
    mood: 'calm', stage: 'In Action · One Request',
    build(K) {
      const ST = { cli: [-18, 0, 10], geo: [-10, 0, 0], pl: [0, 0, 4], sp: [10, 0, -6], os: [19, -0.8, -14], eta: [13, 0, 6], rk: [4, 0, 15] };
      place(K.root, island({ r: 4, seed: 31, deco: false, top: 0x3b4f72 }), ...ST.cli);
      place(K.root, island({ r: 4.2, seed: 32 }), ...ST.geo); place(K.root, island({ r: 4.6, seed: 33, tiles: true }), ...ST.pl);
      place(K.root, island({ r: 4.6, seed: 34, tiles: true }), ...ST.sp); place(K.root, island({ r: 3.6, seed: 35, deco: false }), ...ST.os);
      place(K.root, island({ r: 4, seed: 36 }), ...ST.eta); place(K.root, island({ r: 4.4, seed: 37, tiles: true }), ...ST.rk);
      const user = place(K.root, bit({ color: PAL.cyan, scale: 1.4 }), -18, Y, 10);
      const geo = place(K.root, silo({ r: 1.4, h: 3, color: PAL.pink }), -10, Y, 0);
      const pl = place(K.root, tower({ h: 6, w: 3, d: 3, color: 0x3b3f82, seed: 185 }), 0, Y, 4);
      const spg = new THREE.Group(); place(K.root, spg, 10, Y + 0.05, -6);
      const net = roadNet(spg, { cols: 6, rows: 5, sp: 1.25, seed: 9 }); const Dn = dijkstra(net, 0), maxDn = Math.max(...Dn.dist.filter((x) => x < Infinity));
      const crates = Array.from({ length: 4 }, (_, i) => place(K.root, mapTile(1.3, WORLD, 0.3 + i * 0.05, 0.3, 0.05, 0.05, { th: 0.3, edge: PAL.indigo }), 18 + (i % 2) * 1.6, Y - 0.8 + Math.floor(i / 2) * 0.4, -14 + (i % 2 ? 0.4 : -0.6)));
      const fly = Array.from({ length: 3 }, () => place(K.root, mapTile(1.1, WORLD, 0.35, 0.35, 0.05, 0.05, { th: 0.25, edge: PAL.lime })));
      // ETA：钟面
      const clock = new THREE.Group(); place(K.root, clock, 13, Y + 3.2, 6);
      clock.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.3, 40), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 }))); clock.children[0].rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.09, 8, 48), glowMat(PAL.amber, 2.2)); clock.add(rim);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.08), glowMat(PAL.amber, 2.6)); hand.geometry.translate(0, 0.55, 0.2); clock.add(hand);
      const post = mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.8, 8), mat(0x2b2846)); post.position.set(13, Y + 0.9, 6); K.root.add(post);
      // 排序：三条候选路线
      const rkr = [[PAL.amber, -1.6], [PAL.lime, 0], [PAL.cyan, 1.6]].map(([c, dz], i) => { const b = beam([[1, Y + 0.4, 15 + dz], [3, Y + 0.4 + i * 0.1, 15 + dz * 1.3 - 0.8], [5.5, Y + 0.4, 15 + dz * 0.8 + 0.6], [7.5, Y + 0.4, 15 + dz * 0.4]], { color: c, r: 0.1, k: 2 }); K.root.add(b.g); return b; });
      const lt0 = (t, o) => place(K.root, label(t, o), 0, 0, 0);
      const L = {
        cli: lt0('1355 Market St → Disneyland', { size: 0.6, color: '#cff6ff', border: PAL.cyan }),
        geo: place(K.root, label('Geocoding', { size: 0.7, color: '#ffe0f4', border: PAL.pink }), -10, Y + 4.8, 0),
        pl: place(K.root, label('Route planner', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 0, Y + 8.4, 4),
        sp: place(K.root, label('Shortest path · A* variant', { size: 0.7, color: '#e6ffd6', border: PAL.lime }), 10, Y + 3.2, -6),
        os: place(K.root, label('Object storage · routing tiles', { size: 0.6, color: '#e0e1ff', bg: 'rgba(14,16,44,0.8)' }), 19, Y + 1.6, -14),
        eta: place(K.root, label('ETA · traffic + ML', { size: 0.65, ...warm }), 13, Y + 5.6, 6),
        rk: place(K.root, label('Ranker · preferences', { size: 0.7, color: '#cff6ff', border: PAL.cyan }), 4, Y + 3.2, 18),
        ll: lt0('(lat, lng)', { size: 0.6, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink, font: MONO }),
        toll: place(K.root, label('Toll road ✕', { size: 0.6, ...red }), 8.6, Y + 1.0, 13.6),
        etaV: place(K.root, label('~25 min (illustrative)', { size: 0.65, ...warm }), 13, Y + 0.4, 9),
      };
      const pk = place(K.root, packet(PAL.cyan, 0.7));
      const tGeo = K.say('The geocoding service'), tPl = K.say('The route planner'), tSP = K.say('the shortest-path service'), tETA = K.say('The ETA service'), tRk = K.say('Then the ranker'), tPick = K.say('picks routes'), tToll = K.say('like avoiding tolls');
      // 请求包的行程：[出发时刻, 起点, 终点, 颜色]
      const P3 = (k, y = 2.2) => [ST[k][0], Y + ST[k][1] + y, ST[k][2]];
      const legs = [[tGeo - 0.6, P3('cli'), P3('geo', 3.6), PAL.cyan], [tPl - 0.5, P3('geo', 3.6), P3('pl', 6.5), PAL.pink], [tSP - 0.3, P3('pl', 6.5), P3('sp', 1.5), PAL.indigo], [tETA - 0.9, P3('sp', 1.5), P3('pl', 6.5), PAL.lime], [tETA - 0.1, P3('pl', 6.5), P3('eta', 5.3), PAL.indigo], [tRk - 0.9, P3('eta', 5.3), P3('pl', 6.5), PAL.amber], [tRk - 0.1, P3('pl', 6.5), P3('rk', 1.2), PAL.indigo], [tPick - 0.2, P3('rk', 1.2), P3('cli'), PAL.lime]];
      const home = beam([[4, Y + 1, 15], [-6, Y + 5, 15], [-14, Y + 3, 12], [-17.5, Y + 1.2, 10.5]], { color: PAL.lime, r: 0.1, k: 2.2 }); K.root.add(home.g);
      return { user, geo, pl, net, Dn, maxDn, crates, fly, clock, hand, rkr, L, pk, legs, home, tGeo, tPl, tSP, tETA, tRk, tPick, tToll };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 4, p), lerp(25, 26, p), lerp(30, 31, p)], [lerp(-2, 2, p), 0, lerp(2, 3, p)], 40);
      K.fx.dof(0.5, 0.36, 1.4);
      s.pl.blink(lt);
      // 请求包
      let leg = null; for (const L of s.legs) if (lt >= L[0] && lt < L[0] + 0.9) leg = L;
      if (leg) { const k = eIO(P(lt, leg[0], leg[0] + 0.9)); s.pk.at(lerp(leg[1][0], leg[2][0], k), lerp(leg[1][1], leg[2][1], k) + hop(k) * 3, lerp(leg[1][2], leg[2][2], k)).show(1); s.pk.g.children[0].material.color.set(leg[3]).multiplyScalar(2.4); } else s.pk.show(0);
      // 客户端
      const done = P(lt, s.tPick + 0.7, s.tPick + 1.2);
      s.user.at(-18, Y + hop((lt * 1.5) % 1) * 0.15, 10).face(0.8).tint(done > 0 ? PAL.lime : PAL.cyan).show(1);
      s.L.cli.g.position.set(-18, Y + 2.6, 10); s.L.cli.show(eOut(P(lt, 0.4, 1.0)) * (1 - P(lt, s.tGeo - 0.6, s.tGeo - 0.2)));
      s.home.draw(eOut(done)).flow(lt);
      // 地理编码：地址 → 经纬度
      s.geo.color(pulse(lt, s.tGeo + 0.2, s.tGeo + 1.2, 0.2) > 0.3 ? PAL.white : PAL.pink); s.L.geo.show(eOut(P(lt, s.tGeo - 0.8, s.tGeo - 0.3)));
      s.L.ll.g.position.set(-10, Y + 6.6, 0); s.L.ll.show(pulse(lt, s.tGeo + 0.6, s.tPl + 0.6, 0.3));
      s.L.pl.show(eOut(P(lt, s.tPl - 0.6, s.tPl - 0.1)));
      // 最短路径：对象存储 → 取瓦片 → A* 展开
      s.L.sp.show(eOut(P(lt, s.tSP - 0.4, s.tSP + 0.1))); s.L.os.show(eOut(P(lt, s.tSP, s.tSP + 0.5)));
      s.crates.forEach((c) => c.lit(0.8));
      s.fly.forEach((f, i) => { const t0 = s.tSP + 0.6 + i * 0.25, k = P(lt, t0, t0 + 0.8); f.show(k > 0 && k < 1 ? 1 : 0).lit(1); f.g.position.set(lerp(18.5, 10 + (i - 1) * 1.4, eIO(k)), lerp(Y + 0.2, Y + 0.4, k) + hop(k) * 3, lerp(-14, -6 - 3.4, eIO(k))); });
      const ar = Math.max(0, (lt - s.tSP - 1.4) / 1.5) * s.maxDn;
      s.net.set((i) => [s.net.base[i][0], 0.08, s.net.base[i][1]], (i) => (s.Dn.dist[i] <= ar ? [PAL.lime, 2, 1.1] : [PAL.indigo, 0.8, 1]), (k, a, b) => (Math.max(s.Dn.dist[a], s.Dn.dist[b]) <= ar ? [PAL.lime, 1.2] : [0x8b8dfc, 0.4]));
      // ETA
      s.L.eta.show(eOut(P(lt, s.tETA - 0.4, s.tETA + 0.1)));
      s.hand.rotation.z = -Math.max(0, Math.min(lt - s.tETA, 2.2)) * 5;
      s.L.etaV.show(eOut(P(lt, s.tETA + 2.0, s.tETA + 2.5)));
      // 排序：收费路淘汰，选中一条
      s.L.rk.show(eOut(P(lt, s.tRk - 0.4, s.tRk + 0.1)));
      const tollK = P(lt, s.tToll + 0.3, s.tToll + 0.8), pick = P(lt, s.tPick - 0.3, s.tPick + 0.3);
      s.rkr.forEach((b, i) => { b.draw(eOut(P(lt, s.tRk + 0.1 + i * 0.2, s.tRk + 0.8 + i * 0.2))).flow(lt); b.color(i === 0 && tollK > 0 ? PAL.red : [PAL.amber, PAL.lime, PAL.cyan][i], i === 1 ? 2 + pick * 1.5 : 2 * (1 - pick * 0.7)); });
      s.L.toll.show(pulse(lt, s.tToll + 0.3, d - 0.4, 0.3));
    },
  },

  // ───────── 首领：突发事故 → 只给受影响的人重规划 ─────────
  reroute: {
    mood: 'boss', stage: 'Boss · Sudden Accident',
    build(K) {
      place(K.root, island({ r: 15, seed: 38, deco: true }), 0, 0, 0);
      const RT = roadTex(1024, 768, { step: 30, hw: 2, seed: 21, streets: 0.5 });
      const ts = 4.6, g = 0.35, tiles = [];
      const pos = (c, r) => [(c - 1.5) * (ts + g), (r - 1) * (ts + g)];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const [x, z] = pos(c, r); tiles.push({ c, r, id: r * 4 + c + 1, x, z, t: place(K.root, mapTile(ts, RT, c / 4, r / 3, 1 / 4, 1 / 3, { th: 0.3, edge: PAL.indigo }), x, Y, z) }); }
      const tl = tiles.map((t) => place(K.root, label(`r${t.id}`, { size: 0.55, color: '#dcdaff', bg: 'rgba(14,16,44,0.75)', font: MONO }), t.x - ts / 2 + 0.7, Y + 0.6, t.z - ts / 2 + 0.6));
      const ctr = (id, dx = 0, dz = 0) => { const t = tiles[id - 1]; return [t.x + dx, Y + 0.75, t.z + dz]; };
      const U = [
        { name: 'user_1', col: PAL.cyan, path: [1, 2, 3, 4], off: [0, -0.9], hit: true, alt: [1, 5, 6, 7, 3, 4] },
        { name: 'user_2', col: PAL.amber, path: [9, 10, 11, 12], off: [0, 0.6], hit: false },
        { name: 'user_3', col: PAL.pink, path: [5, 6, 2, 3], off: [0.7, 0.4], hit: true, alt: [5, 6, 7, 3] },
      ];
      const tAcc = K.say('When an accident hits'), tLook = K.say('looks up the users'), tRe = K.say('reroutes only them'), tWS = K.say('pushes the new route over WebSocket'), tOth = K.say('Everyone else');
      const pu = (t) => 0.04 + 0.1 * P(t, 0, tAcc) + 0.0 * t;
      U.forEach((u, k) => {
        u.b = beam(u.path.map((id) => ctr(id, u.off[0], u.off[1])), { color: u.col, r: 0.11, k: 2.0 }); K.root.add(u.b.g);
        u.bit = place(K.root, bit({ color: u.col, scale: 1.0 }));
        u.lab = place(K.root, label(u.name, { size: 0.6, color: '#ffffff', bg: 'rgba(14,16,44,0.8)', font: MONO }), 0, 0, 0);
        if (u.alt) {
          const st = u.b.at(pu(tRe)); const pts = [[st.x, st.y, st.z], ...u.alt.slice(1).map((id) => ctr(id, u.off[0] * 0.5, u.off[1] * 0.5 + 0.3))];
          u.nb = beam(pts, { color: PAL.lime, r: 0.13, k: 2.4 }); K.root.add(u.nb.g);
          u.ws = place(K.root, packet(PAL.lime, 0.55));
          u.warn = place(K.root, label('!', { size: 0.9, ...red }), 0, 0, 0);
        }
      });
      const srv = place(K.root, tower({ h: 6, w: 3, d: 3, color: 0x3b3f82, seed: 186 }), 0, Y, -11.8);
      const lws = place(K.root, label('WebSocket: push new route', { size: 0.7, ...good }), 0, Y + 8.4, -11.8);
      const boom = place(K.root, burst({ color: PAL.red, n: 36, spread: 3, up: 4 }), ctr(2)[0], Y + 0.5, ctr(2)[2]);
      const cone = new THREE.Group(); place(K.root, cone, ctr(2)[0] + 1, Y + 0.35, ctr(2)[2] - 0.8);
      for (let k = 0; k < 3; k++) { const c = mesh(new THREE.ConeGeometry(0.4, 1.1, 16), glowMat(PAL.red, 1.6)); c.position.set((k - 1) * 0.9, 0.55, (k % 2) * 0.5); cone.add(c); }
      const lAcc = place(K.root, label('⚠ Accident: r2', { size: 0.85, ...red }), ctr(2)[0] + 1.2, Y + 4.2, ctr(2)[2] - 1.5);
      const lOk = place(K.root, label('✓ Undisturbed', { size: 0.7, ...good }), 0, 0, 0);
      return { tiles, tl, U, srv, lws, boom, cone, lAcc, lOk, tAcc, tLook, tRe, tWS, tOth, pu, ts, tIdx: K.say('The system records') };
    },
    update(s, lt, d, K) {
      const win = P(lt, s.tOth, s.tOth + 1.5);
      K.fx.mood(0xff2244, (0.3 + 0.3 * P(lt, s.tAcc - 0.3, s.tAcc + 0.4)) * (1 - win));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 5, p), lerp(21, 19, p), lerp(25, 23, p)], [lerp(1.5, 2.5, p), 1, lerp(1, 0.5, p)], 40);
      K.fx.dof(0.5, 0.3, 1.6);
      const acc = P(lt, s.tAcc, s.tAcc + 0.4);
      s.tiles.forEach((t, i) => {
        const isAcc = t.id === 2, idxOn = pulse(lt, s.tIdx + 0.3, s.tAcc, 0.3);
        t.t.lit(isAcc && acc > 0 ? 0.6 : 0.85).edge(isAcc && acc > 0 ? PAL.red : PAL.indigo, isAcc && acc > 0 ? 2 + 1.5 * Math.abs(Math.sin(lt * 5)) : 0.7 + idxOn * 0.6);
        s.tl[i].show(eOut(P(lt, 0.4 + i * 0.04, 0.9 + i * 0.04)));
      });
      s.boom.play(P(lt, s.tAcc, s.tAcc + 1.0)); s.cone.visible = acc > 0; s.cone.scale.setScalar(Math.max(0.001, eBack(acc)));
      s.lAcc.show(eOut(P(lt, s.tAcc + 0.2, s.tAcc + 0.6)) * (1 - P(lt, s.tOth, s.tOth + 0.5)));
      K.cam.shake(0.3 * pulse(lt, s.tAcc, s.tAcc + 1.0, 0.15)); K.fx.flash(1, 0.2, 0.3, 0.2 * pulse(lt, s.tAcc, s.tAcc + 0.5, 0.12));
      s.srv.blink(lt);
      s.U.forEach((u) => {
        const look = u.hit ? P(lt, s.tLook + 0.3, s.tLook + 0.8) : 0, re = u.alt ? P(lt, s.tRe, s.tRe + 1.4) : 0;
        u.b.draw(eOut(P(lt, 0.3, 1.5))).flow(lt * 0.6).color(look > 0 ? PAL.red : u.col, 2.0).alpha(1 - re * 0.85);
        let q, q2;
        if (u.alt && lt > s.tRe) { u.nb.draw(eOut(re)).flow(lt); const v = 0.25 * P(lt, s.tRe + 1.2, d); q = u.nb.at(v); q2 = u.nb.at(v + 0.01); }
        else { if (u.nb) u.nb.draw(0); const v = s.pu(Math.min(lt, s.tRe)) + (u.alt ? 0 : 0.2 * P(lt, s.tAcc, d)); q = u.b.at(v); q2 = u.b.at(v + 0.01); }
        u.bit.at(q.x, q.y - 0.3 + hop((lt * 2 + u.off[0]) % 1) * 0.2, q.z).look(q2.x, q2.z).tint(look > 0 && re < 1 ? PAL.red : u.col, 0.35).show(eBack(P(lt, 0.4, 0.9)));
        u.lab.g.position.set(q.x, q.y + 1.5, q.z); u.lab.show(eOut(P(lt, 0.8, 1.3)) * (u.alt ? 1 - P(lt, s.tLook + 0.2, s.tLook + 0.5) : 1 - P(lt, s.tOth - 0.3, s.tOth)));
        if (u.alt) {
          u.warn.g.position.set(q.x, q.y + 1.7, q.z); u.warn.show(pulse(lt, s.tLook + 0.3, s.tRe + 1.4, 0.2));
          const wk = P(lt, s.tWS - 0.2 + (u.name === 'user_3' ? 0.35 : 0), s.tWS + 0.8 + (u.name === 'user_3' ? 0.35 : 0));
          if (wk > 0 && wk < 1) u.ws.at(lerp(0, q.x, eIO(wk)), lerp(Y + 7, q.y + 0.6, eIO(wk)) + hop(wk) * 3, lerp(-11.8, q.z, eIO(wk))).show(1); else u.ws.show(0);
        } else { s.lOk.g.position.set(q.x, q.y + 1.6, q.z); s.lOk.show(eOut(P(lt, s.tOth - 0.1, s.tOth + 0.4))); }
      });
      s.lws.show(pulse(lt, s.tWS - 0.3, d - 0.3, 0.3));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tIdx - 0.2, s.tIdx + 0.4)) * out(lt, d);
      if (a <= 0) return;
      const rows = [['user_1', ['r1', 'r2', 'r3', 'r4'], true, H.COL.cyan], ['user_2', ['r9', 'r10', 'r11', 'r12'], false, H.COL.amber], ['user_3', ['r5', 'r6', 'r2', 'r3'], true, H.COL.pink]];
      const x0 = 1340, y0 = 340, look = P(lt, s.tLook, s.tLook + 0.5);
      H.panel(x0, y0, 520, 250, { accent: look > 0 ? H.COL.red : H.COL.indigo, a });
      H.txt('USER → ROUTE TILES (ILLUSTRATIVE)', x0 + 24, y0 + 38, { size: 19, weight: 800, f: H.DISP, color: look > 0 ? H.COL.red : H.COL.indigo, ls: 2, a });
      rows.forEach(([u, ts, hit, col], i) => {
        const y = y0 + 94 + i * 52, b = a * eOut(P(lt, s.tIdx + 0.3 + i * 0.3, s.tIdx + 0.7 + i * 0.3)), hl = hit ? look : 0, dim = look > 0 && !hit ? 0.45 : 1;
        if (hl > 0) { H.x.save(); H.x.globalAlpha = b * hl * 0.25; H.x.fillStyle = H.COL.red; H.x.fillRect(x0 + 12, y - 32, 496, 44); H.x.restore(); }
        H.txt(u, x0 + 24, y, { size: 24, weight: 800, f: H.MONO, color: col, a: b * dim });
        let px = x0 + 150; ts.forEach((t) => { const isA = t === 'r2' && hl > 0; H.txt(t, px, y, { size: 24, weight: isA ? 800 : 600, f: H.MONO, color: isA ? H.COL.red : H.COL.ink, a: b * dim, glow: isA ? 14 : 0, glowC: H.COL.red }); px += H.measure(t, 24, 600, H.MONO) + 22; });
      });
    },
  },

  // ───────── 陷阱：粗瓦片命中只是候选 ─────────
  coarse: {
    mood: 'calm', stage: 'Trap · Coarse Tiles',
    build(K) {
      place(K.root, island({ r: 14, seed: 39, deco: true }), 0, 0, 0);
      const RT = roadTex(1024, 1024, { step: 26, hw: 3, seed: 31, streets: 0.45 });
      const n = 8, s = 2.2, tiles = [], xy = (i, j) => [(i - 3.5) * s, (j - 3.5) * s];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [x, z] = xy(i, j); tiles.push({ i, j, x, z, t: place(K.root, mapTile(s * 0.95, RT, i / n, j / n, 1 / n, 1 / n, { th: 0.26, edge: PAL.indigo }), x, Y, z) }); }
      // 起点瓦片 (1,5)，父瓦片一层层放大，直到盖住终点 (6,1)
      const lv = [[1, 5, 1], [0, 4, 2], [0, 4, 4], [0, 0, 8]].map(([i, j, w], L) => { const f = frame(w * s, w * s, [PAL.lime, PAL.cyan, PAL.indigo, PAL.amber][L], 2.4, 0.05); place(K.root, f, (i + w / 2 - 4) * s, Y + 0.6 + L * 0.9, (j + w / 2 - 4) * s); return { f, i, j, w, L }; });
      const names = ['r', 'super(r)', 'super(super(r))', '… covers destination'].map((t, L) => place(K.root, label(t, { size: 0.6, color: '#ffffff', bg: 'rgba(14,16,44,0.82)', font: MONO, border: [PAL.lime, PAL.cyan, PAL.indigo, PAL.amber][L] }), 0, 0, 0));
      const routeT = [[1, 5], [2, 5], [2, 4], [3, 4], [3, 3], [4, 3], [4, 2], [5, 2], [5, 1], [6, 1]];
      const rb = beam(routeT.map(([i, j]) => { const [x, z] = xy(i, j); return [x, Y + 0.55, z]; }), { color: PAL.cyan, r: 0.12, k: 2.2 }); K.root.add(rb.g);
      const user = place(K.root, bit({ color: PAL.cyan, scale: 1.0 }));
      const pG = place(K.root, pin(PAL.lime, 0.7), ...xy(6, 1).flatMap((v, k) => (k ? [Y, v] : [v])));
      const acc = [6, 6], [ax, az] = xy(...acc);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 2.4, up: 3 }), ax, Y + 0.5, az);
      const lAcc = place(K.root, label('⚠ Accident', { size: 0.75, ...red }), ax, Y + 2.6, az);
      const lCand = place(K.root, label('Coarse hit → candidate only', { size: 0.7, ...warm }), 0, 0, 0);
      const lOk = place(K.root, label('✓ Not on route · no reroute', { size: 0.75, ...good }), 0, 0, 0);
      const scan = place(K.root, packet(PAL.white, 0.45));
      const tSave = K.say('store just the starting tile'), tPar = K.say('its parent tiles'), tCov = K.say('until one covers the destination'), tBig = K.say('But a big tile containing the accident'), tCand = K.say('A coarse match is only a candidate'), tChk = K.say('Check the exact path'), tFreq = K.say('or unrelated users');
      return { tiles, lv, names, routeT, rb, user, pG, acc, boom, lAcc, lCand, lOk, scan, tSave, tPar, tCov, tBig, tCand, tChk, tFreq, xy };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-9, -3, p), lerp(19, 17, p), lerp(21, 20, p)], [lerp(-1, 0.5, p), 1.5, lerp(0.5, 0.5, p)], 40);
      K.fx.dof(0.5, 0.3, 1.6);
      const tA = s.tBig - 0.2, hit = P(lt, tA, tA + 0.4);
      const chk = P(lt, s.tChk, s.tChk + 2.2), checkedK = Math.floor(chk * s.routeT.length + 0.001);
      s.tiles.forEach((t) => {
        const isA = t.i === s.acc[0] && t.j === s.acc[1], onR = s.routeT.findIndex(([i, j]) => i === t.i && j === t.j);
        const scanned = onR >= 0 && onR < checkedK && chk < 1.3;
        t.t.lit(0.8).edge(isA && hit > 0 ? PAL.red : scanned ? PAL.lime : PAL.indigo, isA && hit > 0 ? 2 + Math.abs(Math.sin(lt * 5)) : scanned ? 2.2 : 0.6);
      });
      const T = [s.tSave, s.tPar, s.tPar + 0.8, s.tCov];
      s.lv.forEach((l, L) => {
        const k = eBack(P(lt, T[L], T[L] + 0.6)), flash = L === 3 ? pulse(lt, tA + 0.2, s.tChk, 0.3) : 0;
        l.f.show(k); l.f.color(flash > 0.2 && Math.sin(lt * 10) > 0 ? PAL.red : [PAL.lime, PAL.cyan, PAL.indigo, PAL.amber][L], 2.4 * (1 - P(lt, s.tChk, s.tChk + 0.6) * 0.6));
        const lx = (l.i - 4) * 2.2 + 0.3, lz = (l.j + l.w - 4) * 2.2;
        s.names[L].g.position.set(L === 3 ? (l.i + l.w - 4) * 2.2 - 2.2 : lx + 1.4, Y + 1.0 + L * 0.9, L === 3 ? (l.j - 4) * 2.2 + 0.3 : lz - 0.4); s.names[L].show(k * (1 - P(lt, tA + 0.2, tA + 0.6) * (L < 3 ? 1 : 0)));
      });
      s.rb.draw(eOut(P(lt, 0.3, 1.5))).flow(lt * 0.6);
      const q = s.rb.at(0.06 + 0.04 * P(lt, 0, d)), q2 = s.rb.at(0.11);
      s.user.at(q.x, Y + 0.3 + hop((lt * 2) % 1) * 0.15, q.z).look(q2.x, q2.z).tint(PAL.cyan).show(eBack(P(lt, 0.3, 0.8)));
      s.pG.show(eBack(P(lt, 0.6, 1.1)));
      s.boom.play(P(lt, tA, tA + 1)); s.lAcc.show(eOut(P(lt, tA + 0.1, tA + 0.5)));
      K.cam.shake(0.18 * pulse(lt, tA, tA + 0.8, 0.15));
      s.lCand.g.position.set(q.x + 0.5, Y + 2.2, q.z); s.lCand.show(pulse(lt, s.tCand - 0.2, s.tChk + 2.4, 0.3));
      const sk = P(lt, s.tChk, s.tChk + 2.2); if (sk > 0 && sk < 1) { const sp = s.rb.at(sk); s.scan.at(sp.x, sp.y + 0.3, sp.z).show(1); } else s.scan.show(0);
      s.lOk.g.position.set(q.x + 0.5, Y + 2.2, q.z); s.lOk.show(eOut(P(lt, s.tChk + 2.4, s.tChk + 2.9)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tFreq - 0.2, s.tFreq + 0.4)) * out(lt, d);
      H.card(1330, 650, 530, { tag: 'FILTER, THEN VERIFY', title: 'Coarse hit → check path', lines: [['Skip it: needless reroutes', H.COL.red], ['Tip: tile → route inverted index', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      place(K.root, island({ r: 15, seed: 18, deco: true }), 0, 0, 0);
      const world = place(K.root, mapTile(19, WORLD, 0, 0, 1, 1, { edge: PAL.lime }), 0, Y, 0);
      const rt = beam([[-5.2, Y + 0.6, 3.6], [-2.5, Y + 0.6, 1.2], [0.5, Y + 0.6, 2.4], [3.2, Y + 0.6, -0.8], [5.6, Y + 0.6, -3.4]], { color: PAL.lime, r: 0.14, k: 2.6 }); K.root.add(rt.g);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = Array.from({ length: 14 }, (_, i) => place(K.root, bit({ color: [PAL.lime, PAL.cyan, PAL.amber][i % 3], scale: 0.9 })));
      const p1 = place(K.root, pin(PAL.lime, 1.2), 5.6, Y + 0.3, -3.4);
      K.meta.stars[0].at = K.say('Tiles:', -0.3); K.meta.stars[1].at = K.say('Hierarchy:', -0.3); K.meta.stars[2].at = K.say('Rerouting:', -0.3);
      return { world, rt, fw, bits, p1 };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, lerp(3, 5, p), 0], lerp(20, 50, p), lerp(32, 40, p), lerp(42, 52, p), 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.world.lit(1); s.rt.draw(1).flow(lt); s.p1.show(1);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const a = (i / 14) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 11.5, Y + 0.3 + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 11.5).face(a + Math.PI).show(1); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.three.cues = (K, s) => [...s.batches.flatMap((b) => [...[0, 1, 2, 3, 4].map((i) => [b.t0 + i * 0.32, 'tick', 0.4]), [b.up, 'packet', 0.6], [b.up + 1.6, 'drop', 0.5]]), [s.tView, 'chime', 0.5], [s.tFind, 'chime', 0.5]];
scenes.tiles.cues = (K, s) => [[s.tNo + 0.2, 'deny', 0.7], [s.tCut, 'whoosh', 0.6], [s.tZ0, 'pop', 0.6], ...s.tL.slice(1).map((t) => [t, 'clink', 0.7])];
scenes.viewport.cues = (K, s) => [...[...s.fetch.values()].map((t) => [t + 0.85, 'pop', 0.4]), [s.tPan, 'whoosh', 0.5], [s.tCache, 'chime', 0.5]];
scenes.graph.cues = (K, s) => [[s.tA, 'rise', 0.6], [s.tBig + 0.6, 'rain', 0.6], [s.tBig + 1.2, 'impact', 0.8]];
scenes.rtile.cues = (K, s) => [[s.tCut, 'impact', 0.6], [s.tRef, 'select', 0.5], ...s.tLoad.map((t) => [t, 'pop', 0.5]), [s.tLoad[s.tLoad.length - 1] + 0.5, 'shield', 0.7]];
scenes.hier.cues = (K, s) => [...s.fine.map((_, k) => [s.tMany + 0.2 + k * 0.18, 'tick', 0.35]), [s.tRun[0], 'rise', 0.6], [s.tUp + 0.5, 'whoosh', 0.5], [s.tDown + 0.6, 'drop', 0.5]];
scenes.nav.cues = (K, s) => [...s.legs.map((l) => [l[0], 'packet', 0.5]), [s.tSP + 0.6, 'pop', 0.4], [s.tETA + 0.2, 'tick', 0.5], [s.tToll + 0.3, 'deny', 0.6], [s.tPick + 0.7, 'pass', 0.6]];
scenes.reroute.cues = (K, s) => [[s.tAcc, 'impact', 0.9], [s.tLook + 0.3, 'select', 0.6], [s.tRe, 'rise', 0.6], [s.tWS - 0.2, 'packet', 0.6], [s.tWS + 0.15, 'packet', 0.6], [s.tOth, 'chime', 0.5]];
scenes.coarse.cues = (K, s) => [[s.tSave, 'pop', 0.5], [s.tPar, 'pop', 0.5], [s.tPar + 0.8, 'pop', 0.5], [s.tCov, 'pop', 0.5], [s.tBig - 0.2, 'impact', 0.6], [s.tChk, 'tick', 0.5], [s.tChk + 2.4, 'pass', 0.6]];
