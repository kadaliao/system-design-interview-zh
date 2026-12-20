// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 11 课 · 并发控制「守住最后一间房」
// 复用：闯关动画 ch22（race / pess / opt / constr / multi 与酒店、客房、挂锁等道具）、ch04（race 的网关 + Redis）；naive / gap / cost / choose 为新做。
import { THREE, PAL, island, tower, gate, bit, label, beam, burst, silo, ring, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, clamp } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, ST, tag, restyle, arc, mix, camK, packet, slab, chip, gauge, txBox } from '../lib/props.js';

export const meta = {
  no: 11, title: 'Concurrency Control', en: 'Concurrency Control', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Guard the last room',
  objectives: ['See the race: someone slips in', 'Never oversell the last room', 'Three nights: all or nothing'],
  stars: [{ word: 'Make it one step', sub: 'Reads go stale: check as you write' }, { word: 'Lock by contention', sub: 'Few: check on write. Many: queue' }, { word: 'Keep constraints', sub: 'Multi-row changes: all or nothing' }],
  events: [
    { type: 'problem', text: 'Two guests, one last room', at: ['race', 'two people want the last room', -0.1] },
    { type: 'warn', text: 'Race: the number read is stale', at: ['gap', 'This is a race condition', -0.2] },
    { type: 'objective', idx: 0, at: ['gap', 'vEnd', 0.2] },
    { type: 'point', text: 'Pessimistic lock', at: ['pess', 'until commit', 0] },
    { type: 'solved', text: 'Lock first, then read: no overselling', at: ['pess', 'nothing is oversold', -0.2] },
    { type: 'warn', text: 'Locking many rows can deadlock', at: ['cost', 'Nobody can move', 0] },
    { type: 'point', text: 'Optimistic lock', at: ['opt', 'A commits first', 0.8] },
    { type: 'point', text: 'Database constraint', at: ['constr', 'rejected outright', 0.2] },
    { type: 'objective', idx: 1, at: ['constr', 'vEnd', 0.2] },
    { type: 'point', text: 'Atomic operation', at: ['atomic', 'runs them atomically', 0.6] },
    { type: 'objective', idx: 2, at: ['multi', 'vEnd', 0.2] },
    { type: 'point', text: 'Lock by contention', at: ['choose', 'an orderly line', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red };
const EXT = 0x5a3f6e; // 外部服务岛的顶面颜色（与第 12 课一致）

// ───────── 道具（来自 ch22） ─────────
/** 酒店楼：塔楼 + 顶部招牌 + 门廊 */
function hotel({ w = 6, d = 4.4, h = 11, color = 0x4a3a7e, seed = 22, sign = true } = {}) {
  const t = tower({ w, d, h, color, seed, roof: false }), g = t.g;
  if (sign) {
    const sb = mesh(new RoundedBoxGeometry(w * 0.8, 1.1, 0.5, 3, 0.15), mat(0x2a2050, { rough: 0.4, clearcoat: 0.8 })); sb.position.set(0, h + 0.75, 0); g.add(sb);
    const sm = glowMat(PAL.pink, 1.7);
    for (const [x, y, ww, hh] of [[-0.45, 0, 0.16, 0.8], [0.45, 0, 0.16, 0.8], [0, 0, 0.9, 0.14]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.08), sm); b.position.set(x, h + 0.75 + y, 0.28); g.add(b); }
    const st = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8 + 0.04, 0.08, 0.54), glowMat(PAL.pink, 1.5)); st.position.set(0, h + 0.2, 0); g.add(st);
  }
  const can = mesh(new RoundedBoxGeometry(w * 0.55, 0.22, 1.6, 2, 0.08), mat(0x2b2650, { rough: 0.4 })); can.position.set(0, 2.2, d / 2 + 0.7); g.add(can);
  const cl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.06, 0.06), glowMat(PAL.amber, 1.8)); cl.position.set(0, 2.08, d / 2 + 1.5); g.add(cl);
  for (const sx of [-1, 1]) { const p = mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 6), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); p.position.set(sx * w * 0.24, 1.05, d / 2 + 1.4); g.add(p); }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), glowMat(PAL.amber, 1.4)); door.position.set(0, 1.4, d / 2 + 0.02); g.add(door);
  const wm = glowMat(PAL.amber, 1.8); const win = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), wm); win.position.set(w * 0.22, h * 0.72, d / 2 + 0.03); g.add(win);
  return { g, t, win: wm, h };
}
/** 客房小屋：「最后一间房」的化身 */
function roomBox({ w = 3.2, h = 2.6, d = 3.0, color = 0x4a3f86 } = {}) {
  const g = new THREE.Group();
  const bm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.6, emissive: PAL.red, emissiveIntensity: 0 });
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.2), bm); body.position.y = h / 2; g.add(body);
  const roof = mesh(new RoundedBoxGeometry(w + 0.5, 0.35, d + 0.5, 2, 0.12), mat(0x2a2d5c, { rough: 0.4 })); roof.position.y = h + 0.15; g.add(roof);
  const rl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.54, 0.07, d + 0.54), glowMat(PAL.cyan, 1.6)); rl.position.y = h - 0.02; g.add(rl);
  const dm = glowMat(PAL.amber, 1.5); const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.75), dm); door.position.set(0, 0.9, d / 2 + 0.01); g.add(door);
  const wm = glowMat(PAL.amber, 1.2);
  for (const s of [1, -1]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), wm); win.position.set(s * (w / 2 + 0.01), h * 0.6, 0); win.rotation.y = s * Math.PI / 2; g.add(win); }
  const o = { g, door(c, k = 1.5) { setGlow(dm, c, k); setGlow(wm, c, k * 0.8); return o; }, hot(k) { bm.emissiveIntensity = 0.55 * clamp(k); setGlow(rl.material, new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.red), clamp(k)), 1.6); return o; } };
  return o;
}
/** 库存行平台 */
function rowSlab(w, d, color = PAL.indigo) {
  const g = new THREE.Group();
  const m = mesh(new RoundedBoxGeometry(w, 0.16, d, 2, 0.06), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); m.position.y = 0.08; g.add(m);
  const em = glowMat(color, 1.5);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, 0.17, sz); g.add(e); }
  return { g, glow(c, k = 1.5) { setGlow(em, c, k); } };
}
/** 挂锁 */
function padlock(color = PAL.amber) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.75, roughness: 0.3, emissive: color, emissiveIntensity: 0.25, clearcoat: 1 });
  const body = mesh(new RoundedBoxGeometry(1.5, 1.2, 0.55, 3, 0.16), m); body.position.y = 0.6; g.add(body);
  const shg = new THREE.Group(); g.add(shg);
  shg.add(mesh(new THREE.TorusGeometry(0.48, 0.12, 10, 32, Math.PI), mat(0xc9cfe8, { metal: 0.8, rough: 0.25 })));
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), new THREE.MeshBasicMaterial({ color: 0x10102a })); hole.position.set(0, 0.66, 0.285); g.add(hole);
  const o = { g, close(k) { shg.position.y = 1.2 + (1 - clamp(k)) * 0.55; return o; }, color(c) { m.color.set(c); m.emissive.set(c); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  o.close(1); return o;
}
/** 原子罩：半球 + 旋转光环（来自 ch04 race 的 Lua 罩） */
function dome(r = 2.6, color = PAL.amber) {
  const g = new THREE.Group();
  const rm = glowMat(color, 2.4), sh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.1, 12, 64), rm); sh.rotation.x = Math.PI / 2; g.add(sh);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r + 0.1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(color, 0.6, { opacity: 0.13, additive: true, side: THREE.DoubleSide })));
  return { g, glow(k) { setGlow(rm, color, k); }, show(s) { g.visible = s > 0.02; g.scale.setScalar(Math.max(0.01, s)); } };
}
/** 沿直线走；走动时有小跳 */
function go(b, A, B, t0, t1, lt, y = Y) {
  const k = P(lt, t0, t1), e = eIO(k), moving = k > 0 && k < 1;
  b.at(lerp(A[0], B[0], e), y + (moving ? hop((lt * 2.6) % 1) * 0.28 : 0), lerp(A[1], B[1], e));
  if (moving) b.look(B[0], B[1]);
  return k;
}
/** 跟随精灵的标签 */
function follow(l, b, text, st, a, dy = 2.3) { l.g.position.set(b.g.position.x, b.g.position.y + dy, b.g.position.z); l.set(text); restyle(l, st); l.show(a); }

/** 酒店岛：主楼 + 两翼 + 门前步道 + 一周的库存量规（片头、片尾） */
function hotelIsland(root, seed = 22) {
  place(root, island({ r: 16, seed: 63, tiles: true }), 0, 0, 0);
  const main = place(root, hotel({ w: 6.4, d: 4.6, h: 12, seed: seed + 1 }), 0, Y, -4);
  const w1 = place(root, hotel({ w: 4.2, d: 4, h: 7.5, color: 0x3b3f82, seed: seed + 2, sign: false }), -8, Y, -2.5);
  const w2 = place(root, hotel({ w: 4.2, d: 4, h: 8.5, color: 0x33437e, seed: seed + 3, sign: false }), 8, Y, -2.5);
  const pm = mat(0x6b4a52, { rough: 0.8 });
  for (let k = 0; k < 9; k++) { const pl = mesh(new RoundedBoxGeometry(2.8, 0.14, 1.0, 2, 0.06), pm); pl.position.set(0, Y + 0.05, 1.6 + k * 1.25); root.add(pl); }
  for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3; if (i === 3) continue; place(root, gauge({ h: 1.8, r: 0.35, color: PAL.cyan }), Math.sin(a) * 11, Y, Math.cos(a) * 11 - 3).set(60 + rnd(i * 5) * 45); }
  return { main, w1, w2, blink(lt) { for (const t of [main, w1, w2]) t.t.blink(lt); } };
}

