// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 9 课 · 存储引擎与持久性「断电也丢不了」
// 复用：闯关动画 ch24（store → blob，ec，rack，compare，及 crate / tile / rackProp / bolt / archipelago 道具）；
// write / read 沿用 ch06 lsm 的机制（日志 → 内存表 → SSTable，布隆位），log 沿用 ch19 log 的「只追加」，布景都重做；ack / inplace / cost / title / end 为新做。
import { THREE, PAL, V, island, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, mix, camK, slab, packet } from '../lib/props.js';

export const meta = {
  no: 9, title: 'Storage Engines & Durability', en: 'Storage Engines & Durability', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Safe even when the power fails',
  objectives: ['Flush first, then say success', 'Write fast, and still find it', 'Survive dead disks and racks'],
  stars: [{ word: 'Flush, then ack', sub: 'Replay the log after a power cut' }, { word: 'Nothing is free', sub: 'Writes vs reads, space vs compute' }, { word: 'Spread copies out', sub: 'Across racks and data centers' }],
  events: [
    { type: 'warn', text: 'Success ≠ saved', at: ['ack', 'simply gone', 0.2] },
    { type: 'warn', text: 'Power fails mid-write', at: ['inplace', 'the old value is gone', 0.2] },
    { type: 'point', text: 'Append-only log', at: ['log', 'the data is back', 0.2] },
    { type: 'objective', idx: 0, at: ['log', 'vEnd', 0.1] },
    { type: 'point', text: 'LSM tree', at: ['write', 'This structure is called', 0.2] },
    { type: 'point', text: 'Bloom filter', at: ['read', 'Each file has a Bloom filter', 0.4] },
    { type: 'objective', idx: 1, at: ['cost', 'vEnd', 0.1] },
    { type: 'point', text: 'Erasure coding 8+4', at: ['ec', 'That\'s eight plus four', 0.2] },
    { type: 'problem', text: 'Rack power loss', at: ['rack', 0.5] },
    { type: 'solved', text: 'Spread 12 chunks across racks', at: ['rack', 'takes at most four', 0.9] },
    { type: 'objective', idx: 2, at: ['compare', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const VIOLET = 0xb08cff, GREY = 0x6c6a9e;
const C = { mem: PAL.cyan, log: PAL.amber, disk: PAL.indigo, data: PAL.cyan, par: PAL.amber, ok: PAL.lime, bad: PAL.red, req: PAL.cyan };
const SSTC = [PAL.pink, VIOLET, PAL.indigo]; // SSTable 从新到旧的颜色（全课统一）

// ───────── 道具：记录牌、表格架、磁盘（本课新做） ─────────
/** 记录牌：立着的小牌，正面写一条记录（cat = 2） */
function rec(text, color = C.mem, w = 2.6, h = 0.62) {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(w, h, 0.22, 2, 0.07), mat(0x2b2f6a, { rough: 0.4, clearcoat: 0.8 })); g.add(b);
  const em = glowMat(color, 1.5); const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, h * 0.72, 0.06), em); st.position.set(-w / 2 + 0.16, 0, 0.12); g.add(st);
  const t = canvasTex(Math.round(w * 150), Math.round(h * 150), (x, W, H) => { x.fillStyle = '#f4f1ff'; x.font = `700 ${Math.round(H * 0.64)}px ${MONO}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, W / 2 + H * 0.1, H / 2 + 3); });
  const fm = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fm); f.position.z = 0.125; g.add(f);
  const o = {
    g, w, h,
    at(p) { g.position.set(p[0], p[1], p[2]); return o; },
    color(c, k = 1.5) { setGlow(em, c, k); return o; },
    ink(c = 0xffffff) { fm.color.set(c); return o; },
    tilt(x = 0, z = 0) { g.rotation.x = x; g.rotation.z = z; return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
  };
  return o;
}
const PITCH = 0.76;
/** 表格架：立着的板，rows 行；slot(i) 返回第 i 行（从上往下）的局部坐标 */
function board(rows, color, w = 3.2) {
  const g = new THREE.Group(), Hh = rows * PITCH + 0.3;
  const base = mesh(new RoundedBoxGeometry(w + 0.6, 0.3, 1.3, 3, 0.1), mat(0x24264d, { rough: 0.6 })); base.position.y = 0.15; g.add(base);
  const bk = mesh(new RoundedBoxGeometry(w + 0.3, Hh, 0.2, 3, 0.08), mat(0x191b40, { rough: 0.6, clearcoat: 0.4 })); bk.position.set(0, 0.3 + Hh / 2, -0.15); g.add(bk);
  const em = glowMat(color, 1.4);
  for (const [x, y, a, b] of [[0, 0.3 + Hh, w + 0.36, 0.07], [0, 0.33, w + 0.36, 0.07], [-(w + 0.3) / 2, 0.3 + Hh / 2, 0.07, Hh], [(w + 0.3) / 2, 0.3 + Hh / 2, 0.07, Hh]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, 0.1), em); m.position.set(x, y, -0.02); g.add(m); }
  const o = { g, w, top: 0.3 + Hh, slot: (i) => [0, 0.3 + Hh - 0.15 - PITCH * (i + 0.5), 0.1], color(c, k = 1.4) { setGlow(em, c, k); return o; }, show(s) { g.visible = s > 0.01; g.scale.set(1, Math.max(0.001, s), 1); return o; } };
  return o;
}
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** 磁盘：金属盘片叠层 + 发光环 */
function disk(r = 2.2, h = 0.7) {
  const g = new THREE.Group();
  const b = mesh(new THREE.CylinderGeometry(r, r + 0.15, h, 56), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); b.position.y = h / 2; g.add(b);
  const p = mesh(new THREE.CylinderGeometry(r * 0.93, r * 0.93, 0.08, 56), mat(0x4a4d86, { metal: 0.2, rough: 0.75, clearcoat: 0 })); p.position.y = h + 0.03; g.add(p);
  const em = glowMat(C.disk, 1.5); const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 8, 80), em); t.rotation.x = Math.PI / 2; t.position.y = h; g.add(t);
  return { g, top: h + 0.07, color(c, k = 1.5) { setGlow(em, c, k); }, show(s) { g.visible = s > 0.01; g.scale.set(1, Math.max(0.001, s), 1); } };
}
/** 断电：闪一下，画面变暗，再慢慢恢复 */
function blackout(K, lt, t, hold = 1.4) {
  const k = pulse(lt, t, t + hold, 0.18);
  K.fx.exposure(lerp(1.05, 0.42, k));
  K.fx.flash(0.85, 0.9, 1, 0.3 * pulse(lt, t - 0.08, t + 0.22, 0.07));
  K.cam.shake(0.16 * pulse(lt, t, t + 0.5, 0.12));
  return k;
}

// ───────── 道具：来自闯关动画 ch24 ─────────
/** 货箱（对象） */
function crate({ color = C.data, w = 1.6, h = 1.2, d = 1.6 } = {}) {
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
  };
  return o;
}
/** 发光小块（纠删码分片 / 货单卡） */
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
/** 机架：cols×rows 格子，slot(c,r) 返回局部坐标 */
function rackProp(cols = 3, rows = 2, { sx = 1.9, sy = 1.6, d = 2.0, color = C.data } = {}) {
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
/** 闪电 */
function bolt(h = 12, seed = 1) {
  const path = new THREE.CurvePath(); let prev = V(0, h, 0);
  for (let i = 1; i <= 7; i++) { const y = h * (1 - i / 7), nx = i === 7 ? 0 : (rnd(seed * 9 + i) - 0.5) * 1.6, nz = i === 7 ? 0 : (rnd(seed * 5 + i) - 0.5) * 1.2; const p = V(nx, y, nz); path.add(new THREE.LineCurve3(prev, p)); prev = p; }
  const m = glowMat(0xdfe8ff, 2.4), tm = new THREE.Mesh(new THREE.TubeGeometry(path, 56, 0.09, 6, false), m);
  const g = new THREE.Group(); g.add(tm); const hl = halo(0xbfd0ff, 4, 0.9); g.add(hl);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(a) { g.visible = a > 0.02; m.color.setRGB(0.87, 0.91, 1).multiplyScalar(2.4 * a); hl.material.opacity = a; return this; } };
}

/** 片头与结算共用：中央存储岛（日志轨道 + 表格架 + 机架），外圈十二座小岛各放一块分片 */
function archipelago(root, seed = 9) {
  place(root, island({ r: 11, seed, tiles: true }), 0, 0, 0);
  place(root, slab(11, 1.6, C.log, 0.35), 0, Y, 4.4);
  const logs = Array.from({ length: 5 }, (_, i) => place(root, rec(['dog=3', 'ant=7', 'cat=2', 'bee=5', 'elk=6'][i], C.log, 1.9, 0.8), -4.3 + i * 2.15, Y + 0.8, 4.4));
  const b = [0, 1].map((i) => place(root, board(4, SSTC[i]), -5.2 + i * 4.1, Y, -1.4));
  b.forEach((bd, j) => [0, 1, 2, 3].forEach((i) => { const p = bd.slot(i); place(root, rec([['ant=7', 'bee=5', 'cat=2', 'dog=3'], ['bat=1', 'cow=8', 'elk=6', 'hen=4']][j][i], SSTC[j]), bd.g.position.x + p[0], Y + p[1], -1.4 + p[2]); }));
  const rk = place(root, rackProp(2, 2, { color: C.data }), 5.2, Y, -2.2);
  for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) if (c + r < 2) place(root, crate({ w: 1.3, h: 1.0, d: 1.3 }), ...rk.wslot(c, r));
  const islets = [], chunks = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2, R = 21, y = -1.2 + Math.sin(i * 1.7) * 0.9;
    place(root, island({ r: 2.1, seed: seed + i * 3, deco: false, h: 0.8, top: 0x34507a }), Math.cos(a) * R, y, Math.sin(a) * R);
    chunks.push(place(root, tile(i < 8 ? C.data : C.par, 1.0, 1.0, 1.0))); islets.push([Math.cos(a) * R, y + 0.8, Math.sin(a) * R]);
  }
  return { logs, islets, chunks };
}
function animArch(s, lt) {
  s.chunks.forEach((c, i) => { const [x, y, z] = s.islets[i]; c.at(x, y + 1.2 + Math.sin(lt * 1.4 + i) * 0.25, z).spin(0.3, lt * 0.8 + i, 0.2).show(1); });
  s.logs.forEach((r, i) => r.color(C.log, 1.2 + 1.4 * Math.max(0, Math.sin(lt * 2.2 - i * 0.7))));
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title', portrait: { view: { w: 1130, cx: 350 } },
    build(K) { return { A: archipelago(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), a = lerp(0.35, 0.8, p);
      K.cam.set([Math.sin(a) * 48 - 12, lerp(28, 18, p), Math.cos(a) * 48], [-11.5, 0.5, 2], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      animArch(s.A, lt);
    },
  },

  // ───────── 问题：说了「成功」，真的存住了吗（新做） ─────────
  ack: {
    mood: 'action', stage: 'Problem · Success, but is it saved?', portrait: { view: { w: 1180, cx: 525 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 13.5, seed: 12, tiles: true }), 0, 0, 0);
      const u = place(R, bit({ color: C.req, scale: 1.5 }));
      const mem = place(R, slab(4.6, 3.8, C.mem, 0.6), -1.4, Y, 0);
      const DP = [[6, 0], [6, -5.6], [6, 5.6]], dk = DP.map(([x, z]) => place(R, disk(2.1), x, Y, z));
      const box = place(R, crate({ color: C.ok, w: 1.6, h: 1.2, d: 1.6 })), box2 = place(R, crate({ w: 1.6, h: 1.2, d: 1.6 })), cps = [0, 1, 2].map(() => place(R, crate({ color: C.ok, w: 1.6, h: 1.2, d: 1.6 })));
      const ok = place(R, packet(C.ok, 0.6));
      const fx = place(R, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2.4 })), fx2 = place(R, burst({ color: GREY, n: 18, size: 0.12, spread: 1.6, up: 1.6, seed: 5 }));
      const L = { user: tag(R, '', 'ok', 0.68, -9.4, Y + 3.0, 1), mem: tag(R, 'Memory', 'name', 0.6, -1.4, Y + 0.4, 2.9), disk: tag(R, 'Disk', 'name', 0.6, 6, Y + 0.2, 3.0), only: tag(R, 'Only in memory', 'warn', 0.64, -1.4, Y + 3.8, 0), box: tag(R, 'Order', 'info', 0.54), bad: tag(R, '✕ Disk failed', 'bad', 0.64, 6, Y + 3.6, 0), one: tag(R, '① Flush: survive power cuts', 'ok', 0.64, 10.2, Y + 1.6, 0.4), two: tag(R, '② Copies: survive dead disks', 'ok', 0.64, 10.2, Y + 1.6, -5.2) };
      const T = { w: K.say('You write an order', -0.2), ok: K.say('the database answers', 0.1), mem: K.say('may still be only in memory', -0.2), cut: K.say('Cut the power', 0.25), gone: K.say('simply gone', -0.1), dk: K.say('Even once it\'s on disk', -0.3), bad: K.say('disks fail too', 0.1), two: K.say('So a successful write needs two things', -0.2), f: K.say('get it onto disk', -0.3), cp: K.say('keep more copies', -0.2) };
      return { u, mem, dk, DP, box, box2, cps, ok, fx, fx2, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L, U = [-9.4, Y, 1], M = [-1.4, Y + 0.65, 0], D = (i) => [s.DP[i][0], Y + 0.78, s.DP[i][1]];
      const cam = camK(lt, [[0, [-3, 11, 23], [-2, 1.6, 0]], [T.mem, [-2, 10, 19], [-2, 1.8, 0]], [T.dk - 0.3, [-2, 11, 20], [-1, 1.8, 0]], [T.dk + 0.9, [3, 10, 20], [1.8, 1.8, 0]], [T.two, [1, 13, 24], [0.5, 1.6, 0]], [d, [1, 14, 25], [0.5, 1.6, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 2.0);
      const dark = blackout(K, lt, T.cut, 2.2), gone = lt > T.cut;
      // 写入：订单进内存，立刻回「成功」
      const k1 = P(lt, T.w, T.w + 1.0), ek = P(lt, T.cut + 0.05, T.cut + 0.8);
      const bp = k1 < 1 ? arc([U[0] + 1.2, U[1] + 1.2, U[2]], M, eIO(k1), 2.4) : M;
      s.box.at(bp).tint(ek > 0 ? GREY : C.ok).show(lt > T.w - 0.3 ? eBack(P(lt, T.w - 0.3, T.w)) * (1 - eIn(ek)) : 0);
      s.fx2.at(M[0], M[1] + 0.6, M[2]).play(P(lt, T.cut + 0.35, T.cut + 1.3));
      const k2 = P(lt, T.ok, T.ok + 0.8); s.ok.at(arc([M[0], M[1] + 1.8, M[2]], [U[0] + 0.6, U[1] + 1.4, U[2]], eIO(k2), 1.6)).show(k2 > 0 && k2 < 1 ? 1 : 0);
      const lost = lt > T.gone;
      s.u.at(U[0], U[1] + (k2 >= 1 ? hop(P(lt, T.ok + 0.8, T.ok + 1.2)) * 0.8 : 0), U[2]).look(lt < T.dk ? -1.4 : 6, 0).tint(lost && lt < T.f ? C.bad : C.req).show(1);
      L.user.set(lost ? '✕ Order lost' : '✓ Reply: success').show(pulse(lt, T.ok + 0.8, T.dk + 0.4, 0.25)); restyle(L.user, lost ? 'bad' : 'ok');
      L.only.show(pulse(lt, T.mem, T.cut + 0.1, 0.25));
      L.box.g.position.set(bp[0], bp[1] + 1.9, bp[2]); L.box.show(lt > T.w && lt < T.mem ? 1 : 0);
      s.mem.color(gone && dark > 0.05 ? GREY : C.mem, gone && dark > 0.05 ? 0.4 : 1.4 + 1.2 * pulse(lt, T.mem, T.cut, 0.2));
      // 就算进了磁盘：磁盘也会坏
      const b2 = P(lt, T.dk, T.dk + 0.7), crack = P(lt, T.bad, T.bad + 0.9), heal = P(lt, T.two, T.two + 0.6), broken = lt > T.bad && heal < 0.5;
      const q = arc(M, D(0), eIO(b2), 2); s.box2.at(q[0], q[1] - eIn(crack) * 1.6, q[2]).tint(crack > 0 ? C.bad : C.data).show(b2 > 0 ? 1 - eIn(crack) : 0);
      s.fx.at(6, Y + 1.4, 0).play(P(lt, T.bad, T.bad + 1.0));
      L.bad.show(pulse(lt, T.bad + 0.1, T.two + 0.3, 0.2));
      // 两关：落盘 + 多份
      const f = P(lt, T.f, T.f + 0.7), rise = eOut(P(lt, T.two + 0.2, T.two + 1.0));
      s.dk.forEach((x, i) => { x.show(i === 0 ? 1 : rise); x.color(i === 0 && broken ? C.bad : lt > (i === 0 ? T.f + 0.6 : T.cp + 0.4 + i * 0.25) ? C.ok : C.disk, 1.5); });
      s.cps.forEach((c, i) => { const t0 = i === 0 ? T.f : T.cp + i * 0.25 - 0.1, k = i === 0 ? f : P(lt, t0, t0 + 0.8); c.at(arc(i === 0 ? [M[0], M[1], M[2]] : D(0), D(i), eIO(k), 2.4)).show(k > 0 ? 1 : 0); });
      L.one.show(inn(lt, T.f + 0.5)); L.two.show(inn(lt, T.cp + 0.6));
      L.mem.show(1); L.disk.show(1 - inn(lt, T.two));
    },
  },

  // ───────── 朴素做法：找到原位置直接改（新做） ─────────
  inplace: {
    mood: 'action', stage: 'Naive way · Update in place',
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 22, tiles: true }), 0, 0, 0);
      const CX = -1.5, PY = Y + 0.75, RR = 5.7;
      const hs = mesh(new RoundedBoxGeometry(16.4, 0.5, 13.2, 4, 0.3), mat(0x22234a, { rough: 0.9, clearcoat: 0 })); hs.position.set(0.8, Y + 0.25, 0); R.add(hs);
      const pl = new THREE.Group(); place(R, pl, CX, PY, 0);
      const disc = mesh(new THREE.CylinderGeometry(RR, RR, 0.22, 72), mat(0x3b3e74, { metal: 0.5, rough: 0.5 })); pl.add(disc);
      const hub = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 32), mat(0x8c90c8, { metal: 0.7, rough: 0.35 })); hub.position.y = 0.2; pl.add(hub);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(RR, 0.05, 8, 96), glowMat(C.disk, 1.5)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; pl.add(rim);
      const RS = [2.2, 3.5, 4.8], NS = [8, 12, 16], cells = [];
      RS.forEach((r, ri) => { for (let i = 0; i < NS[ri]; i++) {
        const a = (i / NS[ri]) * Math.PI * 2, m = new THREE.MeshPhysicalMaterial({ color: 0x565aa8, emissive: C.disk, emissiveIntensity: 0.15, roughness: 0.4, clearcoat: 0.7 });
        const c = mesh(new RoundedBoxGeometry(0.95, 0.24, r * 2 * Math.PI / NS[ri] * 0.78, 2, 0.06), m); c.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r); c.rotation.y = -a; pl.add(c); cells.push({ ri, i, a, r, m, c });
      } });
      // 摆臂：枢轴到盘心 D，臂长 LEN；给定半径 r 求臂角与磁头位置
      const th = -0.62, D = 8.3, LEN = 7.7, PV = [CX + Math.cos(th) * D, Math.sin(th) * D];
      const headAt = (r) => { const al = Math.acos(clamp((D * D + LEN * LEN - r * r) / (2 * D * LEN), -1, 1)), dir = th + Math.PI - al; const x = PV[0] + Math.cos(dir) * LEN, z = PV[1] + Math.sin(dir) * LEN; return { dir, x, z, ang: Math.atan2(z, x - CX) }; };
      const arm = new THREE.Group(); place(R, arm, PV[0], PY + 0.75, PV[1]);
      const ab = mesh(new RoundedBoxGeometry(LEN, 0.22, 0.5, 2, 0.1), mat(0xaab0e0, { metal: 0.6, rough: 0.35 })); ab.position.x = LEN / 2; arm.add(ab);
      const pv = mesh(new THREE.CylinderGeometry(0.85, 1.0, 1.4, 32), mat(0x4a4f9a, { rough: 0.35, clearcoat: 0.9 })); pv.position.y = -0.25; arm.add(pv);
      const hm = glowMat(PAL.amber, 2.2); const hd = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.42, 0.5, 2, 0.08), hm); hd.position.set(LEN, -0.18, 0); arm.add(hd);
      const T = { find: K.say('find the original spot', -0.3), mod: K.say('change it in place', 0), slow: K.say('it\'s slow', -0.2), ms: K.say('one seek on a hard disk', -0.3), risk: K.say('it\'s dangerous', -0.4), half: K.say('If power fails halfway', 0.5), old: K.say('the old value is gone', -0.2), nw: K.say('the new one is incomplete', -0.1) };
      const pick = [[2, 3], [0, 5], [2, 11], [1, 2], [0, 1], [2, 7], [1, 8]];
      const slowN = 5, dt = (T.risk - 0.5 - T.slow - 0.5) / slowN;
      const tw = [T.mod + 0.1, ...Array.from({ length: slowN }, (_, i) => T.slow + 0.5 + (i + 1) * dt - 0.3), T.half];
      let prev = 0; const W = pick.map(([ri, i], j) => { const c = cells.find((x) => x.ri === ri && x.i === i), h = headAt(c.r); let ph = c.a - h.ang; while (ph < prev + 0.9) ph += Math.PI * 2; prev = ph; return { c, h, ph, t: tw[j] }; });
      // 写了一半的格子：左半新值，右半残缺
      const last = W[W.length - 1].c, hf = [-1, 1].map((sg) => { const len = last.r * 2 * Math.PI / NS[last.ri] * 0.78, m = new THREE.MeshPhysicalMaterial({ color: sg < 0 ? PAL.lime : 0x3a1520, emissive: sg < 0 ? PAL.lime : PAL.red, emissiveIntensity: 0.6, roughness: 0.4 }); const b = mesh(new RoundedBoxGeometry(1.0, sg < 0 ? 0.36 : 0.2, len / 2 - 0.06, 2, 0.05), m); const g = new THREE.Group(); g.position.copy(last.c.position); g.rotation.y = -last.a; b.position.z = sg * len / 4; g.add(b); pl.add(g); return g; });
      const spark = place(R, burst({ color: PAL.red, n: 18, size: 0.12, spread: 1.6, up: 1.8 }));
      const L = { seek: tag(R, '', 'warn', 0.66, PV[0], Y + 4.2, PV[1]), half: tag(R, '', 'bad', 0.68), nm: tag(R, 'Hard disk (example)', 'name', 0.56, CX, Y + 0.4, 7.2) };
      return { pl, cells, arm, hm, W, hf, spark, L, T, last, slowN };
    },
    update(s, lt, d, K) {
      const T = s.T, W = s.W, n = W.length;
      // 盘片转角与臂角：每次写入之间转到目标扇区
      let ph = W[0].ph - 1.6, dir = W[0].h.dir - 0.25, p0 = ph, d0 = dir, tp = 0.2;
      for (const w of W) { const k = eIO(P(lt, tp, w.t - 0.05)); ph = lerp(p0, w.ph, k); dir = lerp(d0, w.h.dir, k); if (lt < w.t - 0.05) break; p0 = w.ph; d0 = w.h.dir; tp = w.t + 0.22; ph = p0; dir = d0; if (lt < tp) break; }
      dir += 0.3 * eOut(P(lt, T.half + 0.7, T.half + 1.3)); // 断电后磁头退开，露出半截格子
      s.pl.rotation.y = ph; s.arm.rotation.y = -dir;
      const H = W[n - 1].h;
      const cam = camK(lt, [[0, [-3, 15, 19], [0, 1, 0]], [T.slow, [-1, 16, 19], [1, 1, 0]], [T.risk - 0.2, [0, 16, 19], [1.5, 1, 0]], [T.half, [H.x - 1, 9, H.z + 11], [H.x + 1.2, 1.4, H.z]], [d, [H.x - 0.6, 8, H.z + 10], [H.x + 1.2, 1.4, H.z]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 1.8);
      blackout(K, lt, T.half + 0.15, 1.6); K.fx.mood(0xff2244, 0.25 * inn(lt, T.half));
      s.cells.forEach((c) => {
        const w = W.find((x) => x.c === c), on = w && w.t < lt && w !== W[n - 1], fl = w ? pulse(lt, w.t - 0.1, w.t + 0.6, 0.1) : 0, tgt = w ? pulse(lt, w.t - 0.8, w.t, 0.2) : 0;
        c.m.color.set(on ? PAL.cyan : tgt > 0.1 ? PAL.amber : 0x565aa8); c.m.emissive.set(on ? PAL.cyan : tgt > 0.1 ? PAL.amber : C.disk); c.m.emissiveIntensity = on ? 0.3 + fl * 0.8 : 0.15 + tgt * 0.7;
        c.c.visible = !(c === s.last && lt > T.half);
      });
      s.hf.forEach((g) => { g.visible = lt > T.half; });
      setGlow(s.hm, lt > T.half + 0.15 ? GREY : PAL.amber, lt > T.half + 0.15 ? 0.6 : 2.2);
      s.spark.at(H.x, Y + 1.4, H.z).play(P(lt, T.half + 0.1, T.half + 1.0));
      const cnt = W.slice(1, n - 1).filter((w) => lt > w.t).length;
      s.L.seek.set(`Seeks ×${cnt} · about ${cnt * 10} ms`).show(cnt > 0 ? pulse(lt, T.slow, T.risk + 0.2, 0.25) : 0);
      s.L.half.g.position.set(H.x, Y + 3.6, H.z); s.L.half.set(lt > T.nw ? 'Old value gone · new one half written' : 'Old value gone').show(inn(lt, T.old));
      s.L.nm.show(1 - inn(lt, T.half - 0.6));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.slow + 0.2), fadeOut(lt, d));
      H.card(1356, 330, 500, { tag: 'IN-PLACE UPDATE', title: 'Trouble with in-place', lines: [['Slow: one seek per write', H.COL.amber], ['Risky: a power cut leaves half', lt > T.risk ? H.COL.red : H.COL.dim]], color: H.COL.amber, a });
    },
  },

  // ───────── 只追加日志：快、可重放（ch19 log 的思路，布景重做） ─────────
  log: {
    mood: 'action', stage: 'How · Append-only log',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 41, tiles: true }), 0, 0, 0);
      const X = (i) => -8.6 + i * 2.05, Z = 3.2;
      const rail = place(R, slab(19, 1.7, C.log, 0.4), -0.4, Y, Z);
      const DATA = ['A=1', 'B=3', 'C=7', 'A=2', 'B=5', 'D=4', 'C=8'], KEY = DATA.map((t) => 'ABCD'.indexOf(t[0]));
      const recs = DATA.map((t) => place(R, rec(t, C.log, 1.8, 0.95)));
      const MB = [-1.5, Y, -3.2], mem = place(R, board(4, C.mem, 3.2), ...MB);
      const mrec = DATA.map((t) => place(R, rec(t, C.mem, 2.7)));
      const fly = DATA.map(() => place(R, packet(C.mem, 0.45)));
      const half = place(R, rec('D=', C.bad, 1.0, 0.95)), cacheA = place(R, rec('D=9', C.log, 1.8, 0.95)), cacheB = place(R, rec('A=6', C.log, 1.8, 0.95));
      const tray = place(R, slab(4.4, 1.5, PAL.pink, 0.25), X(7) + 1.02, Y + 3.2, Z);
      const scan = place(R, ring(1.15, { color: C.ok, w: 0.14, k: 2 }));
      const flow = place(R, beam([[-9.6, Y + 0.5, Z + 1.1], [0, Y + 0.5, Z + 1.1], [8.8, Y + 0.5, Z + 1.1]], { color: PAL.amber, r: 0.07, k: 1.4, dash: 18 }));
      const fx = place(R, burst({ color: GREY, n: 22, size: 0.13, spread: 2.2, up: 1.8 })), fx2 = place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.2, up: 1.4, seed: 8 }));
      const L = { log: tag(R, 'Commit log · on disk', 'warn', 0.6, -6.2, Y + 0.2, Z + 2.0), mem: tag(R, 'Current values in memory', 'name', 0.6, MB[0], Y + 4.5, MB[2]), seq: tag(R, 'Sequential · no seeking', 'warn', 0.62, 2.4, Y + 0.2, Z + 2.0), empty: tag(R, '✕ Memory wiped', 'bad', 0.64, MB[0], Y + 2.0, MB[2] + 1), rep: tag(R, 'Replay the log', 'ok', 0.62), half: tag(R, '', 'bad', 0.6), tray: tag(R, 'System cache', 'ext', 0.58, X(7) + 1.02, Y + 5.6, Z), ok: tag(R, '✓ Flushed', 'ok', 0.6, X(7), Y + 2.15, Z + 0.3), no: tag(R, '✕ Lost if power fails', 'bad', 0.62, X(8) - 0.4, Y + 5.6, Z) };
      const T = { app: K.say('Every change', 0), seq: K.say('Sequential writes', -0.2), cut: K.say('memory is empty', -0.1), rep: K.say('replay the log', 0.1), back: K.say('the data is back', 0), half: K.say('the last record half written', -0.2), chk: K.say('Its checksum fails', 0.2), fl: K.say('flushed to disk', -0.9), cache: K.say('In the system cache', -0.2), lost: K.say('still be lost', 0) };
      const ta = [-9, -9, -9, -9, T.app + 0.5, T.app + 1.4, T.app + 2.3], N = DATA.length, step = (T.back - T.rep + 0.2) / N, tr = DATA.map((_, i) => T.rep + i * step);
      return { X, Z, recs, KEY, MB, mem, mrec, fly, half, cacheA, cacheB, tray, scan, flow, fx, fx2, L, T, ta, tr, step, rail, N };
    },
    update(s, lt, d, K) {
      const { X, Z, T, L, MB } = s, ry = Y + 0.4 + 0.5;
      const cam = camK(lt, [[0, [-2, 9, 21], [0.6, 2.6, 0]], [T.seq, [0, 9, 21.5], [0.9, 2.6, 0]], [T.back + 0.4, [0, 9, 21.5], [1.0, 2.6, 0]], [T.half + 0.5, [3.4, 8, 17.5], [3.8, 3.3, 1]], [T.fl + 0.5, [4.2, 8, 18], [4.6, 3.4, 1]], [d, [4.2, 8, 18.5], [4.6, 3.4, 1]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.28, 1.8);
      blackout(K, lt, lt < T.fl ? T.cut : T.lost - 0.1, lt < T.fl ? 1.7 : 1.0);
      const after = lt > T.cut;
      // 日志：从末尾追加
      s.recs.forEach((r, i) => { const k = P(lt, s.ta[i] - 0.55, s.ta[i]); r.at([X(i), lerp(ry + 2.6, ry, eIn(k)), Z]).color(C.log, 1.4 + 1.6 * (pulse(lt, s.ta[i] - 0.1, s.ta[i] + 0.7, 0.15) * (s.ta[i] > 0) + pulse(lt, s.tr[i], s.tr[i] + 0.5, 0.1))).show(k > 0 ? 1 : 0); });
      s.flow.flow(lt * 1.6).draw(eOut(P(lt, T.seq - 0.1, T.seq + 0.9))).alpha(pulse(lt, T.seq - 0.1, T.cut + 0.2, 0.3)); L.seq.show(pulse(lt, T.seq, T.cut + 0.2, 0.25));
      // 内存：每个键只显示最新一次生效的值
      const tapp = s.recs.map((_, i) => (after ? s.tr[i] + 0.35 : s.ta[i] + 0.55)), live = (i) => lt > tapp[i] && !s.KEY.some((k, j) => j > i && k === s.KEY[i] && lt > tapp[j]);
      const wipe = P(lt, T.cut, T.cut + 0.5);
      s.mrec.forEach((m, i) => { const p = add3(MB, s.mem.slot(s.KEY[i])); m.at(p).color(after ? C.ok : C.mem, 1.5 + pulse(lt, tapp[i] - 0.05, tapp[i] + 0.5, 0.1)); const pre = lt > s.ta[i] + 0.55 && !s.KEY.some((k, j) => j > i && k === s.KEY[i] && T.cut > s.ta[j] + 0.55); m.show(after ? (lt < T.cut + 0.5 ? (pre ? 1 - eIn(wipe) : 0) : live(i) ? eBack(P(lt, tapp[i], tapp[i] + 0.25)) : 0) : live(i) ? 1 : 0); });
      s.fly.forEach((f, i) => { const t0 = after ? s.tr[i] : s.ta[i], k = P(lt, t0 + 0.02, t0 + (after ? 0.36 : 0.55)); f.at(arc([X(i), ry + 0.6, Z], add3(MB, s.mem.slot(s.KEY[i])), eIO(k), 1.4)).tint(after ? C.ok : C.mem).show(t0 > 0 && k > 0 && k < 1 ? 1 : 0); });
      s.mem.color(after && lt < T.rep ? GREY : C.mem, after && lt < T.rep ? 0.5 : 1.4).show(1);
      s.fx.at(MB[0], Y + 2, MB[2] + 0.5).play(P(lt, T.cut + 0.1, T.cut + 1.2));
      L.empty.show(pulse(lt, T.cut + 0.3, T.rep + 0.2, 0.2));
      const sc = clamp((lt - T.rep) / s.step, 0, s.N - 1), sv = pulse(lt, T.rep - 0.1, T.back + 0.6, 0.2);
      s.scan.g.position.set(X(sc), Y + 0.46, Z); s.scan.show(sv); L.rep.g.position.set(X(sc), Y + 2.6, Z); L.rep.show(sv);
      // 断电瞬间只写了半截的尾巴
      const drop = P(lt, T.chk + 0.5, T.chk + 1.3);
      s.half.at([X(7) - 0.4, ry - eIn(drop) * 3, Z + eOut(drop) * 2.2]).tilt(drop * 1.2, drop * 0.5).color(C.bad, 2).show(lt > T.cut - 0.15 ? 1 - P(drop, 0.8, 1) : 0);
      s.fx2.at(X(7) - 0.4, ry, Z + 0.4).play(P(lt, T.chk + 0.45, T.chk + 1.2));
      L.half.g.position.set(X(7) - 0.2, Y + 2.8, Z); L.half.set(lt > T.chk ? '✕ Bad checksum, drop it' : 'Half written').show(pulse(lt, T.half, T.fl + 0.1, 0.2));
      // 刷盘：系统缓存里的不算数
      const ty = Y + 3.2 + 0.25 + 0.5, ti = eBack(P(lt, T.fl, T.fl + 0.4)); s.tray.show(ti);
      const fa = P(lt, T.fl + 1.1, T.fl + 1.7), gone = P(lt, T.lost, T.lost + 0.6);
      s.cacheA.at([X(7), lerp(ty, ry, eIn(fa)), Z]).color(fa >= 1 ? C.ok : C.log, 1.8).show(ti);
      s.cacheB.at([X(8), ty, Z]).color(gone > 0 ? C.bad : C.log, 1.8).show(eBack(P(lt, T.cache - 0.3, T.cache + 0.1)) * (1 - eIn(gone)));
      s.tray.color(lt > T.lost ? PAL.red : PAL.pink, 1.6);
      L.tray.show(inn(lt, T.fl + 0.2) * (1 - inn(lt, T.lost, 0.2))); L.ok.show(inn(lt, T.fl + 1.7)); L.no.show(inn(lt, T.lost + 0.1));
      L.log.show(1 - inn(lt, T.rep + 1.2)); L.mem.show(1 - inn(lt, T.back + 0.2));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.seq + 0.2), 1 - eIn(P(lt, T.half - 0.5, T.half)));
      H.card(1400, 330, 460, { tag: 'APPEND ONLY', title: 'Append, never go back', lines: [['Fast: sequential writes', H.COL.amber], ['Recoverable: replay log', lt > T.rep ? H.COL.lime : H.COL.dim]], color: H.COL.amber, a });
    },
  },

  // ───────── LSM 写路径（ch06 lsm 的机制，布景重做） ─────────
  write: {
    mood: 'action', stage: 'How · The LSM write path', portrait: { view: { w: 1080 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 15, seed: 31, tiles: true }), 0, 0, 0);
      const LX = (i) => -10.4 + i * 2.35, LZ = 4.6;
      const rail = place(R, slab(10, 1.5, C.log, 0.4), -6.9, Y, LZ);
      const D = ['dog=3', 'ant=7', 'cat=2', 'bee=5'], RANK = [3, 0, 2, 1]; // 按键排序后的行号
      const logs = D.map((t) => place(R, rec(t, C.log, 2.15, 0.85)));
      const MB = [-5.8, Y, -2.6], mem = place(R, board(4, C.mem, 3.2), ...MB);
      const rows = D.map((t) => place(R, rec(t, C.mem, 2.7)));
      const dk = place(R, disk(4.9, 0.6), 6.4, Y, -1.6);
      const SB = [[4.4, Y + 0.67, -1.0], [8.5, Y + 0.67, -2.6]], sst = [board(4, SSTC[0], 3.2), board(4, SSTC[1], 3.2)].map((b, i) => place(R, b, ...SB[i]));
      const old = ['bat=1', 'cow=8', 'elk=6', 'hen=4'].map((t, i) => place(R, rec(t, SSTC[1], 2.7), ...add3(SB[1], sst[1].slot(i))));
      const u = place(R, bit({ color: C.req, scale: 1.2 })), fl = place(R, packet(C.mem, 0.5)), ack = place(R, packet(C.ok, 0.55));
      const L = { log: tag(R, '① Commit log · on disk', 'warn', 0.6, -7.6, Y + 0.1, LZ + 1.9), mem: tag(R, '② Memtable · sorted by key', 'name', 0.6, MB[0], Y + 4.5, MB[2]), dk: tag(R, 'Disk', 'name', 0.56, 6.4, Y + 0.1, 3.6), ok: tag(R, '✓ Ack', 'ok', 0.64), full: tag(R, 'Full → flush', 'warn', 0.62, MB[0], Y + 4.5, MB[2]), sst: tag(R, '③ New SSTable', 'ext', 0.6, SB[0][0], Y + 5.4, SB[0][2]), ro: tag(R, 'Sorted · never modified', 'ext', 0.58, SB[0][0] + 0.6, Y + 0.3, 3.0), rec: tag(R, 'This log part can go', 'info', 0.56, -6.9, Y + 2.4, LZ) };
      const T = { mem0: K.say('So memory also holds', -0.1), w: K.say('A write is first appended', 0), m: K.say('then enters the memtable', -0.1), ok: K.say('can be acknowledged', -0.1), full: K.say('When the memtable fills up', 0), fl: K.say('it is flushed as', -0.1), ord: K.say('sorted by key', -0.2), lsm: K.say('This structure is called', -0.1) };
      return { LX, LZ, RANK, logs, MB, mem, rows, dk, SB, sst, old, u, fl, ack, L, T, rail };
    },
    update(s, lt, d, K) {
      const { T, L, MB, LX, LZ, RANK } = s;
      const cam = camK(lt, [[0, [-4, 10, 21], [-2.6, 2.4, 0]], [T.w, [-4, 10, 20.5], [-2.4, 2.4, 0]], [T.full, [-2, 10, 21], [-1, 2.4, 0]], [T.fl + 0.9, [1.5, 10, 22], [1.2, 2.6, 0]], [T.lsm, [1, 12, 25], [1.6, 2.4, 0]], [d, [1, 12.5, 26], [1.6, 2.4, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.28, 1.8);
      const ly = Y + 0.4 + 0.45, flu = T.fl + 1.5;
      // ① 追加日志
      s.logs.forEach((r, i) => { const k = i < 3 ? 1 : P(lt, T.w + 0.2, T.w + 0.8); r.at([LX(i), lerp(ly + 4, ly, eIn(k)), LZ]).color(lt > flu ? GREY : C.log, lt > flu ? 0.8 : 1.4 + 1.5 * (i === 3 ? pulse(lt, T.w + 0.7, T.w + 1.6, 0.2) : 0)).ink(lt > flu ? 0x8886b8 : 0xffffff).show(k > 0 ? 1 : 0); });
      const uk = P(lt, T.w - 1.0, T.w); s.u.at(lerp(2.5, LX(3) + 2.4, eOut(uk)), Y + (uk < 1 ? hop((lt * 2.4) % 1) * 0.3 : 0), LZ + 0.6).look(LX(3), LZ - 1).tint(lt > T.ok + 0.7 ? C.ok : C.req).show(uk > 0 ? 1 - P(lt, T.fl + 0.5, T.fl + 1.0) : 0);
      // ② 内存表：插到有序的位置；③ 刷成 SSTable
      const mk = P(lt, T.m, T.m + 0.8), open = eIO(P(lt, T.m + 0.3, T.m + 0.8)), bIn = eBack(P(lt, T.mem0, T.mem0 + 0.5));
      s.mem.show(bIn).color(lt > T.full && lt < flu ? C.log : C.mem, 1.4 + pulse(lt, T.full, T.fl + 0.4, 0.2));
      s.fl.at(arc([LX(3), ly + 0.6, LZ], add3(MB, s.mem.slot(1)), eIO(mk), 1.6)).show(mk > 0 && mk < 1 ? 1 : 0);
      s.rows.forEach((r, i) => {
        // 插入前三行占 0、1、2 行；bee 插进来以后 cat、dog 下移一行
        const rank = i === 3 ? 1 : RANK[i] === 0 ? 0 : RANK[i] - 1 + open, ms = add3(MB, s.mem.slot(rank)), ds = add3(s.SB[0], s.sst[0].slot(RANK[i]));
        const k = P(lt, T.fl + RANK[i] * 0.12, T.fl + 0.9 + RANK[i] * 0.12), a = i === 3 ? (mk >= 1 ? 1 : 0) : eBack(P(lt, T.mem0 + 0.4 + RANK[i] * 0.15, T.mem0 + 0.8 + RANK[i] * 0.15));
        r.at(arc(ms, ds, eIO(k), 2.6)).color(k >= 1 ? SSTC[0] : C.mem, 1.5 + (k >= 1 ? pulse(lt, T.ord + RANK[i] * 0.18, T.ord + 0.6 + RANK[i] * 0.18, 0.15) * 2 : 0)).show(a);
      });
      s.sst[0].show(eBack(P(lt, T.fl - 0.1, T.fl + 0.4))).color(SSTC[0], 1.5); s.sst[1].show(1);
      s.dk.color(C.disk, 1.4 + pulse(lt, T.fl + 0.6, T.fl + 1.6, 0.2));
      const ak = P(lt, T.ok, T.ok + 0.7), ap = arc(add3(MB, [1, 2, 1]), [LX(3) + 2.4, Y + 1.6, LZ + 0.6], eIO(ak), 1.5); s.ack.at(ap).show(ak > 0 && ak < 1 ? 1 : 0);
      L.ok.g.position.set(LX(3) + 2.4, Y + 2.5, LZ + 0.6); L.ok.show(pulse(lt, T.ok + 0.6, T.fl + 0.6, 0.2));
      L.log.show(1); L.mem.show(inn(lt, T.mem0 + 0.4) * (lt > T.full && lt < T.fl + 0.8 ? 0 : 1)); L.full.show(pulse(lt, T.full, T.fl + 0.8, 0.15));
      L.sst.show(inn(lt, T.fl + 0.6)); L.ro.show(inn(lt, T.ord + 0.3)); L.dk.show(1 - inn(lt, T.ord)); L.rec.show(inn(lt, flu + 0.2));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.lsm + 0.1), fadeOut(lt, d));
      H.card(1470, 640, 410, { tag: 'LSM TREE', title: 'LSM tree', lines: [['Log: survives power cuts', H.COL.amber], ['Memtable: batch and sort', H.COL.cyan], ['SSTable: written in order', H.COL.pink]], color: H.COL.pink, a, size: 24 });
    },
  },

  // ───────── LSM 读路径 + 布隆过滤器 ─────────
  read: {
    mood: 'action', stage: 'Cost · Reads check more places', portrait: { view: { w: 1100 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 35, tiles: true }), 0, 0, 0);
      const BX = [-9.8, -2.6, 3.4, 9.4], Z = -1.6;
      const pl = mesh(new RoundedBoxGeometry(17, 0.5, 4.2, 4, 0.25), mat(0x2b2a5a, { rough: 0.95, clearcoat: 0 })); pl.position.set(3.4, Y + 0.25, Z); R.add(pl);
      const DATA = [['eel=5', 'gnu=2'], ['ant=7', 'bee=5', 'cat=2', 'dog=3'], ['bat=1', 'cow=8', 'elk=6', 'hen=4'], ['ape=3', 'cat=1', 'fox=9', 'owl=7']];
      const bs = BX.map((x, i) => place(R, board(4, i ? SSTC[i - 1] : C.mem, 3.2), x, i ? Y + 0.5 : Y, Z));
      const rows = DATA.map((rs, j) => rs.map((t, i) => place(R, rec(t, j ? SSTC[j - 1] : C.mem, 2.7), ...add3([BX[j], j ? Y + 0.5 : Y, Z], bs[j].slot(i)))));
      // 布隆位（示意）：查询 fox 命中第 1、6 位
      const BITS = [[1, 1, 0, 0, 1, 0, 0, 1], [0, 1, 0, 1, 1, 0, 1, 0], [1, 1, 0, 0, 1, 0, 1, 1]], Q = [1, 6];
      const bf = BITS.map((b, j) => b.map((v, k) => { const m = glowMat(v ? PAL.amber : 0x2a2850, 1.2), c = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.5, 0.3, 2, 0.06), m); c.position.set(BX[j + 1] - 1.61 + k * 0.46, Y + 4.45, Z + 0.2); R.add(c); return { c, m, v }; }));
      const u = place(R, bit({ color: C.req, scale: 1.4 })), ul = tag(R, 'Find fox', 'info', 0.6);
      const probe = place(R, packet(PAL.amber, 0.45));
      const order = place(R, beam([[-4.6, Y + 0.6, Z + 2.5], [3, Y + 0.6, Z + 2.5], [11.4, Y + 0.6, Z + 2.5]], { color: PAL.indigo, r: 0.07, k: 1.5, dash: 16 }));
      const nm = ['Memtable', 'SSTable · newest', 'SSTable', 'SSTable · oldest'].map((t, i) => tag(R, t, 'name', 0.54, BX[i], Y + 0.35, Z + 2.2));
      const st = [0, 1, 2, 3].map((i) => tag(R, '', 'info', 0.6, BX[i], Y + (i ? 5.6 : 4.7), Z));
      const bl = tag(R, 'Bloom filter', 'warn', 0.58, BX[1], Y + 5.6, Z);
      const T = { rd: K.say('Check the memtable first', -0.2), miss: K.say('On a miss', -0.1), nw: K.say('go through the SSTables', -0.1), bf: K.say('Each file has a Bloom filter', -0.1), zero: K.say('A zero means', -0.1), skip: K.say('skip it', 0), one: K.say('All ones', -0.2), real: K.say('You still must read', -0.1), fp: K.say('because false positives', -0.2) };
      return { BX, Z, bs, rows, bf, Q, u, ul, probe, order, nm, st, bl, T };
    },
    update(s, lt, d, K) {
      const { T, BX, Z } = s;
      const cam = camK(lt, [[0, [-5, 9, 21], [-4, 2.6, 0]], [T.nw - 0.2, [-3, 9, 21], [-2, 2.6, 0]], [T.nw + 1.4, [1, 10, 23], [0.4, 2.6, 0]], [T.zero, [0.5, 8.5, 20], [0.6, 2.8, 0]], [T.one + 0.3, [3.4, 8.5, 20], [3, 2.8, 0]], [d, [4.5, 9, 21], [3.6, 2.8, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.3, 1.6);
      // 精灵依次走到四个架子前
      const uz = Z + 6.4, stops = [[T.rd - 0.9, T.rd, BX[0]], [T.nw, T.nw + 1.1, BX[1]], [T.one - 0.9, T.one - 0.1, BX[2]], [T.fp + 0.65, T.fp + 1.15, BX[3]]];
      let ux = BX[0] - 4, mv = 0; for (const [a, b, x] of stops) { const k = P(lt, a, b); if (k > 0) { ux = lerp(ux, x, eIO(k)); mv = k < 1 ? 1 : 0; } }
      s.u.at(ux, Y + (mv ? hop((lt * 2.4) % 1) * 0.35 : 0), uz).face(mv ? Math.PI / 2 : 0.25).tint(lt > T.fp + 1.2 ? C.ok : C.req).show(1);
      s.ul.g.position.set(ux, Y - 0.1, uz + 1.5); s.ul.show(inn(lt, 0.6));
      s.order.flow(lt).draw(eOut(P(lt, T.nw, T.nw + 1.2))); s.bl.show(pulse(lt, T.bf, T.zero, 0.25));
      // 结论牌
      const ck = [T.miss, T.zero, T.one, T.fp + 1.15], fp = lt > T.fp;
      const txt = [['✕ Miss', 'bad'], [lt > T.skip ? 'Has 0 → skip' : 'Has 0 → not there', 'info'], fp ? ['✕ False positive: no fox', 'bad'] : lt > T.real ? ['Reading the file…', 'warn'] : ['All 1s → maybe there', 'warn'], ['✓ Found fox=9', 'ok']];
      s.st.forEach((l, i) => { l.set(txt[i][0]); restyle(l, txt[i][1]); l.show(inn(lt, ck[i] + 0.1, 0.25) * (i === 0 ? 1 - inn(lt, T.zero - 0.5) : 1)); });
      s.bs.forEach((b, i) => {
        const on = lt > ck[i] - 0.2, res = [PAL.red, GREY, fp ? PAL.red : PAL.amber, C.ok][i], base = i ? SSTC[i - 1] : C.mem;
        b.color(on ? res : base, on ? (i === 1 ? 0.6 : 1.8) : 1.3).show(1);
        s.rows[i].forEach((r, k) => { const scanT = T.real + 0.1 + k * 0.28, hit = i === 2 ? pulse(lt, scanT, scanT + 0.4, 0.1) : i === 3 && k === 2 ? inn(lt, T.fp + 1.15, 0.2) : 0; r.color(hit > 0.1 ? (i === 3 ? C.ok : PAL.amber) : base, 1.3 + hit * 1.6).ink(i === 1 && lt > T.skip ? 0x77759f : 0xffffff).show(1); });
      });
      s.bf.forEach((b, j) => { const act = lt > [T.zero, T.one, T.fp + 0.9][j] - 0.3, ap = eBack(P(lt, T.bf + j * 0.25, T.bf + j * 0.25 + 0.4)); b.forEach((c, k) => { const q = act && s.Q.includes(k), p = ap * (q ? 1.15 + 0.12 * Math.sin(lt * 9) : 1); c.c.visible = p > 0.01; c.c.scale.setScalar(Math.max(0.001, p)); setGlow(c.m, c.v ? (q ? PAL.lime : PAL.amber) : q ? PAL.red : 0x2a2850, q ? 2.3 : c.v ? 1.1 : 1); }); });
      const pk = P(lt, T.real - 0.1, T.real + 0.25); s.probe.at(arc([BX[2], Y + 1.4, uz - 0.6], [BX[2] - 1.9, Y + 3.4, Z + 0.5], eIO(pk), 0.8)).show(pk > 0 && pk < 1 ? 1 : 0);
      s.nm.forEach((l, i) => l.show(i === 0 ? 1 - inn(lt, T.zero - 0.5) : 1));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = pulse(lt, T.bf + 0.5, T.one - 0.4, 0.35);
      H.card(1440, 712, 430, { tag: 'BLOOM FILTER', title: 'Ask first: is it here?', lines: [['Has a 0: definitely not', H.COL.red], ['All 1s: only maybe', H.COL.amber], ['Example bit array', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 取舍：合并与选型（新做） ─────────
  cost: {
    mood: 'calm', stage: 'Trade-off · Fast writes or fast reads', portrait: { view: { w: 1180 } },
    build(K) {
      const R = K.root;
      const A = new THREE.Group(); R.add(A);
      place(A, island({ r: 14, seed: 44, tiles: true }), 0, 0, 0);
      const SB = [[-9.4, Y, -2.6], [-5.2, Y, -2.6], [-1.0, Y, -2.6]], DATA = [['ant=7', 'cat=2', 'dog=3'], ['bee=5', 'cat=1', 'elk=6'], ['ant=4', 'cat=8', 'fox=9']];
      const bs = SB.map((p, i) => place(A, board(3, SSTC[i], 3.2), ...p));
      const MG = [7, Y, -2.2], mb = place(A, board(6, C.ok, 3.2), ...MG), KEYS = ['ant', 'bee', 'cat', 'dog', 'elk', 'fox'], OLD = ['1-1', '2-0', '2-1'];
      const rows = []; DATA.forEach((rs, j) => rs.forEach((t, i) => rows.push({ r: place(A, rec(t, SSTC[j], 2.7)), j, i, k: KEYS.indexOf(t.slice(0, 3)), old: OLD.includes(`${j}-${i}`), cat: t.startsWith('cat') })));
      const mill = place(A, ring(1.7, { color: PAL.amber, w: 0.16, k: 2 }), 2.9, Y + 0.06, -2.2), gear = new THREE.Group(); place(A, gear, 2.9, Y + 1.6, -2.4);
      const gm = mat(0x8c90c8, { metal: 0.6, rough: 0.35 }); gear.add(mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.4, 24).rotateX(Math.PI / 2), gm)); for (let i = 0; i < 8; i++) { const t = mesh(new RoundedBoxGeometry(0.42, 0.42, 0.4, 2, 0.06), gm); t.position.set(Math.cos(i * Math.PI / 4) * 1.1, Math.sin(i * Math.PI / 4) * 1.1, 0); t.rotation.z = i * Math.PI / 4; gear.add(t); }
      const hubm = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), glowMat(PAL.amber, 1.8)); hubm.position.z = 0.22; gear.add(hubm);
      // B 树小岛
      const B = new THREE.Group(); place(R, B, 27, 0, -1); place(B, island({ r: 9, seed: 47, tiles: true, top: 0x3b4f72 }), 0, 0, 0);
      const N = [[0, 5.2, 0, 2.6], [-4, 2.9, 0, 2.2], [0, 2.9, 0, 2.2], [4, 2.9, 0, 2.2], ...[-5.4, -2.7, 0, 2.7, 5.4].map((x) => [x, 0.7, 0, 2.1])];
      const nodes = N.map(([x, y, z, w]) => { const m = new THREE.MeshPhysicalMaterial({ color: 0x3f448c, emissive: C.disk, emissiveIntensity: 0.25, roughness: 0.4, clearcoat: 0.8 }); const b = mesh(new RoundedBoxGeometry(w, 0.85, 0.7, 3, 0.12), m); b.position.set(x, Y + y, z); B.add(b); for (const dx of [-w / 6, w / 6]) { const ln = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.04), glowMat(C.disk, 1.2)); ln.position.set(x + dx, Y + y, z + 0.36); B.add(ln); } return m; });
      [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 6], [3, 7], [3, 8]].forEach(([a, b]) => { const p = V(...N[a].slice(0, 3)), q = V(...N[b].slice(0, 3)), len = p.distanceTo(q) - 0.8, m = mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 6), mat(0x9aa3c7, { metal: 0.5, rough: 0.4 })); m.position.copy(p).add(q).multiplyScalar(0.5); m.position.y += Y; m.quaternion.setFromUnitVectors(V(0, 1, 0), q.clone().sub(p).normalize()); B.add(m); });
      const rd = place(B, packet(C.ok, 0.5));
      const L = { w: tag(A, 'LSM: writes only append', 'warn', 0.62, -5.2, Y + 5.0, -2.6), cat: tag(A, 'cat has 3 versions; newest wins', 'bad', 0.62, -5.2, Y + 4.2, -2.6), m: tag(A, 'Compaction', 'warn', 0.6, 2.9, Y + 4.0, -2.4), new: tag(A, 'After: only the latest', 'ok', 0.6, 7, Y + 6.0, -2.2), lsm: tag(A, 'LSM tree · write-heavy', 'ext', 0.7, 0, Y + 8.0, -2.4), bt: tag(B, 'B-tree · read-heavy', 'name', 0.7, 0, Y + 8.0, 0) };
      const T = { fast: K.say('fast writes, slow reads', -0.2), more: K.say('Files pile up', -0.2), ver: K.say('one key leaves several versions', -0.2), mg: K.say('So compaction keeps running', -0.1), one: K.say('merging files into one', -0.3), keep: K.say('keeping only the latest version', -0.1), io: K.say('It also costs', -0.1), lsm: K.say('For heavy writes', -0.2), bt: K.say('If you mostly read', -0.2), in: K.say('updates in place', -0.1) };
      return { A, B, SB, bs, MG, mb, rows, mill, gear, nodes, rd, N, L, T };
    },
    update(s, lt, d, K) {
      const { T, L } = s;
      const cam = camK(lt, [[0, [-7, 9, 19], [-3.6, 2.6, -1]], [T.ver + 0.4, [-5, 8.5, 18], [-2.6, 2.6, -1]], [T.mg + 0.6, [0, 10, 22], [0.6, 2.8, -1]], [T.lsm - 0.4, [1, 10, 22], [1.6, 2.8, -1]], [T.lsm + 1.0, [14, 16, 38], [14, 2.6, -1]], [d, [15, 15, 37], [14, 2.6, -1]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.3, 1.6);
      const ap = [2, 1, 0].map((o) => eBack(P(lt, o === 0 ? -1 : T.fast + 0.1 + (o - 1) * 0.9, o === 0 ? 0 : T.fast + 0.6 + (o - 1) * 0.9))); // 旧的先到，新的后到
      const gone = P(lt, T.one + 1.5, T.one + 2.1);
      s.bs.forEach((b, i) => b.show(ap[i] * (1 - eIn(gone))).color(SSTC[i], 1.4));
      s.mb.show(eBack(P(lt, T.mg + 0.4, T.mg + 0.9))).color(lt > T.keep ? C.ok : C.disk, 1.6);
      s.rows.forEach((o) => {
        const src = add3(s.SB[o.j], s.bs[o.j].slot(o.i)), t0 = T.one + (o.old ? 0.1 : 0) + o.k * 0.22, mid = [2.9, Y + 1.7, -1.6], k1 = P(lt, t0, t0 + 0.7), hi = o.cat || (o.j !== 1 && o.k === 0) ? pulse(lt, T.ver, T.one, 0.25) * (o.cat ? 1 : 0) : 0;
        let p = arc(src, mid, eIO(k1), 1.2), sc = ap[o.j] > 0.6 ? Math.min(1, ap[o.j]) : 0, col = hi > 0.2 ? (o.old ? PAL.red : C.ok) : SSTC[o.j];
        if (k1 > 0 && k1 < 1) sc *= 1 - 0.35 * k1;
        if (k1 >= 1) { const k2 = P(lt, t0 + 0.7, t0 + 1.4); if (o.old) { p = [2.9 + k2 * 0.8, mid[1] - eIn(k2) * 3, -1.4 + k2 * 2.6]; col = GREY; sc = 0.65 * (1 - P(k2, 0.6, 1)); } else { p = arc(mid, add3(s.MG, s.mb.slot(o.k)), eIO(k2), 1.2); sc = lerp(0.65, 1, k2); col = C.ok; } }
        o.r.at(p).tilt(0, o.old && k1 >= 1 ? -0.5 : 0).color(col, 1.5 + hi * 1.4).ink(hi > 0.2 && o.old ? 0xffb0b8 : 0xffffff).show(sc);
      });
      const run = pulse(lt, T.mg + 0.2, T.lsm, 0.3); s.gear.rotation.z = -lt * 2.2; s.gear.scale.setScalar(Math.max(0.001, eBack(P(lt, T.mg, T.mg + 0.5)))); s.mill.show(run); s.mill.color(lt > T.io ? PAL.red : PAL.amber, 1.8 + 0.5 * Math.sin(lt * 6));
      L.w.show(pulse(lt, T.fast + 0.1, T.ver, 0.25)); L.cat.show(pulse(lt, T.ver + 0.1, T.mg + 0.2, 0.25));
      L.m.set(lt > T.io ? 'Compaction uses disk and CPU' : 'Compaction').show(pulse(lt, T.mg + 0.4, T.lsm, 0.25)); restyle(L.m, lt > T.io ? 'bad' : 'warn'); L.new.show(pulse(lt, T.keep, T.lsm, 0.25));
      // 选型：B 树从根一路走到叶子，读一处就够；更新直接改叶子
      const path = [0, 3, 7].map((i) => [s.N[i][0], Y + s.N[i][1] + 0.1, 0.8]), cy = ((lt - T.bt) % 1.8 + 1.8) % 1.8, on = lt > T.bt;
      s.rd.at(cy < 0.6 ? mix(path[0], path[1], eIO(cy / 0.6)) : mix(path[1], path[2], eIO(P(cy, 0.6, 1.2)))).show(on ? 1 : 0);
      s.nodes.forEach((m, i) => { const h = on && ((i === 0 && cy < 0.4) || (i === 3 && cy > 0.4 && cy < 0.9) || (i === 7 && cy > 1.0)); m.emissive.set(h ? PAL.lime : C.disk); m.emissiveIntensity = h ? 0.9 : 0.25; });
      L.lsm.show(inn(lt, T.lsm + 0.5)); L.bt.show(inn(lt, T.bt + 0.3));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.lsm + 0.6), fadeOut(lt, d));
      H.card(560, 690, 800, { tag: 'CHOOSE', title: 'Look at your read/write ratio', lines: [['Write-heavy → LSM: fast appends, more lookups', H.COL.pink], ['Read-heavy, low latency → B-tree: in place', lt > s.T.bt ? H.COL.cyan : H.COL.dim]], color: H.COL.lime, a, size: 24 });
    },
  },

  // ───────── 元数据和字节分开；小对象追加进大文件（ch24 split + store） ─────────
  blob: {
    mood: 'calm', stage: 'New case · Masses of images', portrait: { view: { w: 1120, cx: 525 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 15.5, seed: 61, tiles: true }), 0, 0, 0);
      const MB = [-6.6, Y, -4.4], meta = place(R, board(4, C.disk, 4.4), ...MB);
      const NX0 = -5.2, NL = 12.6, NZ = 2.4;
      const bed = mesh(new RoundedBoxGeometry(NL + 1, 0.5, 2.6, 3, 0.15), mat(0x23244a, { rough: 0.95, clearcoat: 0 })); bed.position.set(NX0 + NL / 2, Y + 0.25, NZ); R.add(bed);
      const em = glowMat(C.data, 1.3); for (const sz of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(NL, 0.07, 0.07), em); e.position.set(NX0 + NL / 2, Y + 0.56, NZ + sz); R.add(e); }
      const SZ = [4, 12, 2, 8, 6, 3], WD = SZ.map((k) => 0.6 + k * 0.18); let off = 0, xo = NX0 + 0.3;
      const IDS = ['7f3a', 'b71e', '3c9a', 'e402', '91d5', 'a6f8'];
      const objs = SZ.map((k, i) => { const o = { k, off, id: IDS[i], x: xo + WD[i] / 2, c: place(R, crate({ w: WD[i] - 0.06, h: 1.3, d: 1.6, color: i % 2 ? C.data : 0x6fc3ff })) }; off += k; xo += WD[i]; return o; });
      const names = ['cat.jpg', 'sea.jpg', 'tea.jpg', 'sky.jpg'], cards = names.map((n, i) => place(R, rec(`${n} → ${IDS[i]}`, C.disk, 4.0)));
      const db = place(R, silo({ r: 1.5, h: 3.4, color: C.disk }), 2.5, Y, -5); db.fill(0.5);
      const big = place(R, crate({ w: 2.2, h: 1.7, d: 2.2 }));
      const link = place(R, beam([[MB[0] + 2.4, Y + 2.9, MB[2] + 0.4], [-3.2, Y + 4.2, -0.6], [objs[0].x, Y + 2.0, NZ]], { color: PAL.amber, r: 0.07, k: 1.5 }));
      const ptr = place(R, beam([[0, 3.2, 0], [0, 0, 0]], { color: PAL.lime, r: 0.06, k: 1.3 })), rd = place(R, bit({ color: C.req, scale: 1.2 }));
      const L = { db: tag(R, 'Database', 'name', 0.58, 2.5, Y + 4.6, -5), no: tag(R, '✕ Keep big bytes out', 'bad', 0.62, 2.5, Y + 4.8, -5), meta: tag(R, 'Metadata · small label', 'name', 0.6, MB[0], Y + 0.1, MB[2] + 1.6), data: tag(R, 'Data store · one multi-GB file', 'info', 0.6, NX0 + NL / 2, Y + 0.0, NZ + 2.4), id: tag(R, 'Fetch bytes by object ID', 'warn', 0.6, -1.4, Y + 4.6, -0.6), ptr: tag(R, '', 'ok', 0.56, 0, 0, 0) };
      const T = { no: K.say('Keep big chunks', -0.2), meta: K.say('Metadata is just', -0.1), data: K.say('The actual bytes', -0.1), id: K.say('fetched by ID', -0.1), small: K.say('Small objects are appended', -0.5), app: K.say('Small objects are appended', 0), same: K.say('append-only again', 0), idx: K.say('A local index', -0.2), rd: K.say('a read jumps straight there', -0.1) };
      const at = objs.map((_, i) => (i === 0 ? T.data + 0.1 : T.app + (i - 1) * 0.5));
      return { MB, meta, objs, cards, db, big, link, ptr, rd, L, T, at, NX0, NZ };
    },
    update(s, lt, d, K) {
      const { T, L, MB, NZ } = s;
      const cam = camK(lt, [[0, [0, 10, 18], [0, 2.6, -2]], [T.meta, [-2, 11, 20], [-2.4, 2.2, -1]], [T.small, [0, 11, 20], [-0.4, 2.2, -0.5]], [T.idx, [2.6, 10.5, 20.5], [2.6, 2.3, 0]], [d, [2.8, 10, 20], [2.7, 2.3, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.3, 1.6);
      // 大块字节撞上数据库，被弹开
      const H0 = [-1.6, Y, -0.9], k0 = P(lt, T.no - 0.3, T.no + 0.5), k1 = P(lt, T.no + 0.5, T.no + 1.3);
      const bp = k1 <= 0 ? arc(H0, [0.2, Y + 1.0, -3.6], eIO(k0), 2) : arc([0.2, Y + 1.0, -3.6], H0, eOut(k1), 1.4);
      const kd = P(lt, s.at[0], s.at[0] + 0.9), o0 = s.objs[0];
      s.big.at(bp).tint(k1 > 0 && k1 < 1 ? C.bad : C.data).show(kd <= 0 ? 1 : 0);
      s.db.color(pulse(lt, T.no + 0.45, T.no + 1.4, 0.1) > 0.2 ? C.bad : C.disk); L.no.show(pulse(lt, T.no + 0.4, T.meta + 0.3, 0.2));
      const dz = eIn(P(lt, T.meta, T.meta + 0.9)); s.db.g.position.y = Y - dz * 5; s.db.g.visible = dz < 0.99; L.db.show(1 - P(lt, T.no + 0.2, T.no + 0.4));
      // 货单飞进元数据表；字节进大文件
      s.meta.show(eBack(P(lt, T.meta - 0.1, T.meta + 0.4))); L.meta.show(inn(lt, T.meta + 0.2) * (1 - inn(lt, T.app)));
      s.cards.forEach((c, i) => { const t0 = i === 0 ? T.meta + 0.5 : s.at[i] + 0.2, k = P(lt, t0, t0 + 0.8), src = i === 0 ? [H0[0], Y + 2.2, H0[2]] : [s.objs[i].x, Y + 2.4, NZ]; c.at(arc(src, add3(MB, s.meta.slot(i)), eIO(k), 2)).color(i === 0 && pulse(lt, T.id, T.small, 0.2) > 0.2 ? PAL.amber : C.disk, 1.6).show(k > 0 ? Math.min(1, k * 4) : 0); });
      s.objs.forEach((o, i) => {
        const k = P(lt, s.at[i], s.at[i] + 0.8), src = i === 0 ? H0 : [12.5, Y + 4, NZ + 3], sel = i === 3 ? pulse(lt, T.rd + 0.5, d + 1, 0.25) : 0, p = arc(src, [o.x, Y + 0.5, NZ], eIO(k), 2.4);
        o.c.at(p[0], p[1] + sel * 0.8, p[2]).tint(sel > 0.2 ? C.ok : i % 2 ? C.data : 0x6fc3ff).show(k > 0 ? 1 : 0);
      });
      L.data.show(inn(lt, T.data + 0.4)); s.link.flow(lt).draw(eOut(P(lt, T.id - 0.1, T.id + 0.7))).alpha(pulse(lt, T.id - 0.1, T.app + 0.4, 0.3)); L.id.show(pulse(lt, T.id + 0.2, T.app + 0.4, 0.25));
      // 读取：查本地索引，直接跳到偏移
      const o = s.objs[3], kr = P(lt, T.rd, T.rd + 0.8), a = inn(lt, T.rd + 0.4);
      s.rd.at(...arc([s.NX0 - 1.6, Y, NZ + 2.2], [o.x, Y, NZ + 2.2], eIO(kr), 2.6)).look(o.x, NZ).tint(kr >= 1 ? C.ok : C.req).show(eOut(P(lt, T.idx + 0.2, T.idx + 0.6)));
      s.ptr.g.position.set(o.x, Y + 2.8, NZ); s.ptr.flow(lt).draw(a); L.ptr.g.position.set(o.x, Y + 6.4, NZ); L.ptr.set(`Offset ${o.off}K · size ${o.k}K`).show(a);
      if (lt > T.idx) L.data.show(1 - inn(lt, T.idx, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.idx - 0.1), fadeOut(lt, d)); if (a <= 0) return;
      const x0 = 1370, y0 = 250, w = 490;
      H.panel(x0, y0, w, 104 + s.objs.length * 42, { accent: H.COL.cyan, a }); H.txt('Local index (example)', x0 + 24, y0 + 40, { size: 24, weight: 800, color: H.COL.cyan, a });
      [['Object ID', 24], ['File', 170], ['Offset', 300], ['Size', 400]].forEach(([t, cx]) => H.txt(t, x0 + cx, y0 + 80, { size: 20, weight: 700, color: H.COL.mute, a }));
      s.objs.forEach((o, i) => { const y = y0 + 120 + i * 42, hi = i === 3 && lt > T.rd + 0.1, c = hi ? H.COL.lime : H.COL.ink; if (hi) { H.x.save(); H.x.globalAlpha = 0.2 * a; H.x.fillStyle = H.COL.lime; H.x.fillRect(x0 + 12, y - 28, w - 24, 38); H.x.restore(); } [[o.id, 24], ['/data/c', 170], [`${o.off}K`, 300], [`${o.k}K`, 400]].forEach(([t, cx]) => H.txt(t, x0 + cx, y, { size: 22, weight: 600, f: H.MONO, a, color: c })); });
    },
  },

  // ───────── 第二关：三副本与纠删码（ch24 ec，前面加三副本） ─────────
  ec: {
    mood: 'action', stage: 'Part two · What if a disk fails?',
    build(K) {
      const R0 = K.root;
      place(R0, island({ r: 6.5, seed: 71, tiles: true, deco: false }), 0, 0, 0);
      const anvil = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.12, 10, 96), glowMat(PAL.amber, 1.4)); anvil.rotation.x = Math.PI / 2; anvil.position.y = Y + 0.15; R0.add(anvil);
      const obj = place(R0, crate({ w: 2.4, h: 2.0, d: 2.4 })), reps = [0, 1].map(() => place(R0, crate({ w: 2.4, h: 2.0, d: 2.4 }))), re = place(R0, crate({ w: 3, h: 2.4, d: 3, color: C.ok }));
      const R = 17, isl = [], rims = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2 + Math.PI / 12, y = -1 + Math.sin(i * 2.3) * 0.7;
        const is = place(R0, island({ r: 2.0, seed: 72 + i * 5, deco: false, h: 0.8, top: 0x34507a }), Math.cos(a) * R, y, Math.sin(a) * R);
        const ped = mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 16), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); ped.position.set(Math.cos(a) * R, y + 1.05, Math.sin(a) * R); R0.add(ped);
        isl.push([Math.cos(a) * R, y + 1.35, Math.sin(a) * R]); rims.push(is.rim);
      }
      const chunks = Array.from({ length: 12 }, (_, i) => place(R0, tile(i < 8 ? C.data : C.par, 0.95, 0.95, 0.95)));
      const LOST = [2, 5, 9, 11], fx = LOST.map(() => place(R0, burst({ color: PAL.red, n: 16, size: 0.12, spread: 1.6, up: 2 }))), bolts = LOST.map((_, i) => place(R0, bolt(14, i + 3)));
      const pulls = isl.map((p, i) => place(R0, beam([[p[0], p[1] + 0.5, p[2]], [p[0] * 0.5, 7, p[2] * 0.5], [0, Y + 2.2, 0]], { color: i < 8 ? C.data : C.par, r: 0.06, k: 1.3 })));
      const ld = tag(R0, 'Data chunks ×8', 'info', 0.62, -2, Y + 3.4, 1.5), lp = tag(R0, 'Parity chunks ×4', 'warn', 0.62, 2.4, Y + 5.0, 0), lr = tag(R0, '3 replicas: full copies', 'name', 0.64, 0, Y + 4.2, 0), cnt = tag(R0, '', 'info', 0.85);
      const T = { rep: K.say('The simplest answer', 0.1), ec: K.say('Erasure coding saves space', -0.1), cut: K.say('eight data chunks', -0.1), par: K.say('compute four parity chunks', -0.2), send: K.say('That\'s eight plus four', 0.3), bad: K.say('Lose four at once', 0.1), any: K.say('Any eight that remain', -0.2), re: K.say('can rebuild the object', -0.1) };
      return { anvil, obj, reps, re, isl, rims, chunks, fx, bolts, LOST, pulls, ld, lp, lr, cnt, T };
    },
    update(s, lt, d, K) {
      const T = s.T, a = lerp(0.1, 0.5, eIO(P(lt, 0, d))), wide = eIO(P(lt, T.send - 0.3, T.send + 1.0));
      const dist = lerp(20, 46, wide), el = lerp(0.5, 0.78, wide);
      K.cam.set([Math.sin(a) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(a) * Math.cos(el) * dist], [0, lerp(2.4, 0, wide), lerp(0, 3.4, wide)], 38);
      K.fx.dof(0.5, 0.3, 1.6);
      const cut = P(lt, T.cut - 0.1, T.cut + 0.5), ro = eOut(P(lt, T.rep + 0.2, T.rep + 0.9)) * (1 - eIO(P(lt, T.ec + 0.4, T.ec + 1.1)));
      s.obj.at(0, Y, 0).show(1 - eIn(cut)).spin(0);
      s.reps.forEach((c, i) => c.at((i ? 1 : -1) * 3.2 * ro, Y, 0).show(ro > 0.02 ? Math.min(1, ro * 1.4) : 0)); s.lr.show(pulse(lt, T.rep + 0.5, T.ec + 0.6, 0.25));
      setGlow(s.anvil.material, PAL.amber, 1.0 + 1.4 * pulse(lt, T.par - 0.2, T.par + 1.2, 0.2));
      s.ld.show(pulse(lt, T.cut + 0.5, T.send + 0.2, 0.25)); s.lp.show(pulse(lt, T.par + 0.5, T.send + 0.2, 0.25));
      let alive = 12;
      s.chunks.forEach((c, i) => {
        const isP = i >= 8, row = isP ? [-1.65 + (i - 8) * 1.1, Y + 3.2, 0] : [-3.85 + i * 1.1, Y + 1.5, 0];
        const ap = isP ? P(lt, T.par + 0.2 + (i - 8) * 0.15, T.par + 0.6 + (i - 8) * 0.15) : P(lt, T.cut + i * 0.06, T.cut + 0.5 + i * 0.06), fk = P(lt, T.send + i * 0.05, T.send + 0.9 + i * 0.05);
        let p = fk <= 0 ? (isP ? [row[0], lerp(Y + 1.5, row[1], eOut(ap)), 0] : row) : arc(row, s.isl[i], eIO(fk), 6);
        const li = s.LOST.indexOf(i), hitT = T.bad + li * 0.22; let sc = eBack(ap), col = isP ? C.par : C.data;
        if (li >= 0 && lt > hitT) { col = C.bad; sc *= 1 - eIn(P(lt, hitT, hitT + 0.5)); alive--; }
        if (fk >= 1) p = [p[0], p[1] + 0.6 + Math.sin(lt * 1.6 + i) * 0.15, p[2]];
        c.at(p).spin(0.2, lt * 0.7 + i, 0.15).tint(col, 0.55).show(sc);
      });
      s.rims.forEach((r, i) => { const li = s.LOST.indexOf(i), hit = li >= 0 && lt > T.bad + li * 0.22; setGlow(r.material, hit ? C.bad : PAL.cyan, hit ? 1.4 : 1.05); });
      s.LOST.forEach((i, k) => { const hitT = T.bad + k * 0.22, p = s.isl[i]; s.bolts[k].at(p[0], p[1] + 0.4, p[2]).show(pulse(lt, hitT - 0.12, hitT + 0.3, 0.08)); s.fx[k].at(p[0], p[1] + 0.9, p[2]).play(P(lt, hitT, hitT + 0.9)); });
      s.pulls.forEach((b, i) => b.flow(lt * 1.2).draw(s.LOST.includes(i) ? 0 : eOut(P(lt, T.any + (i % 8) * 0.05, T.any + 0.9 + (i % 8) * 0.05))));
      const rk = P(lt, T.re, T.re + 0.7), ok = rk > 0.5; s.re.at(0, Y, 0).show(eBack(rk)).spin(lt * 0.2);
      s.cnt.g.position.set(0, Y + 8.5, 0); s.cnt.set(ok ? `${alive} left ≥ 8 ✓ rebuilt` : `${alive} / 12 left`).show(pulse(lt, T.bad + 0.3, d - 0.2, 0.25)); restyle(s.cnt, ok ? 'ok' : 'name');
    },
  },

  // ───────── 首领：机架断电（ch24 rack） ─────────
  rack: {
    mood: 'action', stage: 'Problem · A rack loses power',
    build(K) {
      const R = K.root, A = new THREE.Group(); R.add(A);
      place(A, island({ r: 10, seed: 81, tiles: true }), 0, 0, 0);
      const racksA = [-5, 0, 5].map((x) => place(A, rackProp(2, 3, { sx: 1.35, sy: 1.15, d: 1.6 }), x, Y, 0)); A.updateMatrixWorld(true);
      const slotsA = []; [5, 4, 3].forEach((n, ri) => { for (let k = 0; k < n; k++) slotsA.push({ ri, p: racksA[ri].wslot(k % 2, Math.floor(k / 2)) }); });
      const chA = slotsA.map((_, i) => place(A, tile(i % 3 === 2 ? C.par : C.data, 0.8, 0.8, 0.8)));
      const rlA = ['Rack 1 · five chunks', 'Rack 2', 'Rack 3'].map((t, i) => tag(A, t, i ? 'name' : 'warn', 0.56, -5 + i * 5, Y + 4.7, 0));
      const boltA = place(R, bolt(16, 9)), fxA = place(R, burst({ color: PAL.red, n: 30, size: 0.14, spread: 2.4, up: 2.5 }));
      const B = new THREE.Group(); R.add(B);
      const dcs = [[-15, -1], [0, -7], [15, -1]].map(([x, z], di) => {
        const g = new THREE.Group(); g.position.set(x, 0, z); B.add(g); place(g, island({ r: 6.2, seed: 84 + di, deco: false, tiles: true }), 0, 0, 0);
        return { g, rs: [-3.45, -1.15, 1.15, 3.45].map((rx) => place(g, rackProp(1, 2, { sx: 1.7, sy: 1.35, d: 1.7 }), rx, Y, 0)), lb: tag(g, `Data center ${di + 1}`, 'name', 0.6, 0, Y + 0.1, 2.6) };
      });
      const chB = Array.from({ length: 12 }, (_, i) => place(B, tile(i < 8 ? C.data : C.par, 1.0, 1.0, 1.0))), ORDER = [0, 4, 8, 1, 5, 9, 2, 6, 10, 3, 7, 11];
      const boltB = Array.from({ length: 4 }, (_, i) => place(R, bolt(18, 20 + i))), fxB = Array.from({ length: 4 }, () => place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 2 })));
      const reps = [0, 1, 2].map(() => place(B, crate({ color: VIOLET, w: 1.5, h: 1.1, d: 1.5 })));
      const cnt = tag(R, '', 'info', 0.9);
      const T = { hit: K.say('one power cut takes all five', 0), seven: K.say('Only seven are left', -0.1), no: K.say('can\'t be recovered', -0.1), sp: K.say('The fix', 0), win: K.say('so one failure', 0), rep: K.say('The same goes for replicas', 0) };
      return { A, racksA, slotsA, chA, rlA, boltA, fxA, B, dcs, chB, ORDER, boltB, fxB, reps, cnt, T };
    },
    update(s, lt, d, K) {
      const T = s.T, sw = eIO(P(lt, T.sp - 0.3, T.sp + 1.2)), bad = lt < T.win + 1.2;
      K.fx.mood(0xff2244, bad ? 0.5 + 0.1 * Math.sin(lt * 2) : 0.55 * (1 - P(lt, T.win + 1.2, T.win + 2.6)));
      K.cam.set(mix([3, 11, 22], [0, 27, 31], sw), mix([0, 2.2, 0], [0, 0, -3], sw), 40); K.fx.dof(0.5, 0.28, 1.8);
      // A：五块挤在一个机架
      s.A.visible = sw < 0.99; s.A.position.y = -eIn(P(lt, T.sp - 0.3, T.sp + 1.0)) * 26;
      const hit = lt > T.hit;
      s.boltA.at(-5, Y + 0.2, 0).show(pulse(lt, T.hit - 0.15, T.hit + 0.45, 0.08)); s.fxA.at(-5, Y + 2.2, 0).play(P(lt, T.hit, T.hit + 1.1));
      const win = T.win + 0.2;
      K.fx.flash(1, 0.3, 0.35, 0.25 * pulse(lt, T.hit - 0.05, T.hit + 0.4, 0.1) + 0.2 * pulse(lt, win - 0.05, win + 0.4, 0.1)); K.cam.shake(0.3 * pulse(lt, T.hit, T.hit + 0.8, 0.15) + 0.2 * pulse(lt, win, win + 0.6, 0.15));
      s.racksA.forEach((r, i) => r.color(i === 0 && hit ? C.bad : C.data, i === 0 && hit ? 1.6 : 1.2));
      let leftA = 12;
      s.chA.forEach((c, i) => {
        const sl = s.slotsA[i], kin = P(lt, 0.4 + i * 0.08, 1.0 + i * 0.08); let p = mix([sl.p[0], sl.p[1] + 6, sl.p[2] + 2], [sl.p[0], sl.p[1] + 0.4, sl.p[2]], eOut(kin)), col = i % 3 === 2 ? C.par : C.data, sc = kin > 0 ? 1 : 0;
        if (sl.ri === 0 && hit) { const f = P(lt, T.hit + 0.1, T.hit + 1.3); col = C.bad; p = [p[0] + (i % 2 ? 0.6 : -0.6) * f, p[1] - eIn(f) * 5, p[2] + 1.5 * f]; sc *= 1 - P(f, 0.7, 1); leftA--; }
        c.at(p).spin(0, lt * 0.5 + i, 0).tint(col, 0.55).show(sc);
      });
      s.rlA.forEach((l) => l.show(eOut(P(lt, 0.8, 1.4)) * (1 - P(lt, T.sp - 0.5, T.sp - 0.1))));
      // B：每个机架一块，一个机房四块
      const rise = eOut(P(lt, T.sp, T.sp + 1.2)); s.B.visible = rise > 0.01; s.B.position.y = lerp(-20, 0, rise);
      const dead = lt > win + 0.1 && lt < T.rep - 0.1, back = eOut(P(lt, T.rep - 0.1, T.rep + 0.4)); let leftB = 12;
      s.dcs.forEach((dc, di) => { dc.lb.show(rise); dc.rs.forEach((r) => r.color(di === 0 && dead ? C.bad : C.data, di === 0 && dead ? 1.6 : 1.2)); });
      s.chB.forEach((c, i) => {
        const ri = s.ORDER[i], dc = s.dcs[Math.floor(ri / 4)], lp = dc.rs[ri % 4].slot(0, 1).add(dc.rs[ri % 4].g.position).add(dc.g.position), kin = P(lt, T.sp + 0.9 + i * 0.1, T.sp + 1.5 + i * 0.1);
        let y = lp.y + 0.4 + (1 - eOut(kin)) * 8, col = i < 8 ? C.data : C.par, sc = kin > 0 ? 1 : 0;
        if (ri < 4 && dead) { const f = P(lt, win + 0.2, win + 1.2); col = C.bad; y -= eIn(f) * 3; sc *= 1 - P(f, 0.6, 1); leftB--; } else if (ri < 4 && lt > win + 0.1) { sc *= back; leftB--; } // 恢复供电，块还在
        c.at(lp.x, y, lp.z).spin(0, lt * 0.5 + i, 0).tint(col, 0.55).show(sc);
      });
      const DX = (k) => s.dcs[0].g.position.x + s.dcs[0].rs[k].g.position.x, dz = s.dcs[0].g.position.z;
      s.boltB.forEach((b, k) => b.at(DX(k), Y, dz).show(pulse(lt, win + k * 0.06 - 0.1, win + 0.5 + k * 0.06, 0.08))); s.fxB.forEach((f, k) => f.at(DX(k), Y + 2.2, dz).play(P(lt, win + 0.1, win + 1.0)));
      // 三副本：三份也落到三个不同的机架
      s.reps.forEach((c, i) => { const dc = s.dcs[i], r = dc.rs[i === 2 ? 1 : 2], k = P(lt, T.rep + 0.3 + i * 0.3, T.rep + 0.9 + i * 0.3); c.at(dc.g.position.x + r.g.position.x, Y + r.H + 0.1 + (1 - eIn(k)) * 2.5, dc.g.position.z).show(k > 0 ? 1 : 0); });
      if (lt < T.sp) { const fail = lt > T.seven; s.cnt.g.position.set(0, Y + 6.2, 1.5); s.cnt.set(fail ? (lt > T.no ? `${leftA} left < 8 ✕ unrecoverable` : `${leftA} left < 8`) : `${leftA} / 12 left`).show(pulse(lt, T.hit + 0.4, T.sp, 0.2)); restyle(s.cnt, fail ? 'bad' : 'name'); }
      else { const ok = lt > win + 1.0, r3 = lt > T.rep + 0.2; s.cnt.g.position.set(0, Y + 3.5, 6.5); s.cnt.set(r3 ? '3 replicas: three racks' : ok ? `DC 1 down: ${leftB} left ≥ 8 ✓` : '1 chunk per rack · 4 per DC').show(eOut(P(lt, T.sp + 1.6, T.sp + 2.1)) * fadeOut(lt, d)); restyle(s.cnt, r3 || ok ? 'ok' : 'name'); }
    },
    hud(s, lt, d, H) { H.txt('Example: 3 data centers × 4 racks', 1860, 880, { size: 22, weight: 600, color: H.COL.mute, align: 'right', a: Math.min(inn(lt, s.T.sp + 1.6), fadeOut(lt, d)) }); },
  },

  // ───────── 取舍：三副本 vs 8+4（ch24 compare，加「补一块要读八块」） ─────────
  compare: {
    mood: 'calm', stage: 'Trade-off · 3 replicas or 8+4',
    build(K) {
      const R = K.root;
      place(R, island({ r: 12, seed: 91, tiles: true }), 0, 0, 0);
      [[-7, C.data], [0.5, C.par]].forEach(([x, col]) => { place(R, slab(3.4, 3.4, col, 0.4), x, Y, 0); });
      const reps = [0, 1, 2].map(() => place(R, crate({ w: 2, h: 1.96, d: 2 }))), ecs = Array.from({ length: 12 }, (_, i) => place(R, tile(i < 8 ? C.data : C.par, 0.96, 0.96, 0.96)));
      const rule = new THREE.Group(); place(R, rule, -3.3, Y + 0.4, -1.4); { const m = mesh(new THREE.CylinderGeometry(0.06, 0.06, 6.6, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); m.position.y = 3.3; rule.add(m); }
      const ticks = [[2, '1×'], [3, '1.5×'], [6, '3×']].map(([h, t]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.05, 0.05), glowMat(0xffffff, 0.9, { opacity: 0.6 })); m.position.set(0, h, 0); rule.add(m); return { m, l: tag(R, t, 'info', 0.56, -3.3, Y + 0.4 + h, -1.4, MONO) }; });
      const lR = tag(R, '3 replicas · 200% extra', 'name', 0.62, -7, Y + 0.1, 2.9), lE = tag(R, '8+4 · 50% extra', 'warn', 0.62, 0.5, Y + 0.1, 2.9);
      const ecPos = (i) => { const l = Math.floor(i / 4), j = i % 4; return [0.5 + (j % 2 ? 0.5 : -0.5), Y + 0.9 + l * 1.0, j < 2 ? -0.5 : 0.5]; }, RD = [3.9, Y, 4.2], rd = place(R, bit({ color: C.req, scale: 1.1 }));
      const mk = (from, to, color) => from.map((i) => { const e = ecPos(i); return place(R, beam([e, [lerp(e[0], to[0], 0.5), e[1] + 1.2, lerp(e[2], to[2], 0.5)], to], { color, r: 0.04, k: 1.2 })); });
      const FIX = [2.6, Y + 2.9, 1.4], SRC2 = [0, 1, 2, 3, 4, 5, 8, 9]; // 丢的是第 7 块；用剩下的任意八块补
      const rb = mk([0, 1, 2, 3, 4, 5, 6, 7], [RD[0], Y + 0.7, RD[2]], C.data), fb = mk(SRC2, FIX, C.ok);
      const nt = tag(R, '', 'info', 0.6);
      const T = { rep: K.say('Three replicas take', -0.2), ec: K.say('eight plus four, only', -0.2), cost: K.say('The price is computation', -0.1), enc: K.say('Writes compute parity', -0.1), span: K.say('reads gather eight chunks', -0.1), fix: K.say('a lost chunk', -0.1), back: K.say('to rebuild', -0.1), pick: K.say('If latency matters', -0.1), pick2: K.say('For huge data', -0.1) };
      return { reps, ecs, ticks, lR, lE, ecPos, RD, rd, rb, fb, FIX, nt, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, -1, p), lerp(10, 11, p), lerp(22, 21, p)], [lerp(-0.6, 0, p), 3.4, 0], 40); K.fx.dof(0.5, 0.3, 1.6);
      s.reps.forEach((c, i) => { const t0 = T.rep + i * 0.4, k = P(lt, t0, t0 + 0.5); c.at(-7, Y + 0.4 + i * 2 + (1 - eIn(k)) * 3.5, 0).show(k > 0 ? 1 : 0); });
      const lost = P(lt, T.fix, T.fix + 0.5), bk = P(lt, T.back - 0.5, T.back + 0.2);
      s.ecs.forEach((c, i) => { const t0 = T.ec - 0.1 + i * 0.1, k = P(lt, t0, t0 + 0.45), e = s.ecPos(i), enc = i >= 8 ? pulse(lt, T.enc, T.enc + 1.4, 0.2) : 0; let q = [e[0], e[1] - 0.02 + (1 - eIn(k)) * 6, e[2]], col = i < 8 ? C.data : C.par, sc = k > 0 ? 1 + enc * 0.08 : 0; if (i === 7 && lt > T.fix) { if (bk <= 0) { col = C.bad; sc = 1 - eIn(lost); } else { q = arc(s.FIX, e, eIO(bk), 1); col = lt < T.back + 1.4 ? C.ok : C.data; } } c.at(q).tint(col, 0.3 + enc * 0.3).show(sc); });
      s.ticks.forEach((t, i) => { const a = i === 2 ? inn(lt, T.rep + 0.9) : i === 0 ? inn(lt, T.rep) : inn(lt, T.ec + 1.2); t.m.visible = a > 0.02; t.l.show(a); });
      s.lR.show(inn(lt, T.rep + 1.2)); s.lE.show(inn(lt, T.ec + 1.3));
      const rv = pulse(lt, T.span - 0.4, T.fix + 0.3, 0.3); s.rd.at(s.RD[0], Y, s.RD[2]).look(0.5, 0).tint(C.req).show(rv);
      s.rb.forEach((b, i) => b.flow(lt * 1.2).draw(eOut(P(lt, T.span + i * 0.07, T.span + 0.6 + i * 0.07))).alpha(1 - P(lt, T.fix - 0.1, T.fix + 0.3)));
      s.fb.forEach((b, i) => b.flow(lt * 1.2).draw(eOut(P(lt, T.fix + 0.5 + i * 0.05, T.fix + 1.1 + i * 0.05))).alpha(1 - P(lt, T.back + 0.3, T.back + 0.8)));
      const fx = lt > T.fix + 0.2; s.nt.set(fx ? 'Read 8, fix 1' : 'Gather eight').show(fx ? pulse(lt, T.fix + 0.6, T.pick, 0.25) : pulse(lt, T.span + 0.5, T.fix + 0.2, 0.2)); restyle(s.nt, fx ? 'ok' : 'info'); s.nt.g.position.set(...(fx ? [3.6, Y + 4.4, 1.4] : [3.9, Y + 2.2, 4.2]));
    },
    hud(s, lt, d, H) {
      const T = s.T, out = fadeOut(lt, d);
      H.card(1350, 330, 510, { tag: 'COST OF 8+4', title: 'Less space, more compute', lines: [['Write: compute 4 parity chunks', lt > T.enc ? H.COL.ink : H.COL.dim], ['Read: gather 8 chunks', lt > T.span ? H.COL.ink : H.COL.dim], ['Repair: read 8 to rebuild 1', lt > T.fix ? H.COL.red : H.COL.dim]], color: H.COL.amber, a: Math.min(inn(lt, T.cost), out), size: 24 });
      H.card(1350, 590, 510, { tag: 'CHOOSE', title: 'What matters more?', lines: [['Latency → 3 replicas', H.COL.cyan], ['Scale and cost → erasure coding', lt > T.pick2 ? H.COL.amber : H.COL.dim]], color: H.COL.lime, a: Math.min(inn(lt, T.pick), out), size: 24 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archipelago(K.root, 25);
      K.meta.stars[0].at = K.say('flush to disk before you acknowledge', -0.3); K.meta.stars[1].at = K.say('nothing is free', -0.3); K.meta.stars[2].at = K.say('spread copies out', -0.3);
      return { A };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), a = lerp(0.2, 0.7, p);
      K.cam.set([Math.sin(a) * 52, lerp(22, 30, p), Math.cos(a) * 52], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      animArch(s.A, lt);
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[3.4, 'packet', 0.4], [8.4, 'packet', 0.4]];
scenes.ack.cues = (K, s) => [[s.T.w + 1.0, 'drop', 0.5], [s.T.ok + 0.8, 'pass', 0.6], [s.T.cut, 'impact', 0.8], [s.T.gone, 'deny', 0.6], [s.T.dk + 0.7, 'clink', 0.5], [s.T.bad, 'impact', 0.7], [s.T.f + 0.7, 'drop', 0.6], [s.T.cp + 0.9, 'clink', 0.5], [s.T.cp + 1.2, 'clink', 0.5]];
scenes.inplace.cues = (K, s) => [...s.W.slice(0, -1).map((w) => [w.t, 'tick', 0.6]), [s.T.half + 0.15, 'impact', 0.9], [s.T.nw, 'deny', 0.6]];
scenes.log.cues = (K, s) => [...s.ta.slice(4).map((t) => [t, 'clink', 0.5]), [s.T.seq, 'packet', 0.4], [s.T.cut, 'impact', 0.8], [s.T.rep, 'rewind', 0.6], [s.T.back + 0.2, 'shield', 0.6], [s.T.chk + 0.5, 'deny', 0.6], [s.T.fl + 1.7, 'lock', 0.7], [s.T.lost, 'impact', 0.6]];
scenes.write.cues = (K, s) => [[s.T.w + 0.8, 'clink', 0.6], [s.T.m + 0.8, 'pop', 0.6], [s.T.ok + 0.7, 'pass', 0.6], [s.T.full, 'chime', 0.5], [s.T.fl, 'whoosh', 0.6], [s.T.fl + 1.2, 'drop', 0.7], [s.T.ord + 0.1, 'select', 0.5]];
scenes.read.cues = (K, s) => [[s.T.miss, 'deny', 0.5], [s.T.nw, 'jump', 0.4], [s.T.bf + 0.2, 'pop', 0.5], [s.T.zero, 'select', 0.6], [s.T.one, 'chime', 0.5], [s.T.real, 'packet', 0.5], [s.T.fp, 'deny', 0.7], [s.T.fp + 1.2, 'pass', 0.7]];
scenes.cost.cues = (K, s) => [[s.T.fast + 0.5, 'drop', 0.5], [s.T.fast + 1.4, 'drop', 0.5], [s.T.ver, 'select', 0.5], [s.T.mg, 'rise', 0.5], ...[0, 1, 2, 3, 4, 5].map((i) => [s.T.one + 1.4 + i * 0.22, 'pop', 0.35]), [s.T.keep, 'shield', 0.5], [s.T.lsm, 'whoosh', 0.5]];
scenes.blob.cues = (K, s) => [[s.T.no + 0.5, 'deny', 0.7], [s.T.meta + 1.3, 'pop', 0.5], ...s.at.map((t) => [t + 0.8, 'clink', 0.45]), [s.T.id, 'packet', 0.5], [s.T.idx, 'select', 0.5], [s.T.rd + 0.8, 'pass', 0.6]];
scenes.ec.cues = (K, s) => [[s.T.rep + 0.4, 'pop', 0.5], [s.T.ec, 'rewind', 0.4], [s.T.cut, 'whoosh', 0.5], [s.T.par + 0.3, 'chime', 0.5], [s.T.send + 0.5, 'whoosh', 0.6], ...s.LOST.map((_, k) => [s.T.bad + k * 0.22, 'impact', 0.5]), [s.T.any + 0.2, 'rise', 0.6], [s.T.re + 0.3, 'shield', 0.7]];
scenes.rack.cues = (K, s) => [[0.6, 'drop', 0.4], [s.T.hit, 'impact'], [s.T.seven, 'deny', 0.7], [s.T.sp + 0.2, 'rewind', 0.6], [s.T.sp + 1.4, 'clink', 0.4], [s.T.win + 0.2, 'impact', 0.8], [s.T.win + 1.2, 'shield', 0.7], ...[0, 1, 2].map((i) => [s.T.rep + 0.9 + i * 0.3, 'drop', 0.5])];
scenes.compare.cues = (K, s) => [...[0, 1, 2].map((i) => [s.T.rep + 0.5 + i * 0.4, 'drop', 0.5]), ...Array.from({ length: 12 }, (_, i) => [s.T.ec + 0.35 + i * 0.1, 'pop', 0.25]), [s.T.enc, 'chime', 0.4], [s.T.span + 0.2, 'packet', 0.5], [s.T.fix, 'deny', 0.5], [s.T.back + 0.2, 'shield', 0.5], [s.T.pick, 'select', 0.6]];
