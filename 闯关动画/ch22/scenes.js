// 第 22 关 · 酒店预订系统「守住最后一间房」
import { THREE, PAL, V, island, tower, bit, label, beam, burst, coin, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, lamp, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 22, title: '酒店预订系统', en: 'Hotel Reservation System', quest: '守住最后一间房',
  objectives: ['连住三晚：一起成功或一起回滚', '最后一间房不超卖', '重复提交只扣一次'],
  stars: [{ word: '库存行', sub: '一天一行' }, { word: '并发控制', sub: '守住上限' }, { word: '幂等键', sub: '重复只算一次' }],
  events: [
    { type: 'achieve', text: '库存单位：一天一行', at: ['model', '一天一行', 0.6] },
    { type: 'objective', idx: 0, at: ['multi', 'vEnd', 0.2] },
    { type: 'boss', text: '首领：抢最后一间房', at: ['race', 0.5] },
    { type: 'achieve', text: '武器：悲观锁', at: ['pess', '后来的只能排队', 0] },
    { type: 'defeat', text: '抢最后一间房', at: ['pess', '被拒绝', 0.4] },
    { type: 'achieve', text: '武器：乐观锁', at: ['opt', '冲突少时很划算', -0.3] },
    { type: 'achieve', text: '武器：数据库约束', at: ['constr', '简单', 0] },
    { type: 'objective', idx: 1, at: ['constr', 'vEnd', 0.2] },
    { type: 'boss', text: '首领：重复提交', at: ['idem', 0.5] },
    { type: 'defeat', text: '重复提交', at: ['idem', '第二次提交被挡下', 0.6] },
    { type: 'objective', idx: 2, at: ['idem', '不会重复扣房', 0.4] },
    { type: 'achieve', text: '扩容：按酒店分片', at: ['shard', '单个', -0.2] },
    { type: 'warn', text: '缓存会短暂落后', at: ['cache', '缓存会短暂落后', 0] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, inv: PAL.indigo, lock: PAL.amber, redis: PAL.pink };
const LS = {
  red: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red },
  ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.86)', border: PAL.lime },
  amb: { color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber },
  ind: { color: '#e0e1ff', border: PAL.indigo },
  pink: { color: '#ffe0f4', bg: 'rgba(60,10,48,0.86)', border: PAL.pink },
  plain: { color: '#d8d9ff' },
};
const tag = (root, text, st, size = 0.7, font = SANS) => place(root, label(text, { size, font, ...st }));
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 本章道具 ─────────
/** 浮岛（引擎已修好实心顶面，这里只做转发） */
function isle(o) { return island(o); }
/** 酒店楼：塔楼 + 顶部招牌 + 门廊；win 是「最后一间房」那扇窗 */
function hotel({ w = 6, d = 4.4, h = 11, color = 0x4a3a7e, seed = 22, sign = true } = {}) {
  const t = tower({ w, d, h, color, seed, roof: false });
  const g = t.g;
  if (sign) {
    const sb = mesh(new RoundedBoxGeometry(w * 0.8, 1.1, 0.5, 3, 0.15), mat(0x2a2050, { rough: 0.4, clearcoat: 0.8 })); sb.position.set(0, h + 0.75, 0); g.add(sb);
    const sm = glowMat(PAL.pink, 1.7);
    // 招牌上的「H」：三根发光条
    for (const [x, y, ww, hh] of [[-0.45, 0, 0.16, 0.8], [0.45, 0, 0.16, 0.8], [0, 0, 0.9, 0.14]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.08), sm); b.position.set(x, h + 0.75 + y, 0.28); g.add(b); }
    const st = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8 + 0.04, 0.08, 0.54), glowMat(PAL.pink, 1.5)); st.position.set(0, h + 0.2, 0); g.add(st);
  }
  // 门廊
  const can = mesh(new RoundedBoxGeometry(w * 0.55, 0.22, 1.6, 2, 0.08), mat(0x2b2650, { rough: 0.4 })); can.position.set(0, 2.2, d / 2 + 0.7); g.add(can);
  const cl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.06, 0.06), glowMat(PAL.amber, 1.8)); cl.position.set(0, 2.08, d / 2 + 1.5); g.add(cl);
  for (const sx of [-1, 1]) { const p = mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 6), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); p.position.set(sx * w * 0.24, 1.05, d / 2 + 1.4); g.add(p); }
  const dm = glowMat(PAL.amber, 1.4); const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), dm); door.position.set(0, 0.9 + 0.5, d / 2 + 0.02); g.add(door);
  // 「最后一间」窗：正面偏上的一格
  const wm = glowMat(PAL.amber, 1.8); const win = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), wm); win.position.set(w * 0.22, h * 0.72, d / 2 + 0.03); g.add(win);
  return { g, t, win: wm, h };
}
/** 客房小屋：库存行上「最后一间房」的化身 */
function roomBox({ w = 3.2, h = 2.6, d = 3.0, color = 0x4a3f86 } = {}) {
  const g = new THREE.Group();
  const bm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.6, emissive: PAL.red, emissiveIntensity: 0 });
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.2), bm); body.position.y = h / 2; g.add(body);
  const roof = mesh(new RoundedBoxGeometry(w + 0.5, 0.35, d + 0.5, 2, 0.12), mat(0x2a2d5c, { rough: 0.4 })); roof.position.y = h + 0.15; g.add(roof);
  const rl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.54, 0.07, d + 0.54), glowMat(PAL.cyan, 1.6)); rl.position.y = h - 0.02; g.add(rl);
  const dm = glowMat(PAL.amber, 1.5); const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.75), dm); door.position.set(0, 0.9, d / 2 + 0.01); g.add(door);
  const wm = glowMat(PAL.amber, 1.2); const win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), wm); win.position.set(w / 2 + 0.01, h * 0.6, 0); win.rotation.y = Math.PI / 2; g.add(win);
  const win2 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), wm); win2.position.set(-w / 2 - 0.01, h * 0.6, 0); win2.rotation.y = -Math.PI / 2; g.add(win2);
  const o = { g, top: h + 0.35, door(c, k = 1.5) { setGlow(dm, c, k); setGlow(wm, c, k * 0.8); return o; }, hot(k) { bm.emissiveIntensity = 0.55 * clamp(k); setGlow(rl.material, new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.red), clamp(k)), 1.6); return o; } };
  return o;
}
/** 库存行平台：带发光边框的薄板 */
function rowSlab(w, d, color = PAL.indigo) {
  const g = new THREE.Group();
  const m = mesh(new RoundedBoxGeometry(w, 0.16, d, 2, 0.06), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); m.position.y = 0.08; g.add(m);
  const em = glowMat(color, 1.5);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, 0.17, sz); g.add(e); }
  return { g, glow(c, k = 1.5) { setGlow(em, c, k); } };
}
/** 库存量规：玻璃柱 + 液位（已订）+ 上限环 */
function gauge({ h = 5, r = 0.8, scale = 110, cap = 110, color = PAL.cyan } = {}) {
  const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(r + 0.35, r + 0.5, 0.4, 40), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); base.position.y = 0.2; g.add(base);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.y = 0.4 + h / 2; glass.renderOrder = 5; g.add(glass);
  const lm = glowMat(color, 1.05, { opacity: 0.9 });
  const liq = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.86, 1, 40), lm); g.add(liq);
  const yOf = (v) => 0.4 + h * v / scale;
  const lim = new THREE.Mesh(new THREE.TorusGeometry(r + 0.1, 0.07, 8, 64), glowMat(PAL.amber, 2.0)); lim.rotation.x = Math.PI / 2; lim.position.y = yOf(cap); g.add(lim);
  const capTop = mesh(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.16, 40), mat(0x3a3d78, { rough: 0.3, clearcoat: 1 })); capTop.position.y = 0.4 + h + 0.08; g.add(capTop);
  const o = {
    g, yOf, top: 0.4 + h + 0.16,
    set(v, c = color) { const hh = Math.max(0.001, h * clamp(v / scale)); liq.scale.y = hh; liq.position.y = 0.4 + hh / 2; setGlow(lm, c, 1.05); return o; },
    limit(c, k = 2.0) { setGlow(lim.material, c, k); return o; },
  };
  return o;
}
/** 挂锁 */
function padlock(color = PAL.amber) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.75, roughness: 0.3, emissive: color, emissiveIntensity: 0.25, clearcoat: 1 });
  const body = mesh(new RoundedBoxGeometry(1.5, 1.2, 0.55, 3, 0.16), m); body.position.y = 0.6; g.add(body);
  const shg = new THREE.Group(); g.add(shg);
  const sh = mesh(new THREE.TorusGeometry(0.48, 0.12, 10, 32, Math.PI), mat(0xc9cfe8, { metal: 0.8, rough: 0.25 })); shg.add(sh);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), new THREE.MeshBasicMaterial({ color: 0x10102a })); hole.position.set(0, 0.66, 0.285); g.add(hole);
  const o = { g, close(k) { shg.position.y = 1.2 + (1 - clamp(k)) * 0.55; return o; }, color(c) { m.color.set(c); m.emissive.set(c); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  o.close(1); return o;
}
/** 数据包：小立方体 + 光晕 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const m = glowMat(color, 2.0); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.1), m); g.add(c);
  const h = halo(color, s * 3.2, 0.6); g.add(h);
  return { g, m, color(cc) { setGlow(m, cc, 2.0); h.material.color.set(cc).multiplyScalar(0.6); }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); } };
}
/** 订单卡（小箱子） */
function orderBox(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.22, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.5, 0.5, 1.1, 3, 0.1), m); b.position.y = 0.25; const g = new THREE.Group(); g.add(b);
  const st = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.12), glowMat(0xffffff, 1.2)); st.position.set(0, 0.52, 0); g.add(st);
  return { g, m, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, color(c) { m.color.set(c); m.emissive.set(c); } };
}
/** 事务框：玻璃盒 + 发光棱 */
function txBox(w, h, d, color = PAL.cyan) {
  const g = new THREE.Group(), em = glowMat(color, 1.6);
  const E = [[w, 0.1, 0.1, 0, 0, d / 2], [w, 0.1, 0.1, 0, 0, -d / 2], [w, 0.1, 0.1, 0, h, d / 2], [w, 0.1, 0.1, 0, h, -d / 2], [0.1, h, 0.1, w / 2, h / 2, d / 2], [0.1, h, 0.1, -w / 2, h / 2, d / 2], [0.1, h, 0.1, w / 2, h / 2, -d / 2], [0.1, h, 0.1, -w / 2, h / 2, -d / 2], [0.1, 0.1, d, w / 2, h, 0], [0.1, 0.1, d, -w / 2, h, 0], [0.1, 0.1, d, w / 2, 0, 0], [0.1, 0.1, d, -w / 2, 0, 0]];
  for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); g.add(m); }
  const gm = new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.06, roughness: 0.1, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm); glass.position.y = h / 2; g.add(glass);
  return { g, color(c, k = 1.6, op = 0.06) { setGlow(em, c, k); gm.color.set(c); gm.opacity = op; }, show(s) { g.visible = s > 0.01; g.scale.set(1, Math.max(0.001, s), 1); } };
}
/** 订房终端 */
function kiosk() {
  const g = new THREE.Group();
  const p = mesh(new RoundedBoxGeometry(1.2, 2.2, 0.9, 3, 0.15), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); p.position.y = 1.1; g.add(p);
  const hd = mesh(new RoundedBoxGeometry(2.2, 1.6, 0.3, 3, 0.12), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); hd.position.set(0, 2.9, 0.1); hd.rotation.x = -0.25; g.add(hd);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), glowMat(0x2a3a8a, 1.0)); scr.position.set(0, 2.92, 0.27); scr.rotation.x = -0.25; g.add(scr);
  const bm = glowMat(PAL.cyan, 1.6); const btn = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.36), bm); btn.position.set(0, 2.62, 0.34); btn.rotation.x = -0.25; g.add(btn);
  return { g, btn(c, k = 1.6) { setGlow(bm, c, k); } };
}
/** 小型账本岛上的库存格（实例化），给「七千三百万行」的规模感 */
function ledgerField(n, m, pitch, seed) {
  const geo = new THREE.BoxGeometry(pitch * 0.72, 1, pitch * 0.72);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshPhysicalMaterial({ color: 0x3e4590, emissive: PAL.cyan, emissiveIntensity: 0.28, roughness: 0.4, clearcoat: 0.6 }), n * m);
  const M = new THREE.Matrix4(); let k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const hh = 0.2 + rnd(seed * 31 + i * 7 + j * 13) * 0.9; M.makeScale(1, hh, 1); M.setPosition((i - (n - 1) / 2) * pitch, hh / 2, (j - (m - 1) / 2) * pitch); im.setMatrixAt(k++, M); }
  im.castShadow = true; im.receiveShadow = true; return im;
}
/** 读档重来（HUD 叠层） */
function rewindFx(H, lt, t0, text) {
  const a = pulse(lt, t0 - 0.1, t0 + 1.1, 0.2); if (a <= 0) return;
  H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore();
  H.txt(text, 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 });
}
/** 沿直线走：返回进度；走动时有小跳 */
function go(b, A, B, t0, t1, lt, y = Y) {
  const k = P(lt, t0, t1), e = eIO(k), moving = k > 0 && k < 1;
  b.at(lerp(A[0], B[0], e), y + (moving ? hop((lt * 2.6) % 1) * 0.28 : 0), lerp(A[1], B[1], e));
  if (moving) b.look(B[0], B[1]);
  return k;
}
/** 抛物线飞行 */
function arc(o, A, B, k, hgt = 2.5) { const e = eIO(k); o.g.position.set(lerp(A[0], B[0], e), lerp(A[1], B[1], e) + hop(k) * hgt, lerp(A[2], B[2], e)); }