/** 最后一间房：首领、悲观锁、乐观锁共用的舞台 */
function lastRoom(root, seed = 31) {
  place(root, island({ r: 14, seed: 63, tiles: true }), 0, 0, 0);
  const row = place(root, rowSlab(7.5, 5.2, PAL.indigo), 0, Y, -1.0);
  const room = place(root, roomBox(), 0, Y + 0.16, -1.6);
  const cnt = tag(root, 'Booked 109 / 110', 'warn', 0.95, 0, Y + 6.4, -1.6, MONO);
  const rl = tag(root, 'One row · a room type · a date', 'info', 0.55, 0, Y + 0.2, 2.2);
  place(root, hotel({ w: 4, d: 3.6, h: 4.4, color: 0x3b3f82, seed: seed + 1, sign: false }), -9, Y, -6);
  place(root, hotel({ w: 4, d: 3.6, h: 9.5, color: 0x33437e, seed: seed + 2, sign: false }), 9, Y, -7);
  const A = place(root, bit({ color: C.req, scale: 1.2 })), B = place(root, bit({ color: C.req, scale: 1.2 }));
  const rd = [0, 1].map(() => place(root, packet(PAL.indigo, 0.42)));
  const lA = tag(root, '', 'name', 0.6), lB = tag(root, '', 'name', 0.6);
  return { row, room, cnt, rl, A, B, rd, lA, lB };
}
const SIDE = [[-6.5, 5.2], [6.5, 5.2]], DOOR = [[-0.55, 1.3], [0.55, 1.3]];
function roomCam(K, lt, d, az0, az1) { K.cam.orbit([1.8, 2.4, 1.0], lerp(az0, az1, eIO(P(lt, 0, d))), 19, 19.5, 40); K.fx.dof(0.52, 0.26, 2.0); }

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { h: hotelIsland(K.root), bits: Array.from({ length: 14 }, () => place(K.root, bit({ color: C.req }))) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-40, -28, p), lerp(30, 17, p), lerp(46, 36, p)], [lerp(-6, -5, p), lerp(4, 5, p), lerp(0, 1, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      setGlow(s.h.main.win, PAL.amber, 1.0 + 1.6 * ((lt * 1.2) % 1 < 0.55 ? 1 : 0.2)); s.h.blink(lt);
      // 客人从左右两边一起涌向大门
      s.bits.forEach((b, i) => {
        const u = (lt * 0.13 + i / 14) % 1, sd = i % 2 ? 1 : -1, x = sd * lerp(6.5, 0.5, eOut(u)), z = lerp(11, 2.6, u);
        b.at(x, Y + hop((lt * 2 + rnd(i)) % 1) * 0.25, z).look(0, 0).tint(C.req).show(Math.min(eOut(P(u, 0, 0.1)), 1 - P(u, 0.9, 1)));
      });
    },
  },

  // ───────── 朴素做法：读、判断、加一（新做） ─────────
  naive: {
    mood: 'calm', stage: 'Naive way · Read, check, add one',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 63, tiles: true }), 0, 0, 0);
      const ht = place(R, hotel({ w: 5, d: 4, h: 4.8, seed: 31 }), -5.6, Y, -6.5);
      const XS = [-7.2, -3.4, 0.4];
      const st = ['Read', 'Check', '+1'].map((t, i) => place(R, chip(t, PAL.cyan, 3.0, 1.5), XS[i], Y, 2.0));
      const gg = place(R, gauge({ h: 6, r: 1.1, scale: 120, cap: 110, color: PAL.cyan }), 5.2, Y, -0.8);
      const phys = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.05, 8, 64), glowMat(PAL.indigo, 2.0)); phys.rotation.x = Math.PI / 2; phys.position.set(5.2, Y + gg.yOf(100), -0.8); R.add(phys);
      const l100 = tag(R, 'Physical rooms 100', 'name', 0.56, 2.2, Y + gg.yOf(100) - 0.4, -0.8), l110 = tag(R, 'Sales limit 110', 'warn', 0.6, 2.2, Y + gg.yOf(110) + 0.6, -0.8);
      const cnt = tag(R, '', 'name', 0.72, 5.2, Y + gg.top + 1.2, -0.8, MONO);
      const rowL = tag(R, 'One inventory row (example)', 'info', 0.52, 5.2, Y + 0.1, 1.6);
      const gs = [0, 1].map(() => place(R, bit({ color: C.req, scale: 1.2 })));
      const gl = [0, 1].map(() => tag(R, '', 'name', 0.58));
      const rd = place(R, packet(PAL.indigo, 0.45)), wr = place(R, packet(PAL.cyan, 0.5));
      const T = { rooms: K.say('one hundred rooms', -0.3), more: K.say('ten percent overbooking', -0.2), cap: K.say('the sales limit', -0.2), three: K.say('The obvious code', -0.2), r: K.say('read the booked count', -0.2), j: K.say('check for space', -0.1), w: K.say('add one', -0.1), next: K.say('When guests come', -0.3), ok: K.say('it is always right', 0) };
      // 两位客人先后走完三步：[到①, 到②, 到③, 写入]
      const runs = [[T.r, T.j, T.w, T.w + 0.6], [T.next + 0.1, T.next + 0.8, T.next + 1.5, T.next + 2.0]];
      return { ht, XS, st, gg, l100, l110, phys, cnt, rowL, gs, gl, rd, wr, T, runs };
    },
    update(s, lt, d, K) {
      const T = s.T, c = camK(lt, [[0, [6, 9, 22], [2.5, 3.6, -1]], [T.three - 0.3, [5, 9, 21], [2.5, 3.6, -1]], [T.r + 0.6, [1.5, 11.5, 21], [0.6, 2.6, 0]], [d, [3, 11, 21], [1.0, 2.6, 0]]]);
      K.cam.set(c[0], c[1], 40); K.fx.dof(0.5, 0.26, 2.0);
      s.ht.t.blink(lt);
      const n = 107 + s.runs.filter((r) => lt > r[3]).length;
      s.gg.set(n, lt > s.runs[0][3] && pulse(lt, s.runs[0][3], s.runs[0][3] + 0.7, 0.1) + pulse(lt, s.runs[1][3], s.runs[1][3] + 0.7, 0.1) > 0.2 ? PAL.lime : PAL.cyan).limit(PAL.amber, 2.0 + 1.5 * pulse(lt, T.cap, T.cap + 1.2, 0.2));
      s.phys.visible = lt > T.rooms; s.l100.show(inn(lt, T.rooms) * (1 - P(lt, T.three, T.three + 0.4))); s.l110.show(inn(lt, T.more));
      s.cnt.set(`Booked ${n}`).show(inn(lt, T.three)); s.rowL.show(inn(lt, 0.8));
      const on = (i) => Math.max(...s.runs.map((r) => pulse(lt, r[i] - 0.1, r[i] + 0.9, 0.15)));
      s.st.forEach((x, i) => x.show(eBack(P(lt, T.three + i * 0.2, T.three + i * 0.2 + 0.4))).color(on(i) > 0.1 ? PAL.lime : PAL.cyan, 1.3 + on(i) * 1.2));
      let rd = 0, wr = 0;
      s.gs.forEach((b, i) => {
        const r = s.runs[i], base = 107 + i, stops = [[-11, 4.5], [s.XS[0], 2.0], [s.XS[1], 2.0], [s.XS[2], 2.0], [2.6, 6.8]];
        const ts = [r[0] - 0.8, r[1] - 0.5, r[2] - 0.5, r[3] + 0.5], te = [r[0], r[1], r[2], r[3] + 1.1];
        let p = stops[0], y = 0;
        for (let k = 0; k < 4; k++) { const e = eIO(P(lt, ts[k], te[k])); if (lt >= ts[k]) { p = [lerp(stops[k][0], stops[k + 1][0], e), lerp(stops[k][1], stops[k + 1][1], e)]; y = hop(e) * 0.8; } }
        const up = k33(lt, te, p);
        b.at(p[0], Y + up + y, p[1]).face(lt > ts[3] ? 0.4 : Math.PI / 2 - 0.5).tint(lt > r[3] ? C.ok : C.req).show(eBack(P(lt, r[0] - 0.8, r[0] - 0.4)) * (i === 0 ? 1 - P(lt, r[3] + 1.3, r[3] + 1.7) : 1));
        const t = lt < r[1] - 0.2 ? `Read ${base}` : lt < r[2] - 0.2 ? `${base} < 110, space left` : lt < r[3] ? 'Add one' : '✓ Booked';
        follow(s.gl[i], b, t, lt > r[3] ? 'ok' : 'name', pulse(lt, r[0] + 0.1, i === 0 ? r[3] + 1.2 : d + 9, 0.2));
        const a = [5.2, Y + 4.5, -0.8], k1 = P(lt, r[0] - 0.35, r[0] + 0.2), k2 = P(lt, r[3] - 0.5, r[3]);
        if (k1 > 0 && k1 < 1) { rd = 1; s.rd.at(arc(a, [s.XS[0], Y + 1.8, 2], eIO(k1), 2)); }
        if (k2 > 0 && k2 < 1) { wr = 1; s.wr.at(arc([s.XS[2], Y + 1.8, 2], a, eIO(k2), 2)); }
      });
      s.rd.show(rd); s.wr.show(wr);
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 330, 530, { tag: 'OVERBOOKING 10%', title: 'Sales limit 110', lines: [['100 rooms × 110% = 110', H.COL.ink], ['Overbooking is policy, not a bug', H.COL.mute]], color: H.COL.amber, a: pulse(lt, T.more, T.three - 0.1, 0.3), size: 24 });
      H.card(1330, 330, 530, { tag: 'READ · CHECK · WRITE', title: 'Three steps', lines: [['① Read: how many booked', H.COL.ink], ['② Check: booked < 110', H.COL.ink], ['③ Write: booked + 1', H.COL.ink]], color: H.COL.cyan, a: Math.min(inn(lt, T.r), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 首领：抢最后一间房（ch22 race） ─────────
  race: {
    mood: 'action', stage: 'Problem · The last room', portrait: { view: { w: 1120 } },
    build(K) {
      const st = lastRoom(K.root);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 0, Y + 2.5, -0.5);
      const over = tag(K.root, 'Oversold! 111 > 110', 'bad', 0.85, 0, Y + 4.6, 1.2);
      const T = { in: K.say('Two guests order'), read: K.say('Both read one hundred'), left: K.say('Both think one room', -0.1), add: K.say('Each adds one'), res: K.say('The result is', 0.3) };
      return { ...st, boom, over, T };
    },
    update(s, lt, d, K) {
      const T = s.T; roomCam(K, lt, d, -14, 10);
      const bad = lt > T.res - 0.1;
      K.fx.mood(0xff2244, 0.45 + 0.12 * Math.sin(lt * 2) + (bad ? 0.1 : 0));
      K.cam.shake(0.3 * pulse(lt, T.res - 0.1, T.res + 0.8, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.25 * pulse(lt, T.res - 0.1, T.res + 0.4, 0.1));
      const enter = [T.res - 0.6, T.res - 0.1];
      [s.A, s.B].forEach((b, i) => {
        const S = SIDE[i], start = [S[0] * 1.5, S[1] + 2];
        if (lt < T.add - 0.2) { go(b, start, S, T.in - 1.4, T.in + 0.2, lt); if (lt > T.in + 0.2) b.look(0, -1.6); }
        else { go(b, S, DOOR[i], T.add - 0.2, enter[i], lt); if (lt > enter[i]) b.look(0, -1.6); }
        if (bad) b.at(DOOR[i][0] + Math.sin(lt * 18 + i * 3) * 0.05, Y + hop(P(lt, T.res, T.res + 0.4)) * 0.6, DOOR[i][1]).look(-DOOR[i][0] * 4, DOOR[i][1] - 1);
        b.tint(bad ? C.bad : C.req, bad ? 0.5 : 0.32).squash(bad && lt < T.res + 0.15 ? 0.7 : 1).show(eBack(P(lt, T.in - 1.4, T.in - 1.0)));
        const k = P(lt, T.read - 0.5 + i * 0.15, T.read + 0.25 + i * 0.15);
        s.rd[i].show(k > 0 && k < 1 ? 1 : 0).at(arc([0, Y + 3.2, -1.6], [S[0], Y + 1.6, S[1]], eIO(k), 2.5));
        const who = 'AB'[i], l = [s.lA, s.lB][i];
        follow(l, b, lt < T.read + 0.35 ? who : lt < T.left ? `${who}: read 109` : `${who}: 1 room left`, 'name', Math.min(inn(lt, T.in - 0.6), 1 - P(lt, enter[0] - 0.4, enter[0])));
      });
      const n = lt > enter[1] ? 111 : lt > enter[0] ? 110 : 109;
      s.cnt.set(n > 110 ? `Booked ${n} / 110  ✕` : `Booked ${n} / 110`).show(1); restyle(s.cnt, n > 110 ? 'bad' : 'warn');
      s.room.door(bad ? PAL.red : PAL.amber, 1.5 + (bad ? 0.6 * Math.sin(lt * 10) ** 2 : 0)).hot(bad ? 0.6 + 0.4 * Math.sin(lt * 6) ** 2 : 0);
      s.row.glow(bad ? PAL.red : PAL.indigo);
      s.boom.play(P(lt, T.res, T.res + 1.1)); s.over.show(pulse(lt, T.res + 0.2, d + 1, 0.25));
      s.rl.show(1 - P(lt, T.add, T.add + 0.4));
    },
    hud(s, lt, d, H) {
      H.card(1330, 400, 530, { tag: 'CHECK-THEN-ACT', title: 'No protection in between', lines: [['Both read the old value, 109', H.COL.ink], ['Each +1 → 111, over the limit', H.COL.red]], color: H.COL.red, a: Math.min(inn(lt, s.T.res + 0.5), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 放慢时间：空当（新做） ─────────
  gap: {
    mood: 'calm', stage: 'Slow motion · Inside the gap', portrait: { view: { w: 1200 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 15, seed: 63, tiles: true }), 0, 0, 0);
      const ZA = -2.6, ZB = 2.2;
      const X = { ra: -8.2, rb: -4.6, wa: 0.6, wb: 5.4, end: 8.8 };
      const la = [ZA, ZB].map((z) => place(R, slab(20, 2.5, PAL.indigo, 0.2), 0, Y, z));
      const nm = ['A', 'B'].map((t, i) => tag(R, t, 'name', 0.75, -11.3, Y + 0.6, [ZA, ZB][i]));
      const ch = [['Read 109', X.ra, ZA, PAL.cyan], ['+1 → 110', X.wa, ZA, PAL.lime], ['Read 109', X.rb, ZB, PAL.cyan], ['+1 → 111', X.wb, ZB, PAL.red]].map(([t, x, z, c]) => place(R, chip(t, c, t.length > 6 ? 3.6 : 2.6, 1.1), x, Y + 0.2, z + 0.45));
      const hm = glowMat(PAL.amber, 2.0), head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 9.4), hm); R.add(head);
      const hl = tag(R, '', 'warn', 0.66, 0, 0, 0, MONO);
      const bs = [0, 1].map(() => place(R, bit({ color: C.req, scale: 0.95 })));
      // 乙的空当：读到写之间
      const gw = X.wb - X.rb, gp = new THREE.Group(); place(R, gp, (X.rb + X.wb) / 2, Y + 0.25, ZB);
      const gm = glowMat(PAL.red, 0.5, { opacity: 0.22, additive: true }); const gb = new THREE.Mesh(new THREE.BoxGeometry(gw, 1.5, 2.4), gm); gb.position.y = 0.75; gp.add(gb);
      const gl = tag(R, 'B\'s gap: between read and write', 'bad', 0.62, 0.4, Y + 0.2, ZB + 2.5);
      const old = tag(R, 'Still holds 109 (stale)', 'bad', 0.58);
      const hit = place(R, beam([[X.wa, Y + 0.6, ZA + 1.0], [X.wa, Y + 2.2, 0], [X.wa, Y + 0.7, ZB - 0.2]], { color: PAL.red, r: 0.08, k: 2.2, dash: 5 }));
      const boom = place(R, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.6 }), X.wa, Y + 0.8, ZB);
      const lk = place(R, padlock(PAL.amber)), l1 = tag(R, 'Way 1: keep others out', 'warn', 0.66, X.wa - 1.6, Y + 4.6, ZB - 1);
      const ck = place(R, ring(1.9, { color: PAL.lime, w: 0.16, k: 2.2 }), X.wb, Y + 0.5, ZB + 0.45), l2 = tag(R, 'Way 2: check on write', 'ok', 0.66, X.wb + 1.6, Y + 3.0, ZB);
      const T = { ra: K.say('A reads first', 0.1), rb: K.say('B reads too', 0.1), wa: K.say('Then A adds one', 0.3), wb: K.say('Then B adds one', 0.3), gap: K.say('Between read and write', -0.2), in: K.say('If someone slips in', -0.1), old: K.say('the number in your hand', -0.2), two: K.say('There are two ways out', -0.2), p1: K.say('keep others out', -0.2), p2: K.say('check again as you write', -0.2) };
      return { ZA, ZB, X, la, nm, ch, head, hl, bs, gp, gm, gl, old, hit, boom, lk, l1, ck, l2, T };
    },
    update(s, lt, d, K) {
      const { T, X, ZA, ZB } = s;
      const c = camK(lt, [[0, [-5, 15, 19], [-1.5, 0.4, 0.4]], [T.wb, [0, 16.5, 19], [0.6, 0.4, 0.4]], [T.in, [0, 15.5, 18], [0.3, 0.4, 0.6]], [T.two, [1, 15.5, 18.5], [0.7, 0.6, 0.6]], [d, [2.5, 16, 19], [1, 0.6, 0.6]]]);
      K.cam.set(c[0], c[1], 40); K.fx.dof(0.5, 0.34, 1.6);
      // 时间游标：按旁白节拍推进
      const ks = [[0.6, -9.8], [T.ra, X.ra], [T.rb, X.rb], [T.wa, X.wa], [T.wb, X.wb], [T.wb + 0.9, X.end]];
      let x = ks[0][1]; for (let i = 0; i < ks.length - 1; i++) if (lt >= ks[i][0]) x = lerp(ks[i][1], ks[i + 1][1], P(lt, ks[i][0], ks[i + 1][0]));
      const hv = 1 - P(lt, T.gap, T.gap + 0.4);
      s.head.visible = hv > 0.02; s.head.scale.z = Math.max(0.01, hv); s.head.position.set(x, Y + 0.4, -0.2);
      const n = lt > T.wb ? 111 : lt > T.wa ? 110 : 109;
      s.hl.set(`Booked ${n}`).show(hv * inn(lt, 0.8)); restyle(s.hl, n > 110 ? 'bad' : 'warn'); s.hl.g.position.set(x, Y + 2.2, -5.0);
      s.la.forEach((l) => l.color(PAL.indigo, 1.3)); s.nm.forEach((l) => l.show(1));
      const tt = [T.ra, T.wa, T.rb, T.wb]; s.ch.forEach((q, i) => q.show(eBack(P(lt, tt[i] - 0.05, tt[i] + 0.35))));
      s.bs.forEach((b, i) => {
        const z = [ZA, ZB][i] - 0.75, tr = [T.ra, T.rb][i], tw = [T.wa, T.wb][i], j = hop(P(lt, tr - 0.2, tr + 0.2)) + hop(P(lt, tw - 0.2, tw + 0.2));
        const stale = i === 1 && lt > T.in + 0.6, bx = lt < T.gap ? x : lerp(X.end, i ? X.wb - 2.6 : X.end, eIO(P(lt, T.gap, T.gap + 0.8)));
        b.at(bx, Y + 0.2 + j * 0.8, z).face(lt < T.gap + 0.8 ? (lt > T.gap && i ? -1.2 : 1.2) : 0).tint(stale && lt < T.two ? C.bad : C.req, 0.35).show(inn(lt, 0.5));
      });
      // 空当与插队
      const gk = eOut(P(lt, T.gap, T.gap + 0.7)), calm = P(lt, T.p1 + 0.4, T.p1 + 0.9);
      s.gp.visible = gk > 0.01; s.gp.scale.x = Math.max(0.01, gk); s.gp.position.x = lerp(X.rb, (X.rb + X.wb) / 2, gk);
      s.gm.color.set(calm > 0.5 ? PAL.amber : PAL.red).multiplyScalar(0.45 + 0.25 * pulse(lt, T.in, T.in + 1.5, 0.2));
      s.gl.show(Math.min(gk, 1 - P(lt, T.two, T.two + 0.4)));
      const hk = Math.min(1, P(lt, T.in, T.in + 0.6)); s.hit.draw(lt < T.two ? eOut(hk) : 0).flow(lt * 1.5); s.boom.play(P(lt, T.in + 0.5, T.in + 1.4));
      s.old.g.position.set(X.wb - 2.6, Y + 2.0, ZB - 0.75); s.old.show(pulse(lt, T.old, T.two, 0.25));
      // 两条路
      const k1 = eOut(P(lt, T.p1, T.p1 + 0.5)); s.lk.g.position.set(X.wa - 1.6, lerp(Y + 6, Y + 1.9, k1), ZB); s.lk.show(k1 * 1.2).close(P(lt, T.p1 + 0.4, T.p1 + 0.7)); s.l1.show(inn(lt, T.p1 + 0.2));
      s.ck.show(eBack(P(lt, T.p2, T.p2 + 0.5)) * (1 + 0.05 * Math.sin(lt * 5))); s.l2.show(inn(lt, T.p2 + 0.1));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 700, 530, { tag: 'RACE CONDITION', title: 'Timing decides', lines: [['A\'s write landed in B\'s gap', H.COL.red]], color: H.COL.red, a: pulse(lt, T.old, T.two - 0.1, 0.3), size: 24 });
      H.card(1330, 700, 530, { tag: 'TWO WAYS', title: 'Two ways', lines: [['① Hold it first, others wait', H.COL.amber], ['② Let all in, check on write', H.COL.lime]], color: H.COL.cyan, a: Math.min(inn(lt, T.p1 + 0.2), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 武器一：悲观锁（ch22 pess） ─────────
  pess: {
    mood: 'action', stage: 'Solution 1 · Pessimistic lock',
    build(K) {
      const st = lastRoom(K.root, 32);
      const lk = place(K.root, padlock(PAL.amber)), wait = place(K.root, ring(1.1, { color: PAL.amber, k: 1.8 }), 3.6, Y + 0.05, 3.6);
      const T = { l: K.say('lock this row'), q: K.say('B has to wait'), g: K.say('When B gets the lock'), x: K.say('it is rejected'), e: K.say('Nobody cuts in', -0.2) };
      T.in = T.g - 0.8; // 甲提交（进房）
      return { ...st, lk, wait, T };
    },
    update(s, lt, d, K) {
      const { T, A, B } = s; roomCam(K, lt, d, -10, 12);
      K.fx.mood(0xff2244, 0.35 * (1 - P(lt, T.x, T.x + 1.5)));
      go(A, [-14, 8], DOOR[0], 0.6, T.l - 0.2, lt); if (lt > T.l - 0.2) A.look(0, -1.6);
      const ain = P(lt, T.in, T.in + 0.7);
      if (lt > T.in) A.at(lerp(DOOR[0][0], 0, ain), Y, lerp(DOOR[0][1], -0.4, ain)).look(0, -2);
      A.tint(lt > T.in ? C.ok : C.req, 0.4).show(Math.min(eBack(P(lt, 0.6, 1.0)), 1 - P(ain, 0.6, 1)));
      const bQ = [3.6, 3.6];
      if (lt < T.g) { go(B, [14, 9], bQ, T.q - 1.8, T.q, lt); if (lt > T.q) B.look(0, -1.6); }
      else if (lt < T.x - 0.1) { go(B, bQ, DOOR[1], T.g, T.g + 0.9, lt); if (lt > T.g + 0.9) B.look(0, -1.6); }
      else { const k = P(lt, T.x - 0.1, T.x + 0.9); B.at(lerp(DOOR[1][0], 3.2, eOut(k)), Y + hop(P(lt, T.x - 0.1, T.x + 0.5)) * 0.9, lerp(DOOR[1][1], 5.5, eOut(k))).look(0, -1.6); }
      B.tint(lt > T.x - 0.1 ? C.bad : C.req, 0.45).squash(lt > T.x - 0.1 && lt < T.x + 0.05 ? 0.7 : 1).show(eBack(P(lt, T.q - 1.8, T.q - 1.4)));
      s.wait.show(pulse(lt, T.q, T.g + 0.3, 0.3) * (0.85 + 0.15 * Math.sin(lt * 6)));
      // 锁：甲拿锁 → 提交后打开 → 乙拿锁 → 被拒后打开
      const drop = eOut(P(lt, T.l - 0.3, T.l + 0.3));
      const close = lt < T.g - 0.3 ? eOut(P(lt, T.l + 0.2, T.l + 0.5)) : lt < T.g + 0.6 ? 1 - eOut(P(lt, T.g - 0.3, T.g)) + eOut(P(lt, T.g + 0.3, T.g + 0.6)) : 1 - eOut(P(lt, T.x + 0.6, T.x + 0.9));
      s.lk.g.position.set(0, lerp(Y + 9, Y + 3.0, drop), -0.05); s.lk.g.rotation.y = Math.sin(lt * 1.3) * 0.15; s.lk.show(drop).close(close).color(PAL.amber);
      const n = lt > T.in + 0.4 ? 110 : 109;
      s.cnt.set(`Booked ${n} / 110`).show(1); restyle(s.cnt, n === 110 ? 'ok' : 'warn'); s.cnt.g.position.y = Y + 6.6;
      s.room.door(PAL.amber, lt > T.l && lt < T.x + 0.9 ? 1.8 : 1.4).hot(0);
      s.row.glow(lt > T.l - 0.1 && lt < T.x + 0.9 ? PAL.amber : PAL.indigo, 1.5);
      follow(s.lA, A, lt < T.l + 0.2 ? 'A' : 'A: has the lock, reads 109', lt < T.l + 0.2 ? 'name' : 'warn', pulse(lt, 0.9, T.in + 0.4, 0.25));
      const b = lt < T.g ? ['B: waiting for the lock…', 'warn'] : lt < T.g + 1.0 ? ['B: has the lock', 'name'] : lt < T.x - 0.1 ? ['B: reads 110', 'name'] : ['✕ 110 + 1 > 110', 'bad'];
      follow(s.lB, B, b[0], b[1], inn(lt, T.q - 0.2));
      s.rd.forEach((r) => r.show(0)); s.rl.show(1 - P(lt, T.l, T.l + 0.4));
    },
    hud(s, lt, d, H) {
      H.card(1330, 400, 530, { tag: 'PESSIMISTIC LOCK', title: 'SELECT … FOR UPDATE', lines: [['Row locked until commit/rollback', H.COL.ink], [lt > s.T.e ? 'No one cuts in between' : 'Other transactions wait', lt > s.T.e ? H.COL.lime : H.COL.mute]], color: H.COL.amber, a: Math.min(inn(lt, s.T.l - 0.2), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 锁的代价：排队与死锁（新做） ─────────
  cost: {
    mood: 'action', stage: 'Cost · Waiting and deadlock',
    build(K) {
      const R = K.root, LX = -13, RX = 13;
      place(R, island({ r: 9.5, seed: 63, tiles: true }), LX, 0, 0); place(R, island({ r: 9.5, seed: 71, tiles: true }), RX, 0, 0);
      const row = place(R, rowSlab(4.6, 3.2, PAL.amber), LX - 2, Y, -3), lk = place(R, padlock(PAL.amber), LX - 2, Y + 0.7, -3); lk.show(1.25);
      const rowL = tag(R, 'The locked row', 'info', 0.56, LX - 2, Y + 4.0, -3);
      const own = place(R, bit({ color: C.req, scale: 1.15 })), q = Array.from({ length: 8 }, () => place(R, bit({ color: C.req, scale: 0.95 })));
      const qL = tag(R, 'Everyone behind waits', 'warn', 0.6, LX + 3.6, Y + 2.6, 4.4);
      place(R, island({ r: 3.2, seed: 35, top: EXT, deco: false }), LX + 3, 0.6, -15);
      const pay = place(R, tower({ w: 2.2, d: 2.2, h: 4.4, color: 0x2f3368, seed: 8 }), LX + 3, Y + 0.6, -15), payL = tag(R, 'Third-party payment', 'ext', 0.6, LX + 6.4, Y + 4.2, -15);
      const pb = place(R, beam([[LX - 1.6, Y + 1.2, -0.6], [LX + 1.5, Y + 5, -6], [LX + 3, Y + 3.2, -13.8]], { color: PAL.red, r: 0.07, k: 1.8 }));
      const no = tag(R, '✕ Don\'t hold a lock for it', 'bad', 0.64, LX - 1.6, Y + 5.0, -4);
      // 死锁：两行、两人、两把锁
      const X1 = RX - 4.2, X2 = RX + 4.2;
      const r2 = [X1, X2].map((x) => place(R, rowSlab(4.2, 3.0, PAL.indigo), x, Y, -3)), rn = ['Row 1', 'Row 2'].map((t, i) => tag(R, t, 'info', 0.6, [X1, X2][i], Y + 3.9, -3));
      const lks = [X1, X2].map((x) => place(R, padlock(PAL.amber), x, Y + 0.6, -3));
      const ab = [0, 1].map(() => place(R, bit({ color: C.req, scale: 1.2 }))), al = [0, 1].map(() => tag(R, '', 'name', 0.6));
      const wb = [beam([[X1 + 0.5, Y + 1.0, 1.6], [RX, Y + 3.6, 0.6], [X2 - 0.6, Y + 0.8, -1.4]], { color: PAL.amber, r: 0.08, k: 2, dash: 8 }), beam([[X2 - 0.5, Y + 0.8, 2.4], [RX, Y + 1.0, 1.6], [X1 + 0.6, Y + 0.6, -1.4]], { color: PAL.pink, r: 0.08, k: 2, dash: 8 })].map((b) => place(R, b));
      const dead = tag(R, '✕ Deadlock', 'bad', 0.78, RX, Y + 5.6, 0), ord = tag(R, '✓ Both lock row 1, then 2', 'ok', 0.68, RX, Y + 5.6, 0);
      const T = { q: K.say('the line grows', -0.8), pay: K.say('never hold a lock', -0.2), many: K.say('Lock several rows', -0.4), a: K.say('A locks row one', -0.2), a2: K.say('waits for two', 0), b: K.say('B locks row two', -0.2), b2: K.say('waits for one', 0), dead: K.say('Nobody can move', -0.1), fix: K.say('The fix', -0.1), ord: K.say('locks in a fixed order', -0.4), roll: K.say('If deadlock still', -0.1) };
      return { LX, RX, X1, X2, row, lk, rowL, own, q, qL, pay, payL, pb, no, r2, rn, lks, ab, al, wb, dead, ord, T };
    },
    update(s, lt, d, K) {
      const { T, LX, RX, X1, X2 } = s;
      const c = camK(lt, [[0, [LX + 4, 12, 20], [LX + 1.6, 2.2, -2]], [T.many - 0.3, [LX + 6, 12.5, 20], [LX + 2, 2.2, -2]], [T.a + 0.2, [RX - 1, 11, 18.5], [RX + 1.0, 2.2, -1]], [d, [RX + 4, 11.5, 18.5], [RX + 1.8, 2.2, -1]]]);
      K.cam.set(c[0], c[1], 40); K.fx.dof(0.5, 0.28, 2.0);
      // 左：持锁去等第三方，队伍越排越长
      const paying = lt > T.pay;
      s.own.at(LX - 2, Y + 0.16, -0.6).face(paying ? 2.6 : Math.PI).tint(C.req, 0.4).show(1);
      s.q.forEach((b, i) => {
        const t0 = i < 2 ? 0.3 + i * 0.2 : T.q - 1.2 + (i - 2) * 0.55, a = 0.15 + i * 0.36, tx = LX - 2.2 + i * 1.15, tz = 2.0 + Math.sin(a) * 2.6;
        go(b, [tx + 4, tz + 3], [tx, tz], t0, t0 + 0.8, lt); if (lt > t0 + 0.8) b.look(LX - 2, -2);
        const imp = lt > t0 + 1 ? hop((lt * 0.9 + i * 0.17) % 1) * 0.12 : 0; b.g.position.y += imp; b.tint(lt > T.pay + i * 0.15 ? PAL.amber : C.req).show(eBack(P(lt, t0, t0 + 0.3)));
      });
      s.lk.close(1); s.row.glow(PAL.amber, 1.6); s.rowL.show(1 - P(lt, T.pay - 0.1, T.pay + 0.3)); s.qL.show(pulse(lt, T.q + 0.4, T.many, 0.3));
      s.pay.blink(lt); s.payL.show(pulse(lt, T.pay - 0.2, T.many, 0.3)); s.pb.draw(eOut(P(lt, T.pay, T.pay + 0.8))).flow(lt); s.no.show(pulse(lt, T.pay + 0.4, T.many, 0.3));
      // 右：死锁
      const isDead = lt > T.dead && lt < T.ord, ok = lt > T.ord;
      const k = eIO(P(lt, T.ord, T.ord + 0.8));
      const pA = [lerp(X1, X1 + 1.2, k), lerp(1.4, 0.8, k)], pB = [lerp(X2, X1 + 0.2, k), lerp(1.4, 4.0, k)];
      const sk = isDead ? Math.sin(lt * 16) * 0.05 : 0;
      s.ab[0].at(pA[0] + sk, Y, pA[1]).face(ok ? 2.4 : lt > T.a2 ? 1.6 : Math.PI).tint(isDead ? C.bad : ok && lt > T.ord + 1 ? C.ok : C.req, 0.4).show(inn(lt, T.many));
      s.ab[1].at(pB[0] - sk, Y + hop(k) * 0.8, pB[1]).face(ok ? Math.PI : lt > T.b2 ? -1.6 : Math.PI).tint(isDead ? C.bad : C.req, 0.4).show(inn(lt, T.many));
      follow(s.al[0], s.ab[0], ok ? (lt > T.ord + 1 ? 'A: has both' : 'A') : isDead ? 'A: waits for 2' : 'A', ok && lt > T.ord + 1 ? 'ok' : isDead ? 'bad' : 'name', inn(lt, T.many + 0.2));
      follow(s.al[1], s.ab[1], ok ? 'B: queues for 1' : isDead ? 'B: waits for 1' : 'B', ok ? 'warn' : isDead ? 'bad' : 'name', inn(lt, T.many + 0.2));
      const l1 = eOut(P(lt, T.a, T.a + 0.4)), l2 = lt < T.ord ? eOut(P(lt, T.b, T.b + 0.4)) : lt < T.ord + 0.9 ? 1 - P(lt, T.ord, T.ord + 0.4) : eOut(P(lt, T.ord + 0.9, T.ord + 1.2));
      [l1, l2].forEach((v, i) => { s.lks[i].show(v * 1.1).close(v).color(isDead ? PAL.red : PAL.amber); s.lks[i].g.position.y = Y + 0.6 + (1 - v) * 3; s.r2[i].glow(v > 0.5 ? (isDead ? PAL.red : PAL.amber) : PAL.indigo, 1.5); s.rn[i].show(inn(lt, T.many)); });
      const gone = 1 - P(lt, T.ord - 0.2, T.ord + 0.1);
      s.wb[0].draw(eOut(P(lt, T.a2, T.a2 + 0.6))).flow(lt).alpha(gone).color(isDead ? PAL.red : PAL.amber); s.wb[1].draw(eOut(P(lt, T.b2, T.b2 + 0.6))).flow(lt).alpha(gone).color(isDead ? PAL.red : PAL.pink);
      if (lt < T.a2) s.wb[0].g.visible = false; if (lt < T.b2) s.wb[1].g.visible = false;
      s.dead.show(pulse(lt, T.dead, T.ord, 0.2)); s.ord.show(inn(lt, T.ord + 0.2));
      K.fx.mood(0xff2244, 0.3 * pulse(lt, T.dead, T.ord, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T, on = (t) => (lt > t ? H.COL.ink : H.COL.dim);
      H.card(1330, 330, 530, { tag: 'COST', title: 'Locks protect, and block', lines: [['Longer hold, longer line', H.COL.ink], ['Wait for payment outside', H.COL.amber]], color: H.COL.amber, a: pulse(lt, T.pay, T.many - 0.1, 0.3), size: 24 });
      H.card(1330, 640, 530, { tag: 'HOW TO LIVE WITH LOCKS', title: 'Three rules for locks', lines: [['① Short transactions', H.COL.ink], ['② Lock in a fixed order', on(T.ord)], ['③ Deadlock: roll back one, retry', on(T.roll)]], color: H.COL.lime, a: Math.min(inn(lt, T.fix), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 武器二：乐观锁（ch22 opt） ─────────
  opt: {
    mood: 'action', stage: 'Solution 2 · Optimistic lock',
    build(K) {
      const st = lastRoom(K.root, 33);
      const ver = tag(K.root, 'Version 7', 'ext', 0.74, 0, Y + 4.7, -1.6);
      const up = [0, 1].map(() => place(K.root, packet(PAL.cyan, 0.5))), zero = tag(K.root, '0 rows changed', 'bad', 0.7, 2.2, Y + 3.4, 1.0);
      const T = { r: K.say('both read version seven'), w: K.say('The update has a condition'), c: K.say('A commits first', 0.8), f: K.say('The condition fails'), rr: K.say('roll back and read again', 0.1) };
      return { ...st, ver, up, zero, T };
    },
    update(s, lt, d, K) {
      const T = s.T; roomCam(K, lt, d, 10, -10);
      const aIn = P(lt, T.c + 0.2, T.c + 1.2), bBack = P(lt, T.f + 0.1, T.f + 0.9);
      [s.A, s.B].forEach((b, i) => {
        const S = SIDE[i], Q = [S[0] * 0.45, 4.2], t0 = 0.9 + i * 0.2;
        go(b, [S[0] * 1.5, S[1] + 2], Q, t0, t0 + 1.5, lt); if (lt > t0 + 1.5) b.look(0, -1.6);
        if (i === 0 && lt > T.c + 0.2) b.at(lerp(Q[0], 0, eIO(aIn)), Y + hop((lt * 2.6) % 1) * 0.25 * (aIn < 1 ? 1 : 0), lerp(Q[1], -0.4, eIO(aIn))).look(0, -2);
        if (i === 1 && lt > T.f + 0.1) b.at(Q[0] + eOut(bBack) * 1.2, Y + hop(P(lt, T.f + 0.1, T.f + 0.6)) * 0.7, Q[1] + eOut(bBack) * 1.4).look(0, -1.6);
        b.tint(i === 0 ? (lt > T.c ? C.ok : C.req) : lt > T.f ? C.bad : C.req, 0.42).squash(i === 1 && lt > T.f + 0.1 && lt < T.f + 0.22 ? 0.7 : 1).show(Math.min(eBack(P(lt, t0, t0 + 0.4)), i === 0 ? 1 - P(aIn, 0.6, 1) : 1));
        const k = P(lt, T.r - 0.3 + i * 0.15, T.r + 0.4 + i * 0.15);
        s.rd[i].show(k > 0 && k < 1 ? 1 : 0).at(arc([0, Y + 3.2, -1.6], [Q[0], Y + 1.6, Q[1]], eIO(k), 2.2));
        // 写：成功的进去，版本对不上的弹回
        const tw = i === 0 ? T.c : T.f, wk = P(lt, tw - 0.7, tw), bk = P(lt, tw, tw + 0.6), u = s.up[i];
        if (wk > 0 && wk < 1) u.show(1).tint(PAL.cyan).at(arc([Q[0], Y + 1.6, Q[1]], [0, Y + 2.0, 0], eIO(wk), 1.6));
        else if (i === 1 && bk > 0 && bk < 1) u.show(1 - bk * 0.5).tint(PAL.red).at(arc([0, Y + 2.0, 0], [Q[0] + 2, Y + 1.0, Q[1] + 2.5], eIO(bk), 1.4));
        else u.show(0);
        const rd = lt > T.r + 0.5;
        const [txt, sty] = i === 0 ? (lt < T.c ? [rd ? 'A: 109 · version 7' : 'A', 'name'] : ['✓ A committed', 'ok']) : lt < T.f ? [rd ? 'B: 109 · version 7' : 'B', 'name'] : lt < T.rr ? ['✕ Version changed', 'bad'] : ['Reread: 110 · v8, full', 'bad'];
        follow([s.lA, s.lB][i], b, txt, sty, inn(lt, 1.6) * (i === 0 ? 1 - P(aIn, 0.7, 1) : 1));
      });
      const done = lt > T.c;
      s.ver.set(done ? 'Version 8' : 'Version 7').show(inn(lt, T.r - 1.6)); restyle(s.ver, done ? 'ok' : 'ext');
      s.cnt.set(`Booked ${done ? 110 : 109} / 110`).show(1); restyle(s.cnt, done ? 'ok' : 'warn');
      s.room.door(done ? PAL.lime : PAL.amber, 1.5 + pulse(lt, T.c, T.c + 0.8, 0.2)).hot(0);
      s.row.glow(lt > T.f && lt < T.f + 0.6 ? PAL.red : done ? PAL.lime : PAL.indigo, 1.5 + pulse(lt, T.f, T.f + 0.6, 0.1));
      s.zero.show(pulse(lt, T.f + 0.1, T.rr + 1.2, 0.25)); s.rl.show(1 - P(lt, T.r, T.r + 0.4));
    },
    hud(s, lt, d, H) {
      H.card(1330, 330, 530, { tag: 'OPTIMISTIC LOCK', title: 'Update with a version', lines: [['UPDATE … booked + 1, version + 1', H.COL.ink], ['WHERE version = 7 (as I read)', H.COL.amber], ['0 rows → roll back, reread', lt > s.T.f ? H.COL.red : H.COL.mute]], color: H.COL.pink, a: Math.min(inn(lt, s.T.w - 0.2), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 护栏：数据库约束（ch22 constr） ─────────
  constr: {
    mood: 'action', stage: 'Safety net · Database constraint',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 63, tiles: true }), 0, 0, 0);
      const gg = place(R, gauge({ h: 6.4, r: 1.4, scale: 120, cap: 110, color: PAL.cyan }), 0, Y, -1);
      const plate = (c) => { const g = new THREE.Group(), m = glowMat(c, 0.7, { opacity: 0.35, additive: true }); g.add(new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.08, 48), m)); const r = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.09, 8, 64), glowMat(c, 2.2)); r.rotation.x = Math.PI / 2; g.add(r); return { g, m, r }; };
      const pOK = plate(PAL.amber), pBad = plate(PAL.red); place(R, pOK.g, 0, Y + gg.yOf(110), -1); place(R, pBad.g, 0, Y + gg.yOf(100), -1);
      const lOK = tag(R, '', 'warn', 0.62, 4.6, Y + gg.yOf(110) + 0.5, -1), lBad = tag(R, '✕ Not the 100 rooms', 'bad', 0.6, -4.9, Y + gg.yOf(100) - 0.35, -1);
      const lCnt = tag(R, '', 'name', 0.72, 0, Y + gg.top + 1.2, -1, MONO), forgot = tag(R, 'Code that forgot to lock', 'warn', 0.58);
      const xs = [-7, -3.6, 0, 3.6, 7], bits = xs.map(() => place(R, bit({ color: C.req, scale: 1.1 }))), pk = xs.map(() => place(R, packet(PAL.cyan, 0.45)));
      const T = { rule: K.say('Make it a database rule'), forgot: K.say('Even if some code', -0.1), x: K.say('rejected outright', -0.1), n: K.say('Note'), t110: K.say('the sales limit, one hundred and ten'), t100: K.say('not the physical room count'), hi: K.say('It only blocks', 0.6) };
      const ups = [[1, 2.2, true], [3, T.rule + 0.8, true], [2, T.x, false], ...[0, 4, 1, 3, 2, 0, 4].map((w, i) => [w, T.hi + 0.8 + i * 0.4 + (i > 4 ? 0.5 : 0), false])];
      return { gg, pOK, pBad, lOK, lBad, lCnt, forgot, xs, bits, pk, ups, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.orbit([2.0, 3.7, 0.4], lerp(-16, 14, p), lerp(14, 18, p), 21, 40); K.fx.dof(0.5, 0.28, 2.0);
      const top = Y + s.gg.yOf(110) + 0.3, z = (x) => 4.4 - Math.abs(x) * 0.3;
      let n = 108, fr = 0; for (const [, t, ok] of s.ups) { if (ok && lt > t) n++; if (!ok) fr = Math.max(fr, pulse(lt, t, t + 0.5, 0.1)); }
      s.gg.set(n, n >= 110 ? PAL.amber : PAL.cyan).limit(PAL.amber, 2.0); s.lCnt.set(`Booked ${n}`).show(inn(lt, 0.6)); restyle(s.lCnt, n >= 110 ? 'warn' : 'name');
      const pk = eBack(P(lt, T.rule - 0.4, T.rule + 0.3));
      s.pOK.g.visible = pk > 0.01; s.pOK.g.scale.set(Math.max(0.001, pk), 1, Math.max(0.001, pk));
      s.pOK.m.color.set(fr > 0.1 ? PAL.red : PAL.amber).multiplyScalar(0.7 + fr * 0.8); setGlow(s.pOK.r.material, fr > 0.1 ? PAL.red : PAL.amber, 2.2 + fr * 1.5);
      const good = lt > T.t110 - 0.2; s.lOK.set(good ? '✓ Sales limit 110' : 'Rule: booked ≤ sales limit').show(inn(lt, T.rule)); restyle(s.lOK, good ? 'ok' : 'warn');
      const bk = pulse(lt, T.t100 - 0.2, T.hi + 0.6, 0.35);
      s.pBad.g.visible = bk > 0.01; s.pBad.g.scale.set(Math.max(0.001, bk) * (1 + 0.04 * Math.sin(lt * 9)), 1, Math.max(0.001, bk)); s.lBad.show(bk);
      s.bits.forEach((b, i) => {
        const x = s.xs[i]; let red = 0; for (const [w, t, ok] of s.ups) if (w === i && !ok) red = Math.max(red, pulse(lt, t, t + 1.2, 0.2));
        b.at(x, Y + hop(P(lt, 0.4 + i * 0.1, 0.9 + i * 0.1)) * 0.5, z(x)).look(0, -1).tint(red > 0.3 ? C.bad : C.req, 0.4).show(eBack(P(lt, 0.4 + i * 0.1, 0.8 + i * 0.1)));
        s.pk[i].show(0);
      });
      s.forgot.g.position.set(0, Y + 2.2, 4.4); s.forgot.show(pulse(lt, T.forgot, T.n, 0.3));
      for (const [w, t, ok] of s.ups) {
        const k = P(lt, t - 0.6, t), b2 = P(lt, t, t + 0.6), x = s.xs[w], q = s.pk[w]; if (k <= 0 || b2 >= 1) continue;
        if (k < 1) q.show(1).tint(PAL.cyan).at(arc([x, Y + 1.6, z(x)], [0, top, -1], eIO(k), 2.4));
        else if (ok) q.show(1 - b2).tint(PAL.lime).at([0, lerp(top, Y + s.gg.yOf(n), eIn(b2)), -1]);
        else q.show(1 - b2 * 0.6).tint(PAL.red).at(arc([0, top, -1], [x * 1.3, Y + 0.6, z(x) + 2], eIO(b2), 2.0));
      }
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 400, 530, { tag: 'OVERBOOKING 10%', title: 'It guards the sales limit', lines: [['Limit = 100 × 110% = 110', H.COL.ink], ['At 100, no overbooking at all', H.COL.mute]], color: H.COL.lime, a: pulse(lt, T.t110 - 0.3, T.hi + 0.4, 0.3), size: 24 });
      H.card(1330, 400, 530, { tag: 'LAST LINE OF DEFENSE', title: 'It blocks. No queue.', lines: [['Simple, good for few conflicts', H.COL.ink], ['In a rush, many still fail', H.COL.red]], color: H.COL.amber, a: Math.min(inn(lt, T.hi + 0.5), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 合成一步：条件更新 + Lua（左半新做；右半 ch04 race） ─────────
  atomic: {
    mood: 'action', stage: 'Solution 3 · Merge into one step',
    build(K) {
      const R = K.root, LX = -15, RX = 15;
      place(R, island({ r: 11, seed: 63, tiles: true }), LX, 0, 0); place(R, island({ r: 12.5, seed: 71, tiles: true }), RX, 0, 1);
      const gg = place(R, gauge({ h: 3.4, r: 0.9, color: PAL.cyan }), LX, Y, -3), cnt = tag(R, '', 'warn', 0.75, LX, Y + 5.6, -3, MONO);
      const st = ['Read', 'Check', 'Write'].map((t) => place(R, chip(t, PAL.cyan, 2.2, 1.2), 0, Y, 0)), one = tag(R, 'One step', 'warn', 0.66, LX, Y + 0.1, 4.2);
      const dm = place(R, dome(2.5), LX, Y + 0.1, -3);
      const g2 = [0, 1].map(() => place(R, bit({ color: C.req, scale: 1.2 }))), gl = [0, 1].map(() => tag(R, '', 'name', 0.58)), up = [0, 1].map(() => place(R, packet(PAL.cyan, 0.5)));
      // 右岛：两台网关 + Redis
      const gx = [RX - 5.5, RX + 5.5];
      const gs = gx.map((x) => place(R, gate({ w: 4.2, h: 3.8, color: PAL.indigo }), x, Y, 4.5)), gn = ['Gateway A', 'Gateway B'].map((t, i) => tag(R, t, 'name', 0.6, gx[i], Y - 0.1, 7.2));
      const rd = place(R, silo({ r: 1.5, h: 3.2, color: PAL.pink }), RX, Y, -1.5), rl = tag(R, '', 'ext', 0.7, RX, Y + 5.6, -1.5);
      const dm2 = place(R, dome(2.7), RX, Y + 0.1, -1.5), ll = tag(R, 'Lua script: read · check · take', 'warn', 0.6, RX, Y + 0.3, 1.8);
      const bs = [0, 1].map(() => place(R, bit({ color: C.req, scale: 1.2 }))), pk = [0, 1].map(() => place(R, packet(PAL.cyan, 0.5))), rp = [0, 1].map(() => place(R, packet(PAL.pink, 0.5)));
      const ans = [0, 1].map((i) => tag(R, '', 'ok', 0.6, gx[i], Y + 6.4, 4.5));
      place(R, island({ r: 3.4, seed: 35, deco: false }), RX + 10, 1, -13); const rd2 = place(R, silo({ r: 1.2, h: 2.6, color: PAL.indigo }), RX + 10, Y + 1, -13), r2l = tag(R, 'Another Redis: not covered', 'bad', 0.6, RX + 10, Y + 5.2, -13);
      const T = { one: K.say('into one step', -0.5), upd: K.say('one conditional update', -0.1), add: K.say('add one to booked', 0.2), lim: K.say('only if the limit', 0.5), mv: K.say('New scene', -0.1), two: K.say('Two gateways', -0.2), lua: K.say('Put the three steps', -0.1), at: K.say('runs them atomically', -0.2), no: K.say('nobody can slip in', 0), only: K.say('it only covers', -0.2) };
      return { LX, RX, gg, cnt, st, one, dm, g2, gl, up, gx, gs, gn, rd, rl, dm2, ll, bs, pk, rp, ans, rd2, r2l, T };
    },
    update(s, lt, d, K) {
      const { T, LX, RX, gx } = s;
      const c = camK(lt, [[0, [LX - 1, 11, 20], [LX + 1.5, 2, 0]], [T.mv - 0.1, [LX + 2, 11, 20], [LX + 2, 2, 0]], [T.two + 0.3, [RX - 3, 14, 25], [RX + 0.4, 2.4, 1]], [T.only, [RX - 1, 13, 24], [RX + 0.8, 2.4, 1]], [T.only + 1.4, [RX - 4, 13, 26], [RX + 3.5, 2.6, -3]], [d, [RX - 4.5, 13, 26.5], [RX + 3.5, 2.6, -3]]]);
      K.cam.set(c[0], c[1], 40); K.fx.dof(0.5, 0.3, 2.0);
      // 三步并成一步
      const m = eIO(P(lt, T.one, T.one + 0.8));
      s.st.forEach((q, i) => { q.g.position.set(LX + (i - 1) * lerp(3.4, 2.2, m), Y + 0.02, 1.8); q.show(eBack(P(lt, 0.6 + i * 0.2, 1.0 + i * 0.2))).color(m > 0.8 ? PAL.amber : PAL.cyan, 1.4 + pulse(lt, T.one + 0.7, T.one + 1.5, 0.2)); });
      s.one.show(inn(lt, T.one + 0.7));
      s.dm.show(eBack(P(lt, T.one + 0.8, T.one + 1.3))); s.dm.glow(2.0 + 2 * (pulse(lt, T.add, T.add + 0.5, 0.1) + pulse(lt, T.lim, T.lim + 0.5, 0.1)));
      const n = lt > T.add ? 110 : 109; s.gg.set(n, n > 109 ? PAL.lime : PAL.cyan).limit(PAL.amber, 2); s.cnt.set(`Booked ${n} / 110`).show(1); restyle(s.cnt, n > 109 ? 'ok' : 'warn');
      s.g2.forEach((b, i) => {
        const x = LX + (i ? 5.2 : -5.2), t = [T.add, T.lim][i], rej = i === 1 && lt > t;
        b.at(x, Y + hop(P(lt, t, t + 0.5)) * 0.6, 4.4).look(LX, -3).tint(lt > t ? (rej ? C.bad : C.ok) : C.req, 0.4).show(inn(lt, T.one));
        follow(s.gl[i], b, lt > t + 0.05 ? (rej ? '0 rows: missed it' : '✓ Got it') : 'AB'[i], lt > t + 0.05 ? (rej ? 'bad' : 'ok') : 'name', inn(lt, T.one + 0.2));
        const k = P(lt, t - 0.7, t), q = P(lt, t, t + 0.6), a = [x, Y + 1.6, 4.4], e = [LX, Y + 2.6, -1.4];
        s.up[i].tint(rej ? PAL.red : PAL.cyan).at(k < 1 ? arc(a, e, eIO(k), 2) : arc(e, [x + 1.5, Y + 0.6, 6], eIO(q), 2)).show(k > 0 && (k < 1 || (i === 1 && q < 1)) ? 1 : 0);
      });
      // 右：同一个名额，一个裁判判一次
      const tp = [T.at + 0.3, T.at + 1.3];
      s.bs.forEach((b, i) => {
        const k = P(lt, T.two - 0.6, T.two + 0.8), ps = lt > tp[i], q = lt - tp[i];
        if (!ps) b.at(gx[i], Y + (k > 0 && k < 1 ? hop((lt * 2.6) % 1) * 0.3 : 0), lerp(12.5, 6.8, eOut(k))).face(Math.PI).tint(C.req).squash(1);
        else if (i === 0) b.at(gx[0], Y + hop((q * 2.6) % 1) * 0.3 * (q < 1.2 ? 1 : 0), lerp(6.8, 1.4, eIO(P(q, 0, 1.2)))).face(q < 1.2 ? Math.PI : 0.6).tint(C.ok, 0.4).squash(1);
        else b.at(gx[1], Y + hop(P(q, 0, 0.6)), 6.8 + eOut(P(q, 0, 1)) * 2.4).face(Math.PI).tint(C.bad, 0.45).squash(q < 0.1 ? 0.7 : 1);
        b.show(inn(lt, T.two - 0.7));
        s.gs[i].open(i === 0 && ps ? eOut(P(q, 0, 0.3)) : 0).lamp(ps ? (i ? PAL.red : PAL.lime) : PAL.indigo).color(i && ps ? PAL.red : PAL.indigo);
        const t0 = T.at - 0.5 + i * 0.2, k1 = P(lt, t0, t0 + 0.6), hold = [RX + 3.4, Y + 1.8, 0.6], end = i ? hold : [RX, Y + 2, 0];
        const k2 = i ? P(lt, tp[1] - 0.6, tp[1] - 0.35) : 0;
        s.pk[i].tint(PAL.cyan).at(k2 > 0 ? mix(hold, [RX, Y + 2, 0], k2) : arc([gx[i], Y + 1.6, 4.5], end, eIO(k1), 2)).show(k1 > 0 && lt < (i ? tp[1] - 0.35 : tp[0] - 0.2) ? 1 : 0);
        const k3 = P(lt, tp[i] - 0.4, tp[i]); s.rp[i].tint(i ? PAL.red : PAL.lime).at(arc([RX, Y + 2, 0], [gx[i], Y + 1.6, 4.5], eIO(k3), 2)).show(k3 > 0 && k3 < 1 ? 1 : 0);
        s.ans[i].set(i ? '✕ 0 left, rejected' : '✓ Allowed').show(pulse(lt, tp[i] + 0.1, T.only + 0.7, 0.3)); restyle(s.ans[i], i ? 'bad' : 'ok'); s.gn[i].show(1);
      });
      const left = lt > tp[0] - 0.4 ? 0 : 1; s.rl.set(`Redis · ${left} left`).show(inn(lt, T.mv)); s.rd.color(PAL.pink); s.rd.fill(left ? 0.35 : 0.02);
      s.dm2.show(eBack(P(lt, T.lua, T.lua + 0.8))); s.dm2.glow(2.0 + 2 * (pulse(lt, tp[0] - 0.5, tp[0], 0.1) + pulse(lt, tp[1] - 0.4, tp[1] + 0.1, 0.1))); s.ll.show(inn(lt, T.lua + 0.4));
      s.rd2.color(PAL.indigo, 1.2); s.rd2.fill(0.35); s.r2l.show(inn(lt, T.only + 0.5));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 330, 530, { tag: 'CONDITIONAL UPDATE', title: 'One conditional update', lines: [['UPDATE … booked = booked + 1', H.COL.ink], ['WHERE booked + 1 <= 110', H.COL.amber], ['0 rows changed = missed it', H.COL.mute]], color: H.COL.amber, a: pulse(lt, T.upd, T.mv, 0.3), size: 24 });
      H.card(1330, 330, 530, { tag: 'ATOMIC, BUT LOCAL', title: 'One slot, one judge', lines: [['Atomic in one Redis instance', H.COL.ink], ['Not across regions or instances', H.COL.red]], color: H.COL.pink, a: Math.min(inn(lt, T.only), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 连住三晚：同成同败（ch22 multi） ─────────
  multi: {
    mood: 'action', stage: 'New scene · A three-night stay', portrait: { view: { w: 1120, cx: 580 } },
    build(K) {
      const R = K.root, xs = [-6, 0, 6];
      place(R, island({ r: 15, seed: 63, tiles: true }), 0, 0, 0);
      const road = mesh(new RoundedBoxGeometry(24, 0.12, 2.6, 2, 0.05), mat(0x2a2850, { rough: 0.6, clearcoat: 0.4 })); road.position.set(0, Y + 0.06, 2.6); R.add(road);
      for (let k = 0; k < 11; k++) { const q = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 0.12), glowMat(PAL.cyan, 1.2)); q.position.set(-11 + k * 2.2, Y + 0.14, 2.6); R.add(q); }
      const gs = xs.map((x) => place(R, gauge({ h: 5.2, r: 0.95, scale: 115, color: PAL.cyan }), x, Y, -1.2));
      const cnt = xs.map((x) => tag(R, '', 'warn', 0.7, x, Y + 7.2, -1.2, MONO)), dates = ['Night 1', 'Night 2', 'Night 3'].map((t, i) => tag(R, t, 'info', 0.58, xs[i], Y + 0.2, 0.6));
      const tx = place(R, txBox(16.5, 6.9, 5.0, PAL.cyan), 0, Y, -0.8), txL = tag(R, '', 'ok', 0.75, 0, Y + 9.2, -0.8);
      const g = place(R, bit({ color: C.req, scale: 1.2 })), fx = place(R, burst({ color: PAL.lime, n: 14, size: 0.12, spread: 1.4, up: 1.6 }), xs[0], Y + 5.8, -1.2);
      const bad = place(R, burst({ color: PAL.red, n: 24, size: 0.14, spread: 2, up: 2.2 }), 0, Y + 5.6, -1.2), boom = place(R, burst({ color: PAL.red, n: 24, size: 0.14, spread: 2, up: 2.2, seed: 9 }), 6, Y + 5.6, -1.2);
      const two = [0, 1].map(() => place(R, bit({ color: C.req, scale: 1.1 }))), tl = [0, 1].map(() => tag(R, '', 'name', 0.56)), tb = [0, 1].map((i) => place(R, txBox(2.6, 2.4, 2.4, PAL.cyan), 3.6 + i * 4.6, Y, 5.0)), rp = [0, 1].map(() => place(R, packet(PAL.cyan, 0.45)));
      const T = { one: K.say('The first night is added', 0.2), full: K.say('the middle night is full', 0.1), tx: K.say('Put them in one transaction', -0.2), win: K.say('all three succeed together', -0.1), rb: K.say('all roll back', -0.2), but: K.say('But a transaction alone', -0.2), chk: K.say('If it still reads', -0.1), over: K.say('it can oversell', 0), sum: K.say('Transactions leave', -0.2) };
      return { xs, gs, cnt, dates, tx, txL, g, fx, bad, boom, two, tl, tb, rp, T };
    },
    update(s, lt, d, K) {
      const T = s.T, c = camK(lt, [[0, [-6, 11, 27], [1.5, 3.8, 0]], [T.but - 0.2, [1, 11, 27], [2.4, 3.8, 0]], [T.chk + 0.4, [5, 10, 21], [6.4, 3.6, 0.5]], [d, [6, 10, 22], [6.6, 3.6, 0.5]]]);
      K.cam.set(c[0], c[1], 40); K.fx.dof(0.5, 0.26, 2.2);
      const tBack = T.rb + 0.4, over = lt > T.over, dirty = lt > T.one && lt < tBack;
      const v = [80 + (dirty ? 1 : 0), 110, over ? 111 : 109];
      s.gs.forEach((gg, i) => {
        const red = (i === 1 && lt > T.full && lt < T.but) || (i === 2 && over);
        gg.set(v[i], red ? PAL.red : i === 0 && dirty ? PAL.amber : PAL.cyan).limit(red ? PAL.red : PAL.amber, red ? 2.4 + Math.sin(lt * 8) * 0.6 : 2);
        s.cnt[i].set(`${v[i]} / 110`).show(inn(lt, 0.6 + i * 0.2) * (i === 0 ? 1 - P(lt, T.but, T.but + 0.4) : 1)); restyle(s.cnt[i], red ? 'bad' : i === 0 && dirty ? 'ok' : 'warn'); s.dates[i].show(inn(lt, 0.5));
      });
      s.fx.play(P(lt, T.one, T.one + 0.8)); s.bad.play(P(lt, T.full, T.full + 0.9)); s.boom.play(P(lt, T.over, T.over + 0.9));
      // 事务框：出现 → 成功（绿）或回滚（红）
      const tc = lt > T.rb - 0.1 && lt < T.but ? PAL.red : lt > T.win ? PAL.lime : PAL.cyan;
      s.tx.show(eOut(P(lt, T.tx, T.tx + 0.6)) * (1 - P(lt, T.but, T.but + 0.5))); s.tx.color(tc, 1.6 + pulse(lt, tBack - 0.2, tBack + 0.6, 0.15), tc === PAL.red ? 0.1 : 0.05);
      s.txL.set(lt < T.win ? 'One transaction' : lt < T.rb - 0.1 ? 'All three OK → commit' : '↺ One fails → roll back all').show(pulse(lt, T.tx, T.but + 0.2, 0.3)); restyle(s.txL, lt < T.win ? 'name' : lt < T.rb - 0.1 ? 'ok' : 'bad');
      K.fx.flash(0.6, 0.8, 1, 0.25 * pulse(lt, tBack - 0.1, tBack + 0.5, 0.15)); K.fx.mood(0xff2244, 0.3 * inn(lt, T.over) * (1 - P(lt, T.sum, T.sum + 1)));
      // 客人沿日历路走到第二晚，被挡住；回滚后退回
      const x = lt < tBack ? (lt < T.one + 0.2 ? lerp(-11, -6, eIO(P(lt, 0.8, T.one))) : lerp(-6, -0.6, eIO(P(lt, T.one + 0.3, T.full)))) : lerp(-0.6, -8, eIO(P(lt, tBack, tBack + 1)));
      const mv = (lt > 0.8 && lt < T.one) || (lt > T.one + 0.3 && lt < T.full) || (lt > tBack && lt < tBack + 1);
      s.g.at(x, Y + (mv ? hop((lt * 2.6) % 1) * 0.3 : 0) + hop(P(lt, T.full, T.full + 0.5)) * 0.7, 2.6).face(lt > tBack ? -1.4 : 1.4).tint(lt > T.full && lt < tBack ? C.bad : C.req, 0.4).squash(lt > T.full && lt < T.full + 0.12 ? 0.7 : 1).show(1 - P(lt, T.but, T.but + 0.4));
      // 两个事务各自先查后改：照样超卖
      s.two.forEach((b, i) => {
        const bx = 3.6 + i * 4.6, a = inn(lt, T.but + 0.3);
        b.at(bx, Y, 5.0).look(6, -1).tint(over ? C.bad : C.req, 0.4).show(a); s.tb[i].show(a); s.tb[i].color(over ? PAL.red : PAL.cyan, 1.4, 0.04);
        follow(s.tl[i], b, lt < T.chk + 0.4 ? `Txn ${'AB'[i]}` : `Txn ${'AB'[i]}: read 109`, over ? 'bad' : 'name', a, 3.0);
        const k = P(lt, T.over - 0.8, T.over), r = P(lt, T.chk - 0.2, T.chk + 0.4), hi = [6, Y + 5, -1.2], lo = [bx, Y + 1.4, 5];
        if (r > 0 && r < 1) s.rp[i].tint(PAL.indigo).at(arc(hi, lo, eIO(r), 1.5)).show(1); else s.rp[i].tint(PAL.cyan).at(arc(lo, hi, eIO(k), 1.5)).show(k > 0 && k < 1 ? 1 : 0);
      });
    },
    hud(s, lt, d, H) {
      H.txt('Booked counts are illustrative', 1856, 880, { size: 22, weight: 600, align: 'right', color: H.COL.mute, a: Math.min(inn(lt, 1.2), 1 - P(lt, s.T.but, s.T.but + 0.4)) });
      H.card(1330, 330, 530, { tag: 'TWO JOBS', title: 'Two different jobs', lines: [['Transaction: nothing half done', H.COL.cyan], ['Concurrency control: no oversell', H.COL.amber], ['You need both', H.COL.ink]], color: H.COL.lime, a: Math.min(inn(lt, s.T.sum), fadeOut(lt, d)), size: 25 });
    },
  },

  // ───────── 取舍：按争用程度选（新做） ─────────
  choose: {
    mood: 'calm', stage: 'Trade-off · How much contention?',
    build(K) {
      const R = K.root, LX = -12.5, RX = 12.5;
      place(R, island({ r: 10, seed: 63, tiles: true }), LX, 0, 0); place(R, island({ r: 10, seed: 71, tiles: true }), RX, 0, 0);
      const ls = [[-4, -4], [2.6, -4.4], [-3.6, 1.8], [3.4, 1.4]].map(([x, z]) => { const r = place(R, rowSlab(4.0, 2.0, PAL.indigo), LX + x, Y, z), b = place(R, bit({ color: C.req })), g = tag(R, '✓', 'ok', 0.62, LX + x - 1, Y + 1.7, z); return { x: LX + x, z, r, b, g }; });
      const lt1 = tag(R, 'Few conflicts: separate rows', 'ok', 0.72, LX, Y + 5.6, -5), rt1 = tag(R, '', 'bad', 0.72, RX, Y + 5.6, -4);
      const row = place(R, rowSlab(4.6, 2.6, PAL.indigo), RX, Y, -3.6), lk = place(R, padlock(PAL.amber), RX, Y + 0.6, -3.8), bs = Array.from({ length: 7 }, () => place(R, bit({ color: C.req }))), pk = bs.map(() => place(R, packet(PAL.cyan, 0.36)));
      const T = { how: K.say('depends on contention', -0.2), low: K.say('When conflicts are rare', -0.3), tps: K.say('This booking system', -0.2), hot: K.say('If everyone fights', -0.3), round: K.say('round after round', -0.6), pess: K.say('Better a pessimistic lock', -0.2), q: K.say('an orderly line', -0.1), same: K.say('One person tapping twice', -0.2) };
      return { LX, RX, ls, lt1, rt1, row, lk, bs, pk, T };
    },
    update(s, lt, d, K) {
      const { T, LX, RX } = s;
      const c = camK(lt, [[0, [0, 24, 38], [2, 0.5, -1]], [T.low - 0.2, [0, 23, 37], [2, 0.5, -1]], [T.low + 1.2, [LX + 2, 13, 20], [LX + 2, 1.4, -1]], [T.hot - 0.3, [LX + 3, 13, 20], [LX + 2, 1.4, -1]], [T.hot + 1.0, [RX + 1, 13, 20], [RX + 2, 1.4, -0.6]], [T.same - 0.2, [RX + 2, 13, 20], [RX + 2, 1.4, -0.6]], [T.same + 1.2, [3, 27, 43], [4.5, -2.6, 0]], [d, [4, 27, 43], [4.5, -2.6, 0]]]);
      K.cam.set(c[0], c[1], 40); K.fx.dof(0.5, 0.34, 1.8);
      // 左：各改各的，一次就过
      s.ls.forEach((q, i) => { const u = ((lt * 0.45 + i * 0.27) % 1 + 1) % 1, ok = u > 0.45 && u < 0.9; q.b.at(q.x + 1.0, Y + 0.16 + hop(P(u, 0.35, 0.5)) * 0.5, q.z).face(-0.6).tint(ok ? C.ok : C.req).show(Math.min(1, P(u, 0, 0.12), 1 - P(u, 0.92, 1))); q.r.glow(ok ? PAL.lime : PAL.indigo, 1.5); q.g.show(ok ? 1 : 0); });
      s.lt1.show(1 - P(lt, T.hot, T.hot + 0.4) + inn(lt, T.same + 0.8));
      // 右：乐观锁一轮轮作废；换成悲观锁后排队逐个通过
      const queue = lt > T.pess, kq = eIO(P(lt, T.pess, T.pess + 0.9)), R0 = 1.5, u = ((lt / R0) % 1 + 1) % 1, win = Math.floor(lt / R0) % 7;
      const adv = Math.max(0, lt - T.pess - 1.0) / 0.9, stp = Math.floor(adv), fr = eIO(P(adv - stp, 0.6, 1));
      s.bs.forEach((b, i) => {
        const a = -0.35 + (i / 6) * (Math.PI + 0.7), cr = [RX + Math.cos(a) * 5.2, -2.6 + Math.sin(a) * 4.6];
        const slot = (((i - stp) % 7) + 7) % 7, qp = (k) => [RX - 0.2 + k * 0.95, -1.2 + k * 1.05], cur = qp(slot), nx = slot === 0 ? [RX - 5.5, -2.4] : qp(slot - 1), qq = mix(cur, nx, adv > 0 ? fr : 0), pos = mix(cr, qq, kq);
        const landed = u > 0.45, ok = !queue && landed && i === win, rej = !queue && landed && i !== win;
        b.at(pos[0], Y + (rej ? hop(P(u, 0.45, 0.8)) * 0.5 : 0) + (queue && fr > 0 && fr < 1 ? hop(fr) * 0.3 : 0), pos[1]).look(RX, -3.6).tint(queue ? (slot === 0 && adv > 0 ? C.ok : C.req) : ok ? C.ok : rej ? C.bad : C.req, 0.4).show(queue && slot === 0 && adv > 0 ? 1 - P(fr, 0.7, 1) : 1);
        const k = P(u, 0.05, 0.45), bk = P(u, 0.45, 0.75), from = [cr[0], Y + 1.2, cr[1]], to = [RX, Y + 1.0, -3.4];
        s.pk[i].tint(rej ? PAL.red : PAL.cyan).at(k < 1 ? arc(from, to, eIO(k), 1.2) : arc(to, from, eIO(bk), 1.0)).show(!queue && k > 0 && (k < 1 || (rej && bk < 1)) ? 1 : 0);
      });
      s.lk.show(1.2 * kq).close(adv > 0 ? 1 - pulse(adv - stp, 0.6, 1, 0.1) : 1); s.row.glow(queue ? PAL.amber : u > 0.45 ? PAL.red : PAL.indigo, 1.6);
      s.rt1.set(queue ? 'Many: queue, one by one' : 'Many: one wins, the rest retry').show(Math.min(1, (lt < T.low ? 1 : 1 - P(lt, T.low, T.low + 0.4)) + inn(lt, T.hot))); restyle(s.rt1, queue ? 'warn' : 'bad');
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 400, 530, { tag: 'LOW CONTENTION', title: 'Optimistic: no waiting', lines: [['About 3 bookings / second', H.COL.ink], ['A rare clash: just retry', H.COL.mute]], color: H.COL.lime, a: pulse(lt, T.tps, T.hot - 0.1, 0.3), size: 24 });
      H.card(1330, 640, 530, { tag: 'HOW TO CHOOSE', title: 'Choose by contention', lines: [['Few → optimistic, check on write', H.COL.lime], ['Many → pessimistic, wait in line', H.COL.amber], ['Constraint: always the safety net', H.COL.ink], ['Same person twice → idempotency', H.COL.pink]], color: H.COL.cyan, a: Math.min(inn(lt, T.same + 0.9), fadeOut(lt, d)), size: 24 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const h = hotelIsland(K.root);
      const bits = Array.from({ length: 14 }, () => place(K.root, bit({ color: C.ok })));
      K.meta.stars[0].at = K.say('make check and write one step', -0.3); K.meta.stars[1].at = K.say('choose locks by contention', -0.3); K.meta.stars[2].at = K.say('constraints hold the line', -0.3);
      return { h, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(28, 38, p), lerp(16, 24, p), lerp(34, 44, p)], [0, lerp(5, 7, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      setGlow(s.h.main.win, PAL.lime, 1.8); s.h.blink(lt);
      // 不再乱挤：沿步道排成一队
      s.bits.forEach((b, i) => { const u = (lt * 0.05 + i / 14) % 1; b.at(0, Y + 0.12 + hop((lt * 1.8 + i * 0.13) % 1) * 0.4, lerp(13, 2.6, u)).face(Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(Math.min(P(u, 0, 0.06), 1 - P(u, 0.94, 1))); });
    },
  },
};
/** 踩在步骤石上时抬高一点 */
function k33(lt, te, p) { return lt > te[0] - 0.3 && lt < te[3] - 0.5 && p[0] > -9 ? 0.33 : 0; }

// ───────── 音效节拍 ─────────
scenes.naive.cues = (K, s) => s.runs.flatMap((r) => [[r[0] - 0.3, 'packet', 0.4], [r[1], 'tick', 0.5], [r[3], 'pass', 0.5]]);
scenes.race.cues = (K, s) => [[s.T.read - 0.4, 'packet', 0.5], [s.T.res - 0.6, 'pop', 0.5], [s.T.res - 0.1, 'pop', 0.5], [s.T.res, 'impact', 0.8]];
scenes.gap.cues = (K, s) => [[s.T.ra, 'tick', 0.6], [s.T.rb, 'tick', 0.6], [s.T.wa, 'pop', 0.6], [s.T.wb, 'deny', 0.6], [s.T.in + 0.5, 'impact', 0.6], [s.T.p1 + 0.4, 'lock', 0.7], [s.T.p2 + 0.1, 'chime', 0.6]];
scenes.pess.cues = (K, s) => [[s.T.l + 0.2, 'lock', 0.7], [s.T.in + 0.4, 'pass', 0.5], [s.T.g - 0.2, 'clink', 0.5], [s.T.g + 0.4, 'lock', 0.5], [s.T.x - 0.1, 'deny', 0.7]];
scenes.cost.cues = (K, s) => [...[0, 1, 2, 3, 4, 5].map((i) => [s.T.q - 1.0 + i * 0.55, 'pop', 0.3]), [s.T.pay + 0.4, 'deny', 0.5], [s.T.a + 0.3, 'lock', 0.6], [s.T.b + 0.3, 'lock', 0.6], [s.T.dead, 'impact', 0.6], [s.T.ord + 1.0, 'pass', 0.6], [s.T.roll, 'rewind', 0.4]];
scenes.opt.cues = (K, s) => [[s.T.r - 0.2, 'packet', 0.5], [s.T.c - 0.6, 'packet', 0.4], [s.T.c, 'pass', 0.6], [s.T.f - 0.6, 'packet', 0.4], [s.T.f, 'deny', 0.7], [s.T.rr, 'rewind', 0.4]];
scenes.constr.cues = (K, s) => [[s.T.rule, 'shield', 0.6], ...s.ups.map(([, t, ok], i) => [t, ok ? 'pass' : 'deny', i > 2 ? 0.3 : 0.5])];
scenes.atomic.cues = (K, s) => [[s.T.one + 0.8, 'lock', 0.6], [s.T.add, 'pass', 0.6], [s.T.lim, 'deny', 0.6], [s.T.lua + 0.4, 'shield', 0.6], [s.T.at + 0.3, 'pass', 0.6], [s.T.at + 1.3, 'deny', 0.6]];
scenes.multi.cues = (K, s) => [[s.T.one, 'pass', 0.5], [s.T.full, 'deny', 0.7], [s.T.tx + 0.3, 'lock', 0.5], [s.T.rb + 0.3, 'rewind', 0.6], [s.T.over, 'impact', 0.7]];
scenes.choose.cues = (K, s) => [[s.T.low + 0.6, 'whoosh', 0.3], [s.T.hot + 0.4, 'whoosh', 0.3], [s.T.round + 0.6, 'deny', 0.4], [s.T.round + 2.1, 'deny', 0.4], [s.T.pess + 0.5, 'lock', 0.6]];
