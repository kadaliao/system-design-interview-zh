// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 17 课 · 扇出：推、拉与混合「这笔活，什么时候干」
// 复用：闯关动画 ch11（fanout → push、amp、pull、compare、hybrid、信箱群岛道具）、ch03（fanout → backlog、hybrid → drain 的积压岛）；why / line / else / title / end 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, worker, phone, packet } from '../lib/props.js';

export const meta = {
  no: 17, title: 'Fan-out: Push, Pull & Hybrid', en: 'Fan-out: Push, Pull & Hybrid', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'When do you do the work?',
  objectives: ['See one write become many reads', 'Weigh push against pull', 'Handle a million followers'],
  stars: [{ word: 'The work stays', sub: 'Do it on write, or on read' }, { word: 'Count the fan-out', sub: 'Then choose push or pull' }, { word: 'Push small, pull big', sub: 'Merge them on read' }],
  events: [
    { type: 'objective', idx: 0, at: ['why', 'vEnd', 0.1] },
    { type: 'point', text: 'Fan-out on write', at: ['push', 'When a reader opens the app', 0] },
    { type: 'problem', text: 'A million followers', at: ['amp', 'But what about a million followers', 0] },
    { type: 'warn', text: 'Write amplification', at: ['amp', 'That is write amplification', -0.2] },
    { type: 'warn', text: 'Backlog still growing', at: ['backlog', 'the backlog keeps growing', -0.2] },
    { type: 'point', text: 'Fan-out on read', at: ['pull', 'For inactive users', 0] },
    { type: 'objective', idx: 1, at: ['compare', 'vEnd', 0.1] },
    { type: 'point', text: 'Hybrid', at: ['hybrid', 'take your own copy first', -0.6] },
    { type: 'solved', text: 'Pull big accounts: backlog clears', at: ['drain', 'cleared in one minute', 0.9] },
    { type: 'objective', idx: 2, at: ['drain', 'vEnd', 0.1] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, id: PAL.amber, star: PAL.pink };
const RED_TXT = '#ffd1d6', RED_BG = 'rgba(80,10,24,0.88)', OK_TXT = '#e6ffd6', OK_BG = 'rgba(20,60,20,0.88)', AMB_TXT = '#ffe7b0', AMB_BG = 'rgba(40,30,8,0.88)';
const arcP = (a, b, u, h = 3) => V(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + hop(u) * h, lerp(a.z, b.z, u));
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ───────── 信箱群岛道具（来自 ch11） ─────────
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
  const g = new THREE.Group(), m = glowMat(color, 1.25);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.28, 0.16, 20, 1, true), m));
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 6), m); c.position.set(Math.cos(a) * 0.28, 0.2, Math.sin(a) * 0.28); g.add(c); }
  g.position.y = 1.02; return g;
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

