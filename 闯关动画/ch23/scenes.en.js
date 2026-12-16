// 第 23 关 · 分布式邮件服务「一封信的远征」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 23, title: 'Distributed Email Service', en: 'Distributed Email Service', quest: "One Letter's Journey",
  objectives: ['Open the outbound route', 'Bring mail home and store it', 'Searchable, with correct state'],
  stars: [{ word: 'Roles', sub: 'SMTP carries, HTTP manages' }, { word: 'Separation', sub: 'Body, files, index apart' }, { word: 'Shards', sub: 'Everything keyed by user' }],
  events: [
    { type: 'achieve', text: 'Gear: MX record', at: ['proto', 'finds Gmail', 0.2] },
    { type: 'boss', text: 'BOSS: The Backlog', at: ['backlog', 0.5] },
    { type: 'achieve', text: 'Gear: Exponential backoff', at: ['backlog', 'waiting longer each time', 0.4] },
    { type: 'defeat', text: 'The Backlog', at: ['backlog', 'no endless resending', 0.6] },
    { type: 'objective', idx: 0, at: ['backlog', 'vEnd', 0.3] },
    { type: 'achieve', text: 'Gear: Object storage', at: ['store', 'the database keeps just a reference', 0.3] },
    { type: 'achieve', text: 'Gear: Partition key user_id', at: ['shard', 'The partition key decides', 0.6] },
    { type: 'objective', idx: 1, at: ['shard', 'vEnd', 0.3] },
    { type: 'boss', text: 'BOSS: The Read Filter', at: ['views', 0.5] },
    { type: 'defeat', text: 'The Read Filter', at: ['views', 'an unread table', 0.8] },
    { type: 'warn', text: 'Write duty: move rows, dedupe events', at: ['views', 'if the same event arrives twice', -0.2] },
    { type: 'achieve', text: 'Gear: Async indexing via Kafka', at: ['search', 'into the index asynchronously', 0.6] },
    { type: 'objective', idx: 2, at: ['search', 'vEnd', 0.3] },
    { type: 'warn', text: 'SMTP accepted ≠ user read', at: ['levels', 'None of the first three', 0] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { smtp: PAL.amber, http: PAL.indigo, imap: PAL.cyan, dns: PAL.cyan, ok: PAL.lime, bad: PAL.red, db: PAL.indigo, obj: PAL.pink, cache: PAL.cyan };
const TAGC = {
  plain: ['#e8e6ff', 'rgba(14,16,44,0.82)', null], amber: ['#ffe7b0', 'rgba(40,30,8,0.88)', PAL.amber], red: ['#ffd1d6', 'rgba(80,10,24,0.88)', PAL.red],
  lime: ['#e6ffd6', 'rgba(20,60,20,0.86)', PAL.lime], indigo: ['#e0e1ff', 'rgba(24,22,70,0.88)', PAL.indigo], cyan: ['#d4f8ff', 'rgba(8,40,60,0.88)', PAL.cyan], pink: ['#ffe0f4', 'rgba(70,14,60,0.88)', PAL.pink],
};
const tag = (root, text, x, y, z, c = 'plain', size = 0.65, font = SANS) => { const [fg, bg, bd] = TAGC[c]; return place(root, label(text, { size, color: fg, bg, border: bd, font }), x, y, z); };
const arc = (a, b, k, h = 0) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
/** 分段路线：segs = [[t0, t1, from, to, 弧高]]；段与段之间停在上一段终点 */
function route(t, segs) {
  let p = segs[0][2];
  for (const [t0, t1, a, b, h = 0] of segs) { if (t < t0) return p; if (t < t1) return arc(a, b, eIO(P(t, t0, t1)), h); p = b; }
  return p;
}
/** 镜头关键帧：[[t, pos, tgt, fov?]] */
function camKeys(K, lt, ks) {
  const pos = keys(lt, ks.map((k) => [k[0], k[1]])), tgt = keys(lt, ks.map((k) => [k[0], k[2]])), fov = keys(lt, ks.map((k) => [k[0], k[3] ?? 34]));
  K.cam.set(pos, tgt, fov);
}
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 本章道具 ─────────
/** 信封：竖立，正面朝 +z；accent 是封口的发光色 */
function envelope({ color = PAL.amber, s = 1 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const pm = new THREE.MeshPhysicalMaterial({ color: 0xe9dcc4, roughness: 0.5, clearcoat: 0.5, emissive: 0xffe2a0, emissiveIntensity: 0.05 });
  inner.add(mesh(new RoundedBoxGeometry(1.2, 0.8, 0.1, 2, 0.05), pm));
  // 封口三角（正反两面）：颜色跟随 tint
  const sh = new THREE.Shape(); sh.moveTo(-0.58, 0.38); sh.lineTo(0.58, 0.38); sh.lineTo(0, -0.06); sh.closePath();
  const fm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, emissive: color, emissiveIntensity: 0.45, side: THREE.DoubleSide });
  for (const z of [0.056, -0.056]) { const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), fm); f.position.z = z; inner.add(f); }
  const sm = glowMat(color, 1.8); const seal = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), sm); seal.position.set(0, 0.0, 0.06); inner.add(seal);
  const h = halo(color, 1.5, 0.18); inner.add(h);
  inner.scale.setScalar(s);
  const o = {
    g, inner,
    at(x, y, z) { if (Array.isArray(x)) g.position.set(...x); else g.position.set(x, y, z); return o; },
    face(a = 0, tilt = 0) { inner.rotation.set(tilt, a, 0); return o; },
    show(v = 1) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; },
    tint(c, k = 0.45) { fm.color.set(c); fm.emissive.set(c); fm.emissiveIntensity = k; setGlow(sm, c, 1.8); h.material.color.set(c).multiplyScalar(0.18); return o; },
    paper(c = 0xe9dcc4, ei = 0.05, ec = 0xffe2a0) { pm.color.set(c); pm.emissive.set(ec); pm.emissiveIntensity = ei; return o; },
  };
  return o;
}
/** 附件：带发光束带的小箱子 */
function parcel(color = C.obj, s = 1) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const m = new THREE.MeshPhysicalMaterial({ color: 0x5a3a7a, roughness: 0.35, clearcoat: 1, emissive: color, emissiveIntensity: 0.3 });
  inner.add(mesh(new RoundedBoxGeometry(0.62, 0.62, 0.62, 2, 0.1), m));
  const bm = glowMat(color, 1.8);
  inner.add(new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.64), bm)); inner.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.64, 0.64), bm));
  inner.scale.setScalar(s);
  const o = { g, at(p) { g.position.set(...p); return o; }, spin(a) { inner.rotation.set(a * 0.4, a, 0); return o; }, show(v = 1) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; } };
  return o;
}
/** 灯塔（DNS）：顶灯 + 可转动的光锥；aim(a) 让光锥指向 (cos a, 0, -sin a) */
function lighthouse(color = PAL.amber) {
  const g = new THREE.Group(), H = 6;
  for (let i = 0; i < 4; i++) { const r0 = 1.15 - i * 0.12, r1 = 1.15 - (i + 1) * 0.12; const m = mesh(new THREE.CylinderGeometry(r1, r0, H / 4, 28), mat(i % 2 ? 0xc4546e : 0xe8e4f4, { rough: 0.5 })); m.position.y = H / 8 + (i * H) / 4; g.add(m); }
  const gal = mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.2, 28), mat(0x2b2846)); gal.position.y = H + 0.1; g.add(gal);
  const lm = glowMat(color, 2.0); const lb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), lm); lb.position.y = H + 0.65; g.add(lb);
  const roof = mesh(new THREE.ConeGeometry(0.85, 0.9, 16), mat(0x3a3d78, { rough: 0.4 })); roof.position.y = H + 1.55; g.add(roof);
  const rot = new THREE.Group(); rot.position.y = H + 0.65; g.add(rot);
  const cm = glowMat(color, 0.55, { opacity: 0.16, additive: true, side: THREE.DoubleSide });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.6, 11, 28, 1, true), cm); cone.rotation.z = Math.PI / 2; cone.position.x = 5.5; rot.add(cone);
  const o = { g, top: H + 0.65, aim(a) { rot.rotation.y = a; return o; }, lamp(k) { setGlow(lm, color, k); return o; }, beam(a) { cm.opacity = 0.16 * a; cone.visible = a > 0.01; return o; } };
  return o;
}
/** 笔记本电脑（网页客户端） */
function laptop(s = 1) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const base = mesh(new RoundedBoxGeometry(1.8, 0.12, 1.2, 2, 0.05), mat(0x2b2d5c, { rough: 0.35, clearcoat: 0.8 })); base.position.y = 0.06; inner.add(base);
  const lid = new THREE.Group(); lid.position.set(0, 0.1, -0.58); lid.rotation.x = -0.22; inner.add(lid);
  const lm = mesh(new RoundedBoxGeometry(1.8, 1.2, 0.08, 2, 0.05), mat(0x2b2d5c, { rough: 0.35, clearcoat: 0.8 })); lm.position.y = 0.6; lid.add(lm);
  const sm = glowMat(0x2a3a8a, 1.0); const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), sm); scr.position.set(0, 0.6, 0.045); lid.add(scr);
  inner.scale.setScalar(s);
  const o = { g, inner, glow(c, k = 1.0) { setGlow(sm, c, k); return o; } };
  return o;
}
/** 手机（在线用户） */
function phone(s = 1) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  inner.add(mesh(new RoundedBoxGeometry(1.6, 2.9, 0.24, 4, 0.26), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
  const sm = glowMat(0x1d2560, 1.0); const sc = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 2.55), sm); sc.position.z = 0.13; inner.add(sc);
  const nm = glowMat(PAL.lime, 1.6); const note = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.46, 0.04, 2, 0.08), nm); note.position.set(0, 0.75, 0.15); inner.add(note);
  inner.position.y = 1.45; inner.scale.setScalar(s);
  const o = { g, inner, note(k) { note.visible = k > 0.01; note.scale.set(1, Math.max(0.001, k), 1); return o; }, ring(k) { inner.rotation.z = k > 0 && k < 1 ? Math.sin(k * 44) * 0.1 * (1 - k) : 0; return o; } };
  o.note(0); return o;
}
/** worker 机器人：visor 朝 +z */
function worker(color = PAL.cyan) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const base = mesh(new RoundedBoxGeometry(1.7, 0.35, 1.5, 3, 0.12), mat(0x24264d, { rough: 0.5 })); base.position.y = 0.18; inner.add(base);
  const bm = mat(0x4a4f9a, { rough: 0.35, clearcoat: 0.9, shared: false });
  const body = mesh(new RoundedBoxGeometry(1.3, 1.4, 1.1, 4, 0.32), bm); body.position.y = 1.05; inner.add(body);
  const vm = glowMat(color, 2.0); const vis = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.32, 0.1, 2, 0.05), vm); vis.position.set(0, 1.25, 0.55); inner.add(vis);
  const ant = mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.6, 6), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); ant.position.y = 2.0; inner.add(ant);
  const bm2 = glowMat(color, 2.4); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), bm2); bulb.position.y = 2.36; inner.add(bulb);
  const arms = [-1, 1].map((sx) => { const a = mesh(new RoundedBoxGeometry(0.22, 0.7, 0.22, 2, 0.08), bm); a.position.set(sx * 0.78, 1.0, 0.1); inner.add(a); return a; });
  const o = {
    g, inner,
    visor(c, k = 2.0) { setGlow(vm, c, k); setGlow(bm2, c, k + 0.4); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    work(t, on = 1) { arms[0].rotation.x = Math.sin(t * 9) * 0.6 * on; arms[1].rotation.x = -Math.sin(t * 9) * 0.6 * on; return o; },
    hot(k) { bm.color.set(0x4a4f9a).lerp(new THREE.Color(0x8a2a3a), clamp(k)); inner.rotation.z = Math.sin(k * 30) * 0.04 * k; return o; },
  };
  return o;
}
/** 队列传送带：沿 +x，起点在局部原点 */
function belt(len, color, w = 2.0) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const base = mesh(new RoundedBoxGeometry(len, 0.4, w, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); base.position.set(len / 2, 0.2, 0); inner.add(base);
  const rm = glowMat(color, 1.5);
  for (const sz of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.07), rm); r.position.set(len / 2, 0.42, sz * (w / 2 - 0.02)); inner.add(r); }
  const N = Math.round(len / 0.75), sm = glowMat(color, 0.8), st = [];
  for (let k = 0; k < N; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, w - 0.3), sm); m.position.y = 0.41; inner.add(m); st.push(m); }
  const o = {
    g, len,
    flow(t, v = 0.9) { st.forEach((m, k) => { m.position.x = 0.2 + ((((k * 0.75 + t * v) % (len - 0.4)) + (len - 0.4)) % (len - 0.4)); }); return o; },
    color(c, kk = 1.5) { setGlow(rm, c, kk); setGlow(sm, c, kk * 0.55); return o; },
  };
  return o;
}
/** Object storage：一座码满箱子的仓库，fill(k) 控制箱子数 */
function warehouse({ nx = 3, nz = 2, ny = 3, color = C.obj, cell = 1.05 } = {}) {
  const g = new THREE.Group();
  const W = nx * cell + 0.7, D = nz * cell + 0.7;
  const base = mesh(new RoundedBoxGeometry(W, 0.4, D, 3, 0.12), mat(0x24264d, { rough: 0.5 })); base.position.y = 0.2; g.add(base);
  const em = glowMat(color, 1.5);
  for (const [lw, ld, x, z] of [[W, 0.07, 0, D / 2], [W, 0.07, 0, -D / 2], [0.07, D, W / 2, 0], [0.07, D, -W / 2, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.07, ld), em); e.position.set(x, 0.42, z); g.add(e); }
  const cm = new THREE.MeshPhysicalMaterial({ color: 0x5a3a7a, roughness: 0.35, clearcoat: 1, emissive: color, emissiveIntensity: 0.26 });
  const crates = [];
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const c = mesh(new RoundedBoxGeometry(cell - 0.12, cell - 0.12, cell - 0.12, 2, 0.1), cm); c.position.set((x - (nx - 1) / 2) * cell, 0.4 + cell / 2 + y * cell, (z - (nz - 1) / 2) * cell); g.add(c); crates.push(c);
  }
  const o = { g, top: 0.4 + ny * cell, fill(k) { const n = Math.round(clamp(k) * crates.length); crates.forEach((c, i) => (c.visible = i < n)); return o; }, glow(k) { cm.emissiveIntensity = k; return o; } };
  return o;
}
/** 书架 / 查询表：沿 x 的一排格子，slot(i) 返回格子中心的局部 x */
function shelf(n, color, { gap = 0.9, d = 1.5 } = {}) {
  const g = new THREE.Group(), L = n * gap + 0.5;
  const base = mesh(new RoundedBoxGeometry(L, 0.34, d, 3, 0.1), mat(0x24264d, { rough: 0.5, clearcoat: 0.5 })); base.position.y = 0.17; g.add(base);
  const back = mesh(new RoundedBoxGeometry(L, 1.5, 0.16, 3, 0.06), mat(0x2b2d5c, { rough: 0.45 })); back.position.set(0, 0.9, -d / 2 + 0.08); g.add(back);
  const em = glowMat(color, 1.6);
  const e1 = new THREE.Mesh(new THREE.BoxGeometry(L, 0.07, 0.07), em); e1.position.set(0, 0.36, d / 2); g.add(e1);
  const e2 = new THREE.Mesh(new THREE.BoxGeometry(L, 0.07, 0.07), em); e2.position.set(0, 1.66, -d / 2 + 0.16); g.add(e2);
  const o = { g, L, slot: (i) => -L / 2 + 0.25 + gap / 2 + i * gap, color(c, k = 1.6) { setGlow(em, c, k); return o; } };
  return o;
}
/** 分区日志轨道（Kafka）：n 格，偏移量 start + i */
function rail(n, { cell = 1.4, w = 1.9, start = 0, color = PAL.cyan } = {}) {
  const g = new THREE.Group(), L = (n - 1) * cell;
  const base = mesh(new RoundedBoxGeometry(L + cell + 0.3, 0.36, w, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); base.position.set(L / 2, 0.18, 0); g.add(base);
  const em = glowMat(color, 1.5);
  for (const z of [w / 2, -w / 2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(L + cell + 0.3, 0.06, 0.06), em); e.position.set(L / 2, 0.37, z); g.add(e); }
  const pads = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x2f3270, roughness: 0.4, clearcoat: 0.8, emissive: color, emissiveIntensity: 0.12 });
    const p = mesh(new RoundedBoxGeometry(cell - 0.18, 0.14, w - 0.9, 2, 0.05), m); p.position.set(i * cell, 0.42, -0.3); g.add(p); pads.push(m);
  }
  const tex = canvasTex(n * 128, 64, (x, W, H) => {
    x.clearRect(0, 0, W, H); x.font = '700 34px "SF Mono",Menlo,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(225,232,255,0.95)';
    for (let i = 0; i < n; i++) x.fillText(String(start + i), i * 128 + 64, 34);
  });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(n * cell, cell / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  pl.rotation.x = -Math.PI / 2; pl.position.set(L / 2, 0.375, w / 2 - 0.34); g.add(pl);
  const o = { g, n, cell, start, x: (off) => (off - start) * cell, pad(i, c = color, k = 0.12) { if (pads[i]) { pads[i].emissive.set(c); pads[i].emissiveIntensity = k; } return o; } };
  return o;
}
/** 数据包：小立方体 + 光晕 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const m = glowMat(color, 2.2); g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m)); const h = halo(color, s * 4, 0.7); g.add(h);
  const o = { g, at(p) { g.position.set(...p); return o; }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; }, color(c) { setGlow(m, c, 2.2); h.material.color.set(c).multiplyScalar(0.7); return o; } };
  return o;
}
/** 护盾穹顶（幂等去重） */
function dome(color = PAL.amber, r = 2.2) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 12, 64), glowMat(color, 2.2)); t.rotation.x = Math.PI / 2; g.add(t);
  const sp = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(color, 0.6, { opacity: 0.14, additive: true, side: THREE.DoubleSide })); g.add(sp);
  return { g, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return this; } };
}
/** 扫描环（垃圾邮件 / 病毒检查） */
function scanRing(color = PAL.lime, r = 1.1) {
  const g = new THREE.Group(); const m = glowMat(color, 1.8);
  const t1 = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 8, 48), m); g.add(t1);
  const t2 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, 0.04, 8, 48), m); g.add(t2);
  return { g, spin(t) { t1.rotation.set(t * 2.1, t * 1.3, 0); t2.rotation.set(-t * 1.7, 0, t * 2.4); return this; }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return this; }, color(c) { setGlow(m, c, 1.8); return this; } };
}