/** 酒店岛：主楼 + 两翼 + 门前的日历路 */
function hotelIsland(root, { seed = 22 } = {}) {
  const isl = place(root, isle({ r: 16, seed: 63, tiles: true }), 0, 0, 0);
  const main = place(root, hotel({ w: 6.4, d: 4.6, h: 12, seed: seed + 1 }), 0, Y, -4);
  const w1 = place(root, hotel({ w: 4.2, d: 4, h: 7.5, color: 0x3b3f82, seed: seed + 2, sign: false }), -8, Y, -2.5);
  const w2 = place(root, hotel({ w: 4.2, d: 4, h: 8.5, color: 0x33437e, seed: seed + 3, sign: false }), 8, Y, -2.5);
  // 门前的步道
  const pm = mat(0x6b4a52, { rough: 0.8 });
  for (let k = 0; k < 9; k++) { const pl = mesh(new RoundedBoxGeometry(2.8, 0.14, 1.0, 2, 0.06), pm); pl.position.set(0, Y + 0.05, 1.6 + k * 1.25); root.add(pl); }
  // 日历路：七根小量规
  const days = Array.from({ length: 7 }, (_, i) => { const a = -0.9 + i * 0.3; const gg = place(root, gauge({ h: 1.8, r: 0.35, color: PAL.cyan }), Math.sin(a) * 11, Y, Math.cos(a) * 11 - 3); gg.set(60 + rnd(i * 5) * 45); return gg; });
  return { isl, main, w1, w2, days };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const h = hotelIsland(K.root);
      const bits = Array.from({ length: 10 }, () => place(K.root, bit({ color: C.req })));
      return { h, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-40, -28, p), lerp(30, 17, p), lerp(46, 36, p)], [lerp(-6, -5, p), lerp(4, 5, p), lerp(0, 1, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      setGlow(s.h.main.win, PAL.amber, 1.0 + 1.6 * ((lt * 1.2) % 1 < 0.55 ? 1 : 0.2));
      for (const t of [s.h.main, s.h.w1, s.h.w2]) t.t.blink(lt);
      // 客人沿步道排队走向大门
      s.bits.forEach((b, i) => {
        const u = ((lt * 0.12 + i / 10) % 1), z = lerp(13, 2.6, u);
        b.at(Math.sin(i * 2.1) * 0.6, Y + hop((lt * 2 + rnd(i)) % 1) * 0.25, z).face(Math.PI).tint(C.req).show(Math.min(eOut(P(u, 0, 0.1)), 1 - P(u, 0.9, 1)));
      });
    },
  },

  // ───────── 库存模型：一天一行 ─────────
  model: {
    mood: 'calm', stage: '侦察 · 卖的到底是什么',
    build(K) {
      const isl = place(K.root, isle({ r: 16, seed: 86, tiles: true }), 0, 0, 0);
      const ht = place(K.root, hotel({ w: 5, d: 4, h: 10, seed: 31 }), -9.5, Y, -5);
      const g = place(K.root, bit({ color: C.req, scale: 1.25 }), -9.5, Y, 3.2);
      const want = tag(K.root, '订：大床房 × 1（房型）', LS.ok, 0.62);
      const notRoom = tag(K.root, '✕ 不是「1208 号房」', LS.red, 0.6);
      // 账本：3 种房型 × 7 天
      const types = ['大床房', '双床房', '套房'], cols = 7, x0 = -2.4, z0 = -4.6, px = 2.0, pz = 3.0;
      const tiles = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < cols; c++) {
        const tg = new THREE.Group(); place(K.root, tg, x0 + c * px, Y, z0 + r * pz);
        const base = mesh(new RoundedBoxGeometry(1.7, 0.18, 2.4, 2, 0.06), mat(0x262852, { rough: 0.5, clearcoat: 0.5 })); base.position.y = 0.09; tg.add(base);
        const v = r === 0 ? [80, 82, 86, 90, 95, 70, 64][c] : 40 + rnd(r * 17 + c * 5) * 60;
        const hh = 0.15 + 1.6 * v / 110;
        const bar = mesh(new RoundedBoxGeometry(0.8, hh, 0.8, 2, 0.08), new THREE.MeshPhysicalMaterial({ color: [0x4a4fb0, 0x3d6aa8, 0x6a4ea8][r], emissive: [PAL.cyan, PAL.indigo, PAL.pink][r], emissiveIntensity: 0.14, roughness: 0.35, clearcoat: 0.8 }));
        bar.position.y = 0.18 + hh / 2; tg.add(bar);
        tiles.push({ g: tg, r, c });
      }
      const rowL = types.map((t, r) => tag(K.root, t, LS.plain, 0.55));
      rowL.forEach((l, r) => l.g.position.set(x0 - 2.0, Y + 0.4, z0 + r * pz));
      const dateL = tag(K.root, '日期 → 6/1 · 6/2 · 6/3 …', LS.plain, 0.5);
      dateL.g.position.set(x0 + 3 * px, Y + 0.3, z0 + 2 * pz + 2.4);
      const hl = place(K.root, ring(1.7, { color: PAL.lime, k: 2.0 }), x0, Y + 0.2, z0);
      const hlL = tag(K.root, '一行 = 酒店 211 · 大床房 · 6/1', LS.ok, 0.58);
      hlL.g.position.set(x0 + 0.6, Y + 3.0, z0);
      // 远处的同类账本岛（规模感）
      const far = [[30, -6, -14, 9, 1], [-30, -8, -18, 8, 2], [8, -10, -36, 10, 3], [36, -12, 10, 7, 4]].map(([x, y, z, r, sd]) => {
        const g2 = new THREE.Group(); place(K.root, g2, x, y, z);
        g2.add(island({ r, seed: 40 + sd, deco: false, top: 0x2b4f62 }).g);
        const f = ledgerField(Math.round(r * 1.2), Math.round(r * 1.2), 1.15, sd); f.position.y = Y; g2.add(f);
        return g2;
      });
      const db = place(K.root, silo({ r: 1.6, h: 3.8, color: PAL.indigo }), 13, Y, 3);
      const dbL = tag(K.root, '一台数据库', LS.ind, 0.65); dbL.g.position.set(13, Y + 5.4, 3);
      const tT = K.say('客人订的是房型'), tN = K.say('不是某一间房'), tRow = K.say('一天一行'), tF = K.say('总房数'), tS = K.say('五千家酒店'), tDB = K.say('一台数据库');
      return { isl, ht, g, want, notRoom, tiles, rowL, dateL, hl, hlL, far, db, dbL, tT, tN, tRow, tF, tS, tDB, x0, z0, px, pz };
    },
    update(s, lt, d, K) {
      const pull = eIO(P(lt, s.tS - 0.4, s.tS + 3.2));
      const g0 = s.tRow - 1.0;
      const cp = keys(lt, [[0, [-15, 10, 22, -8, 4.6, -2]], [g0 - 1.2, [-11, 10, 21, -6, 4.2, -2]], [g0 + 0.6, [1, 12, 19, 3, 1.6, -1.5]], [s.tS - 0.4, [3, 12.5, 18.5, 4, 1.6, -1.5]], [s.tS + 3.2, [6, 30, 44, 4, 0, -6]]]);
      K.cam.set(cp.slice(0, 3), cp.slice(3), lerp(40, 44, pull));
      K.fx.dof(0.5, lerp(0.22, 0.3, pull), 2.2);
      s.ht.t.blink(lt); setGlow(s.ht.win, PAL.amber, 1.2 + 1.2 * pulse(lt, s.tN - 0.2, s.tN + 2.2, 0.2));
      s.g.at(-9.5, Y + hop((lt * 1.4) % 1) * 0.15, 3.2).face(0.4).tint(C.req).show(1);
      s.want.g.position.set(-9.5, Y + 2.4, 3.2); s.want.show(pulse(lt, s.tT - 0.2, s.tRow - 0.4, 0.3));
      s.notRoom.g.position.set(-8.2, Y + 6.6, -2.6); s.notRoom.show(pulse(lt, s.tN, s.tRow + 0.6, 0.3));
      // 生成库存格：一行一行长出来
      s.tiles.forEach((t) => { const k = eBack(P(lt, g0 + t.c * 0.12 + t.r * 0.25, g0 + t.c * 0.12 + t.r * 0.25 + 0.5)); t.g.visible = k > 0.01; t.g.scale.set(1, Math.max(0.001, k), 1); });
      s.rowL.forEach((l, r) => l.show(eOut(P(lt, g0 + r * 0.25, g0 + r * 0.25 + 0.4)) * (1 - P(pull, 0.3, 0.6))));
      s.dateL.show(eOut(P(lt, g0 + 1.0, g0 + 1.5)) * (1 - P(pull, 0.3, 0.6)));
      const hk = eOut(P(lt, s.tRow + 0.2, s.tRow + 0.7)); s.hl.show(hk * (0.9 + 0.1 * Math.sin(lt * 5))); s.hlL.show(hk * (1 - P(pull, 0.2, 0.5)));
      s.far.forEach((f, i) => { const k = eOut(P(lt, s.tS + i * 0.35, s.tS + i * 0.35 + 1.2)); f.visible = k > 0.01; f.position.y = [-6, -8, -10, -12][i] - (1 - k) * 14; });
      const dk = eBack(P(lt, s.tDB - 0.6, s.tDB)); s.db.g.visible = dk > 0.01; s.db.g.scale.setScalar(Math.max(0.001, dk)); s.db.fill(0.25 + 0.4 * P(lt, s.tDB, s.tDB + 1.5));
      s.dbL.show(eOut(P(lt, s.tDB - 0.2, s.tDB + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const a1 = pulse(lt, s.tF - 0.4, s.tS - 0.1, 0.3);
      H.card(1330, 330, 530, { tag: 'ROOM_TYPE_INVENTORY', title: '库存表 · 一天一行', lines: [['hotel_id 211 · room_type 1001', H.COL.mute], ['date 2021-06-01', H.COL.mute], ['total_inventory  100', H.COL.ink], ['total_reserved    80', H.COL.amber]], color: H.COL.indigo, a: a1, size: 24 });
      const a2 = eOut(P(lt, s.tS, s.tS + 0.5)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'ESTIMATE', title: '≈ 7300 万行', lines: [['5000 酒店 × 20 房型', H.COL.ink], ['× 2 年 × 365 天', H.COL.ink], ['原文：单台数据库放得下', H.COL.mute]], color: H.COL.cyan, a: a2, size: 25 });
    },
    cues: (K, s) => [[s.tRow - 1.0, 'rise', 0.6], [s.tS, 'whoosh', 0.4], [s.tDB - 0.4, 'pop', 0.6]],
  },

  // ───────── 任务一：连住三晚 ─────────
  multi: {
    mood: 'action', stage: '任务一 · 连住三晚',
    build(K) {
      const isl = place(K.root, isle({ r: 15, seed: 71, tiles: true }), 0, 0, 0);
      const road = mesh(new RoundedBoxGeometry(24, 0.12, 2.6, 2, 0.05), mat(0x2a2850, { rough: 0.6, clearcoat: 0.4 })); road.position.set(0, Y + 0.06, 2.6); K.root.add(road);
      for (let k = 0; k < 11; k++) { const dsh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 0.12), glowMat(PAL.cyan, 1.2)); dsh.position.set(-11 + k * 2.2, Y + 0.14, 2.6); K.root.add(dsh); }
      const xs = [-6, 0, 6];
      const gs = xs.map((x) => place(K.root, gauge({ h: 5.2, r: 0.95, color: PAL.cyan }), x, Y, -1.2));
      const cnt = xs.map((x) => tag(K.root, '80 / 110', LS.amb, 0.72, MONO));
      cnt.forEach((c, i) => c.g.position.set(xs[i], Y + 7.2, -1.2));
      const dates = ['6月1日', '6月2日', '6月3日'].map((t, i) => { const l = tag(K.root, t, LS.plain, 0.55); l.g.position.set(xs[i], Y + 0.2, 0.6); return l; });
      const tx = place(K.root, txBox(16.5, 6.9, 5.0, PAL.cyan), 0, Y, -0.8);
      const txL = tag(K.root, '同一个事务', LS.ok, 0.75); txL.g.position.set(0, Y + 9.3, -0.8);
      const rbL = tag(K.root, '↺ 整笔回滚', LS.red, 0.8); rbL.g.position.set(0, Y + 9.3, -0.8);
      const halfL = tag(K.root, '✕ 只订头尾两晚', LS.red, 0.62); halfL.g.position.set(0, Y + 3.2, 3.8);
      const g = place(K.root, bit({ color: C.req, scale: 1.2 }));
      const fx = xs.map(() => place(K.root, burst({ color: PAL.lime, n: 14, size: 0.12, spread: 1.4, up: 1.6 })));
      const bad = place(K.root, burst({ color: PAL.red, n: 24, size: 0.14, spread: 2, up: 2.2 }), 0, Y + 5.6, -1.2);
      const t3 = K.say('同时改三行库存'), tOK = K.say('都能订'), tF = K.say('可如果中间那晚'), tRB = K.say('整笔预订必须一起回滚'), tHalf = K.say('不能只订到头尾两晚'), tT = K.say('放进同一个事务');
      // 第一遍：三晚都 +1；第二遍：第一晚 +1，第二晚失败，回滚
      const pass1 = [tOK - 2.0, tOK - 1.2, tOK - 0.4], p2a = tF + 1.6, p2b = tRB - 0.3, tBack = tRB + 0.7;
      return { isl, gs, cnt, dates, tx, txL, rbL, halfL, g, fx, bad, xs, t3, tOK, tF, tRB, tHalf, tT, pass1, p2a, p2b, tBack };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-7, 5, p), lerp(11, 10, p), lerp(28, 27, p)], [lerp(1.5, 3.0, p), 3.6, 0], 40);
      K.fx.dof(0.5, 0.24, 2.2);
      const ph2 = lt >= s.tF - 0.3;
      const base = ph2 ? [80, 110, 86] : [80, 82, 86];
      const fade2 = pulse(lt, s.tF - 0.6, s.tF + 0.1, 0.25); // 切换时的短暂闪
      s.gs.forEach((gg, i) => {
        let v = base[i], col = PAL.cyan, add = 0;
        if (!ph2) { if (lt > s.pass1[i]) { add = 1; col = PAL.lime; } }
        else {
          if (i === 0 && lt > s.p2a && lt < s.tBack) { add = 1; col = PAL.amber; }
          if (i === 1) col = PAL.red;
          if (lt > s.tT) col = i === 1 ? PAL.red : PAL.cyan;
        }
        gg.set(v + add, col).limit(i === 1 && ph2 ? PAL.red : PAL.amber, i === 1 && ph2 ? 2.4 + Math.sin(lt * 8) * 0.6 : 2.0);
        s.cnt[i].set(`${v + add} / 110`, i === 1 && ph2 ? '#ffb3bd' : add ? (ph2 ? '#ffe7b0' : '#e6ffd6') : '#ffe7b0');
        s.cnt[i].show(eOut(P(lt, 0.8 + i * 0.25, 1.3 + i * 0.25)) * (1 - fade2 * 0.8));
        s.dates[i].show(eOut(P(lt, 0.5, 1.0)));
        s.fx[i].at(s.xs[i], Y + 5.8, -1.2).play(ph2 ? (i === 0 ? P(lt, s.p2a, s.p2a + 0.8) : 0) : P(lt, s.pass1[i], s.pass1[i] + 0.8));
      });
      s.bad.play(P(lt, s.p2b, s.p2b + 0.9));
      // 事务框：出现 → 绿（提交）→ 红（回滚）→ 稳定
      const tk = eOut(P(lt, s.t3 - 0.2, s.t3 + 0.6));
      let tc = PAL.cyan, tkk = 1.6;
      if (!ph2 && lt > s.tOK + 0.1) { tc = PAL.lime; tkk = 1.6 + 1.4 * pulse(lt, s.tOK + 0.1, s.tOK + 1.0, 0.15); }
      if (ph2 && lt > s.p2b && lt < s.tT) { tc = PAL.red; tkk = 1.6 + 1.2 * pulse(lt, s.tBack - 0.2, s.tBack + 0.6, 0.15); }
      if (lt >= s.tT) { tc = PAL.lime; tkk = 1.6 + 0.8 * pulse(lt, s.tT, s.tT + 0.8, 0.2); }
      s.tx.show(tk); s.tx.color(tc, tkk, tc === PAL.red ? 0.1 : 0.06);
      s.txL.show(eOut(P(lt, s.tT, s.tT + 0.5)));
      s.rbL.show(pulse(lt, s.tBack - 0.2, s.tT - 0.1, 0.25));
      s.halfL.show(pulse(lt, s.tHalf, s.tT - 0.2, 0.25));
      K.fx.flash(0.6, 0.8, 1, 0.3 * pulse(lt, s.tBack - 0.1, s.tBack + 0.5, 0.15));
      // 客人沿日历路走
      const walk = (t0, t1, x1) => { const k = P(lt, t0, t1); return lerp(-11, x1, k); };
      let x, a = 1, col = C.req;
      if (!ph2) { x = lt < s.pass1[0] - 1.2 ? lerp(-13, -9, eOut(P(lt, s.t3 - 1.0, s.t3))) : walk(s.pass1[0] - 1.2, s.pass1[2] + 0.4, 7.5); a = 1 - fade2; if (lt > s.tOK + 0.2) col = C.ok; }
      else { const xe = lt < s.p2b ? walk(s.tF + 0.2, s.p2b, 0) : 0; x = xe; a = eOut(P(lt, s.tF, s.tF + 0.4)); if (lt > s.p2b) { col = C.bad; } if (lt > s.tBack) x = lerp(0, -4, eOut(P(lt, s.tBack, s.tBack + 1.2))); if (lt > s.tT) col = C.req; }
      const moving = ph2 ? lt < s.p2b && lt > s.tF + 0.2 : lt > s.pass1[0] - 1.2 && lt < s.pass1[2] + 0.4;
      const z = ph2 && lt > s.p2b && lt < s.tBack ? 2.6 + eOut(P(lt, s.p2b, s.p2b + 0.4)) * 0.8 : 2.6;
      s.g.at(x, Y + (moving ? hop((lt * 2.6) % 1) * 0.3 : 0) + (ph2 && lt > s.p2b ? hop(P(lt, s.p2b, s.p2b + 0.5)) * 0.7 : 0), z).face(ph2 && lt > s.tBack && lt < s.tBack + 1.2 ? -Math.PI / 2 : Math.PI / 2).tint(col, 0.4).squash(ph2 && lt > s.p2b && lt < s.p2b + 0.12 ? 0.7 : 1).show(a);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tT - 0.1, s.tT + 0.5)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'TRANSACTION', title: '一个事务，三件事', lines: [['① 检查每一晚的库存', H.COL.ink], ['② 三行库存一起扣减', H.COL.ink], ['③ 写入预订订单', H.COL.ink], ['任何一步失败 → 全部回滚', H.COL.amber]], color: H.COL.lime, a, size: 24 });
    },
    cues: (K, s) => [...s.pass1.map((t) => [t, 'pass', 0.5]), [s.tOK + 0.1, 'chime', 0.5], [s.p2a, 'pass', 0.4], [s.p2b, 'deny', 0.7], [s.tBack - 0.2, 'rewind', 0.6], [s.tT, 'lock', 0.5]],
  },
};