// ───────── 积压岛（改自 ch03 的 fanIsland）：大V → 队列 → 工作进程，来不及处理的任务堆在队列旁 ─────────
const PILE = { x0: -4.4, z0: -4.3, nx: 5, nz: 3, step: 1.45, hy: 0.95 };
function fanWorld(K) {
  const R = K.root;
  place(R, island({ r: 16, seed: 17, tiles: true }), 0, 0, 0);
  const ped = mesh(new THREE.CylinderGeometry(1.6, 1.9, 1.0, 32), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(-11, Y + 0.5, -1); R.add(ped);
  const cr = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.07, 8, 48), glowMat(PAL.amber, 2.0)); cr.rotation.x = Math.PI / 2; cr.position.set(-11, Y + 1.02, -1); R.add(cr);
  const cel = place(R, bit({ color: C.star, scale: 1.8 })); cel.g.add(crown());
  const lcel = tag(R, '1M-follower author', 'warn', 0.62, -11, Y + 4.6, -1);
  const Q = conveyor(R, -8, 6, -1, PAL.cyan);
  const lq = tag(R, 'Fan-out task queue', 'name', 0.6, -1, Y - 0.1, 1.2);
  const cache = place(R, silo({ r: 1.3, h: 3.0, color: PAL.amber }), 13, Y, -5.5);
  const lcache = tag(R, 'Feed cache', 'warn', 0.58, 13, Y + 4.4, -5.5);
  const WP = [[8.6, -3.6], [8.6, -0.4], [8.6, 2.8]];
  const ws = WP.map(([x, z]) => { const w = place(R, worker(PAL.lime), x, Y, z); w.g.rotation.y = -Math.PI / 2; return w; });
  const lw = tag(R, 'Workers · 20K updates/s', 'ok', 0.6, 8.8, Y + 4.4, -1.6);
  const crateM = new THREE.MeshPhysicalMaterial({ color: 0x5a2a3a, emissive: PAL.red, emissiveIntensity: 0.3, roughness: 0.35, clearcoat: 1 });
  const crateG = new RoundedBoxGeometry(1.25, 0.85, 1.25, 2, 0.12);
  const crates = Array.from({ length: 90 }, (_, i) => { const c = mesh(crateG, crateM); const l = i % 15, lay = Math.floor(i / 15); c.position.set(PILE.x0 + (l % PILE.nx) * PILE.step, Y + 0.45 + lay * PILE.hy, PILE.z0 - Math.floor(l / PILE.nx) * PILE.step); c.rotation.y = (rnd(i) - 0.5) * 0.2; R.add(c); return c; });
  const pileTop = (n) => [PILE.x0 + 2 * PILE.step, Y + 0.45 + Math.ceil(n / 15) * PILE.hy + 0.4, PILE.z0 - PILE.step];
  const lpile = tag(R, '', 'bad', 0.75);
  const pk = Array.from({ length: 16 }, () => place(R, packet(PAL.amber, 0.42)));
  const out = Array.from({ length: 6 }, () => place(R, packet(PAL.lime, 0.34)));
  return { cel, lcel, Q, lq, cache, lcache, WP, ws, lw, crates, crateM, pileTop, lpile, pk, out };
}
/** 积压：n 箱（1 箱 = 1 万条） */
function showPile(s, n, lt, hot = 1) {
  s.crates.forEach((c, i) => { c.visible = i < n; });
  s.crateM.emissiveIntensity = 0.2 + 0.3 * hot * (0.5 + 0.5 * Math.sin(lt * 6));
  const [x, y, z] = s.pileTop(n); s.lpile.g.position.set(x, y + 0.9, z);
}
/** 传送带上的任务流；divert(n) 的包跳进积压堆 */
function flowPackets(s, lt, { t0, t1 = 1e6, dt = 0.22, divert = () => false, toPile = null, color = PAL.amber }) {
  const M = s.pk.length, spd = 5.2, x0 = -8.4, z = -1, yb = Y + 1.0;
  s.pk.forEach((p, j) => {
    const q = (lt - t0) / dt - j, n = j + M * Math.floor(q / M), ts = t0 + n * dt, age = lt - ts;
    if (n < 0 || ts > t1 || age < 0 || age > M * dt) { p.show(0); return; }
    p.tint(color);
    if (divert(n) && toPile) {
      const xd = -2.6, ad = (xd - x0) / spd;
      if (age < ad) { p.at([x0 + age * spd, yb, z]).show(1); return; }
      const k = P(age, ad, ad + 0.7); p.at([lerp(xd, toPile[0], k), lerp(yb, toPile[1], k) + hop(k) * 2.2, lerp(z, toPile[2], k)]).show(1 - P(k, 0.85, 1)); return;
    }
    const x = x0 + age * spd; p.at([x, yb, z]).show(x > 7.2 ? 0 : 1);
  });
}
/** 工作进程干活：身体晃动 + 往缓存里写 */
function runWorkers(s, lt, third = 0) {
  s.ws.forEach((w, i) => { w.work(lt + i * 0.3, 1); w.show(1.35 * (i < 2 ? 1 : third)); });
  s.out.forEach((p, i) => { const w = i % 3, u = ((lt * 1.5 + i * 0.37) % 1 + 1) % 1, [x, z] = s.WP[w]; p.at([lerp(x + 0.6, 12.4, u), Y + 1.6 + hop(u) * 1.4, lerp(z, -4.6, u)]).show(w < 2 || third > 0.9 ? pulse(u, 0, 1, 0.15) : 0); });
  s.Q.run(lt, 2.4);
}
/** 大量小方块（收件箱阵列）：paint(i → 颜色) */
function boxField(root, pts, size, h) {
  const N = pts.length, im = new THREE.InstancedMesh(new THREE.BoxGeometry(size, h, size), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), N), M = new THREE.Matrix4();
  pts.forEach(([x, y, z], i) => { M.makeTranslation(x, y + h / 2, z); im.setMatrixAt(i, M); im.setColorAt(i, new THREE.Color(0x1a2040)); });
  im.frustumCulled = false; root.add(im); const tmp = new THREE.Color();
  return { N, paint(fn) { for (let i = 0; i < N; i++) { fn(i, pts[i], tmp); im.setColorAt(i, tmp); } im.instanceColor.needsUpdate = true; } };
}
const GC = { off: new THREE.Color(0x46508c), amber: new THREE.Color(PAL.amber).multiplyScalar(0.95), red: new THREE.Color(PAL.red).multiplyScalar(1.4), cyan: new THREE.Color(PAL.cyan).multiplyScalar(0.95), spark: new THREE.Color(PAL.cyan).multiplyScalar(2.0) };
const CYA = { color: '#cff6ff', border: PAL.cyan }, AMB = { color: AMB_TXT, bg: AMB_BG, border: PAL.amber };
/** 推 / 拉两张成本卡：同一个样式，方便对照 */
function costCard(H, tagT, title, color, w, r, a) {
  if (a <= 0) return;
  H.panel(1400, 320, 470, 196, { accent: color, a });
  H.txt(tagT, 1424, 356, { size: 19, weight: 800, f: H.DISP, color, ls: 3, a }); H.txt(title, 1424, 402, { size: 32, weight: 800, a });
  H.statBar(1424, 448, 420, 'Write cost', w, { color: w > 0.5 ? H.COL.red : H.COL.lime, a }); H.statBar(1424, 490, 420, 'Read latency', r, { color: r > 0.5 ? H.COL.red : H.COL.lime, a });
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title', portrait: { view: { cx: 300 } },
    build(K) {
      const A = archi(K.root, { n: 9, seed: 3 });
      const tags = A.lines.map(() => place(K.root, idTag()));
      return { A, tags };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([-20 + p * 3, 0, 4], lerp(28, 44, p), lerp(30, 25, p), lerp(86, 74, p), 30);
      K.fx.dof(0.5, 0.26, 2.0);
      animIsles(s.A.isles, lt); s.A.office.blink(lt);
      // 一波一波扇出：中心同时发出，落进每座小岛的信箱
      const u = ((lt * 0.42) % 1 + 1) % 1;
      s.A.lines.forEach((b, i) => {
        b.flow(lt * 0.8).draw(1).alpha(0.7);
        const q = clamp(u * 1.25 - rnd(i) * 0.2);
        s.tags[i].g.position.copy(b.at(q)); s.tags[i].g.rotation.set(0, lt * 2 + i, 0); s.tags[i].show(pulse(q, 0, 1, 0.12));
        const hit = pulse(q, 0.9, 1, 0.04); s.A.isles[i].mb.set(hit > 0 || u < 0.25 ? 1 : 0, hit);
      });
    },
  },

  // ───────── 问题：一次写，变成很多人的读 ─────────
  why: {
    mood: 'calm', stage: 'Problem · One write, many reads',
    build(K) {
      const R = K.root, me = islet(R, 0, 0, -6, { seed: 21, r: 4.6, top: 0x2f5e70, who: C.req });
      const pos = [[-17, -13], [-8.5, -21], [8.5, -21], [17, -13], [-23, -2], [23, -2], [-9.5, 10], [9.5, 10]];
      const fr = pos.map(([x, z], i) => islet(R, x, i < 6 ? -0.8 + rnd(i + 3) * 1.2 : -0.4, z, { seed: 22 + i, r: i < 6 ? 3.4 : 4.6, face: i < 6 ? Math.atan2(-x, -6 - z) : i === 6 ? 0.25 : -0.25, house: [0x55488a, 0x3f5a8a, 0x6a4a7a][i % 3] }));
      const from = V(0, Y + 3.4, -5);
      const lines = fr.map((f) => { const m = from.clone().lerp(f.mbPos, 0.5); m.y += 3.5; const b = beam([from, m, f.mbPos], { color: PAL.amber, r: 0.07, k: 1.5 }); R.add(b.g); return b; });
      const tags = fr.map(() => place(R, idTag(C.id, 1.3)));
      const post = place(R, postCard({ img: PAL.amber, s: 1.1 }));
      const l1 = place(R, label('1 write', { size: 0.85, ...AMB }), 0, Y + 7.6, -5);
      const l2 = place(R, label('Hundreds of readers', { size: 0.85, ...CYA }), 0, Y + 11.4, -14);
      const fan = place(R, label('Fan-out', { size: 1.5, color: '#ffffff', bg: 'rgba(70,46,8,0.92)', border: PAL.amber }), 0, Y + 6.0, 4);
      // 同一份新闻流，两种拼法
      const imgs = [PAL.lime, PAL.pink, PAL.amber];
      const cols = [6, 7].map((fi) => imgs.map((c) => place(R, postCard({ img: c, s: 0.9 }))));
      const ask = place(R, label('Who assembles this feed?', { size: 0.75, color: '#ffffff', border: PAL.indigo }), 0, Y + 6.2, 10);
      const lw = place(R, label('On write: built ahead', { size: 0.75, ...AMB }), -5.6, Y + 8.5, 10.6), lr = place(R, label('On read: built on open', { size: 0.75, ...CYA }), 5.6, Y + 8.5, 10.6);
      return { me, fr, from, lines, tags, post, l1, l2, fan, cols, ask, lw, lr,
        tPost: K.say('You publish a post'), tOne: K.say('One write'), tMany: K.say('reads for hundreds of people'), tFan: K.say('That is fan-out'), tAsk: K.say('Everyone\'s feed'), tW: K.say('Build it at write time'), tR: K.say('or wait until they open'), tEnd: K.say('You can\'t skip the work') };
    },
    update(s, lt, d, K) {
      const z = eIO(P(lt, s.tAsk - 0.5, s.tAsk + 1.2));
      K.cam.orbit([0, lerp(1.0, 5.6, z), lerp(-2.5, 9, z)], lerp(-10 + lt * 0.8, 0, z) + 3 * P(lt, s.tAsk, d), lerp(36, 15, z), lerp(keys(lt, [[0, 50], [s.tOne, 62], [s.tAsk, 64]]), 32, z), 34);
      K.fx.dof(0.5, 0.3, 1.8);
      animIsles([s.me, ...s.fr], lt);
      s.me.b.at(0.1, Y + hop(P(lt, s.tPost - 0.2, s.tPost + 0.3)) * 0.9, 1.3);
      s.post.g.position.set(0, Y + 5.4 + Math.sin(lt * 2) * 0.1, -5); s.post.g.rotation.set(0, Math.sin(lt) * 0.3, 0); s.post.show(eBack(P(lt, s.tPost, s.tPost + 0.5)) * (1 - z));
      s.l1.show(inn(lt, s.tOne - 0.2) * (1 - z)); s.l2.show(inn(lt, s.tMany) * (1 - z)); s.fan.show(pulse(lt, s.tFan - 0.1, s.tAsk - 0.1, 0.25));
      s.lines.forEach((b, i) => {
        const t0 = s.tOne + i * 0.08, k = P(lt, t0, t0 + 1.3);
        b.flow(lt).draw(eOut(P(lt, t0 - 0.3, t0 + 0.5))).alpha(0.85 * (1 - z));
        s.tags[i].g.position.copy(b.at(eIO(k))); s.tags[i].g.rotation.set(0, lt * 3, 0); s.tags[i].show(k > 0 && k < 1 ? 1 : 0);
        s.fr[i].mb.set(P(lt, t0 + 1.2, t0 + 1.5), pulse(lt, t0 + 1.2, t0 + 1.9, 0.1));
      });
      s.ask.show(inn(lt, s.tAsk + 0.5) * (1 - P(lt, s.tW - 0.3, s.tW)));
      // 左：发帖时就拼好，读者打开直接看；右：读者打开，才一张张拼
      const slot = (c, r) => V(c ? 5.2 : -5.2, Y + 6.6 - r * 1.85, 10.6);
      const tOpen = s.tR + 0.5;
      [0, 1].forEach((c) => s.cols[c].forEach((card, r) => {
        const t0 = c ? tOpen + 0.3 + r * 0.45 : s.tW - 0.1 + r * 0.15, k = P(lt, t0, t0 + (c ? 0.7 : 0.5)), tgt = slot(c, r);
        const src = c ? V(16 - r * 6, Y + 9, -4) : V(-5.2, Y + 10, 8);
        card.g.position.copy(arcP(src, tgt, eIO(k), c ? 2 : 0.5)); card.g.rotation.set(0, c ? -0.12 : 0.12, 0); card.show(k > 0 ? eOut(k * 2) : 0);
      }));
      s.fr[6].b.at(0.1, Y + hop(P(lt, tOpen, tOpen + 0.5)) * 0.7, 2.2).face(0).tint(lt > tOpen + 0.3 ? C.ok : C.req).show(1);
      s.fr[7].b.at(0.1, Y + hop(P(lt, tOpen, tOpen + 0.5)) * 0.7, 2.2).face(0).tint(lt > tOpen + 1.9 ? C.ok : lt > tOpen ? PAL.amber : C.req).show(1);
      s.lw.show(inn(lt, s.tW - 0.1)); s.lr.show(inn(lt, s.tR - 0.1));
    },
  },

  // ───────── 写扩散：发帖时就推 ─────────
  push: {
    mood: 'action', stage: 'Option 1 · Fan-out on write', portrait: { view: { w: 1120 } },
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
      // 打开新闻流的读者：从自己的信箱里取出早已备好的一摞 ID
      const rd = place(K.root, bit({ color: C.req, scale: 1.3 }));
      const stack = [0, 1, 2].map(() => place(K.root, idTag(C.id, 1.5)));
      // 好友信箱：两排三列
      const MB = [0, 1, 2, 3, 4, 5].map((i) => { const x = 11 + (i % 2) * 3.6, z = -4.5 + Math.floor(i / 2) * 4.5; const m = place(K.root, mailbox(), x, Y, z); m.g.scale.setScalar(1.3); return { m, p: V(x, Y + 2.4, z) }; });
      const jobs = [0, 1, 2, 3, 4, 5].map(() => ({ tag: place(K.root, idTag()), n: place(K.root, node(PAL.cyan, 0.26)) }));
      const workers = [0, 1, 2].map(() => place(K.root, worker(PAL.lime)));
      const drop = MB.map(() => place(K.root, idTag()));
      const L = (t, x, y, z, c = '#e0e1ff', b = PAL.indigo, sz = 0.62) => place(K.root, label(t, { size: sz, color: c, border: b }), x, y, z);
      const lab = { g: L('Friend list', G0.x, Y - 0.2, 3.4), set: L('User settings', FX, Y + 3.0, -5, AMB_TXT, PAL.amber), q: L('Message queue', 2, Y - 0.3, 2.4, '#cff6ff', PAL.cyan), w: L('Workers', 8.2, Y + 2.8, 2.4, OK_TXT, PAL.lime), mb: L('Feed cache', 12.8, Y + 4.8, -6.5, AMB_TXT, PAL.amber), body: L('Post body · stored once', 1.5, Y + 5.2, -6.5, '#ffe0f4', PAL.pink) };
      const mute = [place(K.root, label('Muted', { size: 0.58, color: RED_TXT, bg: RED_BG, border: PAL.red })), place(K.root, label('Blocked', { size: 0.58, color: RED_TXT, bg: RED_BG, border: PAL.red }))];
      const only = place(K.root, label('✓ One post ID per friend', { size: 0.7, color: OK_TXT, bg: OK_BG, border: PAL.lime }), 12.8, Y + 6.6, 0);
      const rdL = place(K.root, label('✓ List ready · 1 read', { size: 0.7, color: OK_TXT, bg: OK_BG, border: PAL.lime }), 12.4, Y + 5.9, 7.2);
      const tG = K.say('fetch the friend list'), tF = K.say('Filter out anyone muted'), tQ = K.say('Then put the tasks on'), tW = K.say('Workers pick them up'), tId = K.say('write a post ID'), tNo = K.say('When a reader opens the app'), tPush = K.say('When reads far outnumber');
      const good = [0, 1, 3, 4, 6, 7];
      const J = good.map((fi, i) => { const tIn = tQ - 0.4 + i * 0.5, tOut = tIn + 2.2, w = i % 3; return { fi, tIn, tOut, w, tDrop: tOut + 0.9 }; });
      return { G0, author, fr, edges, gpad, bad, FX, fring, fsheet, set, Q, body, rd, stack, rdL, MB, jobs, workers, drop, lab, mute, only, J, tG, tF, tQ, tW, tId, tNo, tPush };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, -10], [s.tF - 0.6, -10], [s.tF + 1.2, -5], [s.tQ + 0.5, 1], [s.tW + 0.6, 8], [s.tNo - 0.8, 8], [s.tNo + 0.6, 11], [s.tPush + 0.4, 12.8], [d, 12.8]]);
      const dist = keys(lt, [[0, 19], [s.tF + 1.2, 20], [s.tW + 0.6, 24], [s.tNo - 0.8, 26], [s.tNo + 0.6, 24], [s.tPush, 25], [d, 28]]);
      K.cam.orbit([tx, 2.6, keys(lt, [[0, -0.5], [s.tNo - 0.8, -0.5], [s.tNo + 0.6, 3]])], keys(lt, [[0, -8], [d, 6]]), keys(lt, [[0, 18], [s.tPush, 28]]), dist, 36);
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
      s.J.forEach((j, i) => {
        const jb = s.jobs[i], k = P(lt, j.tIn, j.tOut);
        const qp = V(lerp(-2.2, 6.2, k), Y + 0.9, 0);
        const carry = lt > j.tOut && lt < j.tDrop;
        if (lt < j.tIn || lt > j.tDrop) { jb.tag.show(0); jb.n.show(0); }
        else {
          let p = qp;
          if (carry) { const kk = eIO(P(lt, j.tOut, j.tDrop)); p = arcP(V(6.8, Y + 2.0, 0), s.MB[i].p, kk, 2); }
          jb.tag.g.position.copy(p).add(V(-0.25, carry ? 1.5 : 0.1, 0)); jb.tag.g.rotation.set(0, 0.2, 0); jb.tag.show(eBack(P(lt, j.tIn, j.tIn + 0.3)));
          jb.n.g.position.copy(p).add(V(0.45, carry ? 0.9 : 0.25, 0)); jb.n.show(carry ? 0 : eBack(P(lt, j.tIn, j.tIn + 0.3)));
        }
        // 信箱收下小票：投进去的 ID 浮在上方
        const got = lt > j.tDrop; s.MB[i].m.set(P(lt, j.tDrop, j.tDrop + 0.3), pulse(lt, j.tDrop, j.tDrop + 0.6, 0.1));
        s.drop[i].g.position.copy(s.MB[i].p).add(V(0, 0.9 + Math.sin(lt * 2 + i) * 0.08, 0)); s.drop[i].g.rotation.set(0, Math.sin(lt + i) * 0.3, 0); s.drop[i].show(got ? eBack(P(lt, j.tDrop, j.tDrop + 0.35)) : 0);
      });
      // 工作进程：扛着小票走到信箱，再折返
      s.workers.forEach((b, w) => {
        const home = V(8.0, Y, -2.6 + w * 2.6); let pos = home.clone(), look = V(0, Y, home.z), busy = 0;
        s.J.forEach((j, i) => {
          if (j.w !== w || lt < j.tOut) return;
          const dst = s.MB[i].p.clone().add(V(-1.2, 0, 0.2)).setY(Y);
          if (lt < j.tDrop) { pos = home.clone().lerp(dst, eIO(P(lt, j.tOut, j.tDrop))); look = dst; busy = 1; }
          else { const k = eIO(P(lt, j.tDrop, j.tDrop + 0.55)); pos = dst.clone().lerp(home, k); look = k < 1 ? home : V(0, Y, home.z); busy = k < 1 ? 1 : 0; }
        });
        b.g.position.set(pos.x, Y + (busy ? hop((lt * 3.4) % 1) * 0.2 : 0), pos.z); b.g.rotation.y = Math.atan2(look.x - pos.x, look.z - pos.z); b.work(lt, busy); b.show(0.95 * eBack(P(lt, s.tQ - 0.6, s.tQ)));
      });
      // ④ 只写 ID，不复制正文
      s.body.g.rotation.set(0, Math.sin(lt * 0.6) * 0.2, 0); s.body.show(1);
      // ⑤ 读者打开：只读自己那一份
      s.rd.at(13.0, Y + hop(P(lt, s.tNo, s.tNo + 0.5)) * 0.7, 7.2).look(lt < s.tNo + 0.6 ? 11 : 14, lt < s.tNo + 0.6 ? 4.5 : 20).tint(lt > s.tNo + 1.2 ? C.ok : C.req, 0.35).show(eBack(P(lt, s.tNo - 0.9, s.tNo - 0.4)));
      s.stack.forEach((t, i) => { const k = P(lt, s.tNo + 0.4 + i * 0.15, s.tNo + 1.1 + i * 0.15); t.g.position.copy(arcP(s.MB[4].p, V(13.0, Y + 4.6 - i * 0.8, 7.2), eIO(k), 1.2)); t.g.rotation.set(0, 0.1, 0); t.show(k > 0 ? 1 : 0); });
      s.rdL.show(eOut(P(lt, s.tNo + 1.2, s.tNo + 1.6)));
      s.only.show(eOut(P(lt, s.tId - 0.2, s.tId + 0.3)) * (1 - P(lt, s.tNo - 0.6, s.tNo - 0.2)));
      const L = s.lab; L.g.show(eOut(P(lt, s.tG - 0.3, s.tG + 0.2))); L.set.show(eOut(P(lt, s.tF - 0.3, s.tF + 0.2)) * (1 - P(lt, s.tId - 0.6, s.tId - 0.2))); L.q.show(eOut(P(lt, s.tQ - 0.3, s.tQ + 0.2))); L.w.show(eOut(P(lt, s.tW - 0.3, s.tW + 0.2)) * (1 - P(lt, s.tNo, s.tNo + 0.4))); L.mb.show(eOut(P(lt, s.tW + 0.5, s.tW + 1)) * (1 - P(lt, s.tId - 0.5, s.tId - 0.2))); L.body.show(eOut(P(lt, s.tId - 0.5, s.tId)) * (1 - P(lt, s.tNo + 0.4, s.tNo + 0.8)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tPush - 0.2, s.tPush + 0.4)) * fadeOut(lt, d);
      costCard(H, 'FAN-OUT ON WRITE', 'Many writes, fast reads', H.COL.amber, 0.8, 0.1, a);
    },
  },


  // ───────── 首领：百万粉丝（写放大） ─────────
  amp: {
    mood: 'action', stage: 'Problem · A million followers',
    build(K) {
      // 普通用户的小岛：一圈邻居
      const RX = -38, RZ = 40, RYo = 3;
      place(K.root, island({ r: 7, seed: 51, tiles: true }), RX, RYo, RZ);
      const reg = place(K.root, bit({ color: C.req, scale: 1.3 }));
      const nb = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, x = RX + Math.cos(a) * 4.8, z = RZ + Math.sin(a) * 4.8; const h = cottage({ s: 0.6 }); place(K.root, h, x, RYo + Y, z); h.g.rotation.y = Math.atan2(RX - x, RZ - z); return { h, p: V(x, RYo + Y + 1.9, z) }; });
      const nTags = nb.map(() => place(K.root, idTag()));
      const regL = place(K.root, label('Ordinary user · hundreds of writes', { size: 0.62, color: OK_TXT, bg: OK_BG, border: PAL.lime }), RX, RYo + Y + 4.2, RZ);
      // 大 V 的岛：舞台 + 一望无际的读者小屋
      place(K.root, island({ r: 36, seed: 52, deco: false, top: 0x2a4a58 }), 0, 0, 0);
      const stage = mesh(new THREE.CylinderGeometry(3.6, 4.2, 2.4, 8), mat(0x3a2f6a, { rough: 0.4, clearcoat: 0.8, flat: true })); stage.position.set(0, Y + 1.2, 0); K.root.add(stage);
      const stRim = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.08, 8, 8), glowMat(PAL.amber, 2.2)); stRim.rotation.x = Math.PI / 2; stRim.position.set(0, Y + 2.4, 0); K.root.add(stRim);
      const celeb = place(K.root, bit({ color: C.star, scale: 2.4 })); celeb.g.add(crown());
      const field = houseField(K.root, 7, 34, 1.75);
      const front = place(K.root, ring(8, { color: PAL.amber, w: 0.35, k: 2.6 }), 0, Y + 0.05, 0);
      const fly = Array.from({ length: 36 }, () => place(K.root, idTag(C.id, 1.4)));
      const cnt = place(K.root, label('Writes 0 / 1M', { size: 1.0, color: '#ffffff', bg: 'rgba(60,8,20,0.9)', border: PAL.red, font: MONO }), 0, Y + 9.5, 0);
      const post = place(K.root, postCard({ img: PAL.pink, s: 1.0 }));
      const idleL = place(K.root, label('Dark: inactive · wasted work', { size: 0.8, color: '#e3d0ff', bg: 'rgba(40,16,80,0.9)', border: PAL.indigo }), 0, Y + 5.5, 24);
      return { idleL, RX, RZ, RYo, reg, nb, nTags, regL, celeb, stRim, field, front, fly, cnt, post,
        tReg: K.say('An ordinary user has'), tDone: K.say('done in no time'), tBoss: K.say('But what about a million followers'), tOne: K.say('When this author'), tPost: K.say('publishes one post'), tUpd: K.say('a million feeds have to be updated'), tAmp: K.say('That is write amplification'), tWaste: K.say('Worse still'), tIdle: K.say('haven\'t opened the app in ages') };
    },
    update(s, lt, d, K) {
      const sw = eIO(P(lt, s.tBoss - 0.4, s.tBoss + 2.2));
      const A = { t: [s.RX, s.RYo + 2, s.RZ], az: -20, el: 32, dist: 30 }, B = { t: [0, 2, 0], az: 8, el: keys(lt, [[s.tBoss, 30], [d, 44]]), dist: keys(lt, [[s.tBoss, 60], [s.tUpd, 78], [d, 92]]) };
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
      s.celeb.at(0, Y + 2.4 + hop(P(lt, s.tPost - 0.3, s.tPost + 0.3)) * 0.8, 0).face(0.3 + Math.sin(lt) * 0.2).tint(C.star, 0.16).show(1);
      s.post.g.position.set(0, Y + 7.6 + Math.sin(lt * 2) * 0.1, 0); s.post.g.rotation.set(0, lt * 0.8, 0); s.post.show(eBack(P(lt, s.tPost - 0.2, s.tPost + 0.3)));
      const wv = P(lt, s.tPost + 0.3, s.tAmp + 0.4), R = lerp(7, 35, Math.pow(wv, 0.8));
      s.field.paint(lt > s.tPost + 0.3 ? R : 0, lt, eOut(P(lt, s.tIdle - 0.6, s.tIdle + 0.4)));
      s.idleL.show(eOut(P(lt, s.tIdle - 0.2, s.tIdle + 0.3)));
      s.front.g.visible = wv > 0 && wv < 1; s.front.g.scale.setScalar(R / 8); s.front.color(PAL.amber, 2.6);
      const frac = wv <= 0 ? 0 : (R * R - 49) / (35 * 35 - 49);
      s.cnt.set(`Writes ${fmt(1e6 * clamp(frac))} / 1M`, wv >= 1 ? '#ffb3bd' : '#ffffff'); s.cnt.show(eOut(P(lt, s.tOne, s.tOne + 0.5)));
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
      H.card(1330, 330, 530, { tag: 'WRITE AMPLIFICATION', title: '1 post → 1M writes', lines: [['More followers, more writes', H.COL.ink], ['House count is illustrative', H.COL.mute]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 首领施压：扇出任务积压 ─────────
  backlog: {
    mood: 'action', stage: 'Problem · Queue backlog',
    build(K) {
      const F = fanWorld(K);
      const apis = [0, 1, 2].map((i) => place(K.root, tower({ w: 1.9, d: 1.9, h: 2.8, color: 0x4a4a6a, light: 0x9aa3c7, seed: 90 + i, roof: false }), -3.6 + i * 2.6, Y, 8.4));
      const lapi = tag(K.root, '+3 API servers · no help', 'name', 0.6, -1.0, Y - 0.5, 10.4);
      const lclk = tag(K.root, '', 'warn', 0.6, 5.2, Y - 0.1, 2.0);
      const usr = place(K.root, bit({ color: C.req, scale: 1.3 })), ucard = place(K.root, postCard({ img: PAL.cyan, s: 0.6 }));
      const lusr = tag(K.root, 'Ordinary posts wait too', 'info', 0.62, -10.4, Y - 0.4, 6.0);
      return { ...F, apis, lapi, lclk, usr, ucard, lusr, T: { post: K.say('All those writes', -0.6), hs: K.say('Say the workers', -0.2), s0: K.say('but thirty thousand arrive', -0.2), s1: K.say('six hundred thousand pile up', 0.2), api: K.say('If you only add', 0), rise: K.say('the backlog keeps growing', -0.4), late: K.say('Ordinary users further back', -0.2) } };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.fx.mood(0xff2244, 0.25 + 0.3 * P(lt, T.s0, T.s1));
      K.cam.set([lerp(-3, 3, p), lerp(17, 16, p), lerp(31, 32, p)], [lerp(1.5, 2.6, p), 2.0, 1.4], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      const sim = lt < T.s0 ? 0 : lt < T.api ? 60 * eIO(P(lt, T.s0, T.s1)) : 60 + 24 * P(lt, T.api + 0.5, d - 0.5), n = Math.floor(sim);
      showPile(s, Math.min(90, n), lt, P(lt, T.s0, T.s1));
      s.lpile.set(`Backlog ${n * 10}K`); s.lpile.show(inn(lt, T.s0));
      s.lclk.set(sim < 60.01 ? `Second ${Math.round(sim)} (sped up)` : 'After 1 min · still growing'); s.lclk.show(inn(lt, T.s0) * (1 - P(lt, T.late - 0.5, T.late - 0.1)));
      flowPackets(s, lt, { t0: T.post, dt: 0.2, divert: (k) => k % 3 === 2 && lt > T.s0 - 0.5, toPile: s.pileTop(Math.min(90, n)) });
      s.cel.at(-11, Y + 1.0, -1).face(Math.PI / 2).tint(C.star, 0.16).squash(1 + 0.06 * Math.sin(lt * 8)).show(1);
      runWorkers(s, lt, 0); s.cache.fill(0.6);
      s.lw.show(inn(lt, T.hs)); s.lcache.show(1 - P(lt, T.hs - 0.3, T.hs)); s.lq.show(1); s.lcel.show(1);
      s.apis.forEach((a, i) => { const k = eBack(P(lt, T.api + i * 0.2, T.api + 0.6 + i * 0.2)); a.g.visible = k > 0.02; a.g.scale.set(1, Math.max(0.01, k), 1); });
      s.lapi.show(inn(lt, T.api + 0.6));
      const u = eBack(P(lt, T.late, T.late + 0.5));
      s.usr.at(-11.4, Y, 4.2).look(-8, -1).tint(PAL.cyan).squash(1 + 0.05 * Math.sin(lt * 5)).show(u); s.ucard.g.position.set(-11.4, Y + 2.2 + Math.sin(lt * 2) * 0.08, 4.2); s.ucard.g.rotation.set(0, 0.3, 0); s.ucard.show(u); s.lusr.show(inn(lt, T.late + 0.2));
    },
    hud(s, lt, d, H) {
      const T = s.T, out = fadeOut(lt, d), a = inn(lt, T.hs) * out;
      if (a <= 0) return;
      H.panel(1400, 500, 470, 290, { accent: H.COL.red, a });
      H.txt('Example numbers', 1422, 540, { size: 22, weight: 800, color: H.COL.red, a });
      H.statBar(1422, 636, 424, 'Process 20K/s', 0.6, { color: H.COL.cyan, a, size: 24 });
      H.statBar(1422, 590, 424, 'Arrive 30K/s', 0.9, { color: H.COL.red, a: a * inn(lt, T.s0), size: 24 });
      const b = inn(lt, T.s1 - 1.2) * out;
      H.txt('(30K − 20K) × 60 s', 1422, 700, { size: 28, weight: 700, a: b });
      H.txt('= 600K backlog', 1422, 750, { size: 32, weight: 800, color: H.COL.red, a: b });
    },
  },

  // ───────── 装备二：读扩散 ─────────
  pull: {
    mood: 'calm', stage: 'Option 2 · Fan-out on read',
    build(K) {
      const me = islet(K.root, 0, 0, 0, { seed: 61, r: 4.6, face: 0, who: C.req, top: 0x2f5e70 });
      const R = 15, ang = [-150, -100, -50, 50, 100, 150].map((a) => a * Math.PI / 180);
      const fr = ang.map((a, i) => { const x = Math.sin(a) * R, z = Math.cos(a) * R * 0.8 - 2; const is = islet(K.root, x, -0.8 + rnd(i + 3) * 1.2, z, { seed: 62 + i, face: Math.atan2(-x, -z), who: C.req, house: [0x55488a, 0x3f5a8a, 0x6a4a7a][i % 3] }); const c = place(K.root, postCard({ img: [PAL.lime, PAL.pink, PAL.amber, PAL.indigo, PAL.lime, PAL.pink][i], s: 0.7 })); return { is, c, home: is.W(-1.6, Y + 1.3, 1.2) }; });
      const sleep = islet(K.root, 23, -2.4, -14, { seed: 70, face: -1.2, who: PAL.indigo, top: 0x2a3a4a });
      const zzz = place(K.root, label('Inactive · no precompute', { size: 0.62, color: '#c9c8ff', border: PAL.indigo }), 23, Y + 1.6, -11);
      const beams = fr.map((f) => { const p0 = V(0, Y + 2.4, 0), p1 = f.home.clone(); const m = p0.clone().lerp(p1, 0.5); m.y += 3.5; const b = beam([p0, m, p1], { color: PAL.cyan, r: 0.07, k: 1.8 }); K.root.add(b.g); return b; });
      const copies = fr.map((f, i) => place(K.root, postCard({ img: [PAL.lime, PAL.pink, PAL.amber, PAL.indigo, PAL.lime, PAL.pink][i], s: 0.8 })));
      const rank = [3, 0, 4, 1, 5, 2]; // 合并后按时间排序的位置（示意）
      const only = place(K.root, label('Post stored · no push', { size: 0.62, color: '#ffe0f4', border: PAL.pink }));
      const spin = place(K.root, ring(2.6, { color: PAL.cyan, w: 0.18, k: 2.4 }), 0, Y + 0.05, 0);
      const cnt = place(K.root, label('', { size: 0.75, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan, font: MONO }), 0, Y + 13.4, 3.4);
      const srt = place(K.root, label('Merge · newest first', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), 0, Y + 9.9, 3.4);
      return { me, fr, sleep, zzz, beams, copies, rank, only, spin, cnt, srt,
        tStore: K.say('Publishing just stores the post'), tOpen: K.say('When you open your feed'), tFetch: K.say('the system fetches'), tMerge: K.say('then merges and sorts'), tIdle: K.say('For inactive users'), tCost: K.say('The cost'), tSlow: K.say('reading is slower') };
    },
    update(s, lt, d, K) {
      K.cam.orbit([keys(lt, [[0, -2], [s.tStore + 1.5, -4], [s.tFetch, 0], [s.tIdle - 0.5, 0], [s.tIdle + 0.5, 5], [s.tCost, 5], [s.tCost + 1, 8]]), 2.5, keys(lt, [[0, -4], [s.tStore + 1.5, -6], [s.tFetch, -1], [s.tIdle - 0.5, -1], [s.tIdle + 0.5, -4], [s.tCost + 1, -1]])], keys(lt, [[0, -16], [d, 10]]), keys(lt, [[0, 40], [s.tMerge, 44], [s.tIdle, 38], [s.tCost + 1, 42]]), keys(lt, [[0, 40], [s.tFetch, 42], [s.tMerge + 0.5, 34], [s.tIdle, 46], [s.tCost + 1, 42]]), 34);
      K.fx.dof(0.5, 0.28, 1.8);
      animIsles([s.me, ...s.fr.map((f) => f.is)], lt);
      s.sleep.b.at(0.1, Y, 1.3).blink(true).tint(PAL.indigo, 0.15).show(1); s.sleep.hs.light(0.05); s.sleep.mb.set(0, 0);
      s.zzz.show(eOut(P(lt, s.tIdle - 0.2, s.tIdle + 0.3)) * (1 - P(lt, s.tCost - 0.6, s.tCost - 0.2)));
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
      s.srt.show(eOut(P(lt, s.tMerge + 0.6, s.tMerge + 1.1)) * (1 - P(lt, s.tCost - 0.6, s.tCost - 0.2)));
      s.cnt.set(`Each open · ${reads} reads (example)`); s.cnt.show(eOut(P(lt, s.tFetch + 0.3, s.tFetch + 0.7)));
      s.me.b.at(0.1, Y + hop(P(lt, s.tOpen, s.tOpen + 0.5)) * 0.6, 1.3).face(0).tint(lt > s.tCost ? PAL.amber : C.req, 0.35);
    },
    hud(s, lt, d, H) {
      costCard(H, 'FAN-OUT ON READ', 'Cheap writes, slow reads', H.COL.cyan, 0.1, 0.2 + 0.6 * eOut(P(lt, s.tCost, s.tSlow + 0.5)), inn(lt, s.tCost) * fadeOut(lt, d));
    },
  },

  // ───────── 天平：成本放在写还是读 ─────────
  compare: {
    mood: 'calm', stage: 'Comparison · Same action', portrait: { view: { w: 1200 } },
    build(K) {
      place(K.root, island({ r: 17, seed: 81, tiles: true }), 0, 0, 0);
      const Ls = balance(K.root, -8.5, 0, { color: PAL.amber }), Rs = balance(K.root, 8.5, 0, { color: PAL.cyan });
      const T = [place(K.root, label('Push', { size: 0.95, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), -8.5, Y + 10.6, 0), place(K.root, label('Pull', { size: 0.95, color: '#cff6ff', border: PAL.cyan }), 8.5, Y + 10.6, 0)];
      const NB = 7;
      const stacks = [Ls, Rs].map(() => [0, 1].map((side) => Array.from({ length: NB }, () => place(K.root, crate(side ? PAL.cyan : PAL.amber)))));
      const panL = [Ls, Rs].map(() => [0, 1].map((side) => place(K.root, label(side ? 'Read' : 'Write', { size: 0.62, color: '#ffffff', bg: null }))));
      const nums = [Ls, Rs].map(() => [0, 1].map(() => place(K.root, label('', { size: 0.7, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo, font: MONO }))));
      const celeb = place(K.root, bit({ color: C.star, scale: 1.4 })); celeb.g.add(crown());
      const you = place(K.root, bit({ color: C.req, scale: 1.4 }));
      const S = { tC: K.say('A celebrity publishes one post'), tPW: K.say('Push writes a million times'), tLW: K.say('Pull writes just once'), tO: K.say('Now you open your feed once'), tPR: K.say('Push reads only your own'), tLR: K.say('Pull reads five hundred'), tE: K.say('One side is always heavy'), tR: K.say('If reads dominate'), tW: K.say('If writes dominate') };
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
          const txt = [['1M writes', '1 read'], ['1 write', '500 reads']][bi][side];
          s.nums[bi][side].g.position.set(pp.x, pp.y + 0.6 + n * 0.66 + 0.9, pp.z); s.nums[bi][side].set(txt, side ? '#cff6ff' : AMB_TXT); s.nums[bi][side].show(eOut(P(lt, t0 + 0.4, t0 + 0.8)));
        });
      });
      s.T.forEach((l, i) => l.show(eOut(P(lt, 2.6 + i * 0.3, 3.1 + i * 0.3))));
      const ce = pulse(lt, s.tC - 0.4, s.tO - 0.2, 0.3), yo = pulse(lt, s.tO - 0.2, d, 0.3);
      s.celeb.at(0, Y + hop((lt * 1.5) % 1) * 0.3, 1.2).face(0).tint(C.star, 0.16).show(ce);
      s.you.at(0, Y + hop((lt * 1.5) % 1) * 0.3, 1.2).face(0).tint(C.req).show(yo);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tE - 0.2, s.tE + 0.4)) * fadeOut(lt, d);
      H.panel(640, 236, 640, 190, { accent: H.COL.amber, a });
      H.txt('One side is heavy: check frequency', 960, 290, { size: 34, weight: 800, align: 'center', a });
      H.txt('Mostly reads → work on write', 960, 344, { size: 28, weight: 700, align: 'center', color: H.COL.amber, a: a * eOut(P(lt, s.tR - 0.2, s.tR + 0.2)) });
      H.txt('Mostly writes → work on read', 960, 392, { size: 28, weight: 700, align: 'center', color: H.COL.cyan, a: a * eOut(P(lt, s.tW - 0.2, s.tW + 0.2)) });
      H.txt('Example: author has 1M followers, you follow 500; boxes not to scale', 960, 872, { size: 22, weight: 600, align: 'center', color: H.COL.mute, a: eOut(P(lt, s.tPW, s.tPW + 0.5)) * fadeOut(lt, d) });
    },
  },

  // ───────── 反击：混合方案 ─────────
  hybrid: {
    mood: 'action', stage: 'Solution · Hybrid',
    build(K) {
      const me = islet(K.root, 0, 0, 6, { seed: 91, r: 4.8, face: 0.15, who: C.req, top: 0x2f5e70 });
      const n1 = islet(K.root, -16, -0.6, -2, { seed: 92, face: 1.0, who: C.req }), n2 = islet(K.root, -9, -1.2, -14, { seed: 93, face: 0.6, who: C.req, house: 0x3f5a8a });
      place(K.root, island({ r: 6.5, seed: 94, top: 0x4a2f4e }), 15, -0.4, -10);
      const cst = mesh(new THREE.CylinderGeometry(2.2, 2.6, 1.6, 8), mat(0x3a2f6a, { rough: 0.4, clearcoat: 0.8, flat: true })); cst.position.set(15, Y + 0.4, -10); K.root.add(cst);
      const celeb = place(K.root, bit({ color: C.star, scale: 1.8 })); celeb.g.add(crown());
      const fence = place(K.root, ring(6.0, { color: PAL.amber, w: 0.25, k: 2.4 }), 15, Y - 0.35, -10);
      const fenceL = place(K.root, label('Big account · no fan-out', { size: 0.62, color: AMB_TXT, bg: AMB_BG, border: PAL.amber }), 15, Y - 0.6, -3.6);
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
      const tl = ['2 min ago', '5 min ago · big account', '9 min ago'].map((t) => place(K.root, label(t, { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', font: MONO })));
      const win = place(K.root, burst({ color: PAL.lime, n: 30, spread: 4, up: 3 }), -4.6, Y + 5.2, 8.2);
      const once = place(K.root, label('1M writes → 1', { size: 0.72, color: OK_TXT, bg: OK_BG, border: PAL.lime }), 15, Y + 7.4, -10);
      return { once, me, n1, n2, celeb, fence, fenceL, cPost, push, pullB, tags, nCards, pCard, col, lPush, lPull, lMerge, tl, win,
        tN: K.say('When ordinary users post'), tC: K.say('For authors with a huge following'), tOnce: K.say('Store just one copy'), tOpen: K.say('When you open your feed'), tPull: K.say('then pull the latest posts'), tMerge: K.say('merge them'), tWin: K.say('become one again') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 * (1 - P(lt, s.tWin - 0.6, s.tWin + 1.0)));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([keys(lt, [[0, 0], [s.tC - 0.5, -2], [s.tC + 1, 6], [s.tOpen - 0.3, 6], [s.tOpen + 1, 0], [s.tPull + 0.3, 2], [d, 0]]), 3, keys(lt, [[0, -0.5], [s.tC + 1, -3.5], [s.tOpen + 1, 2], [d, 1]])], lerp(-10, 6, p), keys(lt, [[0, 32], [s.tOpen, 28], [d, 26]]), keys(lt, [[0, 43], [s.tOpen, 41], [s.tOpen + 1, 32], [s.tPull + 0.3, 40], [d, 38]]), 34);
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
      s.celeb.at(15, Y + 1.2 + hop(P(lt, s.tC, s.tC + 0.5)) * 0.8, -10).face(-0.6).tint(C.star, 0.16).show(1);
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
      s.once.show(eOut(P(lt, s.tWin - 0.6, s.tWin - 0.1)));
      s.win.play(P(lt, s.tWin - 0.3, s.tWin + 1.2));
      s.me.b.at(0.1, Y + hop(P(lt, s.tWin - 0.3, s.tWin + 0.3)) * 0.8, 1.3).tint(lt > s.tWin - 0.3 ? C.ok : C.req, 0.4);
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tOnce + 0.2, s.tOnce + 0.8)) * (1 - eIn(P(lt, s.tOpen + 0.6, s.tOpen + 1.0)));
      H.card(1330, 620, 530, { tag: 'HYBRID', title: 'Split by follower count', lines: [['Ordinary: push on post', H.COL.amber], ['Big: store once, get pulled', H.COL.cyan]], color: H.COL.amber, a, size: 25 });
    },
  },

  // ───────── 积压的两条出路 ─────────
  drain: {
    mood: 'action', stage: 'Solution · Drain the backlog',
    build(K) {
      const F = fanWorld(K);
      const lw3 = tag(K.root, '① Add workers', 'ok', 0.68, 8.8, Y + 3.7, 4.6);
      const store = place(K.root, silo({ r: 1.2, h: 2.4, color: C.star, layers: 2 }), -11, Y, -6.6);
      const lst = tag(K.root, '② Big accounts: one copy', 'ext', 0.62, -10.4, Y + 4.0, -6.6);
      const cPost = place(K.root, postCard({ img: PAL.pink, s: 0.6 }));
      const users = [0, 1, 2].map(() => place(K.root, bit({ color: C.req, scale: 1.0 })));
      const lusr = tag(K.root, 'Ordinary users · still push', 'info', 0.6, -10.2, Y - 0.4, 5.8);
      const win = place(K.root, burst({ color: PAL.lime, n: 34, spread: 5, up: 4 }), -1.5, Y + 2, -5.7);
      return { ...F, lw3, store, lst, cPost, users, lusr, win, T: { cap: K.say('add workers', -0.2), ca: K.say('provided the cache', -0.1), sw: K.say('The other is to change strategy', -0.1), less: K.say('the number of tasks drops', -0.1), as: K.say('Say arrivals fall to', -0.1), run: K.say('That backlog of six hundred thousand', -0.2), clr: K.say('cleared in one minute', 0.8), last: K.say('A backlog only shrinks', -0.1) } };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.fx.mood(0xff2244, 0.35 * (1 - P(lt, T.run, T.clr)));
      K.cam.set([lerp(3, -2, p), lerp(16, 17, p), lerp(31, 33, p)], [lerp(2, 0.6, p), 2.0, 1.2], 38);
      K.fx.dof(0.5, 0.3, 1.8);
      const k = eIO(P(lt, T.run, T.clr)), left = 60 * (1 - k);
      showPile(s, Math.ceil(left - 0.01), lt, left / 60);
      if (left < 0.5) { s.lpile.set('✓ Backlog cleared'); restyle(s.lpile, 'ok'); } else { s.lpile.set(`Backlog ${Math.round(left) * 10}K`); restyle(s.lpile, 'bad'); }
      s.lpile.show(1);
      // ① 第三台工作进程：处理能力 2 万 → 3 万；演示完撤掉，后面按原来的处理能力算
      const third = eBack(P(lt, T.cap, T.cap + 0.5)) * (1 - P(lt, T.sw - 0.2, T.sw + 0.2));
      runWorkers(s, lt, third);
      s.lw3.show(inn(lt, T.cap + 0.1) * (1 - P(lt, T.sw - 0.2, T.sw + 0.1)));
      s.lw.show(1); s.lw.set(third > 0.9 ? 'Workers · more capacity' : 'Workers · 20K updates/s');
      s.cache.fill(0.6); s.cache.color(PAL.amber, 2.2 + 2.2 * pulse(lt, T.ca, T.ca + 1.8, 0.3)); s.lcache.set(lt > T.ca && lt < T.sw - 0.2 ? 'Cache must keep up' : 'Feed cache'); s.lcache.show(inn(lt, T.ca) * (1 - P(lt, T.sw - 0.2, T.sw + 0.1)));
      // ② 大V不再推：帖子进自己的存储；传送带变稀
      const off = lt > T.sw + 0.5;
      flowPackets(s, lt, off ? { t0: T.sw + 0.6, dt: 0.6, color: PAL.cyan } : { t0: -6, t1: T.sw + 0.3, dt: 0.2, color: PAL.amber });
      s.cel.at(-11, Y + 1.0, -1).face(lt > T.sw ? Math.PI * 0.95 : Math.PI / 2).tint(C.star, 0.16).show(1);
      const ks = eBack(P(lt, T.sw - 0.1, T.sw + 0.4)); s.store.g.visible = ks > 0.02; s.store.g.scale.set(1, Math.max(0.01, ks), 1); s.store.fill(0.3 + 0.3 * P(lt, T.sw + 1.2, T.sw + 1.5));
      const kp = P(lt, T.sw + 0.4, T.sw + 1.3); s.cPost.g.position.copy(arcP(V(-11, Y + 3.6, -1), V(-11, Y + 2.8, -6.6), eIO(kp), 2)); s.cPost.g.rotation.set(0, kp * 5, 0); s.cPost.show(kp > 0 && kp < 1 ? 1 : 0);
      s.lst.show(inn(lt, T.sw + 0.4)); s.lcel.show(1 - P(lt, T.sw, T.sw + 0.3));
      s.users.forEach((u, i) => u.at(-11.6 + i * 1.5, Y + hop(((lt * 2 + i * 0.3) % 1 + 1) % 1) * 0.3, 3.4 + (i % 2) * 0.6).look(-7, -1).show(eBack(P(lt, T.less + i * 0.1, T.less + 0.4 + i * 0.1)))); s.lusr.show(inn(lt, T.less + 0.2));
      s.win.play(P(lt, T.clr - 0.1, T.clr + 1.3));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = inn(lt, T.as) * fadeOut(lt, d);
      if (a <= 0) return;
      const ar = lerp(0.9, 0.3, eIO(P(lt, T.as + 0.2, T.as + 1.0))), b = inn(lt, T.last) * fadeOut(lt, d);
      H.panel(1400, 420, 470, 250, { accent: H.COL.lime, a });
      H.txt('Example numbers', 1422, 460, { size: 22, weight: 800, color: H.COL.lime, a });
      H.statBar(1422, 510, 424, ar < 0.5 ? 'Arrive 10K/s' : 'Arrive 30K/s', ar, { color: ar < 0.5 ? H.COL.cyan : H.COL.red, a, size: 24 });
      H.statBar(1422, 556, 424, 'Process 20K/s', 0.6, { color: H.COL.lime, a, size: 24 });
      H.txt('Drains if process > arrive', 1422, 630, { size: 28, weight: 800, color: H.COL.amber, a: b });
    },
  },

  // ───────── 取舍：分界线画在哪 ─────────
  line: {
    mood: 'calm', stage: 'Trade-off · Where to draw the line',
    build(K) {
      const R = K.root; place(R, island({ r: 17, seed: 88, tiles: true }), 0, 0, 0);
      const HT = [0.9, 1.2, 1.6, 2.1, 2.8, 3.7, 5.2, 7.0, 9.0], X = (i) => -11.4 + i * 2.6, Z = -4;
      const pil = HT.map((h, i) => {
        const m = new THREE.MeshPhysicalMaterial({ color: 0x34366e, roughness: 0.4, clearcoat: 0.7, emissive: PAL.amber, emissiveIntensity: 0.2 });
        const b = mesh(new RoundedBoxGeometry(1.7, 1, 1.7, 3, 0.1), m); R.add(b);
        const em = glowMat(PAL.amber, 1.6), cap = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.1, 1.74), em); R.add(cap);
        const who = place(R, bit({ color: C.req, scale: 1.1 })); const cw = i >= 7 ? crown() : null; if (cw) who.g.add(cw);
        const l = place(R, label('Push', { size: 0.46, ...AMB }));
        return { h, b, m, cap, em, who, l, cw };
      });
      const sheetM = glowMat(PAL.white, 0.5, { opacity: 0.1, additive: true, side: THREE.DoubleSide }), edgeM = glowMat(PAL.white, 1.6);
      const line = new THREE.Group(); R.add(line);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(24.5, 4), sheetM); sh.rotation.x = -Math.PI / 2; line.add(sh);
      for (const z of [-2, 2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(24.5, 0.07, 0.07), edgeM); e.position.z = z; line.add(e); }
      const ll = place(R, label('The line', { size: 0.65, color: '#ffffff', border: PAL.white }));
      const ax = place(R, label('Authors · few to many followers (example)', { size: 0.58, color: '#e0e1ff', bg: 'rgba(14,16,44,0.8)' }), -1, Y + 0.1, 0);
      const why = [place(R, label('Inactive readers → pull', { size: 0.62, ...CYA }), X(2), Y + 5.3, Z + 1), place(R, label('Posts too often → pull', { size: 0.62, ...CYA }), X(4.7), Y + 7.2, Z + 1)];
      const rd = place(R, bit({ color: C.req, scale: 1.6 }));
      const bp = beam([[X(1), Y + 2.8, Z + 1], [-5, Y + 3.2, 2], [-1.2, Y + 1.4, 6.6]], { color: PAL.amber, r: 0.1, k: 1.8 }), bl = beam([[1.2, Y + 1.4, 6.6], [6, Y + 4.5, 2], [X(7), Y + 5.2, Z + 1.2]], { color: PAL.cyan, r: 0.1, k: 1.8 }); R.add(bp.g, bl.g);
      const lp = place(R, label('Push path', { size: 0.6, ...AMB }), -6.2, Y + 2.6, 4), lq = place(R, label('Pull path', { size: 0.6, ...CYA }), 6.6, Y + 3.4, 4), lm = place(R, label('Merge on read', { size: 0.65, color: '#ffffff', border: PAL.indigo }), 0, Y + 3.4, 7);
      const ok = place(R, label('✓ Plain push is enough', { size: 0.85, color: OK_TXT, bg: OK_BG, border: PAL.lime }), 0, Y + 6.0, Z);
      return { HT, X, Z, pil, line, sheetM, edgeM, ll, ax, why, rd, bp, bl, lp, lq, lm, ok,
        tLow: K.say('Draw it low'), tHigh: K.say('Draw it high'), tNot: K.say('don\'t just look at follower count'), tAct: K.say('How active the readers are'), tFreq: K.say('how often the author posts'), tCost: K.say('Hybrid has a cost too'), tTwo: K.say('two paths to maintain'), tMg: K.say('a more complex merge'), tSmall: K.say('If nobody has many') };
    },
    /** 分界线高度、每位作者推/拉、两项成本：update 和 hud 共用 */
    calc(s, lt) {
      const y = keys(lt, [[0, 4.4], [s.tLow - 0.2, 4.4], [s.tLow + 0.9, 1.9], [s.tHigh - 0.2, 1.9], [s.tHigh + 0.9, 7.9], [s.tNot - 0.3, 7.9], [s.tNot + 0.7, 4.4]]);
      const sm = eIO(P(lt, s.tSmall, s.tSmall + 1.0));
      const hs = s.HT.map((h, i) => lerp(h, 0.9 + (i % 3) * 0.35, sm));
      const pl = hs.map((h, i) => sm < 0.5 && (h > y || (i === 2 && lt > s.tAct + 0.3) || (i === 5 && lt > s.tFreq + 0.3)));
      const w = hs.reduce((a, h, i) => a + (pl[i] ? 0 : h), 0) / s.HT.reduce((a, h) => a + h, 0), r = pl.filter(Boolean).length / 9;
      return { y, sm, hs, pl, w, r };
    },
    update(s, lt, d, K) {
      const c = scenes.line.calc(s, lt), fr = eIO(P(lt, s.tCost - 0.3, s.tCost + 1.0));
      K.cam.orbit([lerp(1.8, 1.4, fr), lerp(4.6, 3.6, fr), lerp(-3, 0, fr)], keys(lt, [[0, -14], [s.tCost, 2], [d, 8]]), lerp(16, 24, fr), keys(lt, [[0, 34], [2, 32], [s.tCost, 32], [s.tCost + 1.3, 35]]), 38);
      K.fx.dof(0.5, 0.34, 1.6);
      s.pil.forEach((p, i) => {
        const g = eOut(P(lt, 0.2 + i * 0.08, 0.9 + i * 0.08)), h = Math.max(0.05, c.hs[i] * g), x = s.X(i), col = c.pl[i] ? PAL.cyan : PAL.amber;
        p.b.scale.y = h; p.b.position.set(x, Y + h / 2, s.Z); p.cap.position.set(x, Y + h, s.Z); p.m.color.set(c.pl[i] ? 0x1c6c8c : 0x9a6a1c); p.m.emissive.set(col); p.m.emissiveIntensity = 0.12; setGlow(p.em, col, 1.5);
        p.who.at(x, Y + h + 0.05 + hop(((lt * 1.2 + rnd(i)) % 1 + 1) % 1) * 0.15, s.Z).face(0).tint(p.cw && c.sm < 0.5 ? C.star : C.req, p.cw && c.sm < 0.5 ? 0.16 : 0.3).show(1); if (p.cw) p.cw.visible = c.sm < 0.5;
        p.l.set(c.pl[i] ? 'Pull' : 'Push', c.pl[i] ? CYA.color : AMB_TXT); p.l.L.border = c.pl[i] ? '#3ee8ff' : '#ffc24d'; p.l.L.bg = c.pl[i] ? 'rgba(14,16,44,0.82)' : AMB_BG;
        p.l.g.position.set(x, Y + h + 2.0 + (i >= 7 ? 0.4 : 0), s.Z); p.l.show(inn(lt, 1.2 + i * 0.06));
      });
      const la = inn(lt, 1.0) * (1 - c.sm); s.line.position.set(-1, Y + c.y, s.Z); s.line.visible = la > 0.01; s.sheetM.opacity = 0.09 * la; s.edgeM.transparent = true; s.edgeM.opacity = la;
      s.ll.g.position.set(-12.4, Y + c.y + 0.9, s.Z + 2); s.ll.show(la); s.ax.show(inn(lt, 0.8) * (1 - fr));
      s.why[0].show(inn(lt, s.tAct + 0.2) * (1 - fr)); s.why[1].show(inn(lt, s.tFreq + 0.2) * (1 - fr));
      const t = inn(lt, s.tTwo - 0.2), keep = 1 - c.sm;
      s.rd.at(0, Y + hop(((lt * 1.4) % 1 + 1) % 1) * 0.2, 7).face(0).tint(lt > s.tSmall + 1 ? C.ok : C.req, 0.35).show(eBack(P(lt, s.tCost, s.tCost + 0.5)));
      s.bp.flow(lt * 1.2).draw(t).alpha(1); s.bl.flow(-lt * 1.2).draw(t).alpha(keep);
      s.lp.show(t); s.lq.show(t * keep); s.lm.show(inn(lt, s.tMg - 0.2) * keep); s.ok.show(inn(lt, s.tSmall + 1.0));
    },
    hud(s, lt, d, H) {
      const a = inn(lt, 1.2) * fadeOut(lt, d), c = scenes.line.calc(s, lt);
      H.panel(1440, 250, 430, 170, { accent: H.COL.indigo, a });
      H.txt('Cost (example)', 1462, 292, { size: 24, weight: 800, a });
      H.statBar(1462, 342, 384, 'Writes', Math.max(0.05, c.w), { color: H.COL.amber, a, size: 25 });
      H.statBar(1462, 390, 384, 'Merge on read', c.r, { color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 适用范围：群聊、附近好友、通知 ─────────
  else: {
    mood: 'action', stage: 'Beyond news feeds',
    build(K) {
      const R = K.root;
      // A 百人小群
      const AX = -30, BX = 0, CX = 29, DX = 48;
      place(R, island({ r: 8.5, seed: 131, deco: false }), AX, 0, 0);
      const ga = boxField(R, Array.from({ length: 100 }, (_, i) => [AX - 4.5 + (i % 10), Y, -5.6 + Math.floor(i / 10)]), 0.62, 0.32);
      const sa = place(R, bit({ color: C.req, scale: 1.4 })), la = place(R, label('Group of 100: a copy each', { size: 0.75, color: OK_TXT, bg: OK_BG, border: PAL.lime }), AX, Y + 5.4, -2);
      // B 万人大群
      place(R, island({ r: 13, seed: 132, deco: false }), BX, 0, -2);
      const gb = boxField(R, Array.from({ length: 10000 }, (_, i) => [BX - 8.3 + (i % 100) * 0.168, Y, -10.8 + Math.floor(i / 100) * 0.168]), 0.115, 0.06);
      const sb = place(R, bit({ color: C.req, scale: 1.5 })), lb = place(R, label('', { size: 0.75, color: RED_TXT, bg: RED_BG, border: PAL.red }), BX, Y + 6.2, -5);
      const body = place(R, postCard({ img: PAL.pink, s: 1.5 })), lbody = place(R, label('Body stored once', { size: 0.7, color: '#ffe0f4', bg: 'rgba(60,10,48,0.88)', border: PAL.pink }), BX - 3, Y + 5.2, -2);
      const idx = place(R, silo({ r: 1.2, h: 2.4, color: PAL.cyan, layers: 3 }), BX + 4, Y, -2.2), lidx = place(R, label('Conversation index', { size: 0.7, ...CYA }), BX + 4, Y + 4.0, -2);
      // C 附近好友
      place(R, island({ r: 8.5, seed: 133, deco: false }), CX, 0, 0);
      const sc = place(R, bit({ color: C.req, scale: 1.5 })), fr = Array.from({ length: 40 }, (_, i) => { const a = i * 2.39996, r = 3.0 + 4.2 * Math.sqrt((i + 1) / 40); return [CX + Math.cos(a) * r, Y, Math.sin(a) * r]; });
      const gc = boxField(R, fr, 0.6, 0.4), fly = fr.map(() => place(R, packet(PAL.cyan, 0.26)));
      const lc = place(R, label('1 update → ~40 copies', { size: 0.75, ...CYA }), CX, Y + 5.0, 0), pulseR = place(R, ring(7.4, { color: PAL.cyan, w: 0.12, k: 1.8 }), CX, Y + 0.05, 0);
      // D 通知
      place(R, island({ r: 7, seed: 134, deco: false }), DX, 0, 1);
      const ev = place(R, tower({ w: 2.2, d: 2.2, h: 3.4, color: 0x33437e, seed: 77, roof: false }), DX, Y, -2.6);
      const ph = [0, 1, 2, 3].map((i) => { const p = place(R, phone(), DX - 4.2 + i * 2.8, Y, 2.6 - Math.abs(i - 1.5) * 0.6); p.g.scale.setScalar(0.75); return p; });
      const pk = ph.map(() => place(R, packet(PAL.amber, 0.4))), ld = place(R, label('1 event → many notifications', { size: 0.75, ...AMB }), DX, Y + 5.6, -1);
      return { AX, BX, CX, DX, ga, sa, la, gb, sb, lb, body, lbody, idx, lidx, sc, fr, gc, fly, lc, pulseR, ev, ph, pk, ld,
        tA: K.say('a group chat of a hundred'), tA1: K.say('writing a copy to every member\'s inbox'), tB: K.say('In a group of ten thousand'), tNo: K.say('that doesn\'t carry over'), tBody: K.say('Store the message body once'), tIdx: K.say('keep an index per conversation'), tC: K.say('Nearby friends'), t40: K.say('goes out to about'), tD: K.say('one event turning into') };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, s.AX + 3], [s.tA, s.AX], [s.tB - 0.5, s.AX], [s.tB + 0.7, s.BX], [s.tC - 0.5, s.BX], [s.tC + 0.6, s.CX], [s.tD - 0.5, s.CX], [s.tD + 0.6, s.DX]]);
      const dist = keys(lt, [[0, 34], [s.tA, 28], [s.tB - 0.5, 26], [s.tB + 0.7, 36], [s.tC - 0.5, 33], [s.tC + 0.6, 29], [s.tD - 0.5, 28], [s.tD + 0.6, 23]]);
      K.cam.orbit([tx, 2.4, -0.5], lerp(-8, 8, P(lt, 0, d)), keys(lt, [[0, 42], [s.tD - 0.5, 42], [s.tD + 0.6, 24]]), dist, 36);
      K.fx.dof(0.5, 0.36, 1.5);
      // A
      const ra = 12 * P(lt, s.tA1, s.tA1 + 1.6);
      s.ga.paint((i, p, c) => { c.copy(GC.off); if (Math.hypot(p[0] - s.AX, p[2] - 5.4) < ra) c.copy(GC.amber); });
      s.sa.at(s.AX, Y + hop(P(lt, s.tA1 - 0.4, s.tA1 + 0.1)) * 0.8, 5.8).face(Math.PI).show(1); s.la.show(inn(lt, s.tA1) * (1 - P(lt, s.tB - 0.3, s.tB + 0.1)));
      // B：先照搬（一片红），再改成只存一份 + 索引
      const rb = 20 * P(lt, s.tB + 0.3, s.tNo + 0.7), off = P(lt, s.tBody - 0.4, s.tBody + 0.1), on = P(lt, s.tIdx, s.tIdx + 0.5);
      s.gb.paint((i, p, c) => { c.copy(GC.off); if (off < 1 && Math.hypot(p[0] - s.BX, p[2] - 6.6) < rb) c.copy(GC.red).lerp(GC.off, off); if (on > 0 && rnd(i * 3 + Math.floor(lt * 2)) < 0.02) c.copy(GC.spark); });
      s.sb.at(s.BX, Y + hop(P(lt, s.tB, s.tB + 0.5)) * 0.8, 7.6).face(Math.PI).show(1);
      s.lb.set(`1 message → ${Math.round(10000 * clamp(rb / 18)).toLocaleString('en-US')} copies`); s.lb.show(inn(lt, s.tB + 0.2) * (1 - off));
      const kb = eBack(P(lt, s.tBody, s.tBody + 0.5)); s.body.g.position.set(s.BX - 3, Y + 2.6 + Math.sin(lt * 2) * 0.1, -2); s.body.g.rotation.set(0, 0.2, 0); s.body.show(kb); s.lbody.show(inn(lt, s.tBody + 0.1));
      const ki = eBack(P(lt, s.tIdx, s.tIdx + 0.5)); s.idx.g.visible = ki > 0.02; s.idx.g.scale.set(1, Math.max(0.01, ki), 1); s.idx.fill(0.6); s.lidx.show(inn(lt, s.tIdx + 0.1));
      const outB = 1 - P(lt, s.tC - 0.4, s.tC); if (outB < 1) { s.lbody.show(outB); s.lidx.show(outB); }
      // C
      const k40 = P(lt, s.t40 - 0.2, s.t40 + 0.9);
      s.sc.at(s.CX, Y + hop(P(lt, s.t40 - 0.6, s.t40 - 0.1)) * 0.8, 0).face(0.2).show(1);
      s.fly.forEach((p, i) => { const q = s.fr[i], k = eIO(k40); p.at([lerp(s.CX, q[0], k), Y + 1.4 + hop(k40) * 1.8 - k * 0.6, lerp(0, q[2], k)]).show(k40 > 0 && k40 < 1 ? 1 : 0); });
      s.gc.paint((i, p, c) => c.copy(k40 >= 1 ? GC.cyan : GC.off)); s.lc.show(inn(lt, s.t40 - 0.2) * (1 - P(lt, s.tD - 0.3, s.tD)));
      s.pulseR.show(clamp(0.1 + 0.9 * eOut(k40))); s.pulseR.g.visible = lt > s.tC - 0.5;
      // D
      s.ev.load(0.6 + 0.4 * pulse(lt, s.tD, s.tD + 1, 0.2));
      s.ph.forEach((p, i) => { const t0 = s.tD + 0.5 + i * 0.16, k = P(lt, t0, t0 + 0.7), w = p.g.position; s.pk[i].at([lerp(s.DX, w.x, eIO(k)), lerp(Y + 3.8, Y + 1.6, k) + hop(k) * 1.6, lerp(-2.6, w.z, k)]).show(k > 0 && k < 1 ? 1 : 0); p.set(k >= 1 ? 1 : 0, [PAL.amber]).ring(P(lt, t0 + 0.7, t0 + 1.4)); });
      s.ld.show(inn(lt, s.tD + 0.1));
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archi(K.root, { n: 9, seed: 3 });
      const tags = A.lines.map(() => place(K.root, idTag()));
      K.meta.stars[0].at = K.say('the work never goes away', -0.3); K.meta.stars[1].at = K.say('count the fan-out first', -0.3); K.meta.stars[2].at = K.say('push the small, pull the big', -0.3);
      return { A, tags };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, lerp(2, 5, p), 0], lerp(-20, 20, p), lerp(28, 36, p), lerp(70, 82, p), 34);
      K.fx.dof(0.5, 0.32, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      animIsles(s.A.isles, lt); s.A.office.blink(lt);
      s.A.lines.forEach((b, i) => {
        // 一部分推（琥珀，中心 → 信箱），一部分拉（青色，反向流）
        const pull = i % 3 === 2; b.color(pull ? PAL.cyan : PAL.amber).flow(pull ? -lt : lt).draw(1).alpha(0.8); const u = ((lt * 0.35 + i * 0.29) % 1 + 1) % 1;
        s.tags[i].g.position.copy(b.at(u)); s.tags[i].g.rotation.set(0, lt * 2, 0); s.tags[i].show(pulse(u, 0, 1, 0.12)); s.A.isles[i].mb.set(1, pulse(u, 0.9, 1, 0.04));
      });
    },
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
    band.setColorAt(i, new THREE.Color(0x10142a)); roof.setColorAt(i, new THREE.Color(0xffffff)); body.setColorAt(i, new THREE.Color(0xffffff));
  });
  for (const m of [body, roof, band]) { m.castShadow = false; m.receiveShadow = true; root.add(m); }
  const off = new THREE.Color(0x141a36), on = new THREE.Color(PAL.amber).multiplyScalar(1.6), hot = new THREE.Color(0xfff2c4).multiplyScalar(2.6), idle = new THREE.Color(0xa45cff).multiplyScalar(1.5), tmp = new THREE.Color();
  return {
    N,
    paint(R, lt, waste = 0) {
      for (let i = 0; i < N; i++) {
        const r = pts[i][2];
        if (r > R) tmp.copy(off); else { const k = clamp((R - r) / 2.5); tmp.copy(hot).lerp(on, k); tmp.multiplyScalar(0.85 + 0.15 * Math.sin(lt * 3 + i)); if (waste > 0 && rnd(i * 17 + 5) < 0.4) tmp.lerp(idle, waste); }
        band.setColorAt(i, tmp);
        const w = rnd(i * 17 + 5) < 0.4 ? waste : 0; tmp.setRGB(lerp(1, 0.16, w), lerp(1, 0.2, w), lerp(1, 0.5, w)); roof.setColorAt(i, tmp); body.setColorAt(i, tmp);
      }
      for (const m of [band, roof, body]) m.instanceColor.needsUpdate = true;
    },
  };
}