// ───────── 共用：两岛邮路全景（片头、认路、通关） ─────────
const SA = [-17.5, -1], SB = [17.5, -5];          // 两台邮件服务器
const FA = [-17.5, Y + 4.5, 1.2], FB = [17.5, Y + 4.5, -2.8]; // 服务器正面的收发口
function mailWorld(K, { seed = 23 } = {}) {
  const R = K.root;
  place(R, island({ r: 8.5, seed, top: 0x2f4f7a }), -16, 0, 2);
  place(R, island({ r: 8.5, seed: seed + 4, top: 0x2c5e58 }), 16, 0, -2);
  place(R, island({ r: 3.8, seed: seed + 2, top: 0x3b4f72, deco: false }), 0, -2, -13);
  const sA = place(R, tower({ h: 7.5, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 231 }), SA[0], Y, SA[1]);
  const sB = place(R, tower({ h: 7.5, w: 3.4, d: 3.4, color: 0x2f5a6e, seed: 232 }), SB[0], Y, SB[1]);
  const deco = [[-12.5, -2.5, 4.5, 2.4, 0x463a7e], [-21, 3.5, 3.6, 2.2, 0x33437e], [21.5, -0.5, 4.2, 2.4, 0x2f3c74], [12.5, -7, 3.4, 2.2, 0x3a3570]].map(([x, z, h, w, c], i) => place(R, tower({ h, w, d: w, color: c, seed: 240 + i }), x, Y, z));
  const lh = place(R, lighthouse(PAL.amber), 0, Y - 2, -13);
  const alice = place(R, bit({ scale: 1.4 }), -13.5, Y, 5.5), bob = place(R, bit({ scale: 1.4 }), 13, Y, 2);
  const lap = place(R, laptop(1.3), 17.2, Y, 2.4); lap.g.rotation.y = -0.5;
  const smtp = beam([FA, [-10, Y + 12, 0], [0, Y + 14.5, -2], [10, Y + 12, -3], FB], { color: C.smtp, r: 0.1, k: 1.7 });
  const dns = beam([[-17.5, Y + 6.5, -1], [-9, Y + 8, -8], [-1, Y + 4.8, -12.6]], { color: C.dns, r: 0.06, k: 1.4 });
  const al = beam([[-13.5, Y + 1.2, 5.5], [-15.7, Y + 3.2, 3.2], FA], { color: C.smtp, r: 0.07, k: 1.5 });
  const imap = beam([FB, [15.5, Y + 3.2, -0.2], [13, Y + 1.2, 2]], { color: C.imap, r: 0.07, k: 1.5 });
  const http = beam([[18.6, Y + 4.5, -2.8], [18.6, Y + 3, 0.2], [17.2, Y + 1.4, 2.3]], { color: C.http, r: 0.07, k: 1.5 });
  for (const b of [smtp, dns, al, imap, http]) R.add(b.g);
  const nA = tag(R, 'Outlook mail server', SA[0], Y + 10.4, SA[1], 'indigo', 0.62), nB = tag(R, 'Gmail mail server', SB[0], Y + 10.4, SB[1], 'cyan', 0.62);
  const nL = tag(R, 'DNS', 0, Y + 6.6, -13, 'plain', 0.6, MONO);
  const nAl = tag(R, 'Alice', -13.5, Y + 2.6, 5.5, 'plain', 0.6), nBo = tag(R, 'Bob', 13, Y + 2.6, 2, 'plain', 0.6);
  return { sA, sB, deco, lh, alice, bob, lap, smtp, dns, al, imap, http, nA, nB, nL, nAl, nBo };
}
function worldIdle(w, lt, { names = 1 } = {}) {
  for (const t of [w.sA, w.sB, ...w.deco]) t.blink(lt);
  w.alice.at(-13.5, Y + hop((lt * 0.9) % 1) * 0.12, 5.5).face(0.3).tint(PAL.cyan).show(1);
  w.bob.at(13, Y + hop((lt * 0.9 + 0.5) % 1) * 0.12, 2).face(-0.2).tint(PAL.cyan).show(1);
  for (const n of [w.nA, w.nB, w.nL, w.nAl, w.nBo]) n.show(names);
}
const IDLE = (t) => -1.4 + t * 0.55;
const nearAng = (a, ref) => a + Math.PI * 2 * Math.round((ref - a) / (Math.PI * 2));

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const w = mailWorld(K);
      const env = [0, 1, 2, 3].map(() => place(K.root, envelope({ s: 1.5 })));
      return { w, env };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 14, p), lerp(28, 20, p), lerp(46, 42, p)], [lerp(-6, -4, p), lerp(4, 5, p), -2], 34);
      K.fx.dof(0.5, 0.28, 2.0);
      worldIdle(s.w, lt, { names: 0 });
      s.w.lh.aim(IDLE(lt)).beam(1).lamp(2.0);
      s.w.smtp.draw(1).flow(lt * 0.8); s.w.dns.draw(0); s.w.al.draw(0); s.w.imap.draw(0); s.w.http.draw(0);
      s.env.forEach((e, i) => { const u = (lt * 0.13 + i * 0.25) % 1, q = s.w.smtp.at(u); e.at(q.x, q.y + 0.7, q.z).face(0, Math.sin(lt * 2 + i) * 0.1).tint(C.smtp).show(Math.min(eOut(u * 10), 1 - P(u, 0.92, 1))); });
    },
  },

  // ───────── 认路：SMTP / MX / IMAP / HTTP ─────────
  proto: {
    mood: 'calm', stage: 'Route Map · How Mail Travels',
    build(K) {
      const w = mailWorld(K);
      const env = place(K.root, envelope({ s: 1.6 }));
      const q = place(K.root, packet(C.dns, 0.45)), r = place(K.root, packet(C.dns, 0.45));
      const T = { w: K.say('writes a letter', -0.4), s: K.say('hits send'), mx: K.say('MX record', -0.9), f: K.say('finds Gmail'), sm: K.say('hands the letter over'), bob: K.say('Bob fetches'), div: K.say('Remember the split'), sv: K.say('servers talk to each other'), http: K.say('our web client uses HTTP', -0.6) };
      const lb = {
        smtp: tag(K.root, 'SMTP', 0, Y + 16.4, -2, 'amber', 0.8, MONO),
        mx: tag(K.root, 'MX: gmail.com → Gmail inbound server', 0, Y - 3.4, -10.5, 'cyan', 0.6),
        imap: tag(K.root, 'IMAP / POP', 14.6, Y + 5.2, -0.4, 'cyan', 0.62, MONO),
        http: tag(K.root, 'HTTP · web client', 19.6, Y + 4.4, 1.2, 'indigo', 0.62),
      };
      return { w, env, q, r, T, lb };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      camKeys(K, lt, [
        [0, [-4, 10, 22], [-15, 3, 0]], [T.mx - 0.4, [-5, 10, 21], [-15, 3, 0]], [T.mx + 1.3, [-3, 15, 22], [-8, 4, -6]], [T.sm - 0.3, [-3, 15, 22], [-8, 4, -6]],
        [T.sm + 2.0, [3, 20, 36], [1, 6, -3]], [T.bob - 0.1, [7, 12, 23], [14, 3, -1]], [T.div + 0.6, [7, 12, 23], [14, 3, -1]], [T.div + 3.0, [9, 28, 54], [8, 4, -3]], [d, [8, 29, 56], [8, 4, -3]],
      ]);
      K.fx.dof(0.5, 0.26, 2.0);
      worldIdle(w, lt);
      // 灯塔：平时转圈；收到查询后，光锥转向 Gmail
      const aB = Math.atan2(-(SB[1] + 13), SB[0]), t0 = T.mx + 0.9, idle0 = IDLE(t0);
      w.lh.aim(lt < t0 ? IDLE(lt) : lerp(idle0, nearAng(aB, idle0), eIO(P(lt, t0, T.f + 0.2)))).beam(1).lamp(2.0 + 1.2 * pulse(lt, t0 - 0.1, t0 + 0.6, 0.15));
      w.al.draw(eOut(P(lt, T.w, T.s))).flow(lt);
      w.dns.draw(eOut(P(lt, T.mx - 0.3, T.mx + 0.3))).flow(lt).alpha(1 - P(lt, T.bob, T.bob + 0.8));
      w.smtp.draw(eOut(P(lt, T.sm - 0.4, T.sm + 1.0))).flow(lt * 0.8);
      w.imap.draw(eOut(P(lt, T.bob - 0.2, T.bob + 0.4))).flow(lt);
      w.http.draw(eOut(P(lt, T.http - 0.2, T.http + 0.4))).flow(lt);
      w.lap.glow(lt > T.http + 0.4 ? C.http : 0x2a3a8a, lt > T.http + 0.4 ? 1.5 : 1.0);
      // DNS 查询包：去、回
      const qk = P(lt, T.mx, T.mx + 0.9), rk = P(lt, T.f - 0.5, T.f + 0.4);
      const qp = w.dns.at(qk), rp = w.dns.at(1 - rk);
      s.q.at([qp.x, qp.y, qp.z]).show(qk > 0 && qk < 1 ? 1 : 0); s.r.at([rp.x, rp.y, rp.z]).show(rk > 0 && rk < 1 ? 1 : 0);
      // 信：Alice → Outlook → (SMTP) → Gmail → Bob
      const head = [-13.5, Y + 2.6, 5.5], bobH = [13, Y + 2.6, 2];
      let p, v = eBack(P(lt, T.w, T.w + 0.4)), col = C.smtp;
      if (lt < T.sm) p = route(lt, [[T.s, T.s + 1.2, head, FA, 1.5]]);
      else if (lt < T.sm + 2.4) { const u = eIO(P(lt, T.sm, T.sm + 2.4)), q = w.smtp.at(u); p = [q.x, q.y + 0.75, q.z]; }
      else { p = route(lt, [[T.bob + 0.2, T.bob + 1.4, FB, bobH, 1.5]]); col = lt > T.bob ? C.imap : C.smtp; v *= 1 - P(lt, T.bob + 1.3, T.bob + 1.7); }
      s.env.at(p).face(0, Math.sin(lt * 2) * 0.08).tint(col).show(v);
      if (lt > T.bob + 1.3 && lt < T.bob + 2.2) w.bob.at(13, Y + hop(P(lt, T.bob + 1.3, T.bob + 2.0)) * 1.2, 2).tint(PAL.lime, 0.5);
      s.lb.smtp.show(eOut(P(lt, T.sm + 0.4, T.sm + 1.0)));
      s.lb.mx.show(pulse(lt, T.f - 0.2, T.sm + 0.5, 0.3));
      s.lb.imap.show(eOut(P(lt, T.bob + 0.2, T.bob + 0.7)));
      s.lb.http.show(eOut(P(lt, T.http + 0.3, T.http + 0.8)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.div - 0.2, T.div + 0.4)) * fadeOut(lt, d);
      const lines = [['SMTP: server to server', H.COL.amber]];
      if (lt > T.sv + 1.6) lines.push(['IMAP / POP: native clients fetch', H.COL.cyan]);
      if (lt > T.http) lines.push(['HTTP: our web client', H.COL.indigo]);
      H.card(1450, 300, 430, { tag: 'PROTOCOLS', title: 'Who handles what', lines, color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 任务一：发信邮路 ─────────
  send: {
    mood: 'action', stage: 'Mission 1 · Outbound Route',
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 31, tiles: true }), 0, 0, 0);
      place(R, island({ r: 5, seed: 33, top: 0x2c5e58, deco: false }), 31, -3, -7);
      const far = place(R, tower({ h: 5, w: 2.8, d: 2.8, color: 0x2f5a6e, seed: 331 }), 31, Y - 3, -8);
      const user = place(R, bit({ scale: 1.3 }), -14.5, Y, 2.5);
      const lap = place(R, laptop(1.2), -13, Y, 0.2); lap.g.rotation.y = 0.5;
      const lb = place(R, gate({ w: 4.2, h: 3.8, color: PAL.cyan }), -9.5, Y, 1.5); lb.g.rotation.y = Math.PI / 2 - 0.75;
      const web = place(R, tower({ h: 4.6, w: 2.8, d: 2.6, color: 0x3b3f82, seed: 311 }), -5, Y, -1.6);
      const chk = place(R, scanRing(PAL.cyan, 1.0), -5, Y + 1.7, 1.6);
      const ws = place(R, warehouse({ nx: 3, nz: 2, ny: 2 }), -5, Y, -8.5);
      const qMain = place(R, belt(9, C.smtp), -1.5, Y, 1.5), qErr = place(R, belt(5.5, C.bad, 1.8), -1.5, Y, 6.5);
      const wk = place(R, worker(PAL.lime), 9.6, Y, 1.5); wk.g.rotation.y = -Math.PI / 2;
      const scan = place(R, scanRing(PAL.lime, 1.15), 9.6 - 1.6, Y + 2.6, 1.5);
      const sent = place(R, shelf(5, PAL.lime, { gap: 0.8 }), 9.6, Y, -6); sent.g.rotation.y = -0.35;
      const out = beam([[8.8, Y + 2.6, 1.5], [16, Y + 8, -1], [24, Y + 6, -5], [31, Y - 0.2, -6.4]], { color: C.smtp, r: 0.08, k: 1.6 }); R.add(out.g);
      const T = {
        lb: K.say('The request hits the load balancer'), lim: K.say('rate-limits heavy senders'), chk: K.say('basic checks', -0.6), pass: K.say('Mail that passes'), att: K.say('carrying only a reference'), fail: K.say('Mail that fails'),
        wk: K.say('An SMTP outgoing worker'), scan: K.say('scans for spam'), out: K.say('delivers it'), sent: K.say('saves a copy to Sent'),
      };
      const env = place(R, envelope({ s: 1.5 })), att = place(R, parcel(C.obj, 1.1)), big = place(R, envelope({ s: 2.2 })), copy = place(R, envelope({ s: 1.1 }));
      const flood = [0, 1, 2, 3].map(() => place(R, envelope({ s: 1.2 })));
      const ref = place(R, packet(C.obj, 0.3));
      const L = {
        lb: tag(R, 'LB · rate limit', -9.5, Y - 0.2, 5.2, 'cyan', 0.6), web: tag(R, 'Web server · checks', -5, Y - 0.2, 4.6, 'indigo', 0.6),
        ws: tag(R, 'Object storage', -5, Y + 3.6, -8.5, 'pink', 0.6), qm: tag(R, 'Outgoing queue', 3.5, Y + 0.2, -0.6, 'amber', 0.6), qe: tag(R, 'Error queue', 1.3, Y - 0.2, 8.6, 'red', 0.6),
        wk: tag(R, 'SMTP outgoing worker', 10.2, Y - 0.2, 4.4, 'lime', 0.6), scan: tag(R, 'Spam / virus scan', 8, Y + 4.6, 1.5, 'lime', 0.55), sent: tag(R, 'Sent', 9.6, Y + 2.6, -6, 'lime', 0.6),
        far: tag(R, 'Recipient mail server', 31, Y + 4.2, -8, 'plain', 0.6), lim: tag(R, '✕ Rate-limited', -9.5, Y + 5.4, 1.5, 'red', 0.65), big: tag(R, '✕ Over size limit', -1.5, Y + 3.2, 6.5, 'red', 0.6),
        ref: tag(R, 'Reference only', 0, 0, 0, 'pink', 0.5),
      };
      // 主信的路线
      const S0 = [-14.5, Y + 2.4, 2.5], G = [-9.5, Y + 1.5, 1.5], WEB = [-5, Y + 1.7, 1.6], Q0 = [-0.8, Y + 1.0, 1.5], Q1 = [6.3, Y + 1.0, 1.5], SC = [8.0, Y + 2.6, 1.5];
      const envSegs = [[T.lb - 0.9, T.lb + 0.3, S0, G, 1.4], [T.lb + 0.3, T.lb + 1.3, G, WEB, 0.4], [T.pass - 0.1, T.pass + 0.8, WEB, Q0, 1.2], [T.pass + 0.8, T.wk - 0.2, Q0, Q1, 0], [T.wk - 0.2, T.scan, Q1, SC, 1.0]];
      const bigSegs = [[T.chk - 2.2, T.chk - 1.0, S0, G, 1.4], [T.pass + 0.6, T.pass + 1.6, G, WEB, 0.4], [T.fail - 0.1, T.fail + 0.8, WEB, [-0.8, Y + 1.3, 6.5], 1.2], [T.fail + 0.8, T.fail + 3.6, [-0.8, Y + 1.3, 6.5], [3.0, Y + 1.3, 6.5], 0]];
      return { far, user, lap, lb, web, chk, ws, qMain, qErr, wk, scan, sent, out, T, env, att, big, copy, flood, ref, L, envSegs, bigSegs, WEB, SC };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      camKeys(K, lt, [
        [0, [-10, 17, 24], [-10, 1.5, 1]], [T.lim + 1.0, [-9, 17, 24], [-9, 1.5, 1]], [T.chk + 0.6, [-5, 17, 25], [-4, 1.5, 0.5]], [T.fail - 0.3, [-1, 18, 27], [-1, 1.5, 2]],
        [T.wk, [5, 17, 25], [5, 1.5, 0.5]], [T.out - 0.3, [8, 16, 24], [8, 2, 0]], [T.out + 1.4, [14, 19, 32], [16, 2, -3]], [d, [6, 30, 42], [6, 0, -1]],
      ]);
      K.fx.dof(0.5, 0.26, 2.0);
      s.far.blink(lt); s.web.blink(lt);
      s.user.at(-14.5, Y + hop((lt * 1.2) % 1) * 0.15, 2.5).face(Math.PI / 2).tint(PAL.cyan).show(1);
      s.lap.glow(PAL.cyan, 1.0 + 0.5 * pulse(lt, T.lb - 1.0, T.lb, 0.2));
      s.qMain.flow(lt); s.qErr.flow(lt, 0.6);
      // 主信
      const pe = route(lt, s.envSegs), atWeb = lt > T.lb + 1.3 && lt < T.pass;
      const gone = P(lt, T.out, T.out + 1.6);
      let pm = pe;
      if (lt > T.out) { const q = s.out.at(eIO(gone)); pm = [q.x, q.y + 0.3, q.z]; }
      s.env.at(pm).face(0, Math.sin(lt * 2.4) * 0.08).tint(lt > T.scan + 0.8 ? PAL.lime : C.smtp).show(eBack(P(lt, T.lb - 1.0, T.lb - 0.6)) * (1 - P(gone, 0.85, 1)));
      // 附件：跟着信，到 Web 服务器后飞进Object storage
      const tA = T.att - 0.3, from = route(tA, s.envSegs), WS = [-5, Y + 2.8, -8.5];
      const ap = lt < tA ? [pe[0] + 0.95, pe[1] - 0.2, pe[2] + 0.2] : arc([from[0] + 0.95, from[1] - 0.2, from[2] + 0.2], WS, eIO(P(lt, tA, tA + 1.1)), 3.5);
      s.att.at(ap).spin(lt * 1.5).show(eBack(P(lt, T.lb - 1.0, T.lb - 0.6)) * (1 - P(lt, tA + 1.0, tA + 1.3)));
      s.ws.fill(lt > tA + 1.1 ? 1 : 5 / 6).glow(0.26 + 0.6 * pulse(lt, tA + 1.0, tA + 1.8, 0.2));
      s.ref.at([pm[0] + 0.8, pm[1] - 0.35, pm[2] + 0.15]).show(lt > tA + 0.3 && gone < 0.85 ? 1 : 0);
      L.ref.g.position.set(pm[0] + 0.9, pm[1] - 1.05, pm[2] + 0.2); L.ref.show(pulse(lt, tA + 0.3, T.fail + 0.5, 0.25));
      // 校验扫描
      s.chk.spin(lt).show(atWeb || (lt > T.pass + 1.6 && lt < T.fail) ? 1 : 0).color(lt > T.pass + 1.6 ? PAL.red : PAL.cyan);
      // 超大的信：进Error queue
      const pb = route(lt, s.bigSegs), bad = lt > T.fail - 0.4;
      s.big.at(pb).face(0, 0).tint(bad ? PAL.red : C.smtp).paper(bad ? 0xf0b8c0 : 0xe9dcc4, 0.05, bad ? 0xff8090 : 0xffe2a0).show(eBack(P(lt, T.chk - 2.4, T.chk - 2.0)) * (1 - P(lt, T.fail + 3.4, T.fail + 3.9)));
      L.big.g.position.set(pb[0], pb[1] + 1.9, pb[2]); L.big.show(pulse(lt, T.fail, T.fail + 3.6, 0.25));
      // 过量发信：被闸门弹回
      let gOpen = pulse(lt, T.lb - 0.3, T.lb + 0.6, 0.15) + pulse(lt, T.chk - 1.3, T.chk - 0.7, 0.15), red = 0;
      s.flood.forEach((e, i) => {
        const t0 = T.lim - 1.1 + i * 0.28, k = lt - t0; if (k < 0) { e.show(0); return; }
        const hit = 0.9; let p;
        if (k < hit) p = arc([-14.5, Y + 2.4, 2.5 + (i - 1.5) * 0.4], [-10.6, Y + 1.6, 1.5 + (i - 1.5) * 0.7], k / hit, 1.2);
        else { const kk = k - hit; p = [-10.6 - eOut(P(kk, 0, 0.8)) * 2.6, Y + 1.6 + hop(P(kk, 0, 0.8)) * 1.2 - P(kk, 0.8, 1.4) * 1.2, 1.5 + (i - 1.5) * 0.7 + eOut(P(kk, 0, 0.8)) * 1.4]; red = Math.max(red, pulse(kk, 0, 0.6, 0.1)); }
        e.at(p).face(0.4, 0).tint(k > hit ? PAL.red : C.smtp).show(eBack(P(k, 0, 0.3)) * (1 - P(k, hit + 1.0, hit + 1.5)));
      });
      s.lb.open(Math.min(1, gOpen) * 0.9).lamp(red > 0.1 ? PAL.red : PAL.lime).color(red > 0.1 ? PAL.red : PAL.cyan);
      L.lim.show(pulse(lt, T.lim - 0.2, T.lim + 2.6, 0.25));
      // worker 扫描
      const scanning = lt > T.scan - 0.1 && lt < T.out + 0.2;
      s.wk.work(lt, scanning ? 1 : 0.15).visor(lt > T.scan + 0.8 ? PAL.lime : PAL.cyan);
      s.scan.spin(lt).show(scanning ? eBack(P(lt, T.scan - 0.1, T.scan + 0.3)) : 0).color(lt > T.scan + 0.8 ? PAL.lime : PAL.amber);
      s.out.draw(eOut(P(lt, T.out - 0.4, T.out + 0.4))).flow(lt);
      // Sent：副本飞进书架
      const SL = [9.6 + Math.cos(0.35) * s.sent.slot(2), Y + 0.85, -6 + Math.sin(0.35) * s.sent.slot(2)];
      s.copy.at(arc(s.SC, SL, eIO(P(lt, T.sent, T.sent + 1.1)), 2.5)).face(-0.35, 0).tint(PAL.lime).show(lt > T.sent ? 1 : 0);
      s.sent.color(PAL.lime, 1.6 + 1.2 * pulse(lt, T.sent + 1.0, T.sent + 1.8, 0.2));
      // 名牌
      const on = (t) => eOut(P(lt, t - 0.3, t + 0.3));
      L.lb.show(on(T.lb)); L.web.show(on(T.chk)); L.ws.show(on(T.att)); L.qm.show(on(T.pass)); L.qe.show(on(T.fail)); L.wk.show(on(T.wk)); L.scan.show(pulse(lt, T.scan, T.out + 0.6, 0.25)); L.sent.show(on(T.sent)); L.far.show(on(T.out));
    },
  },

  // ───────── 首领：发信积压 ─────────
  backlog: {
    mood: 'boss', stage: 'Boss · The Backlog',
    build(K) {
      const R = K.root;
      place(R, island({ r: 12, seed: 41, top: 0x4a2f4e }), -8, 0, 0);
      place(R, island({ r: 7, seed: 43, top: 0x2c5e58 }), 17, -1, -6);
      const tw = place(R, tower({ h: 6.5, w: 3.4, d: 3.4, color: 0x2f5a6e, seed: 431 }), 19, Y - 1, -7);
      const gt = place(R, gate({ w: 4.6, h: 4.2, color: PAL.red }), 12.6, Y - 1, -5.2); gt.g.rotation.y = Math.PI / 2;
      const q = place(R, belt(14, C.smtp, 2.2), -18, Y, 0);
      const wks = [0, 1, 2, 3].map((i) => { const w = place(R, worker(PAL.cyan), -1.2, Y, -3 + i * 2); w.g.rotation.y = Math.PI / 2; return w; });
      const slots = Array.from({ length: 16 }, () => place(R, envelope({ s: 1.15 })));
      const shots = Array.from({ length: 10 }, () => place(R, envelope({ s: 1.1 })));
      const fx = Array.from({ length: 10 }, (_, i) => place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.6, seed: 50 + i })));
      const retry = place(R, envelope({ s: 1.4 })), perm = place(R, envelope({ s: 1.4 }));
      const timer = place(R, ring(1.2, { color: PAL.amber, w: 0.14, k: 2.2 }), 1.6, Y + 0.05, 5.6);
      const tray = place(R, shelf(2, PAL.red, { gap: 1.1 }), 4.6, Y, 6.2); tray.g.rotation.y = -0.2;
      const T = {
        wk: K.say('adding workers'), worse: K.say('only makes it worse'), why: K.say('Find the cause first'), bk: K.say('exponential backoff'), gap: K.say('waiting longer each time'), sc: K.say('Not enough consumers'),
        tmp: K.say('Temporary failures get retried'), perm: K.say('Permanent rejections'), res: K.say('become a failure result'), stop: K.say('no endless resending'),
      };
      // 重试日程：飞向对方 0.8s → 弹回 0.6s → 等待（1、2 个单位，示意）→ 第三次成功
      const nWAt = (t) => (t < T.wk ? 1 : t < T.why + 0.4 ? 1 + Math.min(3, Math.floor((t - T.wk) / 0.45) + 1) : 1);
      const fires = []; for (let t = 0.6; t < T.why - 0.3; t += t < T.wk ? 1.2 : 0.35) fires.push(t);
      const a1 = T.bk + 0.1, w1 = 0.9, a2 = a1 + 1.4 + w1, w2 = 1.8, a3 = a2 + 1.4 + w2;
      const L = {
        n: tag(R, '', -11, Y + 3.0, 0, 'amber', 0.7, MONO), worse: tag(R, 'More workers → more rejects, faster backlog', 2, Y + 6.4, -0.5, 'red', 0.62),
        lim: tag(R, 'Recipient rate-limiting', 10.2, Y - 0.6, -2.0, 'red', 0.62), wait: tag(R, '', 1.6, Y + 2.6, 5.6, 'amber', 0.6, MONO),
        tmp: tag(R, '4xx temporary → back off, retry', 0, 0, 0, 'amber', 0.56), perm: tag(R, '5xx permanent → bounce, stop', 4.6, Y + 3.2, 6.2, 'red', 0.56),
      };
      return { nWAt, fires, tw, gt, q, wks, slots, shots, fx, retry, perm, timer, tray, T, L, a1, a2, a3, w1, w2 };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      const bad = 1 - P(lt, T.why, T.why + 1.5);
      K.fx.mood(0xff2244, 0.55 * bad);
      camKeys(K, lt, [
        [0, [-8, 17, 26], [-7, 1, 0]], [T.wk - 0.3, [-5, 18, 28], [-4, 1, -1]], [T.worse + 0.8, [1, 22, 36], [1, 1, -2]], [T.why + 0.4, [1, 22, 36], [1, 1, -2]],
        [T.bk + 0.8, [3, 17, 27], [4, 1.5, 0]], [T.perm, [2, 17, 27], [3, 1.5, 1.5]], [d, [1, 18, 28], [3, 1.5, 1.5]],
      ], 36);
      K.fx.dof(0.5, 0.26, 2.0);
      K.cam.shake(0.25 * pulse(lt, T.worse - 0.2, T.worse + 1.0, 0.2));
      s.tw.blink(lt);
      s.q.flow(lt, 0.4).color(bad > 0.5 && lt > T.wk ? PAL.red : C.smtp);
      // 工人数：1 → 4 → 1
      const nW = s.nWAt(lt);
      s.wks.forEach((w, i) => {
        const on = i === 0 ? 1 : i < nW ? eBack(P(lt, T.wk + (i - 1) * 0.45, T.wk + (i - 1) * 0.45 + 0.4)) : lt > T.why ? 1 - eIn(P(lt, T.why, T.why + 0.5)) : 0;
        w.show(on).work(lt + i, 1).visor(bad > 0.5 && lt > T.wk ? PAL.red : PAL.cyan).hot(lt > T.wk ? bad * P(lt, T.wk, T.worse) : 0);
      });
      // 积压数（示意）
      const n = Math.round(lt < T.wk ? lerp(5, 9, P(lt, 0, T.wk)) : lt < T.why ? lerp(9, 16, P(lt, T.wk, T.worse + 0.8)) : lerp(16, 8, P(lt, T.why + 0.5, d - 1)));
      s.slots.forEach((e, i) => { const x = -3.4 - i * 0.88; e.at(x, Y + 0.95, 0).face(1.0, 0).tint(i < n && n >= 14 && bad > 0.5 ? PAL.red : C.smtp).show(i < n ? 1 : 0); });
      L.n.set(`Backlog: ${n} (illustrative)`, n >= 14 ? '#ffb3bd' : '#ffe7b0').show(1); L.n.g.position.set(lerp(-10, -5.6, eIO(P(lt, T.why - 0.6, T.bk + 0.6))), Y + 3.0, 0);
      // 冲向对方、被弹回的信（发射时刻在 build 里排好）
      s.shots.forEach((e) => e.show(0)); s.fx.forEach((f) => f.play(0));
      s.fires.forEach((t0, i) => {
        const k = lt - t0; if (k < 0 || k > 2.2) return;
        const e = s.shots[i % 10], f = s.fx[i % 10], nw = s.nWAt(t0), lane = -3 + (i % nw) * 2;
        const p = k < 0.9 ? arc([-0.2, Y + 1.4, lane], [11.8, Y + 0.6, -5.2], k / 0.9, 3) : arc([11.8, Y + 0.6, -5.2], [5, Y + 0.4, lane + 1], P(k, 0.9, 1.9), 2.5);
        e.at(p).face(Math.PI / 2, 0).tint(k > 0.9 ? PAL.red : C.smtp).show(1 - P(k, 1.7, 2.1));
        f.at(11.8, Y + 1.0, -5.2).play(P(k, 0.9, 1.5));
      });
      L.worse.show(pulse(lt, T.worse - 0.3, T.why + 0.6, 0.3));
      // 对方闸门：限流 → 第三次重试时恢复
      const ok = lt > s.a3 + 0.6 && lt < s.a3 + 1.6;
      s.gt.open(ok ? pulse(lt, s.a3 + 0.6, s.a3 + 1.6, 0.2) * 0.9 : 0).lamp(ok ? PAL.lime : PAL.red).color(lt > s.a3 + 0.4 ? PAL.lime : PAL.red);
      L.lim.show(lt < s.a3 + 0.4 ? 1 : 0);
      // 指数退避的那一封
      const R0 = [0.6, Y + 1.6, 3.6], GT = [11.8, Y + 0.8, -5.2];
      const tryP = (a) => { const k = lt - a; return k < 0.8 ? arc(R0, GT, k / 0.8, 3) : arc(GT, R0, P(k, 0.8, 1.4), 2); };
      let rp = R0, rc = C.smtp, waitK = -1, waitN = '';
      if (lt >= s.a1 && lt < s.a1 + 1.4) { rp = tryP(s.a1); rc = lt - s.a1 > 0.8 ? PAL.amber : C.smtp; }
      else if (lt >= s.a1 + 1.4 && lt < s.a2) { waitK = P(lt, s.a1 + 1.4, s.a2); waitN = 'Wait 1 unit'; }
      else if (lt >= s.a2 && lt < s.a2 + 1.4) { rp = tryP(s.a2); rc = lt - s.a2 > 0.8 ? PAL.amber : C.smtp; }
      else if (lt >= s.a2 + 1.4 && lt < s.a3) { waitK = P(lt, s.a2 + 1.4, s.a3); waitN = 'Wait 2 units'; }
      else if (lt >= s.a3) { const k = lt - s.a3; rp = k < 0.8 ? arc(R0, GT, k / 0.8, 3) : [lerp(11.8, 19, P(k, 0.8, 1.8)), Y + 0.8, lerp(-5.2, -6.8, P(k, 0.8, 1.8))]; rc = k > 0.8 ? PAL.lime : C.smtp; }
      s.retry.at(rp).face(0.3, 0).tint(rc).show(lt > T.why ? eBack(P(lt, T.why, T.why + 0.4)) * (1 - P(lt, s.a3 + 1.5, s.a3 + 1.9)) : 0);
      s.timer.show(waitK >= 0 ? 1 - waitK * 0.7 : 0); s.timer.color(PAL.amber, 2.2);
      L.wait.set(waitN + ' (illustrative)').show(waitK >= 0 ? 1 : 0);
      L.tmp.g.position.set(rp[0], rp[1] + 1.6, rp[2]); L.tmp.show(pulse(lt, T.tmp - 0.2, T.perm - 0.1, 0.25));
      // 永久拒收：变红，掉进失败托盘，不再重发
      const tp = T.perm - 0.5, k = lt - tp, P0 = [2.6, Y + 1.6, 3.6], TR = [4.6, Y + 0.85, 6.2];
      const pp = k < 0.8 ? arc(P0, GT, k / 0.8, 3) : arc(GT, TR, P(k, 0.8, 1.9), 4);
      s.perm.at(k < 0 ? P0 : pp).face(0, 0).tint(k > 0.8 ? PAL.red : C.smtp).paper(k > 0.8 ? 0xf0b8c0 : 0xe9dcc4, 0.05, k > 0.8 ? 0xff8090 : 0xffe2a0).show(lt > tp - 0.4 ? eBack(P(lt, tp - 0.4, tp)) : 0);
      s.tray.color(PAL.red, 1.6 + 1.4 * pulse(lt, tp + 1.8, tp + 2.6, 0.2));
      L.perm.show(eOut(P(lt, T.res - 0.2, T.res + 0.4)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.why - 0.1, T.why + 0.5)) * fadeOut(lt, d);
      const lines = [['Recipient down / limiting → backoff', H.COL.amber]];
      if (lt > T.sc - 0.2) lines.push(['Too few consumers → scale out', H.COL.cyan]);
      H.card(1330, 650, 530, { tag: 'DIAGNOSE', title: 'Find the cause first', lines, color: H.COL.amber, a, size: 24 });
    },
  },
  // ───────── 任务二：收信入库 ─────────
  receive: {
    mood: 'action', stage: 'Mission 2 · Bring Mail Home',
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 51, tiles: true }), 2, 0, 0);
      place(R, island({ r: 4.5, seed: 53, top: 0x3b4f72, deco: false }), -30, -3, 3);
      const far = place(R, tower({ h: 4, w: 2.6, d: 2.6, color: 0x463a7e, seed: 531 }), -30, Y - 3, 2);
      const gt = place(R, gate({ w: 4.2, h: 3.8, color: PAL.cyan }), -12.5, Y, 0); gt.g.rotation.y = Math.PI / 2 - 0.75;
      const sv = [place(R, tower({ h: 4.2, w: 2.4, d: 2.4, color: 0x3b3f82, seed: 511 }), -8, Y, -3.6), place(R, tower({ h: 4.2, w: 2.4, d: 2.4, color: 0x3b3f82, seed: 512 }), -8, Y, 3.6)];
      const chk = place(R, scanRing(PAL.cyan, 1.0), -8, Y + 1.7, 0);
      const ws = place(R, warehouse({ nx: 3, nz: 2, ny: 2 }), -3, Y, -8.5);
      const wk = place(R, worker(PAL.amber), -1.5, Y, 0.5); wk.g.rotation.y = -Math.PI / 2;
      const db = place(R, silo({ r: 1.7, h: 3.6, color: C.db }), 6, Y, -5);
      const ca = place(R, silo({ r: 1.1, h: 2.2, color: C.cache, layers: 2 }), 6, Y, 0.8);
      const rt = place(R, tower({ h: 5, w: 2.2, d: 2.2, color: 0x2f5a6e, seed: 513 }), 6, Y, 6.5);
      const ph = place(R, phone(0.9), 13, Y, 8.6); ph.g.rotation.y = -0.4;
      const on = place(R, bit({ scale: 1.2 }), 11, Y, 9.5);
      const off = place(R, bit({ scale: 1.2 }), 11.5, Y, -1.5), lap = place(R, laptop(1.2), 13.5, Y, -2.6); lap.g.rotation.y = -0.6;
      const W0 = [-0.4, Y + 2.8, 0.5];
      const bDB = beam([W0, [3, Y + 4.5, -3], [6, Y + 4, -5]], { color: C.db, r: 0.07, k: 1.5 });
      const bCA = beam([W0, [3, Y + 3.8, 0.7], [6, Y + 2.6, 0.8]], { color: C.cache, r: 0.07, k: 1.5 });
      const bRT = beam([W0, [3, Y + 4.5, 4], [6, Y + 5.2, 6.2]], { color: PAL.lime, r: 0.07, k: 1.5 });
      const bWS = beam([[6.6, Y + 5.2, 6.6], [10, Y + 5, 8.5], [13, Y + 3.2, 8.8]], { color: PAL.lime, r: 0.07, k: 1.5 });
      const bHT = beam([[7.2, Y + 3.2, -4.4], [10.5, Y + 4, -3.5], [13.4, Y + 1.8, -2.6]], { color: C.http, r: 0.07, k: 1.5 });
      for (const b of [bDB, bCA, bRT, bWS, bHT]) R.add(b.g);
      const T = {
        in: K.say('Mail reaches the SMTP load balancer'), pol: K.say('applies the acceptance policy'), rej: K.say('rejects invalid mail'), att: K.say('Large attachments split off'), w: K.say('A mail processing worker'),
        db: K.say('writes the message to durable storage'), rt: K.say('tells the real-time servers'), ws: K.say('Online users get a WebSocket push'), off: K.say('Offline users'), http: K.say('fetch it over HTTP'),
      };
      const env = place(R, envelope({ s: 1.5 })), bad = place(R, envelope({ s: 1.4 })), att = place(R, parcel(C.obj, 1.1));
      const cp = [0, 1].map(() => place(R, envelope({ s: 1.0 }))), note = place(R, packet(PAL.lime, 0.42)), pull = place(R, envelope({ s: 1.1 }));
      const FAR = [-27, Y + 1, 2.5], G = [-12.5, Y + 1.5, 0], CK = [-8, Y + 1.7, 0];
      const envSegs = [[T.in - 1.4, T.in + 0.2, FAR, G, 3], [T.in + 0.2, T.pol, G, CK, 0.5], [T.w - 0.3, T.w + 0.7, CK, W0, 1.5]];
      const badSegs = [[T.in - 0.2, T.in + 1.4, FAR, G, 3], [T.pol + 0.2, T.rej - 0.1, G, CK, 0.5], [T.rej + 0.3, T.rej + 1.5, CK, [-15, Y - 2.5, 5], 2.5]];
      const L = {
        gt: tag(R, 'SMTP load balancer', -12.5, Y - 0.2, 3.8, 'cyan', 0.58), sv: tag(R, 'SMTP server · acceptance policy', -8, Y + 5.6, -3.6, 'indigo', 0.58),
        rej: tag(R, '✕ Invalid mail, rejected', -11, Y + 3.6, 2, 'red', 0.6), ws: tag(R, 'Object storage', -3, Y + 3.6, -8.5, 'pink', 0.58), wk: tag(R, 'Mail processing worker', -1.5, Y - 0.2, 3.4, 'amber', 0.58),
        db: tag(R, 'Durable storage', 6, Y + 5, -5, 'indigo', 0.58), ca: tag(R, 'Cache', 7.6, Y + 2.4, 2.6, 'cyan', 0.55), rt: tag(R, 'Real-time server', 6, Y + 6.6, 6.5, 'lime', 0.58),
        wsl: tag(R, 'WebSocket push', 10, Y + 6.4, 8.5, 'lime', 0.55), onl: tag(R, 'Online', 11, Y + 2.2, 9.5, 'plain', 0.5), offl: tag(R, 'Offline', 11.5, Y + 2.2, -1.5, 'plain', 0.5),
        ht: tag(R, 'HTTP fetch', 10.5, Y + 5.2, -3.5, 'indigo', 0.55), far: tag(R, 'External sender', -30, Y + 2.2, 2, 'plain', 0.55),
      };
      return { far, gt, sv, chk, ws, wk, db, ca, rt, ph, on, off, lap, bDB, bCA, bRT, bWS, bHT, T, env, bad, att, cp, note, pull, envSegs, badSegs, L, W0 };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      camKeys(K, lt, [
        [0, [-22, 19, 27], [-15, 1, 0]], [T.pol, [-13, 19, 27], [-9, 1, 0]], [T.att + 0.6, [-7, 19, 27], [-5, 1, -2]], [T.w + 0.4, [0, 19, 28], [1.5, 1, 0]],
        [T.ws, [7, 16, 26], [8, 1, 3]], [T.http + 0.4, [8, 17, 25], [9, 1, 0]], [d, [3, 27, 38], [3, 0, 0]],
      ]);
      K.fx.dof(0.5, 0.26, 2.0);
      s.far.blink(lt); s.rt.blink(lt); s.sv.forEach((t) => t.blink(lt));
      // 主信
      const pe = route(lt, s.envSegs);
      s.env.at(pe).face(0, Math.sin(lt * 2.4) * 0.08).tint(lt > T.pol + 0.6 ? PAL.lime : C.smtp).show(eBack(P(lt, T.in - 1.5, T.in - 1.1)) * (1 - P(lt, T.db + 1.0, T.db + 1.4)));
      // 附件分离
      const tA = T.att - 0.2, fromA = route(tA, s.envSegs), WS = [-3, Y + 2.8, -8.5];
      const ap = lt < tA ? [pe[0] + 0.95, pe[1] - 0.2, pe[2] + 0.2] : arc([fromA[0] + 0.95, fromA[1] - 0.2, fromA[2] + 0.2], WS, eIO(P(lt, tA, tA + 1.1)), 3.5);
      s.att.at(ap).spin(lt * 1.5).show(eBack(P(lt, T.in - 1.5, T.in - 1.1)) * (1 - P(lt, tA + 1.0, tA + 1.3)));
      s.ws.fill(lt > tA + 1.1 ? 1 : 5 / 6).glow(0.26 + 0.6 * pulse(lt, tA + 1.0, tA + 1.8, 0.2));
      // 无效邮件：拒收
      const pb = route(lt, s.badSegs), isBad = lt > T.rej - 0.2;
      s.bad.at(pb).face(0, isBad ? lt * 3 : 0).tint(isBad ? PAL.red : PAL.pink).paper(isBad ? 0xf0b8c0 : 0xe9dcc4).show(eBack(P(lt, T.in - 0.3, T.in + 0.1)) * (1 - P(lt, T.rej + 1.2, T.rej + 1.6)));
      L.rej.show(pulse(lt, T.rej, T.rej + 2.6, 0.25));
      const checking = (lt > T.pol - 0.2 && lt < T.pol + 1.0) || (lt > T.rej - 0.5 && lt < T.rej + 0.4);
      s.chk.spin(lt).show(checking ? 1 : 0).color(lt > T.rej - 0.3 && lt < T.rej + 0.4 ? PAL.red : PAL.lime);
      const gOpen = pulse(lt, T.in - 0.1, T.in + 0.6, 0.15) + pulse(lt, T.in + 1.1, T.in + 1.8, 0.15);
      s.gt.open(Math.min(1, gOpen) * 0.9).lamp(PAL.lime);
      // worker 分发：Durable storage、缓存、Real-time server
      s.wk.work(lt, lt > T.w && lt < T.rt + 1.5 ? 1 : 0.15).visor(PAL.amber);
      s.bDB.draw(eOut(P(lt, T.db - 0.4, T.db + 0.3))).flow(lt); s.bCA.draw(eOut(P(lt, T.db - 0.2, T.db + 0.5))).flow(lt);
      s.bRT.draw(eOut(P(lt, T.rt - 0.3, T.rt + 0.4))).flow(lt); s.bWS.draw(eOut(P(lt, T.ws - 0.3, T.ws + 0.4))).flow(lt);
      s.bHT.draw(eOut(P(lt, T.http - 0.2, T.http + 0.5))).flow(lt);
      [s.bDB, s.bCA].forEach((b, i) => { const k = P(lt, T.db + 0.2 + i * 0.3, T.db + 1.3 + i * 0.3), q = b.at(eIO(k)); s.cp[i].at(q.x, q.y + 0.2, q.z).face(0, 0).tint(i ? C.cache : C.db).show(k > 0 && k < 1 ? 1 : 0); });
      s.db.fill(lt > T.db + 1.3 ? 0.7 : 0.55).color(C.db, 2.4 + 2 * pulse(lt, T.db + 1.2, T.db + 1.9, 0.2));
      s.ca.fill(lt > T.db + 1.6 ? 0.6 : 0.4).color(C.cache, 2.4 + 2 * pulse(lt, T.db + 1.5, T.db + 2.2, 0.2));
      // 通知：worker → Real-time server → 手机
      const k1 = P(lt, T.rt + 0.2, T.rt + 1.0), k2 = P(lt, T.ws + 0.1, T.ws + 0.9);
      let np = null; if (k1 > 0 && k1 < 1) np = s.bRT.at(eIO(k1)); else if (k2 > 0 && k2 < 1) np = s.bWS.at(eIO(k2));
      s.note.at(np ? [np.x, np.y, np.z] : [0, -50, 0]).show(np ? 1 : 0);
      const rang = P(lt, T.ws + 0.9, T.ws + 2.2);
      s.ph.note(eBack(P(lt, T.ws + 0.9, T.ws + 1.2))).ring(rang);
      s.on.at(11, Y + (rang > 0 && rang < 1 ? hop(rang) * 1.0 : 0), 9.5).face(0.6).tint(rang > 0 ? PAL.lime : PAL.cyan, rang > 0 ? 0.5 : 0.32).show(1);
      // 离线用户：上线后用 HTTP 来取
      const awake = lt > T.http;
      s.off.at(11.5, Y + (awake ? hop(P(lt, T.http, T.http + 0.6)) * 0.8 : 0), -1.5).face(0.5).tint(awake ? PAL.cyan : 0x5a5a8a, awake ? 0.32 : 0.05).blink(!awake).show(1);
      s.lap.glow(awake ? C.http : 0x1a2050, awake ? 1.5 : 0.6);
      const k3 = P(lt, T.http + 0.5, T.http + 1.6), q3 = s.bHT.at(eIO(k3));
      s.pull.at(q3.x, q3.y + 0.3, q3.z).face(0, 0).tint(C.http).show(k3 > 0 && k3 < 1 ? 1 : 0);
      const o = (t) => eOut(P(lt, t - 0.3, t + 0.3));
      L.far.show(1 - P(lt, T.pol, T.pol + 0.5)); L.gt.show(o(T.in)); L.sv.show(o(T.pol)); L.ws.show(o(T.att)); L.wk.show(o(T.w)); L.db.show(o(T.db)); L.ca.show(o(T.db + 0.3)); L.rt.show(o(T.rt));
      L.wsl.show(o(T.ws)); L.onl.show(o(T.ws)); L.offl.set(awake ? 'Back online' : 'Offline').show(o(T.off)); L.ht.show(o(T.http + 0.3));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = pulse(lt, T.db - 0.2, T.ws + 0.2, 0.35);
      H.card(1330, 300, 530, { tag: 'RELIABILITY · NOTE', title: 'Persist first, then accept', lines: [['Keep a durable copy before saying yes', H.COL.mute], ['If a push fails, mail is still stored', H.COL.mute]], color: H.COL.indigo, a, size: 23 });
    },
  },

  // ───────── 算账：附件单独放 ─────────
  store: {
    mood: 'calm', stage: 'The Math · Why Split Attachments',
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 61, tiles: true }), 0, 0, 0);
      const split = place(R, scanRing(PAL.amber, 1.2), 0, Y + 2.4, 5.5);
      // 两根柱：左 = 数据库（元数据含正文），右 = Object storage（附件）；1 格 = 100 PB
      const dbM = mat(0x2d2f63, { rough: 0.35, clearcoat: 0.8 }), ldb = [], lob = [];
      for (let i = 0; i < 8; i++) {
        const g = new THREE.Group(); place(R, g, -5, Y, -1);
        const c = mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.88, 40), dbM); c.position.y = 0.44; g.add(c);
        const sm = new THREE.Mesh(new THREE.TorusGeometry(1.81, 0.05, 8, 64), glowMat(C.db, 2.0)); sm.rotation.x = Math.PI / 2; sm.position.y = 0.9; g.add(sm);
        ldb.push(g);
      }
      const obM = new THREE.MeshPhysicalMaterial({ color: 0x5a3a7a, roughness: 0.35, clearcoat: 1, emissive: C.obj, emissiveIntensity: 0.26 });
      for (let i = 0; i < 15; i++) {
        const g = new THREE.Group(); place(R, g, 5, Y, -1);
        for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) { const c = mesh(new RoundedBoxGeometry(1.7, 0.9, 1.7, 2, 0.1), obM); c.position.set(x, 0.45, z); g.add(c); }
        lob.push(g);
      }
      const env = place(R, envelope({ s: 1.6 })), att = place(R, parcel(C.obj, 1.3));
      const T = { q: K.say('Why store attachments separately'), u: K.say('A billion users'), d40: K.say('forty emails a day'), y730: K.say('seven hundred thirty petabytes'), p20: K.say('Twenty percent'), y1460: K.say('one thousand four hundred sixty petabytes'), more: K.say('Attachments are the bigger pile'), ref: K.say('the database keeps just a reference') };
      const refB = beam([[-5, Y + 7.9, -1], [-1, Y + 11, -1], [3.6, Y + 11.5, -1]], { color: C.obj, r: 0.08, k: 1.6, dash: 10 }); R.add(refB.g);
      const L = {
        db: tag(R, 'DB · metadata + body', -5, Y - 0.2, 2.6, 'indigo', 0.58), ob: tag(R, 'Object store · attachments', 5, Y - 0.2, 2.6, 'pink', 0.58),
        v1: tag(R, '730 PB / yr', -5, 0, -1, 'indigo', 0.7, MONO), v2: tag(R, '1,460 PB / yr', 5, 0, -1, 'pink', 0.7, MONO),
        x2: tag(R, 'About 2×', 8.6, Y + 10, -1, 'amber', 0.7), ref: tag(R, 'Attachment ref (object key)', -1, Y + 12.4, -1, 'pink', 0.58),
      };
      return { split, ldb, lob, env, att, T, refB, L };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      camKeys(K, lt, [[0, [3, 11, 27], [3, 2.5, 0]], [T.d40, [3, 11, 28], [3, 3.5, -1]], [T.y1460 + 0.5, [4, 15, 33], [3, 7.5, -1]], [d, [5, 16, 35], [3, 7.8, -1]]], 38);
      K.fx.dof(0.5, 0.3, 1.8);
      // 进场：信 + 附件 → 分拣环 → 各回各家
      const SP = [0, Y + 2.4, 5.5], t0 = T.q - 0.4, ts = T.q + 1.4;
      const pe = lt < ts ? arc([0, Y + 2.4, 14], SP, eOut(P(lt, t0, ts)), 0) : arc(SP, [-5, Y + 1.6, 1.6], eIO(P(lt, ts, ts + 1.0)), 2);
      s.env.at(pe).face(0, 0).tint(C.db).show(eBack(P(lt, t0, t0 + 0.4)) * (1 - P(lt, ts + 0.9, ts + 1.2)));
      const pa = lt < ts ? [pe[0] + 1.2, pe[1] - 0.2, pe[2] + 0.2] : arc([1.2, Y + 2.2, 5.7], [5, Y + 1.6, 1.6], eIO(P(lt, ts, ts + 1.0)), 2);
      s.att.at(pa).spin(lt * 1.6).show(eBack(P(lt, t0, t0 + 0.4)) * (1 - P(lt, ts + 0.9, ts + 1.2)));
      s.split.spin(lt).show(pulse(lt, t0 + 0.6, ts + 0.6, 0.3));
      // 柱子生长
      const h1 = 7.3 * eIO(P(lt, T.u, T.y730 + 0.4)), h2 = 14.6 * eIO(P(lt, T.p20, T.y1460 + 0.4));
      const stack = (arr, h, step) => arr.forEach((g, i) => { const k = clamp(h / step - i); g.visible = k > 0.02; g.scale.set(1, Math.max(0.02, k), 1); g.position.y = Y + i * step; });
      stack(s.ldb, h1, 1.0); stack(s.lob, h2, 1.0);
      L.v1.g.position.y = Y + Math.max(h1, 0.3) * 1 + 0.9; L.v1.show(eOut(P(lt, T.y730 - 0.2, T.y730 + 0.3)));
      L.v2.g.position.y = Y + Math.max(h2, 0.3) + 0.9; L.v2.show(eOut(P(lt, T.y1460 - 0.2, T.y1460 + 0.3)));
      L.db.show(eOut(P(lt, T.q + 2.2, T.q + 2.8))); L.ob.show(eOut(P(lt, T.q + 2.2, T.q + 2.8)));
      L.x2.show(pulse(lt, T.more - 0.1, T.ref + 0.2, 0.25));
      s.lob.forEach((g) => g.children.forEach((c) => (c.material.emissiveIntensity = 0.26 + 0.5 * pulse(lt, T.more - 0.1, T.more + 1.2, 0.25))));
      s.refB.draw(eOut(P(lt, T.ref - 0.3, T.ref + 0.6))).flow(lt); L.ref.show(eOut(P(lt, T.ref + 0.2, T.ref + 0.7)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.u - 0.3, T.u + 0.3)) * fadeOut(lt, d), lines = [];
      if (lt > T.u) lines.push(['1B users × 40/day × 50 KB', H.COL.ink]);
      if (lt > T.y730 - 0.3) lines.push(['≈ 730 PB / year', H.COL.indigo]);
      if (lt > T.p20 - 0.2) lines.push(['20% carry 500 KB attachments', H.COL.ink]);
      if (lt > T.y1460 - 0.3) lines.push(['≈ 1,460 PB / year', H.COL.pink]);
      if (lt > T.more) lines.push(['Decimal units, no replicas or index', H.COL.mute]);
      H.card(1330, 330, 530, { tag: 'ESTIMATE · FROM THE BOOK', title: 'Storage per year', lines, color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 分片：按 user_id ─────────
  shard: {
    mood: 'calm', stage: 'Shards · Keyed by User',
    build(K) {
      const R = K.root;
      place(R, island({ r: 5.5, seed: 71, tiles: true }), 0, 0, 7);
      const hub = place(R, ring(2.4, { color: PAL.amber, w: 0.16, k: 2.0 }), 0, Y + 0.02, 7);
      const hubR = place(R, scanRing(PAL.amber, 1.3), 0, Y + 2.4, 7);
      const SP = [[-15, -1, -3], [-5.5, -1, -10], [5.5, -1, -10], [15, -1, -3]];
      const shards = SP.map(([x, y, z], i) => {
        place(R, island({ r: 4.6, seed: 72 + i, top: 0x2f4f7a, deco: false }), x, y, z);
        const si = place(R, silo({ r: 1.0, h: 2.4, color: C.db }), x + 2.6, y + 1.2, z - 1.6);
        const sh = place(R, shelf(5, C.db, { gap: 0.95, d: 1.3 }), x - 0.6, y + 1.2, z + 0.4);
        const rg = place(R, ring(4.3, { color: C.db, w: 0.12, k: 1.4 }), x, y + 1.22, z);
        const nm = tag(R, `Shard ${i + 1}`, x, y + 0.6, z + 5.4, 'indigo', 0.58);
        return { x, y, z, si, sh, rg, nm };
      });
      const UC = [PAL.amber, PAL.cyan, PAL.pink, 0xb48cff], US = [0, 2, 1, 3];
      const seq = [0, 1, 2, 3, 0, 2, 1, 0, 3, 2];
      const T = { pk: K.say('The partition key decides'), one: K.say("all of one user's mail stays together"), ops: K.say('Fetching, marking read, and searching'), no: K.say('never cross shards'), ck: K.say('The clustering key sets the order'), uu: K.say('Email IDs are timeuuids'), sort: K.say('sorted by time') };
      const cnt = [0, 0, 0, 0];
      const mails = seq.map((u, i) => { const sh = US[u], slot = cnt[sh]++; return { u, sh, slot, t0: 0.6 + i * 0.75 }; });
      mails.push({ u: 0, sh: 0, slot: cnt[0], t0: T.uu - 1.6, late: true });
      const envs = mails.map(() => place(R, envelope({ s: 1.1 })));
      const ops = ['Fetch ✓', 'Mark read ✓', 'Search ✓'].map((t, i) => tag(R, t, -15 + (i - 1) * 3.0, Y + 3.6 - 1, -3 - 0.6, 'lime', 0.55));
      const ts = mails.filter((m) => m.sh === 0).map((m, i) => tag(R, `t${i + 1}`, 0, 0, 0, 'amber', 0.5, MONO));
      const L = { key: tag(R, 'Partition key user_id → shard', 0, Y - 0.4, 11.6, 'amber', 0.62), ord: tag(R, 'Clustering key: timeuuid, by time', -15.6, Y + 1.4, 0.4, 'amber', 0.56) };
      return { hub, hubR, shards, UC, mails, envs, T, ops, ts, L };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      camKeys(K, lt, [[0, [0, 22, 30], [0, 0, -2]], [T.ops + 1.0, [-2, 20, 28], [-3, 0, -2]], [T.ck + 0.8, [-11.5, 8.5, 8.5], [-14.0, 0.8, -2.3]], [d, [-11, 8, 8], [-13.8, 0.8, -2.3]]], 34);
      K.fx.dof(0.5, 0.3, 1.8);
      const focus = P(lt, T.one - 0.2, T.one + 0.4);
      s.hubR.spin(lt).show(lt < T.ck ? 1 : 0);
      s.shards.forEach((sh, i) => {
        const hi = i === 0 ? 1 : 1 - 0.7 * focus;
        sh.rg.color(i === 0 && focus > 0 ? PAL.amber : C.db, 1.4 * hi + (i === 0 ? 1.2 * focus : 0)); sh.sh.color(i === 0 && focus > 0 ? PAL.amber : C.db, 1.6 * hi);
        sh.si.color(C.db, 2.4 * hi); sh.si.fill(0.5); sh.nm.show(1);
      });
      const HUB = [0, Y + 2.4, 7];
      s.mails.forEach((m, i) => {
        const e = s.envs[i], sh = s.shards[m.sh], k = lt - m.t0;
        if (k < 0) { e.show(0); return; }
        const slotP = [sh.x - 0.6 + sh.sh.slot(m.slot), sh.y + 1.2 + 0.95, sh.z + 0.4];
        const p = k < 1.0 ? arc([m.u * 2 - 3, Y + 2, 18], HUB, eOut(k / 1.0), 0) : k < 1.3 ? HUB : arc(HUB, slotP, eIO(P(k, 1.3, 2.5)), 4);
        const dim = m.sh === 0 ? 1 : 1 - 0.5 * focus;
        e.at(p).face(0, 0).tint(s.UC[m.u], 0.45 * dim).show(eBack(P(k, 0, 0.3)));
      });
      L.key.show(eOut(P(lt, T.pk - 0.2, T.pk + 0.4)) * (1 - P(lt, T.ck, T.ck + 0.4)));
      s.ops.forEach((o, i) => o.show(eBack(P(lt, T.ops + i * 0.5, T.ops + i * 0.5 + 0.4)) * (1 - P(lt, T.ck - 0.2, T.ck + 0.3))));
      // 片内顺序：t1..t5
      const sh0 = s.shards[0], m0 = s.mails.filter((m) => m.sh === 0);
      s.ts.forEach((t, i) => { t.g.position.set(sh0.x - 0.6 + sh0.sh.slot(m0[i].slot), sh0.y + 1.2 + 1.95, sh0.z + 0.5); t.show(m0[i].late ? eOut(P(lt, m0[i].t0 + 2.5, m0[i].t0 + 2.9)) : eOut(P(lt, T.ck + 0.3 + i * 0.3, T.ck + 0.6 + i * 0.3))); });
      L.ord.show(eOut(P(lt, T.sort - 0.4, T.sort + 0.2)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.pk + 3.4, T.pk + 3.9)) * fadeOut(lt, d), lines = [['Partition key user_id: which shard', H.COL.amber]];
      if (lt > T.ck) lines.push(['Clustering key: order in shard', H.COL.cyan]);
      H.card(1330, 330, 530, { tag: 'PRIMARY KEY', title: 'Partition + clustering key', lines, color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 首领：已读过滤 ─────────
  views: {
    mood: 'boss', stage: 'Boss · The Read Filter',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 81, top: 0x4a2f4e, tiles: true }), 0, 0, 0);
      const folder = place(R, shelf(10, C.db, { gap: 0.95 }), 0, Y, -6);
      const unT = place(R, shelf(6, PAL.amber, { gap: 0.95 }), -5.6, Y, -1.5), rdT = place(R, shelf(8, C.db, { gap: 0.95 }), 5.6, Y, -1.5);
      unT.g.rotation.y = 0.25; rdT.g.rotation.y = -0.25;
      const bot = place(R, worker(PAL.cyan), 0, Y, 5.5);
      const fx = place(R, burst({ color: PAL.red, n: 30, size: 0.14, spread: 2.5, up: 3, seed: 81 }), 0, Y + 2, 5.5);
      const shield = place(R, dome(PAL.amber, 2.6), -5.6, Y, -1.5);
      const UN = [1, 0, 0, 1, 0, 1, 0, 0, 1, 0];
      const envs = UN.map(() => place(R, envelope({ s: 1.05 })));
      const extra = Array.from({ length: 30 }, () => place(R, envelope({ s: 1.0 })));
      const ev = place(R, packet(PAL.amber, 0.45)), dup = place(R, packet(PAL.amber, 0.45));
      const T = { pull: K.say('pulling a whole folder'), big: K.say('collapses at scale'), fix: K.say('Strike back'), tab: K.say('denormalize into a read table'), cost: K.say('The cost?'), mark: K.say('Marking mail read'), dup: K.say('if the same event arrives twice'), nd: K.say('you must not subtract twice') };
      // 每封信：文件夹格子、堆里的位置、表里的位置
      let ui = 0, ri = 0;
      const spec = UN.map((u, i) => ({ u, f: i, heap: [-3.2 + (i % 5) * 1.6, Y + 0.45 + Math.floor(i / 5) * 0.2, 1.4 + Math.floor(i / 5) * 1.1], tbl: u ? ui++ : ri++ }));
      const mv = spec.find((x) => x.u && x.tbl === 0); // 被标为已读的那封
      const L = {
        q: tag(R, 'Query: unread mail?', 0, Y + 4.2, 5.5, 'cyan', 0.62), scan: tag(R, 'Pull whole folder, filter one by one', 0, Y + 5.4, 2, 'red', 0.6),
        un: tag(R, '', -5.6, Y + 2.6, -1.5, 'amber', 0.62), rd: tag(R, 'Read table', 5.6, Y + 2.6, -1.5, 'indigo', 0.62), fd: tag(R, 'Inbox folder', 0, Y + 2.6, -6, 'indigo', 0.6),
        ok: tag(R, 'Read the unread table ✓', -2.6, Y + 4.2, 3, 'lime', 0.6), del: tag(R, 'Delete', 0, 0, 0, 'red', 0.55), ins: tag(R, 'Insert', 0, 0, 0, 'lime', 0.55),
        ev: tag(R, 'Event 8: mark read', 0, 0, 0, 'amber', 0.5), dup: tag(R, 'Event 8 again → already applied, skip', -5.6, Y + 5.2, -1.5, 'amber', 0.56),
      };
      return { folder, unT, rdT, bot, fx, shield, envs, extra, ev, dup, T, spec, mv, L };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L, bad = 1 - P(lt, T.fix, T.fix + 1.2);
      K.fx.mood(0xff2244, 0.5 * bad);
      camKeys(K, lt, [[0, [0, 13, 22], [0, 1.5, -1]], [T.big, [0, 16, 26], [0, 1.5, 0]], [T.fix + 0.5, [0, 16, 26], [0, 1.5, 0]], [T.tab + 1.5, [0, 15, 22], [0, 1.2, -1]], [T.mark, [-2, 13, 19], [-1, 1.2, -1.5]], [d, [-3, 13, 19], [-2.5, 1.2, -1.5]]], 36);
      K.fx.dof(0.5, 0.3, 1.8);
      const fShow = 1 - P(lt, T.tab - 0.4, T.tab + 0.2), tUp = eBack(P(lt, T.tab - 0.2, T.tab + 0.6));
      s.folder.g.visible = fShow > 0.02; s.folder.g.scale.setScalar(Math.max(0.01, fShow));
      for (const t of [s.unT, s.rdT]) { t.g.visible = tUp > 0.02; t.g.scale.set(1, Math.max(0.01, tUp), 1); }
      // 拉出 → 扫描 → 回表
      const tPull = T.pull - 0.3, tBack = T.tab + 0.4, mvT = T.mark + 0.3;
      const fP = (x) => [s.folder.slot(x.f), Y + 0.8, -6];
      const tblP = (x, read) => { const t = read ? s.rdT : s.unT, cx = read ? 5.6 : -5.6, ry = read ? -0.25 : 0.25, sx = t.slot(read && x === s.mv ? 6 : x.tbl); return [cx + Math.cos(ry) * sx, Y + 0.8, -1.5 - Math.sin(ry) * sx]; };
      const scanI = Math.floor((lt - (T.pull + 0.8)) / 0.35);
      s.spec.forEach((x, i) => {
        const e = s.envs[i], read = !x.u || (x === s.mv && lt > mvT + 0.4);
        let p = fP(x);
        if (lt > tPull) p = arc(fP(x), x.heap, eIO(P(lt, tPull + i * 0.06, tPull + 0.8 + i * 0.06)), 2.5);
        if (lt > tBack) p = arc(x.heap, tblP(x, !x.u), eIO(P(lt, tBack + i * 0.05, tBack + 0.9 + i * 0.05)), 3);
        if (x === s.mv && lt > mvT) p = arc(tblP(x, false), tblP(x, true), eIO(P(lt, mvT, mvT + 1.2)), 3);
        const lit = lt > T.pull + 0.8 && lt < T.fix && scanI % 10 === i;
        e.at(p).face(lt > tBack ? (x.u ? 0.25 : -0.25) : 0, 0).tint(lit ? PAL.lime : x.u && !read ? PAL.amber : 0x6c6a9e, x.u && !read ? 0.5 : 0.15).show(1);
      });
      // 规模一大：更多信落进堆里
      s.extra.forEach((e, j) => {
        const t0 = T.big - 0.6 + j * 0.06, k = lt - t0;
        if (k < 0 || lt > T.fix + 0.6) { e.show(0); return; }
        const hx = (rnd(j) - 0.5) * 8, hz = 2 + rnd(j + 7) * 3.5, hy = Y + 0.5 + rnd(j + 3) * 1.2;
        e.at(hx, lerp(Y + 12, hy, eIn(P(k, 0, 0.7))), hz).face(rnd(j + 1) * 2 - 1, rnd(j + 2) - 0.5).tint(rnd(j + 5) < 0.4 ? PAL.amber : 0x6c6a9e, 0.3).show(1 - P(lt, T.fix, T.fix + 0.5));
      });
      s.bot.work(lt, lt > T.pull + 0.6 && lt < T.fix ? 1 : 0.2).visor(bad > 0.5 && lt > T.big ? PAL.red : PAL.cyan).hot(lt > T.big ? bad * P(lt, T.big, T.big + 1.5) : 0);
      s.fx.play(P(lt, T.big + 1.4, T.big + 2.4));
      L.q.show(lt < T.fix ? eOut(P(lt, 0.8, 1.3)) : 0);
      L.scan.show(pulse(lt, T.pull + 0.6, T.fix, 0.3)).set(lt > T.big ? 'At scale: slower and slower ✕' : 'Pull whole folder, filter one by one', lt > T.big ? '#ffb3bd' : '#ffd1d6');
      L.fd.show(fShow * eOut(P(lt, 0.6, 1.1)));
      // 未读计数（示意）：4 → 3，重复事件后仍是 3
      const n = lt > mvT + 0.6 ? 3 : 4;
      L.un.set(`Unread table · ${n}`).show(tUp); L.rd.show(tUp);
      L.ok.show(pulse(lt, T.tab + 1.2, T.cost, 0.3));
      // 标为已读：删 + 写
      const mp = tblP(s.mv, false), mq = tblP(s.mv, true);
      L.del.g.position.set(mp[0], mp[1] + 1.6, mp[2]); L.del.show(pulse(lt, mvT, mvT + 1.8, 0.2));
      L.ins.g.position.set(mq[0], mq[1] + 1.6, mq[2]); L.ins.show(pulse(lt, mvT + 0.9, mvT + 2.6, 0.2));
      // 事件 8：第一次生效；第二次被挡
      const E0 = [-13, Y + 2, 3], k1 = P(lt, T.mark - 0.6, T.mark + 0.3), k2 = P(lt, T.dup - 0.2, T.dup + 0.8);
      const p1 = arc(E0, [mp[0], mp[1] + 0.8, mp[2]], eIO(k1), 2), p2 = k2 < 0.7 ? arc(E0, [-5.6, Y + 2.8, -0.2], k2 / 0.7, 2) : arc([-5.6, Y + 2.8, -0.2], [-10, Y + 0.6, 4], P(k2, 0.7, 1), 1.5);
      s.ev.at(p1).show(k1 > 0 && k1 < 1 ? 1 : 0);
      s.dup.at(p2).color(k2 > 0.7 ? PAL.red : PAL.amber).show(k2 > 0 && k2 < 1 ? 1 : 0);
      L.ev.g.position.set(p1[0], p1[1] + 0.9, p1[2]); L.ev.show(k1 > 0 && k1 < 1 ? 1 : 0);
      s.shield.show(pulse(lt, T.dup - 0.3, d - 0.3, 0.3) * eBack(P(lt, T.dup - 0.3, T.dup + 0.3)));
      L.dup.show(eOut(P(lt, T.nd - 0.2, T.nd + 0.4)));
    },
  },

  // ───────── 任务三：让信查得到 ─────────
  search: {
    mood: 'action', stage: 'Mission 3 · Make Mail Searchable',
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 91, tiles: true }), 0, 0, 0);
      const db = place(R, silo({ r: 1.8, h: 3.6, color: C.db }), -14, Y, -1);
      const rl = place(R, rail(10, { cell: 1.35, start: 4306, color: PAL.cyan }), -10.6, Y, 1);
      const wk = place(R, worker(PAL.amber), 4.4, Y, 1); wk.g.rotation.y = -Math.PI / 2;
      const es = [[10, -3.5], [12.6, 0.6], [10, 4.6]].map(([x, z]) => place(R, silo({ r: 1.1, h: 2.6, color: PAL.amber, layers: 2 }), x, Y, z));
      const user = place(R, bit({ scale: 1.3 }), 15.2, Y, 8.6);
      const lens = new THREE.Group(); place(R, lens, 15.2, Y + 2.2, 8.6);
      { const t = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.09, 10, 40), glowMat(PAL.cyan, 1.8)); lens.add(t); const h = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), mat(0x9aa3c7, { metal: 0.6 })); h.position.set(0.55, -0.55, 0); h.rotation.z = 0.8; lens.add(h); }
      const ghost = place(R, worker(PAL.red), -3.5, Y, 8.4); 
      const qB = beam([[14.6, Y + 2.4, 8], [14, Y + 4, 4], [12.6, Y + 3.2, 0.6]], { color: PAL.cyan, r: 0.06, k: 1.5 }); R.add(qB.g);
      const env = place(R, envelope({ s: 1.5 })), ev = place(R, packet(PAL.amber, 0.5)), cf = place(R, packet(PAL.cyan, 0.3));
      const T = { es: K.say('Search runs on Elasticsearch'), route: K.say('routed by user ID'), w: K.say('Changes hit the primary store first'), k: K.say('then flow through Kafka'), miss: K.say('brand-new mail may not show up'), no: K.say("Don't rush to add sending workers"), chk: K.say('First confirm the letter'), wm: K.say("then check the index queue's watermark") };
      // 消费进度：4307 → 4313；经过 4312 的时刻
      const c0 = 4308, c1 = 4315, ta = T.wm - 0.6, tb = ta + 2.2;
      const tPass = lerp(ta, tb, (4312.2 - c0) / (c1 - c0));
      const L = {
        db: tag(R, 'Primary store', -14, Y + 4.6, -1, 'indigo', 0.6), rl: tag(R, 'Kafka · index update queue', -4.5, Y - 0.2, 3.4, 'cyan', 0.58), es: tag(R, 'Elasticsearch', 11, Y + 4.4, -3.5, 'amber', 0.6),
        route: tag(R, 'Routed by user_id → this shard', 12.6, Y + 4.2, 0.6, 'amber', 0.55), q: tag(R, 'Search: "quote"', 13.4, Y + 3.6, 8.6, 'cyan', 0.58),
        miss: tag(R, 'No results', 13.6, Y + 5.2, 5, 'red', 0.6), hit: tag(R, 'Found it ✓', 13.6, Y + 5.2, 5, 'lime', 0.6), ok: tag(R, '✓ Letter is in the store', -14, Y + 5.8, -1, 'lime', 0.58),
        no: tag(R, "✕ Don't add send workers", -3.5, Y - 0.4, 10.8, 'red', 0.58), head: tag(R, 'Latest 4315', 0, 0, 0, 'cyan', 0.5, MONO), con: tag(R, '', 0, 0, 0, 'amber', 0.5, MONO), ev: tag(R, 'New mail · 4312', 0, 0, 0, 'amber', 0.5, MONO),
      };
      return { db, rl, wk, es, user, lens, ghost, qB, env, ev, cf, T, L, c0, c1, ta, tb, tPass };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      camKeys(K, lt, [[0, [2, 20, 30], [1, 0, 1]], [T.w - 0.3, [-7, 15, 23], [-8, 1, 0]], [T.k + 2.2, [-6, 15, 23], [-6, 1, 0]], [T.miss + 0.2, [6, 15, 25], [8, 1, 2]], [T.no + 0.4, [-3, 16, 26], [-5, 1, 2]], [T.wm + 0.6, [-4, 16, 26], [-4, 1, 1]], [s.tPass + 1.0, [3, 19, 30], [2, 1, 1]], [d, [3, 20, 31], [2, 1, 1]]], 36);
      K.fx.dof(0.5, 0.3, 1.8);
      const rx = (off) => -10.6 + s.rl.x(off);
      // 主存：新信落入
      const kw = P(lt, T.w - 0.4, T.w + 0.6);
      s.env.at(-14, lerp(Y + 9, Y + 4, eIn(kw)), -1).face(0, 0).tint(C.db).show(kw > 0 && kw < 1 ? 1 : 0);
      s.db.fill(lt > T.w + 0.6 ? 0.7 : 0.55).color(lt > T.chk && lt < T.chk + 2 ? PAL.lime : C.db, 2.4 + 2 * pulse(lt, T.w + 0.5, T.w + 1.2, 0.2));
      // 队列：消费进度、积压格子
      const cons = lt < s.ta ? s.c0 : Math.round(lerp(s.c0, s.c1, P(lt, s.ta, s.tb)) * 1) ;
      const evIn = lt > T.k + 0.9;
      for (let i = 0; i < 10; i++) {
        const off = 4306 + i, have = off !== 4312 || evIn, done = off <= cons;
        s.rl.pad(i, off === 4312 && have && !done ? PAL.amber : done ? 0x2f3270 : PAL.cyan, !have ? 0.04 : done ? 0.05 : off === 4312 ? 0.9 : 0.45);
      }
      L.head.g.position.set(rx(4315), Y + 1.6, 0.2); L.head.show(eOut(P(lt, T.wm - 0.9, T.wm - 0.4)));
      L.con.g.position.set(rx(Math.min(cons, 4315)), Y + 0.5, 2.8); L.con.set(`Consumed ${cons}`).show(eOut(P(lt, T.wm - 0.9, T.wm - 0.4)));
      // 事件：主存 → 队列 4312 格 → (追上后) worker → ES
      const kE = P(lt, T.k, T.k + 0.9), slot = [rx(4312), Y + 0.9, 0.7], W = [3.8, Y + 2.2, 1], ESP = [12.6, Y + 3.4, 0.6];
      let ep = arc([-14, Y + 3.8, -1], slot, eIO(kE), 3);
      if (lt > s.tPass) ep = P(lt, s.tPass, s.tPass + 0.5) < 1 ? arc(slot, W, eIO(P(lt, s.tPass, s.tPass + 0.5)), 2) : arc(W, ESP, eIO(P(lt, s.tPass + 0.5, s.tPass + 1.1)), 3);
      s.ev.at(ep).show(kE > 0 && lt < s.tPass + 1.1 ? 1 : 0);
      L.ev.g.position.set(ep[0], ep[1] + 0.9, ep[2]); L.ev.show(kE > 0.9 && lt < s.tPass ? 1 : 0);
      s.wk.work(lt, lt > s.ta ? 1 : 0.2);
      const indexed = lt > s.tPass + 1.1;
      s.es.forEach((e, i) => { e.fill(0.5 + (i === 1 && indexed ? 0.2 : 0)).color(i === 1 && lt > T.route ? PAL.amber : 0x8a6a3a, i === 1 && lt > T.route ? 2.4 + 2 * pulse(lt, s.tPass + 1.0, s.tPass + 1.8, 0.2) : 1.2); });
      // 搜索
      const q1 = pulse(lt, T.es, T.k - 0.2, 0.3), q2 = pulse(lt, T.miss - 0.4, T.no + 0.4, 0.3), q3 = lt > s.tPass + 1.2 ? 1 : 0;
      s.qB.draw(Math.max(eOut(P(lt, T.es, T.es + 0.6)) * (lt < T.k ? 1 : 0), q2, q3)).flow(lt).color(q3 ? PAL.lime : q2 > 0.05 ? PAL.red : PAL.cyan, 1.5);
      s.user.at(15.2, Y + (q3 ? hop(P(lt, s.tPass + 1.2, s.tPass + 1.9)) * 1 : 0), 8.6).face(-2.4).tint(q3 ? PAL.lime : PAL.cyan, q3 ? 0.5 : 0.32).show(1);
      s.lens.rotation.y = lt * 0.6;
      L.q.show(1); L.miss.show(q2); L.hit.show(eOut(P(lt, s.tPass + 1.2, s.tPass + 1.6)));
      L.route.show(pulse(lt, T.route - 0.2, T.w, 0.3)); L.es.show(eOut(P(lt, T.es - 0.2, T.es + 0.3))); L.db.show(1); L.rl.show(eOut(P(lt, T.k - 0.2, T.k + 0.3)));
      L.ok.show(eOut(P(lt, T.chk - 0.2, T.chk + 0.4)));
      const gk = pulse(lt, T.no - 0.3, d - 0.2, 0.3);
      s.ghost.show(gk * eBack(P(lt, T.no - 0.3, T.no + 0.2))).visor(PAL.red).work(lt, 0.3); L.no.show(eOut(P(lt, T.no + 0.2, T.no + 0.6)) * gk);
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.wm - 0.8, T.wm - 0.3)) * fadeOut(lt, d), done = lt > s.tPass + 1.1;
      H.card(1330, 660, 530, { tag: 'WATERMARK · ILLUSTRATIVE', title: done ? 'Caught up: searchable' : 'Event 4312 still queued', lines: [['Check the store, then the queue lag', H.COL.ink], ['Consumed ≠ searchable: write + refresh', H.COL.mute]], color: done ? H.COL.lime : H.COL.amber, a, size: 23 });
    },
  },

  // ───────── Four Levels of Success ─────────
  levels: {
    mood: 'calm', stage: 'Four Levels of Success',
    build(K) {
      const R = K.root;
      const PS = [[-12, -1.2, 5], [-4.5, 1.6, 0], [3, 4.4, -3], [12, 7.4, 1]];
      const COLS = [PAL.indigo, PAL.amber, PAL.cyan, PAL.lime];
      const NAMES = ['① We accepted the send', '② Their SMTP accepted', '③ Landed in the inbox', '④ User read it'];
      const plats = PS.map(([x, y, z], i) => {
        place(R, island({ r: 3.4, seed: 101 + i, top: i === 3 ? 0x2c5e58 : 0x2f4f7a, deco: false }), x, y, z);
        const g = new THREE.Group(); place(R, g, x - 1.8, y + 1.2, z - 1.2);
        const p = mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 8), mat(0x9aa3c7, { metal: 0.5 })); p.position.y = 1.1; g.add(p);
        const lm = glowMat(COLS[i], 0.6); const b = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), lm); b.position.y = 2.4; g.add(b);
        const h = halo(COLS[i], 2.4, 0.0); h.position.y = 2.4; g.add(h);
        const nm = tag(R, NAMES[i], x, y + 0.4, z + 4.2, ['indigo', 'amber', 'cyan', 'lime'][i], 0.6);
        return { x, y, z, lm, h, nm, col: COLS[i] };
      });
      const bob = place(R, bit({ scale: 1.4 }), 13, PS[3][1] + 1.2, 1.6);
      const env = place(R, envelope({ s: 1.5 }));
      const T = { t1: K.say('Our system accepts the send'), t2: K.say("The other side's SMTP accepts it"), t3: K.say('It lands in the inbox'), t4: K.say('The user reads it'), not: K.say('None of the first three') };
      const ne = tag(R, '≠', 7.5, 9.2, -1, 'red', 1.1, MONO), rd = tag(R, 'Read ✓', 13, PS[3][1] + 4.2, 1.6, 'lime', 0.65);
      return { plats, bob, env, T, ne, rd, PS };
    },
    update(s, lt, d, K) {
      const T = s.T, PS = s.PS;
      camKeys(K, lt, [[0, [-19, 12, 25], [-10, -0.5, 3]], [T.t1 + 0.6, [-16, 12, 25], [-8, 0.5, 2]], [T.t2, [-8, 11, 22], [-3, 3.5, 0]], [T.t3, [-3, 13, 23], [1, 5, -1]], [T.t4 + 0.4, [2, 16, 27], [4, 5.5, 0]], [d, [1, 17, 30], [3, 5, 0]]], 36);
      K.fx.dof(0.5, 0.3, 1.8);
      const top = (i) => [PS[i][0], PS[i][1] + 2.4, PS[i][2]];
      const ts = [T.t1, T.t2, T.t3, T.t4];
      const segs = [[ts[1] - 0.7, ts[1] - 0.05, top(0), top(1), 3], [ts[2] - 0.7, ts[2] - 0.05, top(1), top(2), 3], [ts[3] - 0.9, ts[3] - 0.1, top(2), [13, PS[3][1] + 3.0, 1.6], 3.5]];
      const p = route(lt, segs);
      s.env.at(p).face(0, Math.sin(lt * 2) * 0.08).tint(lt > T.t4 ? PAL.lime : C.smtp).show(eBack(P(lt, T.t1 - 0.8, T.t1 - 0.4)) * (1 - P(lt, T.t4 + 0.3, T.t4 + 0.8)));
      const dimK = pulse(lt, T.not - 0.2, d, 0.4);
      s.plats.forEach((pl, i) => {
        const on = P(lt, ts[i] - 0.2, ts[i] + 0.3), k = on * (i < 3 ? 1 - 0.5 * dimK : 1);
        setGlow(pl.lm, on > 0 ? pl.col : 0x555577, 0.6 + 2.0 * k); pl.h.material.color.set(pl.col).multiplyScalar(0.8 * k);
        pl.nm.show(eOut(P(lt, ts[i] - 0.5, ts[i])));
      });
      const r = P(lt, T.t4 + 0.4, T.t4 + 1.2);
      s.bob.at(13, PS[3][1] + 1.2 + hop(r) * 1.0, 1.6).face(-0.5).tint(r > 0 ? PAL.lime : PAL.cyan, r > 0 ? 0.5 : 0.32).blink(false).show(1);
      s.rd.show(eOut(P(lt, T.t4 + 0.4, T.t4 + 0.9)));
      s.ne.show(eBack(P(lt, T.not - 0.1, T.not + 0.4)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = eOut(P(lt, T.not - 0.1, T.not + 0.5)) * fadeOut(lt, d);
      H.card(60, 380, 520, { tag: 'SMTP 250', title: 'Accepted ≠ read', lines: [['Levels 1–3: delivery handoffs', H.COL.mute], ['Level 4: the user opened it', H.COL.lime]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = mailWorld(K);
      const env = Array.from({ length: 6 }, () => place(K.root, envelope({ s: 1.5 })));
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 230 + i })));
      K.meta.stars[0].at = K.say('Roles:', -0.3); K.meta.stars[1].at = K.say('Separation:', -0.3); K.meta.stars[2].at = K.say('Shards:', -0.3);
      return { w, env, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(10, 22, p), lerp(24, 32, p), lerp(46, 54, p)], [0, lerp(4, 6, p), -3], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      worldIdle(s.w, lt, { names: 0 });
      s.w.lh.aim(IDLE(lt)).beam(1).lamp(2.0);
      for (const b of [s.w.smtp, s.w.al, s.w.imap, s.w.http, s.w.dns]) b.draw(1).flow(lt);
      s.w.lap.glow(C.http, 1.4);
      s.env.forEach((e, i) => { const u = (lt * 0.12 + i / 6) % 1, q = s.w.smtp.at(u); e.at(q.x, q.y + 0.7, q.z).face(0, 0).tint([C.smtp, PAL.lime, PAL.cyan][i % 3]).show(Math.min(eOut(u * 10), 1 - P(u, 0.92, 1))); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15, a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 10; f.at(Math.cos(a) * r, 18 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.proto.cues = (K, s) => [[s.T.s, 'whoosh', 0.5], [s.T.mx, 'packet', 0.5], [s.T.f - 0.5, 'packet', 0.5], [s.T.sm, 'rise', 0.5], [s.T.bob + 1.3, 'pop', 0.6], [s.T.http, 'select', 0.5]];
scenes.send.cues = (K, s) => [[s.T.lb + 0.3, 'pass', 0.5], ...[0, 1, 2, 3].map((i) => [s.T.lim - 0.2 + i * 0.28, 'deny', 0.45]), [s.T.att - 0.3, 'whoosh', 0.4], [s.T.att + 0.8, 'drop', 0.5], [s.T.fail, 'deny', 0.7], [s.T.scan, 'tick', 0.5], [s.T.scan + 0.8, 'chime', 0.5], [s.T.out, 'whoosh', 0.6], [s.T.sent + 1.0, 'pop', 0.6]];
scenes.backlog.cues = (K, s) => [[s.T.wk, 'pop', 0.5], [s.T.wk + 0.45, 'pop', 0.5], [s.T.wk + 0.9, 'pop', 0.5], [s.T.worse, 'impact', 0.8], [s.a1 + 0.8, 'deny', 0.5], [s.a2 + 0.8, 'deny', 0.5], [s.a1 + 1.5, 'tick', 0.5], [s.a2 + 1.5, 'tick', 0.5], [s.a3 + 0.8, 'pass', 0.6], [s.T.perm + 0.3, 'deny', 0.7], [s.T.perm + 1.4, 'drop', 0.6]];
scenes.receive.cues = (K, s) => [[s.T.in, 'pass', 0.5], [s.T.rej, 'deny', 0.7], [s.T.att + 0.8, 'drop', 0.5], [s.T.db + 1.2, 'pop', 0.5], [s.T.db + 1.5, 'pop', 0.5], [s.T.rt + 0.2, 'packet', 0.5], [s.T.ws + 0.9, 'chime', 0.6], [s.T.http + 0.5, 'packet', 0.5]];
scenes.store.cues = (K, s) => [[s.T.q + 1.4, 'whoosh', 0.5], [s.T.d40, 'rise', 0.5], [s.T.p20, 'rise', 0.6], [s.T.ref, 'chime', 0.5]];
scenes.shard.cues = (K, s) => [...s.mails.map((m) => [m.t0 + 2.5, 'pop', 0.4]), [s.T.ops, 'select', 0.5], [s.T.ck + 0.3, 'tick', 0.5]];
scenes.views.cues = (K, s) => [[s.T.pull - 0.3, 'whoosh', 0.6], [s.T.big - 0.4, 'rain', 0.7], [s.T.big + 1.4, 'impact', 0.7], [s.T.tab, 'rise', 0.6], [s.T.mark + 0.3, 'pop', 0.6], [s.T.dup + 0.5, 'shield', 0.7]];
scenes.search.cues = (K, s) => [[s.T.w + 0.5, 'drop', 0.5], [s.T.k + 0.9, 'packet', 0.5], [s.T.miss, 'deny', 0.6], [s.T.no + 0.2, 'deny', 0.5], [s.T.chk, 'chime', 0.5], [s.tPass, 'packet', 0.5], [s.tPass + 1.9, 'pass', 0.7]];
scenes.levels.cues = (K, s) => [[s.T.t1, 'pop', 0.5], [s.T.t2, 'pop', 0.5], [s.T.t3, 'pop', 0.5], [s.T.t4 + 0.4, 'chime', 0.7]];
scenes.send.portrait = { view: { w: 1750, cx: 600, cy: 660 } };
scenes.backlog.portrait = { view: { w: 1400, cx: 470, cy: 660 } };
scenes.receive.portrait = { view: { w: 1500, cx: 540, cy: 660 } };
scenes.views.portrait = { view: { w: 1700, cx: 540, cy: 800 }, hud: 'none' };
scenes.levels.portrait = { view: { w: 1300, cx: 540, cy: 560 }, hud: [60, 380, 580, 540] };
scenes.store.portrait = { view: { w: 1450, cx: 540, cy: 660 } };
