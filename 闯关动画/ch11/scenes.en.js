// Level 11 · News Feed System "A Post for Every Door" (English)
// 世界：信箱群岛。每个读者住在一座小岛上，门口的信箱 = 他的新闻流缓存（只装帖子 ID 小票）；帖子正文只存一份。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 11, title: 'News Feed System', en: 'News Feed System', quest: 'A Post for Every Door',
  objectives: ['Build the publishing road', 'Survive a million followers', 'Read a clean feed'],
  stars: [{ word: 'Push', sub: 'Fanout on write' }, { word: 'Pull', sub: 'Fanout on read' }, { word: 'Hybrid', sub: 'Regular push, celebs pull' }],
  events: [
    { type: 'achieve', text: 'Gear: Fanout on Write', at: ['fanout', 'This is fanout on write', 0] },
    { type: 'objective', idx: 0, at: ['fanout', 'vEnd', 0.3] },
    { type: 'boss', text: 'Boss: Million Followers', at: ['amp', 'But watch out', 0] },
    { type: 'warn', text: 'Write Amplification', at: ['amp', "That's write amplification", -0.2] },
    { type: 'achieve', text: 'Gear: Fanout on Read', at: ['pull', 'Inactive users', 0] },
    { type: 'achieve', text: 'Gear: Hybrid', at: ['hybrid', 'When you open your feed', 0] },
    { type: 'defeat', text: 'Million Followers', at: ['hybrid', 'both under control', -0.4] },
    { type: 'objective', idx: 1, at: ['hybrid', 'vEnd', 0.4] },
    { type: 'boss', text: 'Boss: Ghost Posts', at: ['ghost', 'the final boss', -0.2] },
    { type: 'defeat', text: 'Ghost Posts', at: ['ghost', 'then clean up the old IDs', -0.3] },
    { type: 'objective', idx: 2, at: ['ghost', 'vEnd', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, id: PAL.amber, star: PAL.pink };
const RED_TXT = '#ffd1d6', RED_BG = 'rgba(80,10,24,0.88)', OK_TXT = '#e6ffd6', OK_BG = 'rgba(20,60,20,0.88)', AMB_TXT = '#ffe7b0', AMB_BG = 'rgba(40,30,8,0.88)';
const arcP = (a, b, u, h = 3) => V(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + hop(u) * h, lerp(a.z, b.z, u));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 本章道具 ─────────
/** 小屋：读者的家（窗灯 light(k)） */
function cottage({ color = 0x55488a, roof = 0xc4546e, s = 1 } = {}) {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(1.8 * s, 1.4 * s, 1.6 * s, 3, 0.12 * s), mat(color, { rough: 0.6 })); body.position.y = 0.7 * s; g.add(body);
  const rf = mesh(new THREE.ConeGeometry(1.5 * s, 1.0 * s, 4), mat(roof, { rough: 0.5, flat: true })); rf.rotation.y = Math.PI / 4; rf.position.y = 1.9 * s; g.add(rf);
  const winM = glowMat(PAL.amber, 1.8); const w = new THREE.Mesh(new THREE.PlaneGeometry(0.46 * s, 0.46 * s), winM); w.position.set(0.42 * s, 0.82 * s, 0.81 * s); g.add(w);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * s, 0.72 * s), mat(0x2a2040)); door.position.set(-0.36 * s, 0.36 * s, 0.81 * s); g.add(door);
  const o = { g, light(k) { setGlow(winM, PAL.amber, 0.35 + 2.0 * k); return o; } };
  return o;
}
/** 信箱 = 这位读者的新闻流缓存。set(旗子抬起, 投递口闪光) */
function mailbox(color = PAL.amber) {
  const g = new THREE.Group();
  const post = mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 8), mat(0x2b2846)); post.position.y = 0.55; g.add(post);
  const box = mesh(new RoundedBoxGeometry(0.8, 0.6, 1.0, 3, 0.2), mat(0x3a5fb0, { clearcoat: 0.8 })); box.position.y = 1.38; g.add(box);
  const slotM = glowMat(color, 1.4); const sl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.02), slotM); sl.position.set(0, 1.5, 0.51); g.add(sl);
  const flag = new THREE.Group(); flag.position.set(0.43, 1.2, -0.15); g.add(flag);
  const fp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), mat(0xdddddd)); fp.position.y = 0.3; flag.add(fp);
  const ff = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.3), glowMat(PAL.red, 2.2)); ff.position.set(0, 0.5, 0.15); flag.add(ff);
  const o = { g, top: 1.7, set(up = 0, glow = 0) { flag.rotation.x = lerp(Math.PI / 2, 0, clamp(up)); setGlow(slotM, color, 1.2 + glow * 2.6); return o; } };
  return o.set(0, 0);
}
/** 帖子 ID 小票（琥珀色） */
function idTag(color = C.id, s = 1) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1 });
  g.add(mesh(new RoundedBoxGeometry(0.9, 0.42, 0.1, 2, 0.05), m));
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), new THREE.MeshBasicMaterial({ color: 0x1a1030 })); hole.position.set(-0.3, 0, 0.051); g.add(hole);
  const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.08), new THREE.MeshBasicMaterial({ color: 0x5a3a10 })); ln.position.set(0.1, 0, 0.051); g.add(ln);
  const o = { g, m, show(k) { g.visible = k > 0.01; g.scale.setScalar(s * Math.max(0.001, k)); return o; }, tint(c, ei = 0.6) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; } };
  return o;
}
/** 帖子正文卡片（图 + 文字行）。ghost(k)：变成半透明的红色幽灵 */
function postCard({ img = PAL.cyan, s = 1 } = {}) {
  const g = new THREE.Group(), w = 1.5, h = 1.9;
  const pm = new THREE.MeshPhysicalMaterial({ color: 0xeeeaff, roughness: 0.35, clearcoat: 1, emissive: 0x8a88c8, emissiveIntensity: 0.3, transparent: true });
  g.add(mesh(new RoundedBoxGeometry(w, h, 0.12, 3, 0.1), pm));
  const imM = glowMat(img, 1.25, { opacity: 0.999 }); const im = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.4), imM); im.position.set(0, h * 0.12, 0.065); g.add(im);
  const avM = glowMat(img, 1.8, { opacity: 0.999 }); const av = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), avM); av.position.set(-w * 0.3, h * 0.39, 0.066); g.add(av);
  const lnM = new THREE.MeshBasicMaterial({ color: 0x6a6a9e, transparent: true });
  const hd = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.4, 0.1), lnM); hd.position.set(w * 0.05, h * 0.39, 0.066); g.add(hd);
  for (let k = 0; k < 2; k++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(w * (0.78 - k * 0.25), 0.09), lnM); l.position.set(-(k * 0.25 * w) / 2, -h * 0.2 - k * 0.22, 0.066); g.add(l); }
  g.scale.setScalar(s);
  const o = {
    g, s, at(x, y, z) { g.position.set(x, y, z); return o; },
    show(k) { g.visible = k > 0.01; g.scale.setScalar(s * Math.max(0.001, k)); return o; },
    ghost(k = 0) { pm.opacity = 1 - 0.6 * k; pm.color.set(0xeeeaff).lerp(new THREE.Color(0xff6a7a), k); pm.emissive.set(0x8a88c8).lerp(new THREE.Color(PAL.red), k); imM.opacity = 1 - 0.7 * k; avM.opacity = 1 - 0.5 * k; lnM.opacity = 1 - 0.6 * k; return o; },
    avatar(c) { setGlow(avM, c, 1.8); return o; },
  };
  return o.ghost(0);
}
/** 皇冠（大 V 的标志），挂在 bit.g 上 */
function crown(color = PAL.amber) {
  const g = new THREE.Group(), m = glowMat(color, 2.2);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.28, 0.16, 20, 1, true), m));
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 6), m); c.position.set(Math.cos(a) * 0.28, 0.2, Math.sin(a) * 0.28); g.add(c); }
  g.position.y = 1.02; return g;
}
/** 提醒铃铛 */
function bellProp() {
  const g = new THREE.Group(), m = glowMat(PAL.amber, 2.0);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), m); b.position.y = 0.3; g.add(b);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 24), m); lip.rotation.x = Math.PI / 2; lip.position.y = 0.06; g.add(lip);
  const cl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), m); cl.position.y = -0.06; g.add(cl);
  g.add(halo(PAL.amber, 2.4, 0.7));
  return { g, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); } };
}
/** 带入口坡道的小平台（站点底座） */
function pad(w, d, color = PAL.cyan) {
  const g = new THREE.Group();
  { const _m = mesh(new RoundedBoxGeometry(w, 0.3, d, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); _m.position.y = 0.15; g.add(_m); }
  const r = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, d + 0.04), glowMat(color, 0.9, { opacity: 0.05, additive: true })); r.position.y = 0.3; g.add(r);
  return g;
}
/** 读者小岛：岛 + 小屋 + 信箱 + 居民。face = 小屋朝向（弧度） */
function islet(root, x, y, z, { seed = 1, face = 0, r = 3.4, who = C.req, house = 0x55488a, roof = 0xc4546e, top = 0x2c5e58, scale = 0.85 } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); root.add(g);
  g.add(island({ r, seed, deco: false, top }).g);
  const inner = new THREE.Group(); inner.rotation.y = face; g.add(inner);
  const hs = cottage({ color: house, roof }); hs.g.position.set(-0.7, Y, -0.9); inner.add(hs.g);
  const mb = mailbox(); mb.g.position.set(1.5, Y, 0.5); inner.add(mb.g);
  const b = bit({ color: who, scale }); inner.add(b.g); b.at(0.1, Y, 1.3);
  const cf = Math.cos(face), sf = Math.sin(face);
  const W = (lx, ly, lz) => V(x + lx * cf + lz * sf, y + ly, z - lx * sf + lz * cf);
  return { g, inner, hs, mb, b, x, y, z, face, W, mbPos: W(1.5, Y + 1.75, 0.5), bitPos: W(0.1, Y, 1.3) };
}
/** 社交节点球 */
function node(color, r = 0.45, hk = 0.3) {
  const m = glowMat(color, 1.2); const s = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); const g = new THREE.Group(); g.add(s);
  const h = halo(color, r * 4, hk); g.add(h);
  return { g, m, h, color(c, k = 1.2) { setGlow(m, c, k); h.material.color.set(c).multiplyScalar(hk); }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); } };
}
/** 计重箱（天平上的砝码） */
function crate(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 1 });
  const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(1.3, 0.62, 1.3, 3, 0.1), m));
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 天平：tilt(角度)；左右托盘的世界坐标由 pan(i) 给出（托盘面中心） */
function balance(root, x, z, { color = PAL.amber, arm = 3.8 } = {}) {
  const g = new THREE.Group(); g.position.set(x, Y, z); root.add(g);
  { const _m = mesh(new THREE.CylinderGeometry(1.3, 1.6, 0.6, 8), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8, flat: true })); _m.position.y = 0.3; g.add(_m); }
  { const _m = mesh(new THREE.CylinderGeometry(0.22, 0.3, 5.4, 10), mat(0x3a3d78, { metal: 0.4, rough: 0.35 })); _m.position.y = 3.0; g.add(_m); }
  const H = 5.8;
  const piv = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), glowMat(color, 2.2)); piv.position.y = H; g.add(piv);
  const bar = new THREE.Group(); bar.position.y = H; g.add(bar);
  bar.add(mesh(new RoundedBoxGeometry(arm * 2 + 0.6, 0.28, 0.4, 2, 0.1), mat(0x4a4690, { metal: 0.3, rough: 0.35 })));
  const strip = new THREE.Mesh(new THREE.BoxGeometry(arm * 2, 0.06, 0.42), glowMat(color, 1.6)); bar.add(strip);
  const pans = [-1, 1].map((sx) => {
    const p = new THREE.Group(); g.add(p);
    p.add(mesh(new THREE.CylinderGeometry(1.7, 1.4, 0.24, 32), mat(0x2d2f63, { rough: 0.3, clearcoat: 1 })));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.05, 8, 48), glowMat(color, 1.8)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.12; p.add(rim);
    const lines = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 4), mat(0x9aa3c7)); lines.position.y = 1.3; p.add(lines);
    return { p, sx };
  });
  const o = {
    g, H, arm,
    tilt(a) { bar.rotation.z = a; for (const { p, sx } of pans) p.position.set(sx * arm * Math.cos(a), H + sx * arm * Math.sin(a) - 2.5, 0); return o; },
    pan(i) { const { sx } = pans[i]; return V(x + sx * arm * Math.cos(bar.rotation.z), Y + H + sx * arm * Math.sin(bar.rotation.z) - 2.5 + 0.12, z); },
  };
  return o.tilt(0);
}
/** 中心枢纽 + 一圈读者小岛（标题、通关用） */
function archi(root, { n = 7, R = 19, seed = 3 } = {}) {
  place(root, island({ r: 8.5, seed, tiles: true }), 0, 0, 0);
  const office = place(root, tower({ w: 3.4, d: 3.4, h: 7.5, color: 0x3b3f82, seed: seed * 7 }), -1.6, Y, -2.2);
  const db = place(root, silo({ r: 1.3, h: 3.4, color: PAL.indigo }), 3.4, Y, -1.4);
  const cache = place(root, silo({ r: 1.0, h: 2.4, color: PAL.amber }), 2.2, Y, 3.0);
  const isles = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.25, x = Math.sin(a) * R, z = Math.cos(a) * R;
    isles.push(islet(root, x, -0.6 + rnd(i + seed) * 1.6, z, { seed: seed * 10 + i, face: Math.atan2(-x, -z) + 0.5, who: C.req, house: [0x55488a, 0x3f5a8a, 0x6a4a7a][i % 3] }));
  }
  const lines = isles.map((is) => { const p0 = V(0, Y + 3, 0), p1 = is.mbPos.clone(); const mid = p0.clone().lerp(p1, 0.5); mid.y += 4.5; const b = beam([p0, mid, p1], { color: PAL.amber, r: 0.06, k: 1.3 }); root.add(b.g); return b; });
  return { office, db, cache, isles, lines };
}
function animIsles(isles, lt) {
  isles.forEach((is, i) => { is.b.at(0.1, Y + hop((lt * 1.4 + rnd(i)) % 1) * 0.25, 1.3).face(Math.sin(lt * 0.7 + i) * 0.6).show(1); is.hs.light(0.7 + 0.3 * Math.sin(lt * 2 + i) ** 2); });
}
/** 传送带（消息队列）：沿 x 方向，返回条纹组 */
function conveyor(root, x0, x1, z, color = PAL.cyan) {
  const len = x1 - x0, cx = (x0 + x1) / 2;
  const belt = mesh(new RoundedBoxGeometry(len, 0.5, 2.2, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(cx, Y + 0.25, z); root.add(belt);
  for (const sz of [-1.15, 1.15]) { const e = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), glowMat(color, 1.6)); e.position.set(cx, Y + 0.52, z + sz); root.add(e); }
  const stripes = new THREE.Group(); root.add(stripes);
  const n = Math.round(len / 0.8);
  for (let k = 0; k < n; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 2.0), glowMat(color, 0.8)); st.position.set(0, Y + 0.52, z); stripes.add(st); }
  return { stripes, run(lt, sp = 1) { stripes.children.forEach((st, k) => { st.position.x = x0 + ((k * 0.8 + lt * sp) % len + len) % len; }); } };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const A = archi(K.root, { seed: 3 });
      const tags = A.lines.map(() => place(K.root, idTag()));
      return { A, tags };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([-19 + p * 3, 0, 4], lerp(28, 44, p), lerp(30, 25, p), lerp(84, 72, p), 30);
      K.fx.dof(0.5, 0.26, 2.0);
      animIsles(s.A.isles, lt); s.A.office.blink(lt);
      s.A.lines.forEach((b, i) => {
        b.flow(lt * 0.8).draw(1).alpha(0.7);
        const u = (lt * 0.3 + i * 0.37) % 1, q = b.at(u);
        s.tags[i].g.position.copy(q); s.tags[i].g.rotation.set(0, lt * 2 + i, 0); s.tags[i].show(pulse(u, 0, 1, 0.12));
        const hit = pulse(u, 0.9, 1, 0.04); s.A.isles[i].mb.set(hit > 0 || u < 0.3 ? 1 : 0, hit);
      });
    },
  },

  // ───────── 两条路：发布与构建 ─────────
  overview: {
    mood: 'calm', stage: 'Two Roads',
    build(K) {
      place(K.root, island({ r: 7.5, seed: 21, tiles: true }), 0, 0, -4);
      const office = place(K.root, tower({ w: 3.2, d: 3.2, h: 6.5, color: 0x3b3f82, seed: 211 }), -2.4, Y, -6);
      const db = place(K.root, silo({ r: 1.4, h: 3.4, color: PAL.indigo }), 2.4, Y, -3.4);
      const dbl = place(K.root, label('Database', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 2.4, Y + 4.5, -3.4);
      const au = islet(K.root, -18, -0.4, 5, { seed: 22, face: 0.7, r: 4.2, top: 0x2f5e70 });
      const f0 = islet(K.root, 18, -0.4, 4, { seed: 23, face: -0.7, house: 0x3f5a8a });
      const f1 = islet(K.root, 13, -1.4, -19, { seed: 24, face: -0.4, house: 0x6a4a7a }), f2 = islet(K.root, -4, -1.8, -22, { seed: 25, face: 0.1 });
      const lab = [place(K.root, label('You', { size: 0.75, color: '#ffffff', border: PAL.cyan }), -18, Y + 3.6, 7.5), place(K.root, label('Friend', { size: 0.65, color: '#ffffff', border: PAL.indigo }), 18, Y + 3.4, 6.2)];
      const hubP = V(2.4, Y + 4, -3.4), me0 = au.bitPos.clone().setY(Y + 2.4);
      const pubB = beam([me0, V(-9, Y + 8, -1), hubP], { color: PAL.amber, r: 0.09, k: 1.8 }); K.root.add(pubB.g);
      const spread = [f0, f1, f2].map((is) => { const m = hubP.clone().lerp(is.mbPos, 0.5); m.y += 4; const b = beam([hubP, m, is.mbPos], { color: PAL.amber, r: 0.06, k: 1.4 }); K.root.add(b.g); return b; });
      const bldB = beam([hubP, V(-7, Y + 3.5, 6), me0], { color: PAL.cyan, r: 0.09, k: 1.8 }); K.root.add(bldB.g);
      const lPub = place(K.root, label('① Publish', { size: 0.9, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), -9, Y + 9.6, -1);
      const lBld = place(K.root, label('② Build', { size: 0.9, color: '#cff6ff', border: PAL.cyan }), -7, Y + 5.2, 6);
      const card = place(K.root, postCard({ img: PAL.amber, s: 0.8 }));
      const tags = spread.map(() => place(K.root, idTag()));
      const feed = [PAL.lime, PAL.pink, PAL.indigo].map((c) => place(K.root, postCard({ img: c, s: 0.85 })));
      const times = ['just now', '5 min ago', '1 hr ago'].map((t) => place(K.root, label(t, { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', font: MONO })));
      const order = place(K.root, label('Newest first', { size: 0.6, color: '#cff6ff', border: PAL.cyan }));
      return { office, db, dbl, au, f0, f1, f2, lab, hubP, me0, pubB, spread, bldB, lPub, lBld, card, tags, feed, times, order,
        tPub: K.say('First, publishing'), tDB: K.say('saved to the database'), tSp: K.say('then spread to your friends'), tBld: K.say('Second, building'), tAgg: K.say("we gather your friends' posts"), tSort: K.say('sort them newest first'), tScale: K.say('The scale') };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, -3], [s.tBld - 0.6, -2], [s.tBld + 1.2, -9], [s.tScale - 0.3, -8], [s.tScale + 1.2, 7]]);
      const tz = keys(lt, [[0, -2], [s.tBld - 0.6, -2], [s.tBld + 1.2, 3], [s.tScale - 0.3, 3], [s.tScale + 1.2, -2]]);
      const dist = keys(lt, [[0, 56], [s.tBld - 0.6, 52], [s.tBld + 1.2, 36], [s.tScale - 0.3, 36], [s.tScale + 1.2, 66]]);
      K.cam.orbit([tx, 2.5, tz], keys(lt, [[0, -6], [s.tBld + 1.2, -10], [d, 2]]), keys(lt, [[0, 32], [s.tBld + 1.2, 28], [d, 32]]), dist, 34);
      K.fx.dof(0.5, 0.28, 1.9);
      animIsles([s.au, s.f0, s.f1, s.f2], lt); s.office.blink(lt);
      s.au.b.at(0.1, Y + hop(P(lt, s.tPub - 0.4, s.tPub + 0.1)) * 0.8 + hop(P(lt, s.tBld - 0.2, s.tBld + 0.3)) * 0.8, 1.3);
      // ① 发布：帖子飞到数据库，再把 ID 小票传给好友
      s.pubB.flow(lt).draw(eOut(P(lt, s.tPub, s.tPub + 0.8))).alpha(1 - 0.65 * P(lt, s.tBld, s.tBld + 1));
      s.lPub.show(eOut(P(lt, s.tPub, s.tPub + 0.5)) * (1 - 0.5 * P(lt, s.tBld, s.tBld + 1)));
      const ck = P(lt, s.tDB - 0.3, s.tDB + 0.9), up = eBack(P(lt, s.tPub - 0.3, s.tPub + 0.2));
      const cp = ck <= 0 ? s.me0.clone().add(V(0, 1.0, 0)) : s.pubB.at(eIO(ck));
      s.card.g.position.copy(cp); s.card.g.rotation.set(0, lt * 0.8, 0); s.card.show(up * (1 - P(ck, 0.85, 1)));
      s.db.fill(0.35 + 0.25 * P(lt, s.tDB + 0.7, s.tDB + 1.1)); s.dbl.show(eOut(P(lt, s.tDB - 0.2, s.tDB + 0.3)));
      s.spread.forEach((b, i) => {
        const t0 = s.tSp + 0.2 + i * 0.25; b.flow(lt).draw(eOut(P(lt, t0 - 0.4, t0 + 0.3))).alpha(1 - 0.65 * P(lt, s.tBld, s.tBld + 1));
        const k = P(lt, t0, t0 + 1.0); s.tags[i].g.position.copy(b.at(eIO(k))); s.tags[i].g.rotation.set(0, lt * 3, 0); s.tags[i].show(k > 0 && k < 1 ? 1 : 0);
        [s.f0, s.f1, s.f2][i].mb.set(P(lt, t0 + 0.9, t0 + 1.2), pulse(lt, t0 + 0.9, t0 + 1.5, 0.1));
      });
      // ② 构建：你打开应用，好友们的帖子按时间倒序排进你的新闻流
      s.bldB.flow(lt).draw(eOut(P(lt, s.tBld, s.tBld + 0.8)));
      s.lBld.show(eOut(P(lt, s.tBld, s.tBld + 0.5)));
      const base = V(-12.5, 0, 9.5);
      const slots = [0, 1, 2].map((r) => V(base.x, Y + 7.0 - r * 1.9, base.z));
      const arrive = [1, 2, 0]; // 到达顺序打乱，排序后归位
      s.feed.forEach((c, i) => {
        const t0 = s.tAgg + i * 0.35, k = P(lt, t0, t0 + 0.9), srt = eIO(P(lt, s.tSort, s.tSort + 1.0));
        const pre = V(base.x - 1.8 + arrive[i] * 1.8, Y + 4.8 + (arrive[i] % 2) * 0.7, base.z);
        const tgt = pre.clone().lerp(slots[i], srt);
        c.g.position.copy(k < 1 ? s.bldB.at(eIO(k)).lerp(tgt, eIO(k)) : tgt); c.g.rotation.set(0, 0.25, 0); c.show(k > 0 ? 1 : 0);
        s.times[i].g.position.copy(slots[i]).add(V(2.0, 0.3, 0)); s.times[i].show(eOut(P(lt, s.tSort + 0.8 + i * 0.15, s.tSort + 1.2 + i * 0.15)));
      });
      s.order.g.position.copy(slots[0]).add(V(0, 1.9, 0)); s.order.show(eOut(P(lt, s.tSort + 0.3, s.tSort + 0.8)));
      s.lab.forEach((l) => l.show(eOut(P(lt, 0.6, 1.2)) * (1 - P(lt, s.tScale, s.tScale + 0.5))));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tScale - 0.2, s.tScale + 0.4)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'SCALE', title: 'Ask before you build', lines: [['Up to 5,000 friends per user', H.COL.ink], ['10 million DAU', H.COL.ink], ['Newest first · web and mobile', H.COL.mute]], color: H.COL.cyan, a, size: 25 });
      const b = eOut(P(lt, s.tScale + 1.0, s.tScale + 1.6)) * fadeOut(lt, d);
      H.card(1330, 590, 530, { tag: 'FEED API', title: 'Two endpoints', lines: [['POST /v1/me/feed  publish', H.COL.amber], ['GET  /v1/me/feed  fetch', H.COL.cyan]], color: H.COL.indigo, a: b, size: 24 });
    },
  },

  // ───────── 任务一：发布之路 ─────────
  publish: {
    mood: 'action', stage: 'Mission 1 · Publishing Road',
    build(K) {
      place(K.root, island({ r: 12, seed: 31, tiles: true }), -9, 0, 1);
      place(K.root, island({ r: 9, seed: 32, tiles: true }), 14, 0, 1);
      const road = mesh(new RoundedBoxGeometry(20, 0.12, 2.4, 2, 0.05), mat(0x3a3768, { rough: 0.7 })); road.position.set(-10, Y + 0.06, 3); K.root.add(road);
      const lb = place(K.root, gate({ w: 3.2, h: 3.4, color: PAL.indigo }), -15, Y, 3); lb.g.rotation.y = Math.PI / 2;
      const web = place(K.root, tower({ w: 3, d: 3, h: 5, color: 0x3a3f7a, seed: 311 }), -9, Y, -1);
      const ps = place(K.root, tower({ w: 3.2, d: 3.2, h: 6, color: 0x463a7e, seed: 312 }), -2.5, Y, -1);
      const db = place(K.root, silo({ r: 1.2, h: 2.8, color: PAL.indigo }), -5.2, Y, 7.2), ca = place(K.root, silo({ r: 1.0, h: 2.2, color: PAL.amber }), -1.6, Y, 7.4);
      const fo = place(K.root, tower({ w: 2.8, d: 2.8, h: 5, color: 0x33437e, seed: 313 }), 9.5, Y, -3.5);
      const nt = place(K.root, tower({ w: 2.6, d: 2.6, h: 4, color: 0x4a3a6e, seed: 314 }), 9.5, Y, 6);
      const homes = [[17.5, -4.5], [19, 1], [17.5, 6.5]].map(([x, z], i) => {
        const h = cottage({ s: 0.75, color: [0x55488a, 0x3f5a8a, 0x6a4a7a][i] }); place(K.root, h, x + 1.2, Y, z - 0.6); h.g.rotation.y = -Math.PI / 2;
        const m = mailbox(); place(K.root, m, x - 0.8, Y, z + 0.6); m.g.rotation.y = -Math.PI / 2;
        return { h, m, mb: V(x - 0.8, Y + 1.7, z + 0.6), top: V(x + 1.2, Y + 3.6, z - 0.6) };
      });
      const L = (t, x, y, z, c = '#e0e1ff', b = PAL.indigo) => place(K.root, label(t, { size: 0.62, color: c, border: b }), x, y, z);
      const labels = { lb: L('Load balancer', -15, Y + 5.6, 3), web: L('Web server', -9, Y + 7.0, -1), ps: L('Post service', -2.5, Y + 8.0, -1), db: L('Database', -5.2, Y - 0.3, 9.4), ca: L('Cache', -1.6, Y - 0.3, 9.4, AMB_TXT, PAL.amber), fo: L('Fanout service', 9.5, Y + 7.0, -3.5), nt: L('Notification service', 9.5, Y + 6.0, 6), home: L("Friends' feed caches", 18, Y + 5.6, 1, AMB_TXT, PAL.amber) };
      const auth = place(K.root, label('✓ Authenticated', { size: 0.6, color: OK_TXT, bg: OK_BG, border: PAL.lime }), -9, Y + 3.2, 3.6);
      const rl = place(K.root, label('Rate limit · spam blocked', { size: 0.6, color: RED_TXT, bg: RED_BG, border: PAL.red }), -12.5, Y + 3.3, 6.2);
      const au = place(K.root, bit({ color: C.req, scale: 1.35 })), card = place(K.root, postCard({ img: PAL.amber, s: 0.6 }));
      const spam = [0, 1, 2].map(() => place(K.root, bit({ color: PAL.pink, scale: 1.1 })));
      const c2 = [0, 1].map(() => place(K.root, postCard({ img: PAL.amber, s: 0.45 })));
      const bF = beam([[-1, Y + 3, 1.5], [4, Y + 4.5, -2], [9.5, Y + 4.2, -3.5]], { color: PAL.amber, r: 0.07, k: 1.6 }); K.root.add(bF.g);
      const bN = beam([[-1, Y + 3, 2.5], [4, Y + 4.0, 5], [9.5, Y + 3.4, 6]], { color: PAL.pink, r: 0.07, k: 1.6 }); K.root.add(bN.g);
      const tags = homes.map(() => place(K.root, idTag())), bells = homes.map(() => place(K.root, bellProp()));
      const fx = spam.map(() => place(K.root, burst({ color: PAL.red, n: 10, size: 0.1, spread: 1.2, up: 1.2 })));
      const S = { tLB: K.say('The request passes the load balancer'), tWeb: K.say('reaches a web server'), tAuth: K.say('It checks who you are'), tRL: K.say('then rate-limits'), tPS: K.say('The post service saves'), tSave: K.say('to the database and the cache'), tFork: K.say('Then the road splits'), tFO: K.say('The fanout service delivers'), tNT: K.say('the notification service alerts') };
      return { lb, web, ps, db, ca, fo, nt, homes, labels, auth, rl, au, card, spam, c2, bF, bN, tags, bells, fx, ...S };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, -14], [s.tWeb, -11], [s.tPS - 0.4, -6], [s.tFork - 0.5, -4], [s.tFork + 1.6, 12.5]]);
      const dist = keys(lt, [[0, 27], [s.tFork - 0.5, 30], [s.tFork + 1.6, 33], [d, 31]]);
      K.cam.orbit([tx, 2.5, keys(lt, [[0, 2.5], [s.tFork + 1.6, 1.5]])], keys(lt, [[0, -8], [s.tFork - 0.5, 4], [s.tFork + 1.6, -4], [d, 2]]), keys(lt, [[0, 24], [s.tFork - 0.5, 26], [s.tFork + 1.6, 42]]), dist, 36);
      K.fx.dof(0.5, 0.26, 2.0);
      for (const t of [s.web, s.ps, s.fo, s.nt]) t.blink(lt);
      // 作者的请求：沿路走 → 闸门 → Web 服务器（停）→ 帖子服务（停）
      const xs = keys(lt, [[s.tLB - 1.6, -21], [s.tLB + 0.2, -15], [s.tWeb + 0.2, -9], [s.tRL + 1.6, -9], [s.tPS + 0.4, -2.5], [99, -2.5]], (u) => u);
      const walking = [[s.tLB - 1.6, s.tWeb + 0.2], [s.tRL + 1.6, s.tPS + 0.4]].some(([a, b]) => lt > a && lt < b);
      s.au.at(xs, Y + (walking ? hop((lt * 2.6) % 1) * 0.3 : 0), 3).face(Math.PI / 2).tint(lt > s.tAuth + 0.3 ? C.ok : C.req, 0.4).show(eBack(P(lt, s.tLB - 1.8, s.tLB - 1.3)) * (1 - P(lt, s.tFork + 0.6, s.tFork + 1.0)));
      s.lb.open(pulse(lt, s.tLB - 0.3, s.tLB + 0.8, 0.2) * 0.9).lamp(PAL.lime);
      s.auth.show(pulse(lt, s.tAuth, s.tPS, 0.25));
      // 帖子卡片在头顶；到帖子服务后一分为二：数据库和缓存
      const onHead = lt < s.tSave;
      s.card.g.position.set(xs, Y + 2.3 + Math.sin(lt * 3) * 0.08, 3); s.card.g.rotation.set(0, 0.3, 0); s.card.show(onHead ? eBack(P(lt, s.tLB - 1.4, s.tLB - 0.9)) : 0);
      const dst = [V(-5.2, Y + 3.2, 7.2), V(-1.6, Y + 2.6, 7.4)];
      s.c2.forEach((c, i) => { const k = P(lt, s.tSave - 0.1 + i * 0.2, s.tSave + 0.7 + i * 0.2); c.g.position.copy(arcP(V(-2.5, Y + 2.0, 3), dst[i], eIO(k), 2)); c.g.rotation.set(0, k * 6, 0); c.show(k > 0 && k < 1 ? 1 : 0); });
      s.db.fill(0.3 + 0.3 * P(lt, s.tSave + 0.6, s.tSave + 0.9)); s.ca.fill(0.3 + 0.3 * P(lt, s.tSave + 0.8, s.tSave + 1.1));
      // 限流：刷屏的三个请求撞墙
      s.rl.show(pulse(lt, s.tRL - 0.2, s.tRL + 2.6, 0.25));
      s.spam.forEach((b, i) => {
        const t0 = s.tRL - 1.2 + i * 0.35, k = lt - t0, hit = 0.9; s.fx[i].play(0);
        if (k < 0) { b.show(0); return; }
        if (k < hit) { b.at(lerp(-20, -11.2, k / hit), Y + hop((k * 3) % 1) * 0.3, 4.6 + i * 0.5).face(Math.PI / 2).tint(PAL.pink).squash(1).show(1); return; }
        const k2 = k - hit; b.at(-11.2 - eOut(P(k2, 0, 0.6)) * 2.5, Y + hop(P(k2, 0, 0.5)) * 0.9, 4.6 + i * 0.5).face(-Math.PI / 2).tint(C.bad, 0.5).squash(k2 < 0.1 ? 0.7 : 1).show(1 - P(k2, 0.9, 1.3));
        s.fx[i].at(-11, Y + 0.6, 4.6 + i * 0.5).play(P(k2, 0, 0.7));
      });
      // 兵分两路
      s.bF.flow(lt).draw(eOut(P(lt, s.tFork, s.tFork + 0.8))); s.bN.flow(lt).draw(eOut(P(lt, s.tFork + 0.3, s.tFork + 1.1)));
      s.fo.load(0.5 + 0.5 * pulse(lt, s.tFO - 0.2, s.tFO + 2.5, 0.3)); s.nt.load(0.5 + 0.5 * pulse(lt, s.tNT - 0.2, s.tNT + 2.5, 0.3));
      s.homes.forEach((h, i) => {
        const t0 = s.tFO + 0.2 + i * 0.35, k = P(lt, t0, t0 + 0.9);
        s.tags[i].g.position.copy(arcP(V(9.5, Y + 5.2, -3.5), h.mb, eIO(k), 3)); s.tags[i].g.rotation.set(0, lt * 3, 0); s.tags[i].show(k > 0 && k < 1 ? 1 : 0);
        h.m.set(P(lt, t0 + 0.85, t0 + 1.1), pulse(lt, t0 + 0.85, t0 + 1.4, 0.1));
        const t1 = s.tNT + 0.2 + i * 0.35, kb = P(lt, t1, t1 + 0.8);
        const bp = arcP(V(9.5, Y + 4.4, 6), h.top, eIO(kb), 2.5); s.bells[i].g.position.copy(bp).add(V(0, kb >= 1 ? Math.sin(lt * 4 + i) * 0.1 : 0, 0));
        s.bells[i].g.rotation.z = kb >= 1 ? Math.sin((lt - t1) * 14) * 0.35 * Math.exp(-(lt - t1 - 0.8) * 1.5) : 0; s.bells[i].show(kb > 0 ? 1 : 0);
        h.h.light(0.5 + 0.5 * P(lt, t1 + 0.7, t1 + 1));
      });
      const lb = s.labels; lb.lb.show(eOut(P(lt, s.tLB - 0.4, s.tLB))); lb.web.show(eOut(P(lt, s.tWeb - 0.4, s.tWeb))); lb.ps.show(eOut(P(lt, s.tPS - 0.4, s.tPS)));
      lb.db.show(eOut(P(lt, s.tSave, s.tSave + 0.4))); lb.ca.show(eOut(P(lt, s.tSave + 0.2, s.tSave + 0.6)));
      lb.fo.show(eOut(P(lt, s.tFO - 0.4, s.tFO))); lb.nt.show(eOut(P(lt, s.tNT - 0.4, s.tNT))); lb.home.show(eOut(P(lt, s.tFO + 0.6, s.tFO + 1.0)));
    },
  },

  // ───────── 扩散服务的流水线：写扩散 ─────────
  fanout: {
    mood: 'action', stage: 'Gear 1 · Fanout on Write',
    build(K) {
      place(K.root, island({ r: 18, seed: 41, tiles: true }), 0, 0, 0);
      // 图数据库：作者在中心，8 个好友节点围成一圈
      const G0 = V(-12, Y + 2.9, 0);
      const author = place(K.root, node(PAL.amber, 0.55, 0.25)); author.g.position.copy(G0);
      const fr = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return { home: V(G0.x + Math.cos(a) * 1.0, G0.y + Math.sin(a) * 2.0, G0.z + Math.cos(a) * 2.4), n: place(K.root, node(PAL.cyan, 0.42)) }; });
      const edges = fr.map((f) => { const b = beam([G0, f.home], { color: PAL.indigo, r: 0.035, k: 1.6 }); K.root.add(b.g); return b; });
      const gpad = place(K.root, pad(5, 5, PAL.indigo), G0.x, Y, 0);
      const bad = [2, 5]; // 被静音 / 被屏蔽
      // 用户设置过滤环
      const FX = -5.5, fring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.12, 12, 64), glowMat(PAL.amber, 2.2)); fring.rotation.y = Math.PI / 2; fring.position.set(FX, Y + 3.2, 0); K.root.add(fring);
      const fsheet = new THREE.Mesh(new THREE.CircleGeometry(3.1, 48), glowMat(PAL.amber, 0.4, { opacity: 0.04, additive: true, side: THREE.DoubleSide })); fsheet.rotation.y = Math.PI / 2; fsheet.position.copy(fring.position); K.root.add(fsheet);
      const set = place(K.root, silo({ r: 0.9, h: 2.0, color: PAL.amber }), FX, Y, -5);
      // 消息队列
      const Q = conveyor(K.root, -2.5, 6.5, 0, PAL.cyan);
      // 帖子正文（只存一份）
      const body = place(K.root, postCard({ img: PAL.pink, s: 1.1 })); body.g.position.set(1.5, Y + 3.0, -6.5);
      const bpad = place(K.root, pad(3, 2.4, PAL.pink), 1.5, Y, -6.5);
      const copy = place(K.root, postCard({ img: PAL.pink, s: 0.8 }));
      const xbad = place(K.root, burst({ color: PAL.red, n: 22, spread: 2, up: 2 }));
      // 好友信箱：两排三列
      const MB = [0, 1, 2, 3, 4, 5].map((i) => { const x = 11 + (i % 2) * 3.6, z = -4.5 + Math.floor(i / 2) * 4.5; const m = place(K.root, mailbox(), x, Y, z); m.g.scale.setScalar(1.3); return { m, p: V(x, Y + 2.4, z) }; });
      const jobs = [0, 1, 2, 3, 4, 5].map(() => ({ tag: place(K.root, idTag()), n: place(K.root, node(PAL.cyan, 0.26)) }));
      const workers = [0, 1, 2].map(() => place(K.root, bit({ color: PAL.lime, scale: 0.95 })));
      const drop = MB.map(() => place(K.root, idTag()));
      const L = (t, x, y, z, c = '#e0e1ff', b = PAL.indigo, sz = 0.62) => place(K.root, label(t, { size: sz, color: c, border: b }), x, y, z);
      const lab = { g: L('Graph DB · friend list', G0.x, Y - 0.2, 3.4), set: L('User settings', FX, Y + 3.0, -5, AMB_TXT, PAL.amber), q: L('Message queue', 2, Y - 0.3, 2.4, '#cff6ff', PAL.cyan), w: L('Workers', 8.2, Y + 2.8, 2.4, OK_TXT, PAL.lime), mb: L('Feed caches', 12.8, Y + 4.8, -6.5, AMB_TXT, PAL.amber), body: L('Post body · stored once', 1.5, Y + 5.2, -6.5, '#ffe0f4', PAL.pink) };
      const mute = [place(K.root, label('Muted', { size: 0.58, color: RED_TXT, bg: RED_BG, border: PAL.red })), place(K.root, label('Blocked', { size: 0.58, color: RED_TXT, bg: RED_BG, border: PAL.red }))];
      const only = place(K.root, label('✓ Post ID only', { size: 0.8, color: OK_TXT, bg: OK_BG, border: PAL.lime }), 12.8, Y + 6.6, 0);
      const nocopy = place(K.root, label('✕ No full copy', { size: 0.7, color: RED_TXT, bg: RED_BG, border: PAL.red }));
      const tG = K.say('First, it pulls your friend list'), tF = K.say('Then it checks user settings'), tQ = K.say('go into a message queue'), tW = K.say('Workers take jobs off the queue'), tId = K.say('Only the post ID'), tNo = K.say('never a copy of the post'), tPush = K.say('This is fanout on write');
      const good = [0, 1, 3, 4, 6, 7];
      const J = good.map((fi, i) => { const tIn = tQ - 0.4 + i * 0.5, tOut = tIn + 2.2, w = i % 3; return { fi, tIn, tOut, w, tDrop: tOut + 0.9 }; });
      return { G0, author, fr, edges, gpad, bad, FX, fring, fsheet, set, Q, body, copy, xbad, MB, jobs, workers, drop, lab, mute, only, nocopy, J, tG, tF, tQ, tW, tId, tNo, tPush };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, -10], [s.tF - 0.6, -10], [s.tF + 1.2, -5], [s.tQ + 0.5, 1], [s.tW + 0.6, 8], [s.tNo - 0.6, 7], [s.tPush, 8.5]]);
      const dist = keys(lt, [[0, 19], [s.tF + 1.2, 20], [s.tW + 0.6, 24], [s.tNo - 0.6, 26], [s.tPush, 38]]);
      K.cam.orbit([tx, 2.6, -0.5], keys(lt, [[0, -8], [d, 6]]), keys(lt, [[0, 18], [s.tPush, 28]]), dist, 36);
      K.fx.dof(0.5, 0.26, 2.0);
      // ① 图数据库亮起
      const gl = eOut(P(lt, s.tG, s.tG + 1.0));
      s.author.color(PAL.amber, 1.2 + 0.8 * pulse(lt, s.tG, s.tG + 1.2, 0.2));
      s.edges.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, s.tG + i * 0.08, s.tG + 0.5 + i * 0.08))).alpha(1 - P(lt, s.tF, s.tF + 0.6)));
      // ② 列表穿过“用户设置”过滤环：两个变红掉落
      const mv = eIO(P(lt, s.tF - 0.2, s.tF + 1.6));
      s.fr.forEach((f, i) => {
        const row = V(-8.5, Y + 3.2, -2.8 + i * 0.8), past = V(-2.6, Y + 2.0, -2.8 + i * 0.8);
        const isBad = s.bad.includes(i), toRow = eIO(P(lt, s.tG + 1.0, s.tF - 0.2));
        let p = f.home.clone().lerp(row, toRow);
        if (mv > 0) p = row.clone().lerp(past, mv);
        let a = eBack(P(lt, 0.4 + i * 0.05, 0.9 + i * 0.05));
        const crossed = p.x > s.FX - 0.2;
        if (isBad && crossed) { const k = P(lt, s.tF + 0.5, s.tF + 1.6); p = V(s.FX + 0.3, Y + 3.2 - eIn(k) * 3.4, row.z); f.n.color(PAL.red, 1.5); a *= 1 - P(k, 0.6, 1); }
        else f.n.color(PAL.cyan, 1.2);
        // 进入队列后由小票代替
        const ji = s.J.findIndex((j) => j.fi === i); if (ji >= 0 && lt > s.J[ji].tIn) a = 0;
        f.n.g.position.copy(p); f.n.show(a);
      });
      s.mute.forEach((l, k) => { const f = s.fr[s.bad[k]]; l.g.position.copy(f.n.g.position).add(V(0, 1.0, 0)); l.show(pulse(lt, s.tF + 0.6, s.tF + 2.6, 0.2)); });
      setGlow(s.fring.material, PAL.amber, 2.2 + 2 * pulse(lt, s.tF + 0.4, s.tF + 1.2, 0.2)); s.fsheet.material.opacity = 0.03 + 0.04 * pulse(lt, s.tF + 0.4, s.tF + 1.2, 0.2);
      s.set.color(PAL.amber, 2.4 + 2 * pulse(lt, s.tF - 0.2, s.tF + 1.0, 0.2));
      // ③ 消息队列：每个任务 = 帖子 ID 小票 + 好友
      s.Q.run(lt, 1.6);
      let wBusy = [null, null, null];
      s.J.forEach((j, i) => {
        const jb = s.jobs[i], k = P(lt, j.tIn, j.tOut);
        const qp = V(lerp(-2.2, 6.2, k), Y + 0.9, 0);
        const carry = lt > j.tOut && lt < j.tDrop;
        if (lt < j.tIn || lt > j.tDrop) { jb.tag.show(0); jb.n.show(0); }
        else {
          let p = qp;
          if (carry) { const kk = eIO(P(lt, j.tOut, j.tDrop)); p = arcP(V(6.8, Y + 2.0, 0), s.MB[i].p, kk, 2); wBusy[j.w] = { p, k: kk, i }; }
          jb.tag.g.position.copy(p).add(V(-0.25, carry ? 0.9 : 0.1, 0)); jb.tag.g.rotation.set(0, 0.2, 0); jb.tag.show(eBack(P(lt, j.tIn, j.tIn + 0.3)));
          jb.n.g.position.copy(p).add(V(0.45, carry ? 0.9 : 0.25, 0)); jb.n.show(carry ? 0 : eBack(P(lt, j.tIn, j.tIn + 0.3)));
        }
        // 信箱收下小票：投进去的 ID 浮在上方
        const got = lt > j.tDrop; s.MB[i].m.set(P(lt, j.tDrop, j.tDrop + 0.3), pulse(lt, j.tDrop, j.tDrop + 0.6, 0.1));
        s.drop[i].g.position.copy(s.MB[i].p).add(V(0, 0.9 + Math.sin(lt * 2 + i) * 0.08, 0)); s.drop[i].g.rotation.set(0, Math.sin(lt + i) * 0.3, 0); s.drop[i].show(got ? eBack(P(lt, j.tDrop, j.tDrop + 0.35)) : 0);
      });
      s.workers.forEach((b, w) => {
        const job = wBusy[w];
        const home = V(7.6, Y, -1.8 + w * 1.8);
        if (job) { b.at(job.p.x, Y + hop((lt * 3) % 1) * 0.3, job.p.z).look(s.MB[job.i].p.x, s.MB[job.i].p.z).tint(PAL.lime).show(1); }
        else b.at(home.x, Y + hop((lt * 1.5 + w * 0.3) % 1) * 0.15, home.z).face(-Math.PI / 2).tint(PAL.lime).show(eBack(P(lt, s.tQ - 0.6, s.tQ)));
      });
      // ④ 只写 ID，不复制正文
      s.body.g.rotation.set(0, Math.sin(lt * 0.6) * 0.2, 0); s.body.show(1);
      const kc = P(lt, s.tNo - 0.4, s.tNo + 0.6);
      s.copy.g.position.copy(arcP(V(1.5, Y + 3, -6.5), V(9, Y + 3, -3), eOut(kc), 1.5)); s.copy.g.rotation.set(0, kc * 2, 0); s.copy.ghost(0.6); s.copy.show(kc > 0 && kc < 1 ? 1 - P(kc, 0.8, 1) : 0);
      s.xbad.at(8.4, Y + 3.2, -3.2).play(P(lt, s.tNo + 0.4, s.tNo + 1.3));
      s.nocopy.g.position.set(8.4, Y + 5, -3.2); s.nocopy.show(pulse(lt, s.tNo + 0.3, d - 0.4, 0.25));
      s.only.show(eOut(P(lt, s.tId - 0.2, s.tId + 0.3)) * (1 - P(lt, s.tPush - 0.2, s.tPush + 0.2)));
      const L = s.lab; L.g.show(eOut(P(lt, s.tG - 0.3, s.tG + 0.2))); L.set.show(eOut(P(lt, s.tF - 0.3, s.tF + 0.2))); L.q.show(eOut(P(lt, s.tQ - 0.3, s.tQ + 0.2))); L.w.show(eOut(P(lt, s.tW - 0.3, s.tW + 0.2)) * (1 - P(lt, s.tNo, s.tNo + 0.4))); L.mb.show(eOut(P(lt, s.tW + 0.5, s.tW + 1))); L.body.show(eOut(P(lt, s.tId - 0.5, s.tId)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tPush - 0.4, s.tPush + 0.2)) * fadeOut(lt, d);
      H.card(1330, 340, 530, { tag: 'FEED CACHE', title: '<post_id, user_id>', lines: [['Post body is shared, not copied', H.COL.ink], ['Keeps only recent IDs (configurable)', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 首领：百万粉丝（写放大） ─────────
  amp: {
    mood: 'boss', stage: 'Boss · Million Followers',
    build(K) {
      // 普通用户的小岛：一圈邻居
      const RX = -38, RZ = 40, RYo = 3;
      place(K.root, island({ r: 7, seed: 51, tiles: true }), RX, RYo, RZ);
      const reg = place(K.root, bit({ color: C.req, scale: 1.3 }));
      const nb = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, x = RX + Math.cos(a) * 4.8, z = RZ + Math.sin(a) * 4.8; const h = cottage({ s: 0.6 }); place(K.root, h, x, RYo + Y, z); h.g.rotation.y = Math.atan2(RX - x, RZ - z); return { h, p: V(x, RYo + Y + 1.9, z) }; });
      const nTags = nb.map(() => place(K.root, idTag()));
      const regL = place(K.root, label('Regular user · hundreds of writes (illustrative)', { size: 0.62, color: OK_TXT, bg: OK_BG, border: PAL.lime }), RX, RYo + Y + 4.2, RZ);
      // 大 V 的岛：舞台 + 一望无际的读者小屋
      place(K.root, island({ r: 36, seed: 52, deco: false, top: 0x2a4a58 }), 0, 0, 0);
      const stage = mesh(new THREE.CylinderGeometry(3.6, 4.2, 2.4, 8), mat(0x3a2f6a, { rough: 0.4, clearcoat: 0.8, flat: true })); stage.position.set(0, Y + 1.2, 0); K.root.add(stage);
      const stRim = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.08, 8, 8), glowMat(PAL.amber, 2.2)); stRim.rotation.x = Math.PI / 2; stRim.position.set(0, Y + 2.4, 0); K.root.add(stRim);
      const celeb = place(K.root, bit({ color: C.req, scale: 2.4 })); celeb.g.add(crown());
      const field = houseField(K.root, 7, 34, 1.75);
      const front = place(K.root, ring(8, { color: PAL.amber, w: 0.35, k: 2.6 }), 0, Y + 0.05, 0);
      const fly = Array.from({ length: 36 }, () => place(K.root, idTag(C.id, 1.4)));
      const cnt = place(K.root, label('Written 0 / 1,000,000', { size: 1.0, color: '#ffffff', bg: 'rgba(60,8,20,0.9)', border: PAL.red, font: MONO }), 0, Y + 9.5, 0);
      const post = place(K.root, postCard({ img: PAL.pink, s: 1.0 }));
      return { RX, RZ, RYo, reg, nb, nTags, regL, celeb, stRim, field, front, fly, cnt, post,
        tReg: K.say('A regular user with a few hundred friends'), tDone: K.say('done in a blink'), tBoss: K.say('But watch out'), tOne: K.say('When one author has a million readers'), tPost: K.say('a single post'), tUpd: K.say('updating a million feeds'), tAmp: K.say("That's write amplification") };
    },
    update(s, lt, d, K) {
      const sw = eIO(P(lt, s.tBoss - 0.4, s.tBoss + 2.2));
      const A = { t: [s.RX, s.RYo + 2, s.RZ], az: -20, el: 32, dist: 30 }, B = { t: [0, 2, 0], az: 8, el: keys(lt, [[s.tBoss, 30], [d, 44]]), dist: keys(lt, [[s.tBoss, 60], [s.tUpd, 78], [d, 96]]) };
      K.cam.orbit(A.t.map((v, i) => lerp(v, B.t[i], sw)), lerp(A.az + lt * 2, B.az, sw), lerp(A.el, B.el, sw), lerp(A.dist, B.dist, sw), 34);
      K.fx.dof(0.5, lerp(0.26, 0.4, sw), lerp(2.0, 1.2, sw));
      K.fx.mood(0xff2244, sw * (0.5 + 0.12 * Math.sin(lt * 2)));
      // 普通用户：几下就写完
      s.reg.at(s.RX, s.RYo + Y + hop((lt * 1.6) % 1) * 0.3, s.RZ).face(lt).tint(C.req).show(1);
      s.nb.forEach((n, i) => {
        const t0 = s.tReg + 0.4 + i * 0.14, k = P(lt, t0, t0 + 0.6);
        s.nTags[i].g.position.copy(arcP(V(s.RX, s.RYo + Y + 1.5, s.RZ), n.p, eOut(k), 1.4)); s.nTags[i].g.rotation.set(0, lt * 3, 0); s.nTags[i].show(k > 0 && k < 1 ? 1 : 0);
        n.h.light(P(lt, t0 + 0.55, t0 + 0.7));
      });
      s.regL.show(eOut(P(lt, s.tDone - 0.6, s.tDone - 0.1)) * (1 - P(lt, s.tBoss + 0.6, s.tBoss + 1.2)));
      // 大 V：一条帖 → 波前扩散，一栋一栋点亮
      s.celeb.at(0, Y + 2.4 + hop(P(lt, s.tPost - 0.3, s.tPost + 0.3)) * 0.8, 0).face(0.3 + Math.sin(lt) * 0.2).tint(C.req, 0.4).show(1);
      s.post.g.position.set(0, Y + 7.6 + Math.sin(lt * 2) * 0.1, 0); s.post.g.rotation.set(0, lt * 0.8, 0); s.post.show(eBack(P(lt, s.tPost - 0.2, s.tPost + 0.3)));
      const wv = P(lt, s.tPost + 0.3, s.tAmp + 0.4), R = lerp(7, 35, Math.pow(wv, 0.8));
      s.field.paint(lt > s.tPost + 0.3 ? R : 0, lt);
      s.front.g.visible = wv > 0 && wv < 1; s.front.g.scale.setScalar(R / 8); s.front.color(PAL.amber, 2.6);
      const frac = wv <= 0 ? 0 : (R * R - 49) / (35 * 35 - 49);
      s.cnt.set(`Written ${fmt(1e6 * clamp(frac))} / 1,000,000`, wv >= 1 ? '#ffb3bd' : '#ffffff'); s.cnt.show(eOut(P(lt, s.tOne, s.tOne + 0.5)));
      s.fly.forEach((f, j) => {
        const ph = (lt * 0.9 + rnd(j)) % 1, a = rnd(j * 7) * Math.PI * 2, r = lerp(3, Math.max(4, R), ph);
        const on = lt > s.tPost + 0.3 && lt < s.tAmp + 1.2;
        f.g.position.set(Math.cos(a) * r, Y + 3 + hop(ph) * 4, Math.sin(a) * r); f.g.rotation.set(0, lt * 3 + j, 0); f.show(on ? pulse(ph, 0, 1, 0.1) : 0);
      });
      setGlow(s.stRim.material, PAL.amber, 2.2 + 1.5 * Math.sin(lt * 6) ** 2 * sw);
      K.cam.shake(0.18 * pulse(lt, s.tAmp - 0.2, s.tAmp + 1.6, 0.3));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tUpd + 0.4, s.tUpd + 1.0)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'WRITE AMPLIFICATION', title: '1 post → 1,000,000 writes', lines: [['Many friends, costly writes', H.COL.ink], ['House count is illustrative', H.COL.mute]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 装备二：读扩散 ─────────
  pull: {
    mood: 'calm', stage: 'Gear 2 · Fanout on Read',
    build(K) {
      const me = islet(K.root, 0, 0, 0, { seed: 61, r: 4.6, face: 0, who: C.req, top: 0x2f5e70 });
      const R = 15, ang = [-150, -100, -50, 50, 100, 150].map((a) => a * Math.PI / 180);
      const fr = ang.map((a, i) => { const x = Math.sin(a) * R, z = Math.cos(a) * R * 0.8 - 2; const is = islet(K.root, x, -0.8 + rnd(i + 3) * 1.2, z, { seed: 62 + i, face: Math.atan2(-x, -z), who: C.req, house: [0x55488a, 0x3f5a8a, 0x6a4a7a][i % 3] }); const c = place(K.root, postCard({ img: [PAL.lime, PAL.pink, PAL.amber, PAL.indigo, PAL.lime, PAL.pink][i], s: 0.7 })); return { is, c, home: is.W(-1.6, Y + 1.3, 1.2) }; });
      const sleep = islet(K.root, 23, -2.4, -14, { seed: 70, face: -1.2, who: PAL.indigo, top: 0x2a3a4a });
      const zzz = place(K.root, label('Inactive · nothing precomputed', { size: 0.62, color: '#c9c8ff', border: PAL.indigo }), 23, Y + 1.6, -11);
      const beams = fr.map((f) => { const p0 = V(0, Y + 2.4, 0), p1 = f.home.clone(); const m = p0.clone().lerp(p1, 0.5); m.y += 3.5; const b = beam([p0, m, p1], { color: PAL.cyan, r: 0.07, k: 1.8 }); K.root.add(b.g); return b; });
      const copies = fr.map((f, i) => place(K.root, postCard({ img: [PAL.lime, PAL.pink, PAL.amber, PAL.indigo, PAL.lime, PAL.pink][i], s: 0.8 })));
      const rank = [3, 0, 4, 1, 5, 2]; // 合并后按时间排序的位置（示意）
      const only = place(K.root, label('Stored once · nothing pushed', { size: 0.62, color: '#ffe0f4', border: PAL.pink }));
      const spin = place(K.root, ring(2.6, { color: PAL.cyan, w: 0.18, k: 2.4 }), 0, Y + 0.05, 0);
      const cnt = place(K.root, label('', { size: 0.75, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan, font: MONO }), 0, Y + 11.4, 3.4);
      const srt = place(K.root, label('Merged · newest first', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), 0, Y + 9.9, 3.4);
      return { me, fr, sleep, zzz, beams, copies, rank, only, spin, cnt, srt,
        tStore: K.say('we store the post itself'), tOpen: K.say('Only when you open your feed'), tFetch: K.say('does the system fetch'), tMerge: K.say('then merge and sort'), tIdle: K.say('Inactive users'), tCost: K.say('The price'), tSlow: K.say('reads are slower') };
    },
    update(s, lt, d, K) {
      K.cam.orbit([keys(lt, [[0, -2], [s.tStore + 1.5, -4], [s.tFetch, 0], [s.tIdle - 0.5, 0], [s.tIdle + 0.5, 5], [s.tCost, 5], [s.tCost + 1, 8]]), 2.5, keys(lt, [[0, -4], [s.tStore + 1.5, -6], [s.tFetch, -1], [s.tIdle - 0.5, -1], [s.tIdle + 0.5, -4], [s.tCost + 1, -1]])], keys(lt, [[0, -16], [d, 10]]), keys(lt, [[0, 40], [s.tMerge, 44], [s.tIdle, 38], [s.tCost + 1, 42]]), keys(lt, [[0, 40], [s.tFetch, 42], [s.tMerge + 0.5, 34], [s.tIdle, 46], [s.tCost + 1, 42]]), 34);
      K.fx.dof(0.5, 0.28, 1.8);
      animIsles([s.me, ...s.fr.map((f) => f.is)], lt);
      s.sleep.b.at(0.1, Y, 1.3).blink(true).tint(PAL.indigo, 0.15).show(1); s.sleep.hs.light(0.05); s.sleep.mb.set(0, 0);
      s.zzz.show(eOut(P(lt, s.tIdle - 0.2, s.tIdle + 0.3)) * (1 - P(lt, s.tCost + 0.2, s.tCost + 0.6)));
      // 好友自己的帖子：只放在自家
      s.fr.forEach((f, i) => { const t0 = i === 0 ? s.tStore + 0.1 : 0.4 + i * 0.1; f.c.g.position.copy(f.home); f.c.g.rotation.set(0, f.is.face, 0); f.c.show(eBack(P(lt, t0, t0 + 0.4))); });
      s.only.g.position.copy(s.fr[0].home).add(V(0, 2.0, 0)); s.only.show(pulse(lt, s.tStore + 0.3, s.tOpen + 0.4, 0.3));
      s.me.mb.set(0, 0);
      // 你打开新闻流：逐个去好友家取，再合并排序
      const open = P(lt, s.tOpen, s.tOpen + 0.4);
      s.spin.g.visible = open > 0; s.spin.g.scale.setScalar(1 + 0.1 * Math.sin(lt * 6)); s.spin.color(PAL.cyan, 1.4 + 1.2 * (pulse(lt, s.tFetch, s.tMerge, 0.3) + pulse(lt, s.tCost, s.tSlow + 1, 0.3)));
      let reads = 0;
      const colX = 0, colZ = 3.4;
      s.beams.forEach((b, i) => {
        const t0 = s.tFetch + i * 0.42, back = P(lt, t0 + 0.35, t0 + 1.15);
        const re = pulse(lt, s.tCost + 0.3 + i * 0.18, s.tCost + 0.9 + i * 0.18, 0.15);
        b.flow(lt * 1.5).draw(eOut(P(lt, t0, t0 + 0.35))).alpha(0.3 + 0.7 * Math.max(pulse(lt, t0, t0 + 1.4, 0.2), re));
        if (lt > t0 + 0.35) reads++;
        const c = s.copies[i];
        const pile = V(-4.6 + i * 1.85, Y + 4.2 + (i % 2) * 0.8, 2.6);
        const sorted = V(colX + (s.rank[i] % 3 - 1) * 1.6, Y + 7.6 - Math.floor(s.rank[i] / 3) * 1.9, colZ);
        const m = eIO(P(lt, s.tMerge + s.rank[i] * 0.08, s.tMerge + 1.0 + s.rank[i] * 0.08));
        const tgt = pile.clone().lerp(sorted, m);
        c.g.position.copy(back < 1 ? arcP(s.fr[i].home, tgt, eIO(back), 2.5) : tgt); c.g.rotation.set(0, 0.25, 0); c.show(back > 0 ? 1 : 0);
      });
      s.srt.show(eOut(P(lt, s.tMerge + 0.6, s.tMerge + 1.1)));
      s.cnt.set(`Each open · ${reads} reads (illustrative)`); s.cnt.show(eOut(P(lt, s.tFetch + 0.3, s.tFetch + 0.7)));
      s.me.b.at(0.1, Y + hop(P(lt, s.tOpen, s.tOpen + 0.5)) * 0.6, 1.3).face(0).tint(lt > s.tCost ? PAL.amber : C.req, 0.35);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tCost - 0.2, s.tCost + 0.4)) * fadeOut(lt, d);
      if (a <= 0) return;
      H.card(1330, 330, 530, { tag: 'FANOUT ON READ', title: 'Cheap writes, slow reads', lines: [], color: H.COL.cyan, a, size: 24 });
      H.statBar(1354, 455, 480, 'Write cost', 0.15, { color: H.COL.lime, a });
      H.statBar(1354, 500, 480, 'Read latency', 0.2 + 0.6 * eOut(P(lt, s.tCost, s.tSlow + 0.5)), { color: H.COL.red, a });
    },
  },

  // ───────── 天平：成本放在写还是读 ─────────
  compare: {
    mood: 'calm', stage: 'Gear Check · The Scales',
    build(K) {
      place(K.root, island({ r: 17, seed: 81, tiles: true }), 0, 0, 0);
      const Ls = balance(K.root, -8.5, 0, { color: PAL.amber }), Rs = balance(K.root, 8.5, 0, { color: PAL.cyan });
      const T = [place(K.root, label('Fanout on write', { size: 0.95, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), -8.5, Y + 10.6, 0), place(K.root, label('Fanout on read', { size: 0.95, color: '#cff6ff', border: PAL.cyan }), 8.5, Y + 10.6, 0)];
      const NB = 7;
      const stacks = [Ls, Rs].map(() => [0, 1].map((side) => Array.from({ length: NB }, () => place(K.root, crate(side ? PAL.cyan : PAL.amber)))));
      const panL = [Ls, Rs].map(() => [0, 1].map((side) => place(K.root, label(side ? 'Read' : 'Write', { size: 0.62, color: '#ffffff', bg: null }))));
      const nums = [Ls, Rs].map(() => [0, 1].map(() => place(K.root, label('', { size: 0.7, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo, font: MONO }))));
      const celeb = place(K.root, bit({ color: C.req, scale: 1.4 })); celeb.g.add(crown());
      const you = place(K.root, bit({ color: C.req, scale: 1.4 }));
      const S = { tC: K.say('A celebrity posts once'), tPW: K.say('fanout on write makes a million writes'), tLW: K.say('fanout on read makes just one'), tO: K.say('You open your feed once'), tPR: K.say('fanout on write reads only your own cache'), tLR: K.say('fanout on read must read everyone'), tE: K.say('The cost lands either on writes') };
      return { Ls, Rs, T, NB, stacks, panL, nums, celeb, you, ...S };
    },
    update(s, lt, d, K) {
      K.cam.set([lerp(-2, 2, eIO(P(lt, 0, d))), lerp(11, 9.5, eIO(P(lt, 0, d))), lerp(31, 27, eIO(P(lt, 0, d)))], [0, 6.6, 0], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      // 每个托盘的箱子数随旁白增长：[天平][写/读] = [开始时刻, 目标个数]
      const plan = [[[s.tPW, s.NB], [s.tPR, 1]], [[s.tLW, 1], [s.tLR, s.NB]]];
      const w = plan.map((pl) => pl.map(([t0, n]) => { let c = 0; for (let k = 0; k < n; k++) c += eOut(P(lt, t0 + 0.2 + k * 0.16, t0 + 0.5 + k * 0.16)); return c; }));
      [s.Ls, s.Rs].forEach((bal, bi) => {
        const ang = clamp((w[bi][0] - w[bi][1]) * 0.07, -0.36, 0.36); bal.tilt(ang);
        [0, 1].forEach((side) => {
          const pp = bal.pan(side), [t0, n] = plan[bi][side];
          s.stacks[bi][side].forEach((c, k) => { const a = k < n ? eBack(P(lt, t0 + 0.2 + k * 0.16, t0 + 0.5 + k * 0.16)) : 0; c.g.position.set(pp.x, pp.y + 0.31 + k * 0.66 + (1 - Math.min(1, a)) * 1.5, pp.z); c.show(a); });
          s.panL[bi][side].g.position.set(pp.x, pp.y - 0.8, pp.z + 1.9); s.panL[bi][side].show(1);
          const txt = [['Write ×1,000,000', 'Read ×1'], ['Write ×1', 'Read ×N']][bi][side];
          s.nums[bi][side].g.position.set(pp.x, pp.y + 0.6 + n * 0.66 + 0.9, pp.z); s.nums[bi][side].set(txt, side ? '#cff6ff' : AMB_TXT); s.nums[bi][side].show(eOut(P(lt, t0 + 0.4, t0 + 0.8)));
        });
      });
      s.T.forEach((l, i) => l.show(eOut(P(lt, 2.6 + i * 0.3, 3.1 + i * 0.3))));
      const ce = pulse(lt, s.tC - 0.4, s.tO - 0.2, 0.3), yo = pulse(lt, s.tO - 0.2, d, 0.3);
      s.celeb.at(0, Y + hop((lt * 1.5) % 1) * 0.3, 3).face(0).tint(C.req, 0.4).show(ce);
      s.you.at(0, Y + hop((lt * 1.5) % 1) * 0.3, 3).face(0).tint(C.req).show(yo);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tE - 0.2, s.tE + 0.4)) * fadeOut(lt, d);
      H.panel(640, 780, 640, 92, { accent: H.COL.amber, a });
      H.txt('Cost: on writes, or on reads', 960, 840, { size: 36, weight: 800, align: 'center', a });
    },
  },

  // ───────── 反击：混合方案 ─────────
  hybrid: {
    mood: 'boss', stage: 'Strike Back · Hybrid',
    build(K) {
      const me = islet(K.root, 0, 0, 6, { seed: 91, r: 4.8, face: 0.15, who: C.req, top: 0x2f5e70 });
      const n1 = islet(K.root, -16, -0.6, -2, { seed: 92, face: 1.0, who: C.req }), n2 = islet(K.root, -9, -1.2, -14, { seed: 93, face: 0.6, who: C.req, house: 0x3f5a8a });
      place(K.root, island({ r: 6.5, seed: 94, top: 0x4a2f4e }), 15, -0.4, -10);
      const cst = mesh(new THREE.CylinderGeometry(2.2, 2.6, 1.6, 8), mat(0x3a2f6a, { rough: 0.4, clearcoat: 0.8, flat: true })); cst.position.set(15, Y + 0.4, -10); K.root.add(cst);
      const celeb = place(K.root, bit({ color: C.req, scale: 1.8 })); celeb.g.add(crown());
      const fence = place(K.root, ring(6.0, { color: PAL.amber, w: 0.25, k: 2.4 }), 15, Y - 0.35, -10);
      const fenceL = place(K.root, label('Over the threshold · no fanout', { size: 0.62, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), 15, Y - 0.6, -3.6);
      const cPost = place(K.root, postCard({ img: PAL.pink, s: 0.8 }));
      const P0 = (is) => is.bitPos.clone().setY(is.y + Y + 2.0);
      const push = [n1, n2].map((is) => { const a = P0(is), b = me.mbPos; const m = a.clone().lerp(b, 0.5); m.y += 4; const bb = beam([a, m, b], { color: PAL.amber, r: 0.07, k: 1.6 }); K.root.add(bb.g); return bb; });
      const pullB = (() => { const a = V(0, Y + 2.5, 6), b = V(15, Y + 3.6, -10); const m = a.clone().lerp(b, 0.5); m.y += 4; const bb = beam([a, m, b], { color: PAL.cyan, r: 0.09, k: 1.9 }); K.root.add(bb.g); return bb; })();
      const tags = [0, 1].map(() => place(K.root, idTag()));
      const nCards = [0, 1].map((i) => place(K.root, postCard({ img: [PAL.lime, PAL.amber][i], s: 0.7 })));
      const pCard = place(K.root, postCard({ img: PAL.pink, s: 0.7 }));
      const col = (r) => V(-4.6, Y + 6.9 - r * 1.7, 8.2);
      const lPush = place(K.root, label('Push', { size: 0.8, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), -8, Y + 6.5, 2);
      const lPull = place(K.root, label('Pull', { size: 0.8, color: '#cff6ff', border: PAL.cyan }), 8, Y + 7.2, -1.5);
      const lMerge = place(K.root, label('✓ Merged · newest first', { size: 0.62, color: OK_TXT, bg: OK_BG, border: PAL.lime }));
      const tl = ['2 min ago', '5 min ago · celeb', '9 min ago'].map((t) => place(K.root, label(t, { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', font: MONO })));
      const win = place(K.root, burst({ color: PAL.lime, n: 30, spread: 4, up: 3 }), -4.6, Y + 5.2, 8.2);
      return { me, n1, n2, celeb, fence, fenceL, cPost, push, pullB, tags, nCards, pCard, col, lPush, lPull, lMerge, tl, win,
        tN: K.say('Regular users post'), tC: K.say('Authors with huge followings'), tOnce: K.say('their post is stored once'), tOpen: K.say('When you open your feed'), tPull: K.say('then pull the latest posts'), tMerge: K.say('and merge them'), tWin: K.say('both under control') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 * (1 - P(lt, s.tWin - 0.6, s.tWin + 1.0)));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([keys(lt, [[0, 0], [s.tC - 0.5, -2], [s.tC + 1, 6], [s.tOpen - 0.3, 6], [s.tOpen + 1, 0], [s.tPull + 0.3, 2], [d, 0]]), 3, keys(lt, [[0, -3], [s.tC + 1, -5], [s.tOpen + 1, 2], [d, 1]])], lerp(-10, 6, p), keys(lt, [[0, 32], [s.tOpen, 28], [d, 26]]), keys(lt, [[0, 40], [s.tOpen, 38], [s.tOpen + 1, 32], [s.tPull + 0.3, 40], [d, 38]]), 34);
      K.fx.dof(0.5, 0.28, 1.8);
      animIsles([s.me, s.n1, s.n2], lt);
      // 普通作者：推 ID 小票到你的信箱
      let inBox = 0;
      s.push.forEach((b, i) => {
        const t0 = s.tN + 0.3 + i * 0.6; b.flow(lt).draw(eOut(P(lt, t0 - 0.3, t0 + 0.3))).alpha(1 - 0.6 * P(lt, s.tOpen, s.tOpen + 1));
        const k = P(lt, t0, t0 + 1.0); s.tags[i].g.position.copy(k < 1 ? b.at(eIO(k)) : s.me.mbPos.clone().add(V(-0.6 + i * 1.2, 0.8, 0)));
        s.tags[i].g.rotation.set(0, k < 1 ? lt * 3 : 0, 0);
        const used = P(lt, s.tOpen + 0.2 + i * 0.3, s.tOpen + 0.5 + i * 0.3);
        s.tags[i].show(k > 0 ? 1 - used : 0); if (k >= 1 && used < 1) inBox++;
      });
      s.me.mb.set(inBox > 0 ? 1 : 0, pulse(lt, s.tN + 1.3, s.tN + 2.2, 0.15));
      s.lPush.show(pulse(lt, s.tN, s.tOpen + 0.5, 0.3));
      // 大 V：只存一份，不扩散
      s.celeb.at(15, Y + 1.2 + hop(P(lt, s.tC, s.tC + 0.5)) * 0.8, -10).face(-0.6).tint(C.req, 0.4).show(1);
      s.cPost.g.position.set(15, Y + 4.6 + Math.sin(lt * 2) * 0.1, -10); s.cPost.g.rotation.set(0, -0.5, 0); s.cPost.show(eBack(P(lt, s.tC + 0.2, s.tC + 0.7)));
      const fen = eOut(P(lt, s.tOnce - 0.4, s.tOnce + 0.2)); s.fence.show(fen ? 1 : 0); s.fence.color(PAL.amber, 1.6 + 1.6 * pulse(lt, s.tOnce - 0.4, s.tOnce + 1.0, 0.2)); s.fence.g.visible = fen > 0.01;
      s.fenceL.show(fen * (1 - P(lt, s.tPull + 1.2, s.tPull + 1.6)));
      // 你打开：先取自己的缓存（两张），再拉大 V（一张），合并
      const slot = [0, 2];
      s.nCards.forEach((c, i) => {
        const k = P(lt, s.tOpen + 0.3 + i * 0.3, s.tOpen + 1.1 + i * 0.3);
        const tgt = s.col(slot[i]);
        c.g.position.copy(arcP(s.me.mbPos, tgt, eIO(k), 1.5)); c.g.rotation.set(0, 0.2, 0); c.show(k > 0 ? eOut(k) : 0);
        s.tl[slot[i]].g.position.copy(tgt).add(V(1.9, 0.4, 0)); s.tl[slot[i]].show(eOut(P(lt, s.tMerge + 0.6, s.tMerge + 1.0)));
      });
      s.pullB.flow(-lt * 1.5).draw(eOut(P(lt, s.tPull, s.tPull + 0.6))).alpha(1 - 0.6 * P(lt, s.tMerge + 1, s.tMerge + 2));
      s.lPull.show(pulse(lt, s.tPull + 0.2, d, 0.3));
      const kp = P(lt, s.tPull + 0.5, s.tPull + 1.6), mg = eIO(P(lt, s.tMerge, s.tMerge + 0.9));
      const hold = s.col(1).clone().add(V(2.4, 0, 0));
      s.pCard.g.position.copy(kp < 1 ? arcP(V(15, Y + 4.6, -10), hold, eIO(kp), 3) : hold.clone().lerp(s.col(1), mg)); s.pCard.g.rotation.set(0, 0.2, 0); s.pCard.show(kp > 0 ? 1 : 0);
      s.tl[1].g.position.copy(s.col(1)).add(V(2.3, 0.4, 0)); s.tl[1].show(eOut(P(lt, s.tMerge + 0.6, s.tMerge + 1.0)));
      s.lMerge.g.position.copy(s.col(0)).add(V(0, 1.6, 0)); s.lMerge.show(eOut(P(lt, s.tMerge + 0.8, s.tMerge + 1.3)));
      s.win.play(P(lt, s.tWin - 0.3, s.tWin + 1.2));
      s.me.b.at(0.1, Y + hop(P(lt, s.tWin - 0.3, s.tWin + 0.3)) * 0.8, 1.3).tint(lt > s.tWin - 0.3 ? C.ok : C.req, 0.4);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tOnce + 0.6, s.tOnce + 1.2)) * (1 - eIn(P(lt, s.tOpen - 0.4, s.tOpen)));
      H.card(1330, 330, 530, { tag: 'THRESHOLD', title: 'Who pushes, who pulls?', lines: [['Followers, reader activity, post rate', H.COL.ink], ['Not just a "celebrity" tag', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 任务三：读取之路 ─────────
  read: {
    mood: 'action', stage: 'Mission 3 · Read Road',
    build(K) {
      place(K.root, island({ r: 11, seed: 101, tiles: true }), -8, 0, 1);
      place(K.root, island({ r: 10, seed: 102, tiles: true }), 13, 0, -2);
      const road = mesh(new RoundedBoxGeometry(17, 0.12, 2.4, 2, 0.05), mat(0x3a3768, { rough: 0.7 })); road.position.set(-8, Y + 0.06, 4); K.root.add(road);
      const lb = place(K.root, gate({ w: 3.2, h: 3.4, color: PAL.indigo }), -12, Y, 4); lb.g.rotation.y = Math.PI / 2;
      const web = place(K.root, tower({ w: 3, d: 3, h: 5, color: 0x3a3f7a, seed: 401 }), -6.5, Y, 0);
      const svc = place(K.root, tower({ w: 3.4, d: 3.4, h: 6.5, color: 0x33437e, seed: 402 }), -0.5, Y, -0.5);
      const me = place(K.root, bit({ color: C.req, scale: 1.15 }));
      const caches = [
        ['Feed cache', PAL.amber, 7.5, -5.5, AMB_TXT], ['Content cache', PAL.indigo, 11.5, -7.5, '#e0e1ff'], ['Social graph cache', PAL.cyan, 15.5, -6.8, '#cff6ff'], ['Action cache', PAL.pink, 18.6, -3.4, '#ffe0f4'], ['Counter cache', PAL.lime, 19, 0.8, OK_TXT],
      ].map(([n, c, x, z, tc]) => ({ s: place(K.root, silo({ r: 1.05, h: 2.6, color: c }), x, Y, z), l: place(K.root, label(n, { size: 0.58, color: tc, border: c }), x, Y + 3.7, z), c, p: V(x, Y + 3.0, z) }));
      const db = place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.indigo, layers: 4 }), 13.5, Y, -10.5);
      const dbl = place(K.root, label('Database', { size: 0.58, color: '#e0e1ff', border: PAL.indigo }), 13.5, Y + 5.4, -10.5);
      const L = (t, x, y, z) => place(K.root, label(t, { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), x, y, z);
      const lab = { lb: L('Load balancer', -12, Y + 5.6, 4), web: L('Web server', -6.5, Y + 7, 0), svc: L('News feed service', -0.5, Y + 8.6, -0.5) };
      const A = V(3.6, Y + 2.2, 3.2); // 组装台
      const apad = place(K.root, pad(5.4, 3, PAL.indigo), 4.2, Y, 3.2);
      const tags = [0, 1, 2].map(() => place(K.root, idTag(C.id, 1.4)));
      const ids = ['#88', '#87', '#85'].map((t) => place(K.root, label(t, { size: 0.55, color: AMB_TXT, bg: AMB_BG, font: MONO })));
      const cards = [PAL.lime, PAL.amber, PAL.pink].map((c) => place(K.root, postCard({ img: c, s: 0.9 })));
      const likes = ['♥ 12 · 3 replies', '♥ 40 · 9 replies', '♥ 7 · 1 reply'].map((t) => place(K.root, label(t, { size: 0.55, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)' })));
      const miss = place(K.root, label('Miss → database', { size: 0.58, color: '#e0e1ff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo }), 13.5, Y + 7.0, -10.5);
      const S = { tLB: K.say('The request passes the load balancer'), tWeb: K.say('the web server'), tSvc: K.say('reaches the news feed service'), tIds: K.say('It takes post IDs'), tHyd: K.say('then trades them for full posts'), tFull: K.say('from the content cache'), tAct: K.say('Likes, replies and counts'), tSpec: K.say('each have their own cache') };
      return { lb, web, svc, me, caches, db, dbl, lab, A, apad, tags, ids, cards, likes, miss, ...S };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, -10], [s.tSvc, -5], [s.tIds + 0.4, 6], [s.tAct, 9], [d - 2.8, 8], [d, -1]]);
      K.cam.orbit([tx, 2.8, keys(lt, [[0, 1], [s.tIds + 0.4, -1], [d, 0]])], keys(lt, [[0, -14], [s.tIds, -4], [d, 6]]), keys(lt, [[0, 26], [s.tIds, 32], [d, 30]]), keys(lt, [[0, 28], [s.tIds + 0.4, 30], [s.tAct + 1, 34], [d - 2.8, 36], [d, 40]]), 36);
      K.fx.dof(0.5, 0.28, 1.9);
      s.web.blink(lt); s.svc.blink(lt);
      // 请求：闸门 → Web → 新闻流服务；最后带着新闻流回家
      const xs = keys(lt, [[s.tLB - 1.4, -16], [s.tLB + 0.4, -12], [s.tWeb + 0.3, -6.5], [s.tSvc + 0.4, -0.8], [d - 2.6, -0.8], [d - 0.6, -14]], (u) => u);
      const walk = (lt > s.tLB - 1.4 && lt < s.tSvc + 0.4) || lt > d - 2.6;
      s.me.at(xs, Y + (walk ? hop((lt * 2.6) % 1) * 0.3 : 0), 4).face(lt > d - 2.6 ? -Math.PI / 2 : Math.PI / 2).tint(lt > d - 2.6 ? C.ok : C.req, 0.4).show(eBack(P(lt, s.tLB - 1.6, s.tLB - 1.1)));
      s.lb.open(pulse(lt, s.tLB - 0.2, s.tLB + 0.9, 0.2) * 0.9 + pulse(lt, d - 2.0, d - 1.0, 0.2) * 0.9).lamp(PAL.lime);
      s.svc.load(0.5 + 0.5 * pulse(lt, s.tSvc, d - 2.6, 0.3));
      // ① 新闻流缓存 → ID 小票 → 组装台；② 换成完整帖子（第三张缓存未命中，去数据库）；③ 点赞计数
      const slot = (i) => V(s.A.x - 2.0 + i * 2.0, s.A.y + 1.2, s.A.z);
      const fc = s.caches[0], cc = s.caches[1];
      s.tags.forEach((t, i) => {
        const k1 = P(lt, s.tIds + i * 0.2, s.tIds + 0.8 + i * 0.2), k2 = P(lt, s.tHyd + i * 0.25, s.tHyd + 0.7 + i * 0.25);
        const src = i === 2 ? V(13.5, Y + 3.8, -10.5) : cc.p;
        let p = arcP(fc.p, slot(i), eIO(k1), 2.5);
        if (k2 > 0) p = arcP(slot(i), src, eIO(k2), 2);
        t.g.position.copy(p); t.g.rotation.set(0, k1 < 1 ? lt * 3 : 0, 0); t.show(k1 > 0 && k2 < 1 ? 1 : 0);
        s.ids[i].g.position.copy(p).add(V(0, 0.7, 0)); s.ids[i].show(k1 >= 1 && k2 <= 0 ? 1 : 0);
        const k3 = P(lt, s.tFull - 0.2 + i * 0.3 + (i === 2 ? 0.4 : 0), s.tFull + 0.6 + i * 0.3 + (i === 2 ? 0.4 : 0));
        const back = lt > d - 2.6, kh = P(lt, d - 2.6, d - 1.2);
        let cp = arcP(src, slot(i), eIO(k3), 2.5);
        if (back) cp = arcP(slot(i), V(xs + 0.4, Y + 2.4 + i * 0.25, 4.2), eIO(kh), 2);
        s.cards[i].g.position.copy(cp).add(V(0, 0.2, 0)); s.cards[i].g.rotation.set(0, -0.15, 0); s.cards[i].show(k3 > 0 ? (back ? 1 - 0.5 * kh : 1) : 0);
        s.likes[i].g.position.copy(cp).add(V(0, -1.2, 0.3)); s.likes[i].show(eOut(P(lt, s.tAct + 0.4 + i * 0.2, s.tAct + 0.8 + i * 0.2)) * (back ? 1 - kh : 1));
      });
      s.miss.show(pulse(lt, s.tHyd + 0.6, s.tAct + 0.5, 0.25));
      s.caches.forEach((c, i) => { const on = [pulse(lt, s.tIds - 0.2, s.tIds + 1.2, 0.2), pulse(lt, s.tHyd, s.tFull + 1.0, 0.2), pulse(lt, s.tSpec - 0.2, s.tSpec + 1.4, 0.2), pulse(lt, s.tAct, s.tAct + 1.6, 0.2), pulse(lt, s.tAct + 0.3, s.tAct + 1.9, 0.2)][i]; c.s.color(c.c, 2.4 + 3 * on); c.s.fill(0.55); c.l.show(eOut(P(lt, [s.tIds - 0.4, s.tHyd - 0.4, s.tSpec - 0.4, s.tAct - 0.4, s.tAct - 0.2][i], [s.tIds, s.tHyd, s.tSpec, s.tAct, s.tAct + 0.2][i]))); });
      s.db.fill(0.6); s.db.color(PAL.indigo, 2.4 + 2 * pulse(lt, s.tHyd + 0.5, s.tFull + 1.2, 0.2)); s.dbl.show(eOut(P(lt, s.tHyd, s.tHyd + 0.4)));
      const L = s.lab; L.lb.show(eOut(P(lt, s.tLB - 0.4, s.tLB))); L.web.show(eOut(P(lt, s.tWeb - 0.4, s.tWeb))); L.svc.show(eOut(P(lt, s.tSvc - 0.4, s.tSvc)));
    },
  },

  // ───────── 首领：幽灵帖 ─────────
  ghost: {
    mood: 'boss', stage: 'Boss · Ghost Posts',
    build(K) {
      place(K.root, island({ r: 14, seed: 111, tiles: true, top: 0x3a2f50 }), 0, 0, 0);
      // 你的新闻流缓存：一根挂着 4 张小票的架子
      const rack = new THREE.Group(); place(K.root, rack, -9, Y, 0);
      { const _m = mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.6, 8), mat(0x3a3d78, { metal: 0.4, rough: 0.35 })); _m.position.y = 2.8; rack.add(_m); }
      { const _m = mesh(new RoundedBoxGeometry(2.4, 0.3, 2.0, 2, 0.1), mat(0x2b2a5a)); _m.position.y = 0.15; rack.add(_m); }
      const ids = ['#88', '#87', '#86', '#85'];
      const rk = (i) => V(-8.2, Y + 4.8 - i * 1.15, 0.2);
      const rT = ids.map(() => place(K.root, idTag(C.id, 1.3)));
      const rL = ids.map((t) => place(K.root, label(t, { size: 0.55, color: AMB_TXT, bg: null, font: MONO })));
      const rackL = place(K.root, label('Your feed cache', { size: 0.6, color: AMB_TXT, border: PAL.amber }), -9, Y - 0.3, 2.4);
      const why = [place(K.root, label('✕ Post deleted', { size: 0.58, color: RED_TXT, bg: RED_BG, border: PAL.red })), place(K.root, label('✕ Author blocked', { size: 0.58, color: RED_TXT, bg: RED_BG, border: PAL.red }))];
      // 组装（换成正文）
      const hyd = place(K.root, silo({ r: 1.1, h: 2.4, color: PAL.indigo }), -3.5, Y, -4.5);
      const hydL = place(K.root, label('Content cache', { size: 0.58, color: '#e0e1ff', border: PAL.indigo }), -3.5, Y + 3.5, -4.5);
      // 权限过滤门（第二轮才出现）
      const gt = place(K.root, gate({ w: 4.4, h: 4.4, color: PAL.lime, bars: 4 }), 2.2, Y, 0.5); gt.g.rotation.y = Math.PI / 2 - 0.75;
      const gtL = place(K.root, label('Read time: check permissions', { size: 0.62, color: OK_TXT, bg: OK_BG, border: PAL.lime }), 2.2, Y + 6.6, 0.5);
      // 你的屏幕：4 个卡槽
      const col = (r) => V(7.2, Y + 6.2 - r * 1.75, 0.8);
      const frame = mesh(new RoundedBoxGeometry(2.4, 7.6, 0.25, 3, 0.2), mat(0x2a2d5c, { rough: 0.3, clearcoat: 1 })); frame.position.set(7.2, Y + 3.6, 0.4); K.root.add(frame);
      const fglow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 7.2), glowMat(PAL.cyan, 0.3, { opacity: 0.05, additive: true })); fglow.position.set(7.2, Y + 3.6, 0.54); K.root.add(fglow);
      for (const sx of [-1.2, 1.2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.06, 7.6, 0.06), glowMat(PAL.cyan, 1.8)); e.position.set(7.2 + sx, Y + 3.6, 0.55); K.root.add(e); }
      place(K.root, label('Your feed', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), 7.2, Y + 8.1, 0.6);
      const me = place(K.root, bit({ color: C.req, scale: 1.2 }));
      const imgs = [PAL.lime, PAL.pink, PAL.amber, PAL.cyan];
      const cards = imgs.map((c) => place(K.root, postCard({ img: c, s: 0.72 })));
      const eyes = [1, 2].map(() => { const g = new THREE.Group(); for (const sx of [-0.22, 0.22]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat(0xffffff, 2)); e.position.set(sx, 0.15, 0.12); e.scale.set(1, 1.4, 0.5); g.add(e); } K.root.add(g); return g; });
      const zap = [1, 2].map(() => place(K.root, burst({ color: PAL.red, n: 22, size: 0.14, spread: 2, up: 2 })));
      const clean = [1, 2].map(() => place(K.root, burst({ color: PAL.amber, n: 14, size: 0.1, spread: 1.2, up: 1.4 })));
      const cleanL = place(K.root, label('Async cleanup of old IDs', { size: 0.6, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), -9, Y - 0.3, 2.4);
      const S = { tDel: K.say('If an author deletes a post'), tBlk: K.say('or you block someone'), tStale: K.say('the old IDs may still sit'), tAll: K.say('Take them all at face value'), tGh: K.say('ghosts appear in your feed'), tFix: K.say('The fix'), tFil: K.say('filter by current permissions'), tCl: K.say('then clean up the old IDs') };
      return { rk, rT, rL, rackL, why, hyd, hydL, gt, gtL, col, me, cards, eyes, zap, clean, cleanL, ...S };
    },
    update(s, lt, d, K) {
      const fixed = lt > s.tFix;
      K.fx.mood(0xff2244, fixed ? 0.5 * (1 - P(lt, s.tFil + 1.0, s.tCl)) : 0.45 + 0.2 * pulse(lt, s.tGh, s.tFix, 0.4));
      K.cam.orbit([keys(lt, [[0, -3], [s.tAll, 0], [s.tGh, 2], [s.tFix, 0], [s.tCl, 0.5]]), 4.8, 0.5], keys(lt, [[0, -14], [s.tFix, -4], [s.tFix + 1, -14], [d, -2]]), keys(lt, [[0, 13], [s.tFix, 15], [d, 13]]), keys(lt, [[0, 23], [s.tAll, 22], [s.tGh, 20], [s.tFix, 24], [d, 23]]), 38);
      K.fx.dof(0.5, 0.3, 1.8);
      // 回放闪光
      const rw = pulse(lt, s.tFix - 0.1, s.tFix + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.35);
      const bad = [1, 2];
      // 缓存里的 4 张小票：坏的两张标红，最后异步清理
      s.rT.forEach((t, i) => {
        const isBad = bad.includes(i), stale = isBad && lt > s.tStale - 0.2, gone = isBad ? P(lt, s.tCl + 0.4 + (i - 1) * 0.3, s.tCl + 1.0 + (i - 1) * 0.3) : 0;
        t.g.position.copy(s.rk(i)); t.g.rotation.set(0, 0, Math.sin(lt * 2 + i) * 0.05); t.tint(stale ? PAL.red : C.id, stale ? 0.5 + 0.3 * Math.sin(lt * 6) ** 2 : 0.6); t.show(1 - gone);
        s.rL[i].g.position.copy(s.rk(i)).add(V(1.4, 0, 0)); s.rL[i].show(1 - gone);
        if (isBad) s.clean[i - 1].at(s.rk(i).x, s.rk(i).y, s.rk(i).z).play(P(lt, s.tCl + 0.4 + (i - 1) * 0.3, s.tCl + 1.4 + (i - 1) * 0.3));
      });
      s.why.forEach((l, k) => { const p = s.rk(bad[k]); l.g.position.copy(p).add(V(-2.6, 0.2, 0.4)); l.show(eOut(P(lt, [s.tDel, s.tBlk][k], [s.tDel, s.tBlk][k] + 0.4)) * (1 - P(lt, s.tFix - 0.2, s.tFix + 0.2))); });
      s.cleanL.show(pulse(lt, s.tCl, d - 0.3, 0.25)); s.rackL.show(1 - P(lt, s.tCl - 0.3, s.tCl));
      // 组装 → 屏幕。第一轮照单全收；第二轮过闸检查
      const t0 = fixed ? s.tFix + 0.8 : s.tAll - 0.2, gap = fixed ? 0.35 : 0.45;
      const gX = 2.2;
      let shown = 0;
      s.cards.forEach((c, i) => {
        const isBad = bad.includes(i), ti = t0 + i * gap;
        const k1 = P(lt, ti, ti + 0.6); // 小票 → 内容缓存，换成卡片
        const k2 = P(lt, ti + 0.6, ti + 1.5); // 卡片 → 屏幕
        const slotIdx = fixed ? [0, -1, -1, 1][i] : i;
        const dest = slotIdx >= 0 ? s.col(slotIdx) : V(gX, Y + 2.6, 0.5);
        const from = V(-3.5, Y + 3.2, -4.5);
        let p = arcP(s.rk(i), from, eIO(k1), 1.5);
        if (k2 > 0) p = fixed && isBad ? arcP(from, dest, eIO(Math.min(1, k2 * 1.4)), 1.5) : arcP(from, dest, eIO(k2), 2);
        const killed = fixed && isBad && k2 * 1.4 >= 1;
        const kz = fixed && isBad ? P(lt, ti + 0.6 + 0.9 / 1.4, ti + 0.6 + 0.9 / 1.4 + 0.6) : 0;
        const wob = !fixed && isBad && k2 >= 1 ? Math.sin(lt * 3 + i) * 0.15 : 0;
        c.g.position.copy(p).add(V(wob, wob * 0.5, 0)); c.g.rotation.set(0, -0.2, wob * 0.4);
        c.ghost(isBad && k1 >= 1 ? (i === 1 ? 1 : 0.55) : 0); c.avatar(i === 2 && k1 >= 1 ? PAL.red : [PAL.lime, PAL.pink, PAL.amber, PAL.cyan][i]);
        c.show(k1 > 0.5 ? (killed ? 0 : 1) : 0);
        if (k2 >= 1 && !killed) shown++;
        if (isBad) {
          const e = s.eyes[i - 1]; e.position.copy(p).add(V(wob, wob * 0.5, 0.1)); e.rotation.copy(c.g.rotation); e.visible = !fixed && k2 > 0.3; e.scale.setScalar(0.72);
          s.zap[i - 1].at(gX, Y + 2.6, 0.5).play(kz);
        }
      });
      // 权限门：第二轮升起
      const gr = eBack(P(lt, s.tFix + 0.2, s.tFix + 0.9));
      s.gt.g.visible = gr > 0.02; s.gt.g.scale.set(1, Math.max(0.01, gr), 1);
      const gFlash = s.cards.reduce((m, _, i) => (bad.includes(i) && fixed ? Math.max(m, pulse(lt, t0 + i * gap + 1.2, t0 + i * gap + 1.9, 0.1)) : m), 0);
      s.gt.lamp(gFlash > 0.2 ? PAL.red : PAL.lime).color(gFlash > 0.2 ? PAL.red : PAL.lime).open(0.85 * pulse(lt, t0 + 0.6, t0 + 0.6 + 3 * gap + 1.2, 0.2) * (gFlash > 0.2 ? 0 : 1));
      s.gtL.show(eOut(P(lt, s.tFil - 0.2, s.tFil + 0.3)) * (1 - P(lt, s.tCl - 0.4, s.tCl)));
      s.hydL.show(1); s.hyd.fill(0.5);
      const scared = !fixed && lt > s.tGh;
      s.me.at(9.6, Y + (scared ? hop((lt * 4) % 1) * 0.25 : hop(P(lt, s.tFil + 2.5, s.tFil + 3.0)) * 0.6), 2.6).face(-0.9).tint(scared ? PAL.pink : fixed && lt > s.tFil + 2.5 ? C.ok : C.req, 0.4).squash(scared ? 0.9 : 1).show(1);
    },
    cues: null,
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archi(K.root, { seed: 5 });
      const tags = A.lines.map(() => place(K.root, idTag()));
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Fanout on write, push', -0.3); K.meta.stars[1].at = K.say('Fanout on read, pull', -0.3); K.meta.stars[2].at = K.say('Hybrid, regular', -0.3);
      return { A, tags, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, lerp(2, 5, p), 0], lerp(-20, 20, p), lerp(28, 36, p), lerp(70, 82, p), 34);
      K.fx.dof(0.5, 0.32, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      animIsles(s.A.isles, lt); s.A.office.blink(lt);
      s.A.lines.forEach((b, i) => {
        b.flow(lt).draw(1).alpha(0.8); const u = (lt * 0.35 + i * 0.29) % 1;
        s.tags[i].g.position.copy(b.at(u)); s.tags[i].g.rotation.set(0, lt * 2, 0); s.tags[i].show(pulse(u, 0, 1, 0.12)); s.A.isles[i].mb.set(1, pulse(u, 0.9, 1, 0.04));
      });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 10; f.at(Math.cos(a) * r, 18 + rnd(i + 2) * 8, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 一望无际的读者小屋（InstancedMesh）：paint(波前半径) 点亮窗带 ─────────
function houseField(root, rIn, rOut, sp) {
  const pts = [];
  for (let r = rIn; r <= rOut; r += sp) { const n = Math.floor((2 * Math.PI * r) / sp); for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + rnd(r * 3.1) * 0.5; const rr = r + (rnd(k * 5 + r) - 0.5) * 0.5; pts.push([Math.cos(a) * rr, Math.sin(a) * rr, rr, a]); } }
  const N = pts.length;
  const body = new THREE.InstancedMesh(new RoundedBoxGeometry(0.95, 0.75, 0.95, 2, 0.1), mat(0x4b4688, { rough: 0.6 }), N);
  const roof = new THREE.InstancedMesh(new THREE.ConeGeometry(0.78, 0.55, 4), mat(0xb04a6a, { rough: 0.5, flat: true }), N);
  const band = new THREE.InstancedMesh(new THREE.BoxGeometry(0.99, 0.22, 0.99), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Sv = V(), Pp = V(), E = new THREE.Euler();
  pts.forEach(([x, z, r, a], i) => {
    const s = 0.85 + rnd(i) * 0.3; E.set(0, -a + rnd(i * 3) * 0.3, 0); Q.setFromEuler(E); Sv.set(s, s * (0.9 + rnd(i * 7) * 0.4), s);
    Pp.set(x, Y + 0.38 * Sv.y, z); M.compose(Pp, Q, Sv); body.setMatrixAt(i, M);
    Pp.set(x, Y + 0.75 * Sv.y + 0.27 * s, z); E.set(0, -a + Math.PI / 4, 0); Q.setFromEuler(E); M.compose(Pp, Q, V(s, s, s)); roof.setMatrixAt(i, M);
    Pp.set(x, Y + 0.42 * Sv.y, z); E.set(0, -a + rnd(i * 3) * 0.3, 0); Q.setFromEuler(E); M.compose(Pp, Q, Sv); band.setMatrixAt(i, M);
    band.setColorAt(i, new THREE.Color(0x10142a));
  });
  for (const m of [body, roof, band]) { m.castShadow = false; m.receiveShadow = true; root.add(m); }
  const off = new THREE.Color(0x141a36), on = new THREE.Color(PAL.amber).multiplyScalar(2.2), hot = new THREE.Color(0xfff2c4).multiplyScalar(3.2), tmp = new THREE.Color();
  return {
    N,
    paint(R, lt) {
      for (let i = 0; i < N; i++) {
        const r = pts[i][2];
        if (r > R) tmp.copy(off); else { const k = clamp((R - r) / 2.5); tmp.copy(hot).lerp(on, k); tmp.multiplyScalar(0.85 + 0.15 * Math.sin(lt * 3 + i)); }
        band.setColorAt(i, tmp);
      }
      band.instanceColor.needsUpdate = true;
    },
  };
}

// ───────── 音效节拍 ─────────
scenes.overview.cues = (K, s) => [[s.tPub - 0.3, 'pop', 0.5], [s.tDB + 0.8, 'drop', 0.5], ...[0, 1, 2].map((i) => [s.tSp + 1.1 + i * 0.25, 'coin', 0.45]), [s.tBld, 'whoosh', 0.4], ...[0, 1, 2].map((i) => [s.tAgg + 0.9 + i * 0.35, 'pop', 0.45]), [s.tSort, 'select', 0.5]];
scenes.publish.cues = (K, s) => [[s.tLB, 'pass', 0.5], [s.tAuth, 'chime', 0.5], ...[0, 1, 2].map((i) => [s.tRL - 0.3 + i * 0.35, 'deny', 0.5]), [s.tSave + 0.6, 'drop', 0.5], [s.tFork, 'whoosh', 0.5], ...[0, 1, 2].map((i) => [s.tFO + 1.1 + i * 0.35, 'coin', 0.45]), ...[0, 1, 2].map((i) => [s.tNT + 1.0 + i * 0.35, 'tick', 0.6])];
scenes.fanout.cues = (K, s) => [[s.tG, 'chime', 0.5], [s.tF + 0.7, 'deny', 0.6], ...s.J.map((j) => [j.tIn, 'tick', 0.4]), ...s.J.map((j) => [j.tDrop, 'coin', 0.45]), [s.tNo + 0.4, 'impact', 0.4]];
scenes.amp.cues = (K, s) => [...s.nb.map((_, i) => [s.tReg + 0.95 + i * 0.14, 'coin', 0.3]), [s.tPost, 'rise', 0.7], [s.tPost + 0.4, 'rain', 0.7], [s.tUpd, 'rain', 0.6], [s.tAmp, 'impact', 0.8]];
scenes.pull.cues = (K, s) => [[s.tStore + 0.1, 'pop', 0.5], [s.tOpen, 'select', 0.5], ...[0, 1, 2, 3, 4, 5].map((i) => [s.tFetch + i * 0.42, 'packet', 0.4]), [s.tMerge, 'chime', 0.5], [s.tCost + 0.3, 'tick', 0.5]];
scenes.compare.cues = (K, s) => [[s.tPW + 0.2, 'drop', 0.6], [s.tLW + 0.2, 'clink', 0.5], [s.tPR + 0.2, 'clink', 0.5], [s.tLR + 0.2, 'drop', 0.6], [s.tE, 'chime', 0.5]];
scenes.hybrid.cues = (K, s) => [[s.tN + 1.3, 'coin', 0.5], [s.tN + 1.9, 'coin', 0.5], [s.tOnce, 'shield', 0.6], [s.tOpen + 0.5, 'pop', 0.5], [s.tPull, 'packet', 0.6], [s.tMerge, 'select', 0.6]];
scenes.read.cues = (K, s) => [[s.tLB, 'pass', 0.5], [s.tIds + 0.8, 'coin', 0.5], [s.tHyd + 0.7, 'packet', 0.5], [s.tFull + 0.6, 'pop', 0.5], [s.tAct + 0.4, 'chime', 0.5], [K.vEnd + 0.2, 'pass', 0.5]];
scenes.ghost.cues = (K, s) => [[s.tDel, 'deny', 0.5], [s.tBlk, 'deny', 0.5], [s.tGh, 'impact', 0.5], [s.tFix, 'rewind'], [s.tFix + 0.3, 'rise', 0.6], [s.tFix + 0.8 + 0.35 + 1.2, 'shield', 0.6], [s.tFix + 0.8 + 0.7 + 1.2, 'shield', 0.6], [s.tCl + 0.4, 'reset', 0.6]];