// ───────── 最后一间房：首领战与三件武器共用的舞台 ─────────
function lastRoom(root, { seed = 31 } = {}) {
  const isl = place(root, isle({ r: 14, seed: [63, 71, 86][seed % 3], tiles: true }), 0, 0, 0);
  const slab = place(root, rowSlab(7.5, 5.2, PAL.indigo), 0, Y, -1.0);
  const room = place(root, roomBox(), 0, Y + 0.16, -1.6);
  const cnt = tag(root, '已订 109 / 110', LS.amb, 0.95, MONO); cnt.g.position.set(0, Y + 6.4, -1.6);
  const rl = tag(root, '库存行 · 6月3日 · 大床房', LS.plain, 0.5); rl.g.position.set(0, Y + 0.2, 2.2);
  const w1 = place(root, hotel({ w: 4, d: 3.6, h: 8, color: 0x3b3f82, seed: seed + 1, sign: false }), -9, Y, -7);
  const w2 = place(root, hotel({ w: 4, d: 3.6, h: 9.5, color: 0x33437e, seed: seed + 2, sign: false }), 9, Y, -7);
  const A = place(root, bit({ color: C.req, scale: 1.2 })), B = place(root, bit({ color: C.req, scale: 1.2 }));
  const rd = [0, 1].map(() => place(root, packet(PAL.indigo, 0.42)));
  const lA = tag(root, '', LS.ind, 0.58), lB = tag(root, '', LS.ind, 0.58);
  return { isl, slab, room, cnt, rl, w1, w2, A, B, rd, lA, lB };
}
const SIDE = [[-6.5, 5.2], [6.5, 5.2]], DOOR = [[-0.55, 1.3], [0.55, 1.3]];
function roomCam(K, lt, d, { az0 = -8, az1 = 8, el = 19, dist = 19.5 } = {}) {
  const p = eIO(P(lt, 0, d));
  K.cam.orbit([1.8, 2.4, 1.0], lerp(az0, az1, p), el, dist, 40);
  K.fx.dof(0.52, 0.26, 2.0);
}
function setLabel(l, b, text, st, a, dy = 2.3) { l.g.position.set(b.g.position.x, b.g.position.y + dy, b.g.position.z); l.set(text, st.color); l.L.border = st.border == null ? null : '#' + st.border.toString(16).padStart(6, '0'); l.L.bg = st.bg || 'rgba(14,16,44,0.82)'; l.show(a); }