// ───────── 音效节拍 ─────────
scenes.why.cues = (K, s) => [[s.tPost, 'pop', 0.5], [s.tOne, 'whoosh', 0.5], ...[0, 2, 4, 6].map((i) => [s.tOne + 1.3 + i * 0.08, 'coin', 0.35]), [s.tFan, 'chime', 0.5], [s.tW, 'pop', 0.5], ...[0, 1, 2].map((i) => [s.tR + 1.3 + i * 0.45, 'tick', 0.5])];
scenes.push.cues = (K, s) => [[s.tG, 'chime', 0.5], [s.tF + 0.7, 'deny', 0.6], ...s.J.map((j) => [j.tIn, 'tick', 0.4]), ...s.J.map((j) => [j.tDrop, 'coin', 0.45]), [s.tNo + 1.1, 'pass', 0.5]];
scenes.amp.cues = (K, s) => [...s.nb.map((_, i) => [s.tReg + 0.95 + i * 0.14, 'coin', 0.3]), [s.tPost, 'rise', 0.7], [s.tPost + 0.4, 'rain', 0.7], [s.tUpd, 'rain', 0.6], [s.tAmp, 'impact', 0.8], [s.tIdle, 'deny', 0.5]];
scenes.backlog.cues = (K, s) => [[s.T.post, 'rain', 0.5], [s.T.s0 + 0.5, 'drop', 0.5], [s.T.s1 - 0.2, 'impact', 0.7], [s.T.api + 0.2, 'pop', 0.5], [s.T.rise, 'deny', 0.6], [s.T.late, 'tick', 0.5]];
scenes.pull.cues = (K, s) => [[s.tStore + 0.1, 'pop', 0.5], [s.tOpen, 'select', 0.5], ...[0, 1, 2, 3, 4, 5].map((i) => [s.tFetch + i * 0.42, 'packet', 0.4]), [s.tMerge, 'chime', 0.5], [s.tCost + 0.3, 'tick', 0.5]];
scenes.compare.cues = (K, s) => [[s.tPW + 0.2, 'drop', 0.6], [s.tLW + 0.2, 'clink', 0.5], [s.tPR + 0.2, 'clink', 0.5], [s.tLR + 0.2, 'drop', 0.6], [s.tE, 'chime', 0.5], [s.tR, 'select', 0.4], [s.tW, 'select', 0.4]];
scenes.hybrid.cues = (K, s) => [[s.tN + 1.3, 'coin', 0.5], [s.tN + 1.9, 'coin', 0.5], [s.tOnce, 'shield', 0.6], [s.tOpen + 0.5, 'pop', 0.5], [s.tPull, 'packet', 0.6], [s.tMerge, 'select', 0.6], [s.tWin, 'chime', 0.6]];
scenes.drain.cues = (K, s) => [[s.T.cap, 'rise', 0.5], [s.T.sw + 0.2, 'shield', 0.6], [s.T.less, 'packet', 0.5], [s.T.run, 'ff', 0.5], [s.T.clr, 'chime', 0.6]];
scenes.line.cues = (K, s) => [[s.tLow, 'whoosh', 0.4], [s.tHigh, 'whoosh', 0.4], [s.tAct + 0.3, 'select', 0.5], [s.tFreq + 0.3, 'select', 0.5], [s.tTwo, 'packet', 0.5], [s.tMg, 'tick', 0.5], [s.tSmall + 1, 'chime', 0.5]];
scenes.else.cues = (K, s) => [[s.tA1, 'coin', 0.5], [s.tB + 0.3, 'rain', 0.5], [s.tNo, 'deny', 0.5], [s.tBody, 'pop', 0.5], [s.tIdx, 'select', 0.5], [s.t40, 'packet', 0.5], ...[0, 1, 2, 3].map((i) => [s.tD + 1.2 + i * 0.16, 'tick', 0.5])];