Object.assign(scenes, {
  // ───────── 首领：抢最后一间房 ─────────
  race: {
    mood: 'boss', stage: '首领 · 抢最后一间房',
    build(K) {
      const st = lastRoom(K.root);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 0, Y + 2.5, -0.5);
      const over = tag(K.root, '超卖！111 > 110', LS.red, 0.85); over.g.position.set(0, Y + 4.6, 1.2);
      const tIn = K.say('两个客人同时下单'), tRead = K.say('都读到一百零九'), tAdd = K.say('各自加一'), tRes = K.say('结果是'), tCA = K.say('先查后改');
      return { ...st, boom, over, tIn, tRead, tAdd, tRes, tCA };
    },
    update(s, lt, d, K) {
      roomCam(K, lt, d, { az0: -14, az1: 10 });
      const bad = lt > s.tRes - 0.1;
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2) + (bad ? 0.1 : 0));
      K.cam.shake(0.3 * pulse(lt, s.tRes - 0.1, s.tRes + 0.8, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.25 * pulse(lt, s.tRes - 0.1, s.tRes + 0.4, 0.1));
      s.w1.t.blink(lt); s.w2.t.blink(lt);
      const Bs = [s.A, s.B], Ls = [s.lA, s.lB];
      const enter = [s.tRes - 0.7, s.tRes - 0.15];
      Bs.forEach((b, i) => {
        const S = SIDE[i], start = [S[0] * 1.5, S[1] + 2];
        if (lt < s.tAdd - 0.2) { go(b, start, S, s.tIn - 1.4, s.tIn + 0.2, lt); if (lt > s.tIn + 0.2) b.look(0, -1.6); }
        else { go(b, S, DOOR[i], s.tAdd - 0.2, enter[i], lt); if (lt > enter[i]) b.look(0, -1.6); }
        const jam = bad ? Math.sin(lt * 18 + i * 3) * 0.05 : 0;
        if (bad) b.at(DOOR[i][0] + jam, Y + hop(P(lt, s.tRes, s.tRes + 0.4)) * 0.6, DOOR[i][1]).look(-DOOR[i][0] * 4, DOOR[i][1] - 1);
        b.tint(bad ? C.bad : C.req, bad ? 0.5 : 0.32).squash(bad && lt < s.tRes + 0.15 ? 0.7 : 1).show(eBack(P(lt, s.tIn - 1.4, s.tIn - 1.0)));
        // 读包：库存行 → 客人
        const k = P(lt, s.tRead - 0.5 + i * 0.15, s.tRead + 0.25 + i * 0.15);
        s.rd[i].show(k > 0 && k < 1 ? 1 : 0); arc(s.rd[i], [0, Y + 3.2, -1.6], [S[0], Y + 1.6, S[1]], k, 2.5);
        const txt = bad ? '✕ 两人挤进同一间' : '读到 109 · 还剩 1 间';
        setLabel(Ls[i], b, txt, bad ? LS.red : LS.ind, eOut(P(lt, s.tRead + 0.3, s.tRead + 0.7)) * fadeOut(lt, d) * (bad && i === 1 ? 0 : 1));
        if (bad) Ls[i].g.position.set(0, Y + 2.4, 2.2);
      });
      const n = lt > enter[1] ? 111 : lt > enter[0] ? 110 : 109;
      s.cnt.set(n > 110 ? `已订 ${n} / 110  ✕` : `已订 ${n} / 110`, n > 110 ? '#ffb3bd' : '#ffe7b0'); s.cnt.show(1);
      s.room.door(bad ? PAL.red : PAL.amber, 1.5 + (bad ? 0.6 * Math.sin(lt * 10) ** 2 : 0)).hot(bad ? 0.6 + 0.4 * Math.sin(lt * 6) ** 2 : 0);
      s.slab.glow(bad ? PAL.red : PAL.indigo);
      s.boom.play(P(lt, s.tRes, s.tRes + 1.1));
      s.over.show(pulse(lt, s.tRes + 0.2, d - 0.3, 0.25));
      s.rl.show(1 - P(lt, s.tAdd, s.tAdd + 0.4));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tCA - 0.2, s.tCA + 0.4)) * fadeOut(lt, d);
      H.card(1330, 340, 530, { tag: 'CHECK-THEN-ACT · 竞态', title: '先查后改，没有保护', lines: [['两个事务都读到旧值 109', H.COL.ink], ['各自 +1 → 111，超过上限', H.COL.red]], color: H.COL.red, a, size: 24 });
    },
    cues: (K, s) => [[s.tRead - 0.4, 'packet', 0.5], [s.tRes - 0.7, 'pop', 0.5], [s.tRes - 0.15, 'pop', 0.5], [s.tRes, 'impact', 0.8]],
  },

  // ───────── 武器一：悲观锁 ─────────
  pess: {
    mood: 'action', stage: '武器一 · 悲观锁',
    build(K) {
      const st = lastRoom(K.root, { seed: 32 });
      const lk = place(K.root, padlock(PAL.amber));
      const wait = place(K.root, ring(1.1, { color: PAL.amber, k: 1.8 }), 3.6, Y + 0.05, 3.6);
      const tL = K.say('锁住这一行'), tQ = K.say('后来的只能排队'), tG = K.say('等它拿到锁'), tX = K.say('被拒绝'), tC = K.say('代价是');
      const t1in = tQ + 0.2; // A 提交（进房）
      return { ...st, lk, wait, tL, tQ, tG, tX, tC, t1in };
    },
    update(s, lt, d, K) {
      roomCam(K, lt, d, { az0: -10, az1: 12 });
      K.fx.mood(0xff2244, 0.35 * (1 - P(lt, s.tX, s.tX + 1.5)));
      s.w1.t.blink(lt); s.w2.t.blink(lt);
      const A = s.A, B = s.B;
      // A：先到，拿锁，进房
      go(A, [-14, 8], DOOR[0], 0.6, s.tL - 0.2, lt); if (lt > s.tL - 0.2) A.look(0, -1.6);
      const ain = P(lt, s.t1in, s.t1in + 0.8);
      if (lt > s.t1in) A.at(lerp(DOOR[0][0], 0, ain), Y, lerp(DOOR[0][1], -0.4, ain)).look(0, -2);
      A.tint(lt > s.t1in ? C.ok : C.req, 0.4).show(Math.min(eBack(P(lt, 0.6, 1.0)), 1 - P(ain, 0.6, 1)));
      // B：后到，排队，拿锁后读到 110，被拒绝
      const bQ = [3.6, 3.6];
      if (lt < s.tG) { go(B, [14, 9], bQ, s.tQ - 1.4, s.tQ + 0.2, lt); if (lt > s.tQ + 0.2) B.look(0, -1.6); }
      else if (lt < s.tX - 0.1) { go(B, bQ, DOOR[1], s.tG, s.tG + 0.9, lt); if (lt > s.tG + 0.9) B.look(0, -1.6); }
      else { const k = P(lt, s.tX - 0.1, s.tX + 0.9); B.at(lerp(DOOR[1][0], 3.2, eOut(k)), Y + hop(P(lt, s.tX - 0.1, s.tX + 0.5)) * 0.9, lerp(DOOR[1][1], 5.5, eOut(k))).look(0, -1.6); }
      B.tint(lt > s.tX - 0.1 ? C.bad : C.req, 0.45).squash(lt > s.tX - 0.1 && lt < s.tX + 0.05 ? 0.7 : 1).show(eBack(P(lt, s.tQ - 1.4, s.tQ - 1.0)));
      s.wait.show(pulse(lt, s.tQ, s.tG + 0.3, 0.3) * (0.85 + 0.15 * Math.sin(lt * 6)));
      // 锁：A 拿锁（落下合上）→ A 提交后打开 → B 拿锁（合上）→ B 被拒后打开
      const drop = eOut(P(lt, s.tL - 0.3, s.tL + 0.3));
      const close = lt < s.tG - 0.4 ? eOut(P(lt, s.tL + 0.2, s.tL + 0.5)) : lt < s.tG + 0.6 ? 1 - eOut(P(lt, s.tG - 0.4, s.tG - 0.1)) + eOut(P(lt, s.tG + 0.3, s.tG + 0.6)) : 1 - eOut(P(lt, s.tX + 0.6, s.tX + 0.9));
      s.lk.g.position.set(0, lerp(Y + 9, Y + 3.0, drop), -0.05); s.lk.g.rotation.y = Math.sin(lt * 1.3) * 0.15;
      s.lk.show(drop * fadeOut(lt, d)); s.lk.close(close);
      s.lk.color(lt > s.tG && lt < s.tX + 0.6 ? 0xffd27a : PAL.amber);
      const n = lt > s.t1in + 0.5 ? 110 : 109;
      s.cnt.set(`已订 ${n} / 110`, n === 110 ? '#e6ffd6' : '#ffe7b0'); s.cnt.show(1); s.cnt.g.position.y = Y + 6.6;
      s.room.door(PAL.amber, lt > s.tL && lt < s.tX + 0.9 ? 1.8 : 1.4).hot(0);
      s.slab.glow(lt > s.tL - 0.1 && lt < s.tX + 0.9 ? PAL.amber : PAL.indigo, 1.5);
      setLabel(s.lA, A, '拿到锁 · 读 109', LS.amb, pulse(lt, s.tL + 0.2, s.t1in + 0.4, 0.25));
      const bt = lt < s.tG ? '排队等锁…' : lt < s.tX - 0.1 ? '拿到锁 · 读到 110' : '✕ 110 + 1 > 110';
      setLabel(s.lB, B, bt, lt < s.tG ? LS.amb : lt < s.tX - 0.1 ? LS.ind : LS.red, eOut(P(lt, s.tQ + 0.2, s.tQ + 0.6)) * fadeOut(lt, d));
      s.rl.show(1 - P(lt, s.tL, s.tL + 0.4));
    },
    hud(s, lt, d, H, K) {
      const a1 = pulse(lt, s.tL - 0.2, s.tC - 0.1, 0.3);
      H.card(1330, 330, 530, { tag: 'PESSIMISTIC LOCK', title: 'SELECT … FOR UPDATE', lines: [['锁住这一行，直到提交或回滚', H.COL.ink], ['其他事务排队等待', H.COL.mute]], color: H.COL.amber, a: a1, size: 24 });
      const a2 = eOut(P(lt, s.tC, s.tC + 0.5)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'COST · 代价', title: '锁得住，也会堵', lines: [['锁多行 → 可能死锁', H.COL.ink], ['长事务 → 后来者一直等', H.COL.ink]], color: H.COL.red, a: a2, size: 24 });
    },
    cues: (K, s) => [[s.tL + 0.2, 'lock', 0.7], [s.t1in + 0.5, 'pass', 0.5], [s.tG - 0.3, 'clink', 0.5], [s.tG + 0.4, 'lock', 0.5], [s.tX - 0.1, 'deny', 0.7]],
  },

  // ───────── 武器二：乐观锁 ─────────
  opt: {
    mood: 'action', stage: '武器二 · 乐观锁',
    build(K) {
      const st = lastRoom(K.root, { seed: 33 });
      const ver = tag(K.root, 'version 7', LS.pink, 0.7, MONO); ver.g.position.set(0, Y + 4.7, -1.6);
      const up = [0, 1].map(() => place(K.root, packet(PAL.cyan, 0.5)));
      const zero = tag(K.root, '影响 0 行', LS.red, 0.7);
      const tR = K.say('大家先读不加锁'), tW = K.say('提交的条件是'), tC = K.say('第一个人成功'), tF = K.say('第二个人条件不成立'), tRR = K.say('回滚重读'), tCheap = K.say('冲突少时很划算');
      return { ...st, ver, up, zero, tR, tW, tC, tF, tRR, tCheap };
    },
    update(s, lt, d, K) {
      roomCam(K, lt, d, { az0: 10, az1: -10 });
      s.w1.t.blink(lt); s.w2.t.blink(lt);
      const Bs = [s.A, s.B];
      const aIn = P(lt, s.tC + 0.2, s.tC + 1.2), bBack = P(lt, s.tF + 0.1, s.tF + 0.9);
      Bs.forEach((b, i) => {
        const S = SIDE[i], st = [S[0] * 1.5, S[1] + 2], Q = [S[0] * 0.45, 4.2];
        go(b, st, Q, s.tR - 1.6, s.tR - 0.1, lt); if (lt > s.tR - 0.1) b.look(0, -1.6);
        if (i === 0 && lt > s.tC + 0.2) b.at(lerp(Q[0], 0, eIO(aIn)), Y + hop((lt * 2.6) % 1) * 0.25 * (aIn < 1 ? 1 : 0), lerp(Q[1], -0.4, eIO(aIn))).look(0, -2);
        if (i === 1 && lt > s.tF + 0.1) b.at(Q[0] + eOut(bBack) * 1.2, Y + hop(P(lt, s.tF + 0.1, s.tF + 0.6)) * 0.7, Q[1] + eOut(bBack) * 1.4).look(0, -1.6);
        const col = i === 0 ? (lt > s.tC ? C.ok : C.req) : (lt > s.tF ? C.bad : C.req);
        b.tint(col, 0.42).squash(i === 1 && lt > s.tF + 0.1 && lt < s.tF + 0.22 ? 0.7 : 1).show(Math.min(eBack(P(lt, s.tR - 1.6, s.tR - 1.2)), i === 0 ? 1 - P(aIn, 0.6, 1) : 1));
        // 读包
        const k = P(lt, s.tR - 0.1 + i * 0.15, s.tR + 0.6 + i * 0.15);
        s.rd[i].show(k > 0 && k < 1 ? 1 : 0); arc(s.rd[i], [0, Y + 3.2, -1.6], [Q[0], Y + 1.6, Q[1]], k, 2.2);
        // 写包：客人 → 库存行（第二个被弹回）
        const tw = i === 0 ? s.tC : s.tF, wk = P(lt, tw - 0.7, tw), bk = P(lt, tw, tw + 0.6);
        const u = s.up[i];
        if (wk > 0 && wk < 1) { u.show(1); u.color(PAL.cyan); arc(u, [Q[0], Y + 1.6, Q[1]], [0, Y + 2.0, 0], wk, 1.6); }
        else if (i === 1 && bk > 0 && bk < 1) { u.show(1 - bk * 0.5); u.color(PAL.red); arc(u, [0, Y + 2.0, 0], [Q[0] + 2, Y + 1.0, Q[1] + 2.5], bk, 1.4); }
        else u.show(0);
        const txt = i === 0 ? (lt < s.tC ? '读到 109 · v7' : '✓ 提交成功') : lt < s.tF ? '读到 109 · v7' : lt < s.tRR ? '✕ 版本已变' : '重读：110 · v8 → 已满';
        const sty = i === 0 ? (lt < s.tC ? LS.ind : LS.ok) : lt < s.tF ? LS.ind : LS.red;
        setLabel([s.lA, s.lB][i], b, txt, sty, eOut(P(lt, s.tR + 0.5, s.tR + 0.9)) * (i === 0 ? 1 - P(aIn, 0.7, 1) : fadeOut(lt, d)));
      });
      const done = lt > s.tC;
      s.ver.set(done ? 'version 8' : 'version 7', done ? '#e6ffd6' : '#ffe0f4'); s.ver.show(eOut(P(lt, 0.6, 1.1)));
      s.cnt.set(`已订 ${done ? 110 : 109} / 110`, done ? '#e6ffd6' : '#ffe7b0'); s.cnt.show(1);
      s.room.door(done ? PAL.lime : PAL.amber, 1.5 + pulse(lt, s.tC, s.tC + 0.8, 0.2)).hot(0);
      s.slab.glow(lt > s.tF && lt < s.tF + 0.6 ? PAL.red : done ? PAL.lime : PAL.indigo, 1.5 + pulse(lt, s.tF, s.tF + 0.6, 0.1));
      s.zero.g.position.set(2.2, Y + 3.4, 1.0); s.zero.show(pulse(lt, s.tF + 0.1, s.tRR + 0.6, 0.25));
      s.rl.show(1 - P(lt, s.tR, s.tR + 0.4));
    },
    hud(s, lt, d, H, K) {
      const a1 = pulse(lt, s.tW - 0.2, s.tCheap - 0.3, 0.3);
      H.card(1330, 330, 530, { tag: 'OPTIMISTIC LOCK', title: '带版本号的条件更新', lines: [['UPDATE … reserved + 1,', H.COL.ink], ['  version = version + 1', H.COL.ink], ['WHERE version = 7（我读到的）', H.COL.amber], ['影响 0 行 → 回滚重读', H.COL.mute]], color: H.COL.pink, a: a1, size: 23 });
      const a2 = eOut(P(lt, s.tCheap - 0.2, s.tCheap + 0.4)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'BOOK PICK · 原文之选', title: '冲突少时很划算', lines: [['本题约 3 次预订 / 秒', H.COL.ink], ['高争用时会大量回滚重试', H.COL.mute]], color: H.COL.lime, a: a2, size: 24 });
    },
    cues: (K, s) => [[s.tR, 'packet', 0.5], [s.tC - 0.6, 'packet', 0.4], [s.tC, 'pass', 0.6], [s.tF - 0.6, 'packet', 0.4], [s.tF, 'deny', 0.7], [s.tRR, 'rewind', 0.4]],
  },

  // ───────── 武器三：数据库约束 ─────────
  constr: {
    mood: 'action', stage: '武器三 · 数据库约束',
    build(K) {
      const isl = place(K.root, isle({ r: 14, seed: 86, tiles: true }), 0, 0, 0);
      const S = 120, H = 8;
      const gg = place(K.root, gauge({ h: H, r: 1.4, scale: S, cap: 110, color: PAL.cyan }), 0, Y, -1);
      // 约束板：上限 110（正确） / 100（错误）
      const plate = (c) => { const g = new THREE.Group(); const m = glowMat(c, 0.7, { opacity: 0.35, additive: true }); const p = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.08, 48), m); g.add(p); const r = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.09, 8, 64), glowMat(c, 2.2)); r.rotation.x = Math.PI / 2; g.add(r); return { g, m, r }; };
      const pOK = plate(PAL.amber); place(K.root, pOK.g, 0, Y + gg.yOf(110), -1);
      const pBad = plate(PAL.red); place(K.root, pBad.g, 0, Y + gg.yOf(100), -1);
      const lOK = tag(K.root, 'CHECK：已订 ≤ 可售上限', LS.amb, 0.62); lOK.g.position.set(4.4, Y + gg.yOf(110) + 0.4, -1);
      const lBad = tag(K.root, '✕ 物理房间数 100', LS.red, 0.6); lBad.g.position.set(-4.6, Y + gg.yOf(100) - 0.35, -1);
      const lCnt = tag(K.root, '已订 108', LS.plain, 0.7, MONO); lCnt.g.position.set(0, Y + gg.top + 1.2, -1);
      const band = tag(K.root, '超售 10% 的余量', LS.amb, 0.55); band.g.position.set(-4.6, Y + gg.yOf(105) + 0.6, -1);
      // 五位客人围着量规，各丢一个 +1 更新
      const xs = [-7, -3.6, 0, 3.6, 7];
      const bits = xs.map(() => place(K.root, bit({ color: C.req, scale: 1.1 })));
      const pk = xs.map(() => place(K.root, packet(PAL.cyan, 0.45)));
      const t0 = K.say('把规则交给数据库'), tX = K.say('越界的更新'), tHi = K.say('高争用时'), tN = K.say('注意'), t110 = K.say('可售上限一百一十'), t100 = K.say('不是物理房间数');
      // 更新时刻：[谁, 时刻, 成功?]
      const ups = [[1, t0 + 0.3, true], [3, t0 + 1.1, true], [2, tX + 0.1, false], [0, tHi + 0.1, false], [4, tHi + 0.35, false], [1, tHi + 0.6, false], [3, tHi + 0.85, false]];
      return { isl, gg, pOK, pBad, lOK, lBad, lCnt, band, xs, bits, pk, ups, t0, tX, tHi, tN, t110, t100 };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([2.0, 5.2, 0], lerp(-16, 14, p), lerp(12, 16, p), 22.5, 40);
      K.fx.dof(0.5, 0.28, 2.0);
      const top = Y + s.gg.top;
      let n = 108; for (const [, t, ok] of s.ups) if (ok && lt > t) n++;
      s.gg.set(n, n >= 110 ? PAL.amber : PAL.cyan).limit(PAL.amber, 2.0);
      s.lCnt.set(`已订 ${n}`, n >= 110 ? '#ffe7b0' : '#d8d9ff'); s.lCnt.show(eOut(P(lt, 0.6, 1.1)));
      // 约束板
      const pk = eBack(P(lt, s.t0 - 0.4, s.t0 + 0.3));
      let flashR = 0; for (const [, t, ok] of s.ups) if (!ok) flashR = Math.max(flashR, pulse(lt, t, t + 0.5, 0.1));
      s.pOK.g.visible = pk > 0.01; s.pOK.g.scale.set(Math.max(0.001, pk), 1, Math.max(0.001, pk));
      s.pOK.m.color.set(flashR > 0.1 ? PAL.red : PAL.amber).multiplyScalar(0.7 + flashR * 0.8); setGlow(s.pOK.r.material, flashR > 0.1 ? PAL.red : PAL.amber, 2.2 + flashR * 1.5);
      s.lOK.set(lt > s.t110 - 0.2 ? '✓ 可售上限 110' : 'CHECK：已订 ≤ 可售上限', lt > s.t110 - 0.2 ? '#e6ffd6' : '#ffe7b0'); s.lOK.L.border = lt > s.t110 - 0.2 ? '#9dff6a' : '#ffc04d'; s.lOK.show(eOut(P(lt, s.t0, s.t0 + 0.5)));
      const bk = eOut(P(lt, s.t100 - 0.2, s.t100 + 0.4)) * fadeOut(lt, d);
      s.pBad.g.visible = bk > 0.01; s.pBad.g.scale.set(Math.max(0.001, bk) * (1 + 0.04 * Math.sin(lt * 9)), 1, Math.max(0.001, bk));
      s.lBad.show(bk); s.band.show(eOut(P(lt, s.tN + 0.2, s.tN + 0.7)) * fadeOut(lt, d));
      // 客人与 +1 包
      s.bits.forEach((b, i) => {
        const x = s.xs[i], z = 6 - Math.abs(x) * 0.35;
        let red = 0; for (const [w, t, ok] of s.ups) if (w === i && !ok) red = Math.max(red, pulse(lt, t, t + 1.4, 0.2));
        b.at(x, Y + hop(P(lt, 0.4 + i * 0.1, 0.9 + i * 0.1)) * 0.5, z).look(0, -1).tint(red > 0.3 ? C.bad : C.req, 0.4).show(eBack(P(lt, 0.4 + i * 0.1, 0.8 + i * 0.1)));
        s.pk[i].show(0);
      });
      const used = new Set();
      for (const [w, t, ok] of s.ups) {
        if (used.has(w) && lt < t - 0.8) continue;
        const k = P(lt, t - 0.8, t), bk2 = P(lt, t, t + 0.7), x = s.xs[w], z = 6 - Math.abs(x) * 0.35;
        if (k > 0 && k < 1) { const p2 = s.pk[w]; p2.show(1); p2.color(PAL.cyan); arc(p2, [x, Y + 1.6, z], [0, top + 0.4, -1], k, 2.4); used.add(w); }
        else if (k >= 1 && bk2 < 1) {
          const p2 = s.pk[w];
          if (ok) { p2.show(1 - bk2); p2.color(PAL.lime); p2.g.position.set(0, lerp(top + 0.4, Y + s.gg.yOf(n), eIn(bk2)), -1); }
          else { p2.show(1 - bk2 * 0.6); p2.color(PAL.red); arc(p2, [0, top + 0.4, -1], [x * 1.3, Y + 0.6, z + 2], bk2, 2.0); }
          used.add(w);
        }
      }
    },
    hud(s, lt, d, H, K) {
      const a1 = pulse(lt, s.tHi - 0.4, s.tN - 0.1, 0.3);
      H.card(1330, 330, 530, { tag: 'DB CONSTRAINT', title: '规则交给数据库', lines: [['简单，低争用时好用', H.COL.ink], ['高争用时大量失败', H.COL.red]], color: H.COL.amber, a: a1, size: 24 });
      const a2 = eOut(P(lt, s.t110 - 0.3, s.t110 + 0.3)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'OVERBOOKING 10%', title: '约束守可售上限', lines: [['可售上限 = 100 × 110% = 110', H.COL.ink], ['不是物理房间数 100', H.COL.mute]], color: H.COL.lime, a: a2, size: 24 });
    },
    cues: (K, s) => [[s.t0, 'shield', 0.6], ...s.ups.map(([, t, ok]) => [t, ok ? 'pass' : 'deny', ok ? 0.4 : 0.5])],
  },

  // ───────── 首领二：重复提交 ─────────
  idem: {
    mood: 'boss', stage: '首领 · 重复提交',
    portrait: { hud: [1330, 340, 1860, 560] },
    build(K) {
      const isl = place(K.root, isle({ r: 15, seed: 63, tiles: true }), 0, 0, 0);
      const ks = place(K.root, kiosk(), -7, Y, 0.5); ks.g.rotation.y = Math.PI / 2;
      const u = place(K.root, bit({ color: C.req, scale: 1.25 }), -4.4, Y, 1.2);
      const db = place(K.root, silo({ r: 1.8, h: 4, color: PAL.indigo }), 5, Y, -2.5);
      const dbL = tag(K.root, '扣房 0 间', LS.ind, 0.75, MONO); dbL.g.position.set(5, Y + 6, -2.5);
      const shield = new THREE.Group(); place(K.root, shield, 5, Y, -2.5);
      const sh1 = new THREE.Mesh(new THREE.SphereGeometry(3.4, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.pink, 0.5, { opacity: 0.13, additive: true, side: THREE.DoubleSide })); shield.add(sh1);
      const sh2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.1, 10, 72), glowMat(PAL.pink, 2.0)); sh2.rotation.x = Math.PI / 2; shield.add(sh2);
      const shL = tag(K.root, '唯一约束：reservation_id', LS.pink, 0.58); shL.g.position.set(5.6, Y + 0.3, 1.8);
      const orders = [0, 1].map(() => place(K.root, orderBox(PAL.amber)));
      const oL = [0, 1].map(() => tag(K.root, '', LS.amb, 0.55));
      const pk = [0, 1].map(() => place(K.root, packet(PAL.cyan, 0.5)));
      const pkL = [0, 1].map(() => tag(K.root, 'R7', LS.amb, 0.6, MONO));
      const tk = place(K.root, coin(PAL.amber));
      const tkL = tag(K.root, '预订编号 R7', LS.amb, 0.62);
      const boom = place(K.root, burst({ color: PAL.pink, n: 24, spread: 2.2, up: 2 }), 0, 0, 0);
      const tDbl = K.say('连点两次'), tBtn = K.say('禁用按钮'), tR = K.say('要靠幂等'), tId = K.say('全局唯一的预订编号'), tCarry = K.say('每次提交都带着它'), tUq = K.say('编号有唯一约束'), tBlk = K.say('第二次提交被挡下'), tRet = K.say('返回原来的订单'), tCmp = K.say('幂等管同一件事');
      // 坏的一遍：两次点击，两张订单；好的一遍：同号 R7，第二次被挡
      const bad = [tDbl - 0.3, tDbl + 0.25], good = [tCarry + 0.1, tCarry + 0.7];
      const goodArr = [good[0] + 1.3, Math.max(good[1] + 1.2, tBlk - 0.05)];
      return { isl, ks, u, db, dbL, shield, shL, orders, oL, pk, pkL, tk, tkL, boom, tDbl, tBtn, tR, tId, tCarry, tUq, tBlk, tRet, tCmp, bad, good, goodArr };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 3, p), lerp(10, 11, p), lerp(20, 19, p)], [lerp(0.5, 1.8, p), 2.6, -0.5], 40);
      K.fx.dof(0.52, 0.26, 2.0);
      const ph2 = lt >= s.tR;
      K.fx.mood(0xff2244, ph2 ? 0.5 * (1 - P(lt, s.tBlk, s.tBlk + 1.5)) : 0.5 + 0.1 * Math.sin(lt * 2));
      const rw = pulse(lt, s.tR - 0.1, s.tR + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.35);
      const clicks = ph2 ? s.good : s.bad;
      const press = Math.max(...clicks.map((t) => pulse(lt, t - 0.05, t + 0.2, 0.08)));
      s.ks.btn(press > 0.3 ? PAL.amber : PAL.cyan, 1.6 + press);
      s.u.at(-4.4, Y + hop(press) * 0.2, 1.2).look(-7, 0.5).squash(1 - press * 0.2).tint(C.req).show(1);
      const src = [-6.4, Y + 3.2, 0.6], dst = [5, Y + 2.6, -2.5], gate = [2.1, Y + 2.4, -1.4];
      const arrive = ph2 ? s.goodArr : clicks.map((t) => t + 1.3);
      // 包裹
      s.pk.forEach((pk, i) => {
        const t0 = clicks[i], t1 = arrive[i], k = P(lt, t0, t1);
        const blocked = ph2 && i === 1;
        let vis = 0;
        if (k > 0 && k < 1) { vis = 1; pk.color(PAL.cyan); arc(pk, src, blocked ? gate : dst, k, 2.2); }
        else if (blocked && lt >= t1) { const bk = P(lt, t1, s.tRet + 0.3); if (bk < 1) { vis = 1; pk.color(PAL.lime); arc(pk, gate, [-4.4, Y + 2.0, 1.2], eIO(bk), 2.6); } }
        pk.show(vis);
        s.pkL[i].g.position.copy(pk.g.position).add(V(0, 0.9, 0)); s.pkL[i].set(blocked && lt >= t1 ? '原订单 R7' : 'R7', blocked && lt >= t1 ? '#e6ffd6' : '#ffe7b0'); s.pkL[i].show(ph2 && vis ? 1 : 0);
      });
      // 订单箱
      const nOrd = ph2 ? (lt > arrive[0] ? 1 : 0) : (lt > arrive[1] ? 2 : lt > arrive[0] ? 1 : 0);
      s.orders.forEach((o, i) => {
        const t = arrive[i], k = eBack(P(lt, t, t + 0.4)); const on = i < nOrd;
        o.g.position.set(2.0, Y + i * 0.55, 1.6); o.show(on ? k : 0); o.color(ph2 ? PAL.lime : i === 1 ? PAL.red : PAL.amber);
        s.oL[i].g.position.set(-0.2, Y + 0.4 + i * 0.6, 1.6); s.oL[i].set(ph2 ? '订单 R7' : `订单 #${i + 1}`, ph2 ? '#e6ffd6' : i === 1 ? '#ffd1d6' : '#ffe7b0'); s.oL[i].show(on ? eOut(P(lt, t + 0.2, t + 0.5)) * fadeOut(lt, d) : 0);
      });
      const dup = !ph2 && nOrd === 2;
      s.dbL.set(`扣房 ${nOrd} 间${dup ? '  ✕ 重复扣' : ''}`, dup ? '#ffb3bd' : nOrd ? '#e6ffd6' : '#e0e1ff'); s.dbL.show(eOut(P(lt, 0.5, 1.0)));
      s.db.color(dup ? PAL.red : PAL.indigo); s.db.fill(0.6 - nOrd * 0.15);
      // 盾：唯一约束
      const sk = eBack(P(lt, s.tUq - 0.3, s.tUq + 0.4)) * (ph2 ? 1 : 0);
      s.shield.visible = sk > 0.01; s.shield.scale.setScalar(Math.max(0.001, sk));
      const hit = pulse(lt, s.goodArr[1] - 0.05, s.goodArr[1] + 0.5, 0.08);
      setGlow(s.shield.children[1].material, hit > 0.2 ? PAL.lime : PAL.pink, 2.0 + hit * 1.5); s.shield.children[1].rotation.z = lt;
      s.shL.show(sk * fadeOut(lt, d));
      s.boom.at(...gate).play(ph2 ? P(lt, s.goodArr[1], s.goodArr[1] + 0.8) : 0);
      // 预订编号票
      const tkk = eBack(P(lt, s.tId - 0.2, s.tId + 0.3)) * (ph2 ? 1 : 0);
      s.tk.g.position.set(-4.4, Y + 3.0 + Math.sin(lt * 2) * 0.1, 1.2); s.tk.g.rotation.y = lt * 2; s.tk.show(tkk);
      s.tkL.g.position.set(-4.4, Y + 4.4, 1.2); s.tkL.show(tkk * (1 - P(lt, s.tCarry + 0.2, s.tCarry + 0.6)));
    },
    hud(s, lt, d, H, K) {
      rewindFx(H, lt, s.tR, '↺ 读档重来');
      const a0 = pulse(lt, s.tBtn - 0.2, s.tR - 0.2, 0.25);
      H.card(1330, 400, 530, { tag: 'DOUBLE SUBMIT', title: '禁用按钮挡不住', lines: [['超时重试、脚本、直接调 API', H.COL.ink], ['都会再发一次', H.COL.mute]], color: H.COL.red, a: a0, size: 24 });
      const a2 = eOut(P(lt, s.tCmp - 0.2, s.tCmp + 0.4)) * fadeOut(lt, d);
      H.card(1330, 340, 530, { tag: 'TWO LAYERS · 两道关', title: '别把两件事混了', lines: [['幂等键：同一件事做几次', H.COL.pink], ['库存控制：不同的人能买几份', H.COL.amber]], color: H.COL.pink, a: a2, size: 24 });
    },
    cues: (K, s) => [...s.bad.map((t) => [t, 'select', 0.6]), [s.bad[1] + 1.3, 'impact', 0.6], [s.tId, 'coin', 0.6], ...s.good.map((t) => [t, 'select', 0.6]), [s.goodArr[0], 'pass', 0.5], [s.goodArr[1], 'shield', 0.8]],
  },

  // ───────── 扩容：按酒店分片 ─────────
  shard: {
    mood: 'action', stage: '扩容 · 流量乘一千',
    build(K) {
      const isl = place(K.root, isle({ r: 15, seed: 86, tiles: true, deco: false }), 0, 0, 0);
      const big = place(K.root, silo({ r: 2.6, h: 5.2, color: PAL.indigo }), 0, Y, 0);
      const bigL = tag(K.root, '单库 · 撑不住', LS.red, 0.7); bigL.g.position.set(0, Y + 7.2, 0);
      const N = 16, R = 9.5;
      const shards = Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2; return place(K.root, silo({ r: 0.85, h: 2.3, color: PAL.cyan, layers: 2 }), Math.cos(a) * R, Y, Math.sin(a) * R); });
      const prism = new THREE.Group(); place(K.root, prism, 0, Y + 2.2, 0);
      const pm = new THREE.MeshPhysicalMaterial({ color: PAL.amber, emissive: PAL.amber, emissiveIntensity: 0.6, roughness: 0.15, clearcoat: 1, flatShading: true });
      prism.add(mesh(new THREE.OctahedronGeometry(1.3, 0), pm));
      const pr = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.07, 8, 64), glowMat(PAL.amber, 1.8)); pr.rotation.x = Math.PI / 2; prism.add(pr);
      const prL = tag(K.root, 'hash(hotel_id) % 16', LS.amb, 0.65, MONO); prL.g.position.set(0, Y + 4.6, 0);
      const qL = [4, 8, 12].map((i) => { const a = (i / N) * Math.PI * 2; const l = tag(K.root, '≈ 1875 / 秒', LS.plain, 0.5, MONO); l.g.position.set(Math.cos(a) * R, Y + 3.6, Math.sin(a) * R); return l; });
      const M = 36, bits = Array.from({ length: M }, () => place(K.root, bit({ color: C.req, scale: 0.8 })));
      const boom = place(K.root, burst({ color: PAL.indigo, n: 30, spread: 5, up: 3 }), 0, Y + 3, 0);
      const tS = K.say('就按它哈希分片'), tQ = K.say('每秒三万次请求'), t16 = K.say('分成十六片');
      return { isl, big, bigL, shards, prism, prL, qL, bits, boom, tS, tQ, t16, N, R, M };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([2.5, 1.5, 0], lerp(-20, 30, p), lerp(30, 44, p), lerp(30, 34, p), 40);
      K.fx.dof(0.5, 0.32, 1.8);
      const split = P(lt, s.tS - 0.2, s.tS + 0.6);
      // 大库：先过载变红，再碎裂成 16 片
      const hot = P(lt, 0.8, s.tS - 0.5);
      s.big.color(new THREE.Color(PAL.indigo).lerp(new THREE.Color(PAL.red), hot).getHex()); s.big.fill(0.3 + 0.7 * hot);
      const bs = 1 - eIn(split); s.big.g.visible = bs > 0.01; s.big.g.scale.set(Math.max(0.001, bs) * (1 + 0.03 * Math.sin(lt * 30) * hot), Math.max(0.001, bs), Math.max(0.001, bs) * (1 + 0.03 * Math.sin(lt * 30) * hot));
      s.bigL.show(pulse(lt, 1.6, s.tS, 0.3)); s.boom.play(P(lt, s.tS - 0.1, s.tS + 1.0));
      K.cam.shake(0.18 * hot * (1 - split));
      s.shards.forEach((sh, i) => { const k = eBack(P(lt, s.tS + 0.2 + i * 0.05, s.tS + 0.8 + i * 0.05)); sh.g.visible = k > 0.01; sh.g.scale.set(1, Math.max(0.001, k), 1); });
      const pk = eBack(P(lt, s.tS + 0.3, s.tS + 0.9)); s.prism.visible = pk > 0.01; s.prism.scale.setScalar(Math.max(0.001, pk)); s.prism.rotation.y = lt * 0.8;
      s.prL.show(eOut(P(lt, s.tS + 0.6, s.tS + 1.1)));
      s.qL.forEach((l, i) => l.show(eOut(P(lt, s.t16 + 0.6 + i * 0.15, s.t16 + 1.0 + i * 0.15))));
      // 请求：前半段涌向大库；分片后经哈希棱镜分到各片
      const arr = new Array(s.N).fill(0);
      s.bits.forEach((b, i) => {
        const per = 2.2, ph = (lt / per + rnd(i * 3)) % 1, cyc = Math.floor(lt / per + rnd(i * 3));
        const a0 = rnd(i * 7 + cyc) * Math.PI * 2, R0 = 15;
        const tStart = lt - ph * per;
        if (tStart < split * 0 + (s.tS + 0.4) && tStart >= s.tS - 1.8) { b.show(0); return; }
        if (tStart < s.tS - 1.8) {
          const k = ph; b.at(Math.cos(a0) * lerp(R0, 2.8, k), Y + hop((lt * 2.4 + i * 0.3) % 1) * 0.25, Math.sin(a0) * lerp(R0, 2.8, k)).look(0, 0).tint(C.req).show(Math.min(eOut(P(k, 0, 0.1)), 1 - P(k, 0.85, 1)) * 1);
        } else {
          const j = Math.floor(rnd(i * 13 + cyc * 5) * s.N), aj = (j / s.N) * Math.PI * 2;
          let x, z;
          if (ph < 0.45) { const k = ph / 0.45; x = Math.cos(a0) * lerp(R0, 2, k); z = Math.sin(a0) * lerp(R0, 2, k); }
          else { const k = (ph - 0.45) / 0.55; x = lerp(Math.cos(aj) * 2, Math.cos(aj) * (s.R - 1.2), k); z = lerp(Math.sin(aj) * 2, Math.sin(aj) * (s.R - 1.2), k); if (k > 0.9) arr[j] = 1; }
          b.at(x, Y + hop((lt * 2.4 + i * 0.3) % 1) * 0.25, z).look(ph < 0.45 ? 0 : Math.cos(aj) * 20, ph < 0.45 ? 0 : Math.sin(aj) * 20).tint(ph < 0.45 ? C.req : C.ok, 0.35).show(Math.min(eOut(P(ph, 0, 0.08)), 1 - P(ph, 0.92, 1)));
        }
      });
      s.shards.forEach((sh, i) => sh.color(arr[i] ? PAL.lime : PAL.cyan, arr[i] ? 3 : 2.2));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tQ - 0.2, s.tQ + 0.4)) * fadeOut(lt, d);
      H.card(1330, 340, 530, { tag: 'SHARDING · 原文例子', title: '30000 ÷ 16 ≈ 1875', lines: [['查询都带 hotel_id → 按它分片', H.COL.ink], ['每片约 1875 QPS', H.COL.ink], ['单个 MySQL 集群扛得住', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
    },
    cues: (K, s) => [[s.tS - 0.1, 'impact', 0.6], [s.tS + 0.3, 'rise', 0.6]],
  },

  // ───────── 缓存：只管展示 ─────────
  cache: {
    mood: 'calm', stage: '加速 · Redis 缓存',
    build(K) {
      const isl = place(K.root, isle({ r: 15, seed: 71, tiles: true }), 0, 0, 0);
      const rd = place(K.root, silo({ r: 1.6, h: 3.4, color: PAL.pink }), -7.5, Y, -1.5);
      const db = place(K.root, silo({ r: 1.9, h: 4.2, color: PAL.indigo }), 7.5, Y, -1.5);
      const rdL = tag(K.root, 'Redis · 剩 1', LS.pink, 0.75); rdL.g.position.set(-7.5, Y + 5.4, -1.5);
      const dbL = tag(K.root, '数据库 · 剩 1', LS.ind, 0.75); dbL.g.position.set(7.5, Y + 6.2, -1.5);
      const keyL = tag(K.root, 'hotelID_roomTypeID_date', LS.plain, 0.48, MONO); keyL.g.position.set(-7.5, Y + 0.2, 1.6);
      const cdc = beam([[7.5, Y + 4.6, -1.5], [4, Y + 7.5, -2], [-4, Y + 7.5, -2], [-7.5, Y + 3.8, -1.5]], { color: PAL.amber, r: 0.08, k: 1.4 }); K.root.add(cdc.g);
      const cdcL = tag(K.root, 'CDC · 异步同步', LS.amb, 0.6); cdcL.g.position.set(0, Y + 9.0, -2);
      const ev = place(K.root, packet(PAL.amber, 0.55));
      const A = place(K.root, bit({ color: C.req, scale: 1.2 })), B = place(K.root, bit({ color: PAL.indigo, scale: 1.2 }));
      const sub = place(K.root, packet(PAL.cyan, 0.5));
      const aL = tag(K.root, '', LS.pink, 0.6);
      const tB = K.say('数据库的变化'), tLag = K.say('缓存会短暂落后'), tSee = K.say('你看到还剩一间'), tSold = K.say('提交时却已售罄'), tDB = K.say('由数据库兜底拒绝'), tRule = K.say('缓存只管展示');
      const tBook = tB - 0.2, tArr = tDB + 1.0;
      return { isl, rd, db, rdL, dbL, keyL, cdc, cdcL, ev, A, B, sub, aL, tB, tLag, tSee, tSold, tDB, tRule, tBook, tArr };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 5, p), lerp(12, 14, p), lerp(25, 25, p)], [lerp(2, 3.5, p), 3.2, -0.5], 40);
      K.fx.dof(0.5, 0.28, 2.0);
      const dbLeft = lt > s.tBook ? 0 : 1, rdLeft = lt > s.tArr ? 0 : 1;
      s.dbL.set(`数据库 · 剩 ${dbLeft}`, dbLeft ? '#e0e1ff' : '#ffe7b0'); s.dbL.show(eOut(P(lt, 0.4, 0.9)));
      s.rdL.set(`Redis · 剩 ${rdLeft}${rdLeft && !dbLeft ? '（旧）' : ''}`, rdLeft && !dbLeft ? '#ffd1d6' : '#ffe0f4'); s.rdL.show(eOut(P(lt, 0.6, 1.1)));
      s.db.fill(dbLeft ? 0.3 : 0.05); s.rd.fill(rdLeft ? 0.3 : 0.05);
      s.keyL.show(eOut(P(lt, 1.0, 1.5)) * fadeOut(lt, d));
      // B：先到数据库订走最后一间
      const bk = go(s.B, [14, 6], [7.5, 2.4], s.tBook - 2.2, s.tBook - 0.3, lt);
      if (bk >= 1) { s.B.look(7.5, -1.5); const k = P(lt, s.tBook - 0.2, s.tBook + 0.6); s.B.at(7.5, Y + hop(k) * 0.6, lerp(2.4, 2.0, k)); }
      s.B.tint(lt > s.tBook ? C.ok : PAL.indigo, 0.4).show(Math.min(eBack(P(lt, s.tBook - 2.2, s.tBook - 1.8)), 1 - P(lt, s.tBook + 1.2, s.tBook + 1.8)));
      // CDC：事件慢慢爬过去
      const ck = P(lt, s.tBook + 0.4, s.tArr);
      s.cdc.flow(lt * 0.5).draw(eOut(P(lt, 0.8, 2.2))); s.cdcL.show(eOut(P(lt, s.tB, s.tB + 0.5)));
      s.ev.show(ck > 0 && ck < 1 ? 1 : 0); if (ck > 0 && ck < 1) s.ev.g.position.copy(s.cdc.at(ck));
      setGlow(s.rd.g.children[s.rd.g.children.length - 1].material, PAL.pink, 2.0 + 1.5 * pulse(lt, s.tArr, s.tArr + 0.6, 0.1));
      // A：看缓存 → 提交 → 被数据库拒绝
      s.A.at(-5.0, Y + hop(P(lt, s.tSee - 0.1, s.tSee + 0.3)) * 0.4, 2.6).look(-7.5, -1.5).tint(lt > s.tSold ? C.bad : C.req, 0.4).show(eBack(P(lt, 0.4, 0.8)));
      if (lt > s.tSee + 0.3) s.A.look(7.5, -1.5);
      const sk = P(lt, s.tSee + 0.5, s.tSold), rk = P(lt, s.tSold, s.tSold + 0.8);
      if (sk > 0 && sk < 1) { s.sub.show(1); s.sub.color(PAL.cyan); arc(s.sub, [-5, Y + 1.8, 2.6], [5.6, Y + 2.6, -0.4], sk, 3); }
      else if (rk > 0 && rk < 1) { s.sub.show(1 - rk * 0.5); s.sub.color(PAL.red); arc(s.sub, [5.6, Y + 2.6, -0.4], [2, Y + 0.8, 3], rk, 1.6); }
      else s.sub.show(0);
      setGlow(s.db.g.children[s.db.g.children.length - 1].material, lt > s.tSold && lt < s.tSold + 0.8 ? PAL.red : PAL.indigo, 2.0);
      const at = lt < s.tSold ? '看到：剩 1 间' : '✕ 提交失败：已售罄';
      s.aL.g.position.set(-5.0, Y + 2.5, 2.6); s.aL.set(at, lt < s.tSold ? '#ffe0f4' : '#ffd1d6'); s.aL.L.border = lt < s.tSold ? '#ff6ec7' : '#ff4d5e'; s.aL.show(eOut(P(lt, s.tSee - 0.2, s.tSee + 0.3)) * (1 - P(lt, s.tRule - 0.2, s.tRule + 0.2)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tRule - 0.2, s.tRule + 0.4)) * fadeOut(lt, d);
      H.card(1330, 340, 530, { tag: 'CACHE ≠ 成交依据', title: '谁说了算', lines: [['Redis：只管展示剩余房数', H.COL.pink], ['数据库：决定能不能订', H.COL.lime]], color: H.COL.pink, a, size: 24 });
    },
    cues: (K, s) => [[s.tBook, 'pass', 0.5], [s.tBook + 0.4, 'packet', 0.4], [s.tSee + 0.5, 'packet', 0.4], [s.tSold, 'deny', 0.7], [s.tArr, 'pop', 0.5]],
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const h = hotelIsland(K.root, { seed: 22 });
      const fw = Array.from({ length: 8 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 60 + i })));
      const bits = Array.from({ length: 14 }, () => place(K.root, bit({ color: C.ok })));
      K.meta.stars[0].at = K.say('库存行，', -0.3); K.meta.stars[1].at = K.say('并发控制，', -0.3); K.meta.stars[2].at = K.say('幂等键，', -0.3);
      return { h, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(28, 38, p), lerp(16, 24, p), lerp(34, 44, p)], [0, lerp(5, 7, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      setGlow(s.h.main.win, PAL.lime, 1.8);
      for (const t of [s.h.main, s.h.w1, s.h.w2]) t.t.blink(lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.2; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 18 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const a = (i / 14) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 6, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 3.5 + 7).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
    cues: (K) => Array.from({ length: 8 }, (_, i) => [0.6 + i * 1.2, 'firework']),
  },
});
