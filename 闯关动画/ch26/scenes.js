// 第 26 关 · 支付系统「一笔钱，只扣一次」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 26, title: '支付系统', en: 'Payment System', quest: '一笔钱，只扣一次',
  objectives: ['走通收款航线和账本', '超时也不重复扣款', '用对账收敛差异'],
  stars: [{ word: '幂等键', sub: '重试也只扣一次' }, { word: '对账', sub: '让不一致收敛' }, { word: '复式记账', sub: '每一分钱都有来处' }],
  events: [
    { type: 'achieve', text: '装备：复式账本', at: ['ledger', '两边都记上', 0.4] },
    { type: 'objective', idx: 0, at: ['ledger', 'vEnd', 0.2] },
    { type: 'achieve', text: '装备：托管支付页', at: ['hosted', '验过签名再记账', 0.3] },
    { type: 'warn', text: '超时 ≠ 失败', at: ['timeout', '超时不等于失败', -0.2] },
    { type: 'boss', text: '首领：重复扣款', at: ['dup', 0.5] },
    { type: 'defeat', text: '重复扣款', at: ['idem', '不再扣款', 0.2] },
    { type: 'achieve', text: '装备：幂等键', at: ['idem', '同一个操作提交多少次', 0] },
    { type: 'achieve', text: '装备：指数退避', at: ['retry', '可以重试的失败', -0.2] },
    { type: 'objective', idx: 1, at: ['retry', 'vEnd', 0.2] },
    { type: 'objective', idx: 2, at: ['recon', '不改写历史', 0.6] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, money: PAL.amber, psp: PAL.pink, svc: PAL.indigo };
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const inn = (lt, t, f = 0.45) => eOut(P(lt, t, t + f));
const ST = {
  info: { color: '#e6e4ff' },
  name: { color: '#e0e1ff', border: PAL.indigo },
  ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime },
  bad: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red },
  warn: { color: '#ffe9c2', bg: 'rgba(70,46,8,0.88)', border: PAL.amber },
  ext: { color: '#ffd6f1', bg: 'rgba(70,14,60,0.86)', border: PAL.pink },
};
const tag = (root, text, st = 'info', size = 0.62, x = 0, y = 0, z = 0, font = SANS) => place(root, label(text, { size, font, ...ST[st] }), x, y, z);
/** 抛物线跳跃：a→b，k∈[0,1]，h 为额外高度 */
const arc = (a, b, k, h = 2) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
/** 沿多段跳跃移动：legs=[{t0,t1,b,h}]，返回 [pos, 是否在空中] */
function route(lt, start, legs) {
  let p = start;
  for (const L of legs) { if (lt < L.t0) return [p, false]; if (lt < L.t1) return [arc(p, L.b, eIO(P(lt, L.t0, L.t1)), L.h ?? 2), true]; p = L.b; }
  return [p, false];
}
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** 镜头关键帧：ks=[[t,[pos],[tgt]]]，返回 [pos, tgt] */
const camK = (lt, ks) => { const v = keys(lt, ks.map(([t, p, q]) => [t, [...p, ...q]])); return [v.slice(0, 3), v.slice(3)]; };

// ───────── 本章道具 ─────────
/** PSP 金库：柱廊 + 金字塔顶 + 圆形金库门（open 打开，inner 门内发光） */
function vault({ s = 1 } = {}) {
  const g = new THREE.Group(); g.scale.setScalar(s);
  const plinth = mesh(new RoundedBoxGeometry(8.4, 0.8, 6.4, 3, 0.2), mat(0x2a2550, { rough: 0.6 })); plinth.position.y = 0.4; g.add(plinth);
  const body = mesh(new RoundedBoxGeometry(7, 4.4, 5, 4, 0.3), mat(0x4b3d78, { rough: 0.45, clearcoat: 0.6 })); body.position.y = 3.0; g.add(body);
  for (const x of [-3.05, -2.15, 2.15, 3.05]) { const c = mesh(new THREE.CylinderGeometry(0.26, 0.3, 4.3, 14), mat(0xcfc6ff, { rough: 0.4 })); c.position.set(x, 3.0, 2.75); g.add(c); }
  const lint = mesh(new RoundedBoxGeometry(7.8, 0.5, 5.8, 3, 0.12), mat(0x5a4a8e, { rough: 0.4 })); lint.position.y = 5.45; g.add(lint);
  const roof = mesh(new THREE.ConeGeometry(5.2, 2.2, 4), mat(0x6a58a6, { rough: 0.5, flat: true })); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.78); roof.position.y = 6.8; g.add(roof);
  const band = new THREE.Mesh(new THREE.BoxGeometry(7.86, 0.16, 5.86), glowMat(PAL.pink, 1.6)); band.position.y = 5.2; g.add(band);
  const innerM = glowMat(PAL.amber, 1.2); const inner = new THREE.Mesh(new THREE.CircleGeometry(1.25, 40), innerM); inner.position.set(0, 2.6, 2.52); g.add(inner);
  const pivot = new THREE.Group(); pivot.position.set(-1.3, 2.6, 2.62); g.add(pivot);
  const dm = new THREE.MeshPhysicalMaterial({ color: 0xb98a3a, metalness: 0.85, roughness: 0.3, clearcoat: 1, emissive: 0x3a2400, emissiveIntensity: 0.4 });
  const door = mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 40), dm); door.rotation.x = Math.PI / 2; door.position.x = 1.3; pivot.add(door);
  const wheel = mesh(new THREE.TorusGeometry(0.55, 0.08, 8, 24), mat(0xffe2a0, { metal: 0.8, rough: 0.25 })); wheel.position.set(1.3, 0, 0.2); pivot.add(wheel);
  for (let i = 0; i < 3; i++) { const sp = mesh(new THREE.BoxGeometry(1.1, 0.07, 0.07), mat(0xffe2a0, { metal: 0.8, rough: 0.25 })); sp.position.set(1.3, 0, 0.2); sp.rotation.z = i * Math.PI / 3; pivot.add(sp); }
  const o = {
    g, top: 7.9,
    open(k = 0) { pivot.rotation.y = -clamp(k) * 1.7; inner.visible = k > 0.02; return o; },
    inner(c, k = 1.2) { setGlow(innerM, c, k); return o; },
    sign(c, k = 1.6) { setGlow(band.material, c, k); return o; },
  };
  o.open(0); return o;
}
/** 账本：打开的书，rows(n) 显示前 n 行（左页借方，右页贷方） */
function ledgerBook() {
  const g = new THREE.Group();
  const cover = mesh(new RoundedBoxGeometry(5.2, 0.35, 3.6, 3, 0.12), mat(0x7a2e4a, { rough: 0.5 })); cover.position.y = 0.18; g.add(cover);
  const pm = mat(0xf1e6cf, { rough: 0.8, clearcoat: 0 });
  for (const sx of [-1, 1]) { const pg = mesh(new RoundedBoxGeometry(2.4, 0.16, 3.2, 2, 0.05), pm); pg.position.set(sx * 1.24, 0.44, 0); pg.rotation.z = -sx * 0.06; g.add(pg); }
  const rows = [];
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.16), glowMat(sx < 0 ? PAL.amber : PAL.cyan, 1.3)); r.position.set(sx * 1.24, 0.58, -1.15 + i * 0.44); g.add(r); rows.push(r);
  }
  const o = { g, rows(n, k = 1) { rows.forEach((r, j) => { const i = Math.floor(j / 2), v = clamp(n - i) * k; r.visible = v > 0.02; r.scale.x = Math.max(0.01, v); }); return o; } };
  o.rows(0); return o;
}
/** 信用卡 */
function cardProp() {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(2.4, 1.5, 0.1, 2, 0.08), new THREE.MeshPhysicalMaterial({ color: 0x5a66e8, emissive: 0x3a46c8, emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1 })));
  const chip = mesh(new THREE.BoxGeometry(0.42, 0.32, 0.04), mat(PAL.amber, { metal: 0.8, rough: 0.3 })); chip.position.set(-0.7, 0.15, 0.06); g.add(chip);
  const st = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.14), glowMat(0xcfd8ff, 0.9)); st.position.set(0, -0.42, 0.06); g.add(st);
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 钥匙（幂等键） */
function keyProp(color = PAL.amber) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.8, roughness: 0.25, emissive: color, emissiveIntensity: 0.35, clearcoat: 1 });
  const r = mesh(new THREE.TorusGeometry(0.4, 0.13, 10, 24), m); r.position.x = -0.75; g.add(r);
  const sh = mesh(new THREE.BoxGeometry(1.25, 0.16, 0.16), m); sh.position.x = 0.25; g.add(sh);
  for (const [x, h] of [[0.55, 0.38], [0.8, 0.26]]) { const t = mesh(new THREE.BoxGeometry(0.14, h, 0.14), m); t.position.set(x, -h / 2, 0); g.add(t); }
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 数据包：发光小方块 */
function packet(color, s = 0.55) {
  const g = new THREE.Group(); const m = glowMat(color, 1.7);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.18), m)); const h = halo(color, s * 3, 0.45); g.add(h);
  const o = { g, at(p) { g.position.set(p[0], p[1], p[2]); return o; }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return o; }, tint(c) { setGlow(m, c, 1.7); h.material.color.set(c).multiplyScalar(0.45); return o; } };
  return o;
}
/** 带发光边框的平台 / 记录卡片 */
function slab(w, d, color, h = 0.4) {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); b.position.y = h / 2; g.add(b);
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
  const o = { g, color(c, k = 1.6) { setGlow(em, c, k); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  return o;
}
/** 记录卡片：slab + 顶面文字（canvas） */
function recTile(text, color) {
  const s = slab(5.2, 1.3, color, 0.3);
  const t = canvasTex(832, 208, (x, w, h) => { x.fillStyle = '#14163a'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4f1ff'; x.font = `700 92px ${SANS}`; x.textBaseline = 'middle'; x.fillText(text, 36, h / 2 + 4); });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 1.1), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); p.rotation.x = -Math.PI / 2; p.position.y = 0.33; s.g.add(p);
  return s;
}
/** 旗杆标记（wallet_updated / ledger_updated） */
function flag(color) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); pole.position.y = 1.7; g.add(pole);
  const fm = new THREE.MeshPhysicalMaterial({ color: 0x3a3866, emissive: color, emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.95, 6, 2), fm); cloth.position.set(0.78, 2.85, 0); g.add(cloth);
  const lm = glowMat(0x555577, 1); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), lm); bulb.position.y = 3.5; g.add(bulb);
  const o = { g, cloth, set(k) { fm.color.set(0x3a3866).lerp(new THREE.Color(color), k); fm.emissiveIntensity = 0.5 * k; setGlow(lm, k > 0.5 ? color : 0x555577, k > 0.5 ? 2.2 : 1); return o; } };
  return o;
}
/** 天平（复式记账）：tilt(a) a>0 左低右高；panPos(side) 返回盘面中心 */
function balance() {
  const g = new THREE.Group(), H0 = 6.4, L = 4.6, hang = 3.2;
  const base = mesh(new THREE.CylinderGeometry(1.6, 2.0, 0.5, 32), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); base.position.y = 0.25; g.add(base);
  const pil = mesh(new THREE.CylinderGeometry(0.22, 0.3, H0, 12), mat(0xb8a6ff, { metal: 0.5, rough: 0.3 })); pil.position.y = H0 / 2; g.add(pil);
  const fulc = mesh(new THREE.SphereGeometry(0.42, 16, 12), mat(PAL.amber, { metal: 0.7, rough: 0.3 })); fulc.position.y = H0; g.add(fulc);
  const bm = new THREE.Group(); bm.position.y = H0; g.add(bm);
  const bar = mesh(new RoundedBoxGeometry(L * 2 + 0.6, 0.3, 0.42, 2, 0.1), mat(0xb8a6ff, { metal: 0.5, rough: 0.3 })); bm.add(bar);
  const bmM = glowMat(PAL.cyan, 1.6); const strip = new THREE.Mesh(new THREE.BoxGeometry(L * 2, 0.06, 0.44), bmM); bm.add(strip);
  const pans = [-1, 1].map(() => {
    const pg = new THREE.Group(); g.add(pg);
    const dish = mesh(new THREE.CylinderGeometry(1.8, 1.3, 0.3, 32), mat(0x6a5aa8, { metal: 0.05, rough: 0.8, clearcoat: 0 })); dish.position.y = -hang; pg.add(dish);
    for (let i = 0; i < 3; i++) { const a = i * 2.094, s = mesh(new THREE.CylinderGeometry(0.025, 0.025, hang + 0.1, 4), mat(0xd8d0ff, { metal: 0.6 })); const dx = Math.cos(a) * 0.85, dz = Math.sin(a) * 0.85; s.position.set(dx, -hang / 2, dz); s.rotation.set(-Math.atan2(dz, hang) * 1, 0, Math.atan2(dx, hang)); pg.add(s); }
    return pg;
  });
  const o = {
    g, H0, L, hang,
    tilt(a) { bm.rotation.z = a; pans.forEach((pg, i) => { const sx = i ? 1 : -1; pg.position.set(sx * L * Math.cos(a), H0 + sx * L * Math.sin(a), 0); }); return o; },
    panPos(i) { const p = pans[i].position; return [p.x, p.y - hang + 0.15, p.z]; },
    glow(c) { setGlow(bmM, c, 1.6); return o; },
  };
  o.tilt(0); return o;
}
/** 浏览器屏幕：显示 PSP 托管支付页 */
function browser() {
  const g = new THREE.Group();
  const fr = mesh(new RoundedBoxGeometry(6.2, 4.2, 0.3, 3, 0.18), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); fr.position.y = 4.1; g.add(fr);
  const st = mesh(new THREE.CylinderGeometry(0.18, 0.25, 2.2, 10), mat(0x2b2846)); st.position.y = 1.1; g.add(st);
  const ft = mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.25, 24), mat(0x2b2846)); ft.position.y = 0.12; g.add(ft);
  const tex = canvasTex(720, 480, (x, w, h) => {
    x.fillStyle = '#16143a'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ff6ec7'; x.fillRect(0, 0, w, 78); x.fillStyle = '#1a0a1e'; x.font = `800 44px ${SANS}`; x.textBaseline = 'middle'; x.fillText('PSP 托管支付页', 28, 41);
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 4;
    for (const [yy, s] of [[130, '卡号  ●●●● ●●●● ●●●●'], [230, '有效期 / CVV']]) { x.strokeRect(40, yy, w - 80, 70); x.fillStyle = 'rgba(255,255,255,0.7)'; x.font = `600 34px ${SANS}`; x.fillText(s, 60, yy + 37); }
    x.fillStyle = '#9dff6a'; x.fillRect(w / 2 - 130, 350, 260, 80); x.fillStyle = '#0d1a08'; x.font = `800 40px ${SANS}`; x.textAlign = 'center'; x.fillText('支付', w / 2, 392);
  });
  const sm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xffffff });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(5.7, 3.8), sm); scr.position.set(0, 4.1, 0.16); g.add(scr);
  return { g, scr, bright(k) { sm.color.setScalar(0.25 + 0.75 * k); } };
}
/** 雾（超时）：一组慢慢漂移的半透明云团 */
function fogBank(root, cx, cz, n = 16, spread = 6) {
  const tex = canvasTex(256, 256, (x, w) => { const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, w); });
  const sp = Array.from({ length: n }, (_, i) => {
    const m = new THREE.SpriteMaterial({ map: tex, color: 0xa8a2d8, transparent: true, opacity: 0, depthWrite: false });
    const s = new THREE.Sprite(m); s.renderOrder = 9; root.add(s);
    return { s, m, x: cx + (rnd(i * 3 + 1) - 0.5) * spread * 2, y: Y + 0.6 + rnd(i * 5 + 2) * 3.4, z: cz + (rnd(i * 7 + 3) - 0.5) * 6, sc: 4.5 + rnd(i * 11) * 4, ph: rnd(i * 13) * 6.28 };
  });
  return { set(lt, k) { for (const f of sp) { f.s.position.set(f.x + Math.sin(lt * 0.4 + f.ph) * 1.2, f.y + Math.sin(lt * 0.6 + f.ph) * 0.25, f.z); f.s.scale.setScalar(f.sc * (0.85 + 0.15 * k)); f.m.opacity = 0.4 * k; f.s.visible = k > 0.01; } } };
}
/** 硬币堆：count(n) 显示 n 枚 */
function coinStack(root, x, y, z, n = 6) {
  const cs = Array.from({ length: n }, (_, i) => { const c = coin(); c.g.rotation.x = -Math.PI / 2; place(root, c, x, y + 0.08 + i * 0.15, z); return c; });
  return { cs, count(k) { cs.forEach((c, i) => c.show(i < k ? 1 : 0)); } };
}

// ───────── 共用世界：收款群岛 ─────────
function archipelago(root, { seed = 26 } = {}) {
  const main = place(root, island({ r: 13, seed, tiles: true }), 0, 0, 0);
  const svc = place(root, tower({ w: 3.4, d: 3.4, h: 7, color: 0x3b3f82, seed: 261 }), -4.5, Y, 0.5);
  const exe = place(root, tower({ w: 3.0, d: 3.0, h: 5.4, color: 0x33437e, seed: 262, light: PAL.cyan }), 4.5, Y, -0.5);
  const db1 = place(root, silo({ r: 0.9, h: 2.0, color: PAL.indigo, layers: 2 }), -8.2, Y, 2.6);
  const db2 = place(root, silo({ r: 0.8, h: 1.8, color: PAL.cyan, layers: 2 }), 7.6, Y, 2.0);
  const wal = place(root, silo({ r: 1.5, h: 3.4, color: PAL.amber, layers: 3 }), -7.5, Y, -6.5);
  const book = place(root, ledgerBook(), 1.5, Y, -7.5); book.g.rotation.y = 0.1;
  const uI = place(root, island({ r: 5, seed: seed + 5, top: 0x3b4f72, deco: false }), -24, -1.6, 9);
  const uY = -1.6 + Y;
  const pI = place(root, island({ r: 7.5, seed: seed + 9, top: 0x5a3f6e, deco: false }), 27, -0.6, -6);
  const pY = -0.6 + Y;
  const vlt = place(root, vault({ s: 0.85 }), 27, pY, -7.5);
  const br = beam([[-19.5, uY + 0.1, 8], [-14, Y + 1.5, 6.5], [-11, Y + 0.1, 5]], { color: PAL.cyan, r: 0.06, k: 1.1, dash: 10 });
  const br2 = beam([[12.5, Y + 0.1, -1.5], [17, Y + 1.8, -3], [20.5, pY + 0.1, -4.5]], { color: PAL.pink, r: 0.06, k: 1.1, dash: 10 });
  root.add(br.g, br2.g);
  const names = {
    user: tag(root, '用户', 'name', 0.6, -24, uY + 3.2, 9),
    svc: tag(root, '支付服务', 'name', 0.6, -4.5, Y + 9.6, 0.5),
    exe: tag(root, '支付执行器', 'name', 0.6, 4.5, Y + 8.0, -0.5),
    psp: tag(root, 'PSP · 外部支付服务商', 'ext', 0.6, 27, pY + 8.4, -7.5),
    wal: tag(root, '钱包', 'warn', 0.58, -7.5, Y + 4.6, -6.5),
    book: tag(root, '账本', 'name', 0.58, 1.5, Y + 1.8, -7.5),
  };
  return { main, svc, exe, db1, db2, wal, book, uI, pI, vlt, br, br2, names, uY, pY };
}
/** 群岛上的站点（快递员站的位置） */
const STOP = { user: [-24, -0.4, 10.5], svc: [-4.5, Y, 3.3], db1: [-8.2, Y + 2.5, 2.6], exe: [4.5, Y, 2.0], psp: [27, -0.6 + Y + 0.7, -2.4], wal: [-7.5, Y, -4.2], book: [1.5, Y, -5.0] };
/** 快递员：头顶一枚硬币的请求精灵 */
function courier(root, color = C.req) {
  const b = place(root, bit({ color, scale: 1.1 }));
  const c = coin(); c.g.position.y = 1.45; c.g.scale.setScalar(0.85); b.g.add(c.g);
  return { b, c };
}

// ───────── 共用世界：超时之桥（执行器岛 ↔ PSP 岛） ─────────
function bridgeWorld(root, { seed = 31 } = {}) {
  const A = place(root, island({ r: 7.5, seed, tiles: true }), -15, 0, 0);
  const B = place(root, island({ r: 8.5, seed: seed + 4, top: 0x5a3f6e, deco: false }), 15, 0, -1);
  const exe = place(root, tower({ w: 3.0, d: 3.0, h: 5.4, color: 0x33437e, seed: 262, light: PAL.cyan }), -16.5, Y, -2);
  const db = place(root, silo({ r: 0.95, h: 2.2, color: PAL.cyan, layers: 2 }), -12.4, Y, -3.4);
  const vlt = place(root, vault({ s: 0.9 }), 16, Y, -3);
  const bm = mat(0x6b4a52, { rough: 0.8 });
  for (let k = 0; k < 11; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.3, 3.2, 2, 0.1), bm); pl.position.set(-7.4 + k * 1.33, Y - 0.2, 1.0); root.add(pl); }
  for (const sz of [-0.55, 2.55]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.08, 0.08), glowMat(PAL.cyan, 1.4)); rl.position.set(-0.75, Y + 0.6, sz); root.add(rl); }
  const names = { exe: tag(root, '支付执行器', 'name', 0.6, -16.5, Y + 8.0, -2), psp: tag(root, 'PSP', 'ext', 0.62, 16, Y + 8.4, -3), db: tag(root, '执行器数据库', 'name', 0.55, -12.4, Y + 3.3, -3.4) };
  return { A, B, exe, db, vlt, names };
}
const LANE = { a: [-10.5, Y + 0.9, 1.0], b: [12.0, Y + 0.9, 1.0] };

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const w = archipelago(K.root);
      const cs = [0, 1, 2, 3, 4].map((i) => courier(K.root, [C.req, C.ok, C.money, C.req, C.ok][i]));
      return { w, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-52, -40, p), lerp(30, 22, p), lerp(56, 46, p)], [lerp(-6, -4, p), 2, lerp(4, 2, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.w.svc.blink(lt); s.w.exe.blink(lt); s.w.vlt.open(0.15 + 0.1 * Math.sin(lt)).inner(PAL.amber, 1.0);
      s.w.br.flow(lt * 0.6).draw(1); s.w.br2.flow(lt * 0.6).draw(1);
      s.w.book.rows(3); s.w.wal.fill(0.55);
      Object.values(s.w.names).forEach((n) => n.show(0));
      s.cs.forEach(({ b, c }, i) => {
        const a = (i / 5) * 6.28 + lt * 0.5, r = 3.2;
        b.at(-24 + Math.cos(a) * r, s.w.uY + hop((lt * 1.6 + i * 0.2) % 1) * 0.3, 9 + Math.sin(a) * r).face(a + Math.PI).show(1);
        c.g.rotation.y = lt * 2.5 + i;
      });
    },
  },

  // ───────── 收款航线 ─────────
  flow: {
    mood: 'calm', stage: '熟悉航线 · 收款流程', portrait: { view: { w: 1080 } },
    build(K) {
      const w = archipelago(K.root);
      const cr = courier(K.root);
      const rec1 = place(K.root, packet(PAL.indigo, 0.5)), rec2 = place(K.root, packet(PAL.cyan, 0.5));
      const card = place(K.root, cardProp(), 27, 0, -2); card.g.rotation.y = -0.3;
      const flash = place(K.root, burst({ color: PAL.amber, n: 22, spread: 2.2, up: 2.2 }));
      const T = {
        u: K.say('用户点击下单', -0.2), s: K.say('送到支付服务', -0.3), sdb: K.say('先存进数据库', -0.1),
        e: K.say('交给支付执行器', -0.3), edb: K.say('执行器也先存库', 0), p: K.say('再调用外部', -0.2), c: K.say('去扣信用卡', -0.1),
        done: K.say('扣款完成', -0.3), wal: K.say('更新卖家的钱包', 0.1), led: K.say('最后在账本里记一笔', -0.4),
      };
      const legs = [
        { t0: T.s, t1: T.s + 1.3, b: STOP.svc, h: 5 },
        { t0: T.e, t1: T.e + 1.0, b: STOP.exe, h: 3 },
        { t0: T.p, t1: T.p + 1.8, b: STOP.psp, h: 7 },
        { t0: T.done, t1: T.done + 2.0, b: STOP.wal, h: 9 },
        { t0: T.led, t1: T.led + 1.0, b: STOP.book, h: 3 },
      ];
      const steps = [[T.u, 1, '用户点击下单'], [T.s, 2, '支付服务存下支付事件'], [T.e, 3, '交给支付执行器'], [T.edb, 4, '执行器存下支付订单'], [T.p, 5, '调用 PSP 扣信用卡'], [T.done, 6, '更新卖家钱包'], [T.led, 8, '账本记一笔']];
      return { w, cr, rec1, rec2, card, flash, T, legs, steps };
    },
    update(s, lt, d, K) {
      const T = s.T;
      // 镜头：左（用户 + 支付服务）→ 中（执行器）→ 右（PSP）→ 回到中后（钱包 + 账本）
      const cam = camK(lt, [
        [0, [-24, 15, 36], [-17, 0, 5]], [T.u + 1.2, [-23, 16, 36], [-15, 0, 5]], [T.s + 1.0, [-18, 17, 30], [-6, 1, 2]], [T.e + 0.8, [-4, 17, 30], [2, 1, 0]],
        [T.p + 0.6, [14, 16, 26], [22, 2, -5]], [T.c + 1.2, [17, 16, 24], [24, 2, -5]], [T.done + 1.4, [-8, 18, 22], [-4, 1, -5]], [d, [-3, 18, 21], [-3, 1, -6]],
      ]);
      K.cam.set(cam[0], cam[1], 34);
      K.fx.dof(0.5, 0.22, 2.4);
      const w = s.w; w.svc.blink(lt); w.exe.blink(lt);
      w.br.flow(lt * 0.8).draw(1); w.br2.flow(lt * 0.8).draw(1);
      const atP = K.U.PORTRAIT ? pulse(lt, T.p + 0.2, T.done + 1.0, 0.3) : 0, early = K.U.PORTRAIT ? 1 - inn(lt, T.s + 0.8) : 1;
      Object.entries(w.names).forEach(([k, n]) => n.show(inn(lt, 0.6) * (k === 'psp' ? 1 : 1 - atP) * (k === 'user' ? early : 1)));
      // 快递员
      const [pos, air] = route(lt, STOP.user, s.legs);
      const paid = lt > T.c + 0.6;
      s.cr.b.at(pos[0], pos[1] + (air ? 0 : hop((lt * 1.8) % 1) * 0.15), pos[2]).face(0.3).tint(paid ? C.ok : C.req, paid ? 0.5 : 0.32).show(eBack(P(lt, T.u, T.u + 0.4)));
      // 硬币：扣款时飞进金库，完成后换成钱包里的入账
      const cp = P(lt, T.c, T.c + 0.6);
      s.cr.c.g.visible = cp < 1; s.cr.c.g.position.set(0, 1.45 + hop(cp) * 1.2, cp * -3.5); s.cr.c.g.rotation.y = lt * 3;
      s.flash.at(27, w.pY + 2.2, -4.8).play(P(lt, T.c + 0.4, T.c + 1.4));
      w.vlt.open(pulse(lt, T.c - 0.4, T.c + 1.6, 0.4)).inner(PAL.amber, 1.2);
      s.card.g.position.set(25, w.pY + 2.6 + Math.sin(lt * 2) * 0.12, -2.0); s.card.show(pulse(lt, T.p + 0.8, T.done + 0.6, 0.3)); s.card.g.rotation.z = 0.15;
      // 存库：记录方块落进数据库
      const r1 = P(lt, T.sdb, T.sdb + 0.8); s.rec1.at(arc([-4.5, Y + 1.5, 3.3], [-8.2, Y + 2.3, 2.6], eIO(r1), 1.6)).show(r1 > 0 && r1 < 1 ? 1 : 0);
      const r2 = P(lt, T.edb, T.edb + 0.8); s.rec2.at(arc([4.5, Y + 1.5, 2.0], [7.6, Y + 2.1, 2.0], eIO(r2), 1.6)).show(r2 > 0 && r2 < 1 ? 1 : 0);
      w.db1.fill(0.3 + 0.25 * eOut(P(lt, T.sdb + 0.7, T.sdb + 1.1))).color(PAL.indigo, 2.4 + 2 * pulse(lt, T.sdb + 0.7, T.sdb + 1.5, 0.2));
      w.db2.fill(0.3 + 0.25 * eOut(P(lt, T.edb + 0.7, T.edb + 1.1))).color(PAL.cyan, 2.4 + 2 * pulse(lt, T.edb + 0.7, T.edb + 1.5, 0.2));
      w.wal.fill(0.3 + 0.35 * eOut(P(lt, T.wal + 0.4, T.wal + 1.2)));
      w.book.rows(2 + 2 * eOut(P(lt, T.led + 0.9, T.led + 1.6)));
    },
    hud(s, lt, d, H) {
      let cur = null; for (const st of s.steps) if (lt >= st[0]) cur = st;
      if (!cur) return;
      const k = P(lt, cur[0], cur[0] + 0.35), a = Math.min(inn(lt, s.steps[0][0]), fadeOut(lt, d));
      H.card(1356, 262, 500, { tag: `收款流程 · 第 ${cur[1]} 步`, title: cur[2], color: cur[1] === 5 ? H.COL.pink : cur[1] >= 6 ? H.COL.lime : H.COL.cyan, a: a * (0.4 + 0.6 * k) });
    },
  },

  // ───────── 任务一：状态机 ─────────
  state: {
    mood: 'calm', stage: '任务一 · 支付订单的状态', portrait: { view: { w: 1080 } },
    build(K) {
      place(K.root, island({ r: 14, seed: 33, tiles: true }), 0, 0, 0);
      const pI = place(K.root, island({ r: 6, seed: 36, top: 0x5a3f6e, deco: false }), 4, -3, -26);
      const vlt = place(K.root, vault({ s: 0.75 }), 4, -3 + Y, -27);
      const PADS = [['未开始', 'NOT_STARTED', [-9, 3], PAL.indigo], ['执行中', 'EXECUTING', [-1.5, 3], PAL.amber], ['成功', 'SUCCESS', [6.5, -2], PAL.lime], ['失败', 'FAILED', [6.5, 7.5], PAL.red]];
      const pads = PADS.map(([zh, en, [x, z], col]) => {
        const p = place(K.root, slab(4.4, 4.0, col, 0.35), x, Y, z);
        const l1 = tag(K.root, zh, 'info', 0.72, x, Y + 2.5, z - 1.0), l2 = tag(K.root, en, 'info', 0.55, x, Y + 1.6, z - 1.0, MONO);
        l2.L.bg = null; l2.L.color = '#' + col.toString(16).padStart(6, '0');
        return { p, l1, l2, col, x, z };
      });
      const lines = [[pads[0], pads[1]], [pads[1], pads[2]], [pads[1], pads[3]]].map(([a, b]) => { const bm = beam([[a.x + 2.2, Y + 0.25, a.z], [(a.x + b.x) / 2 + 1, Y + 0.25, (a.z + b.z) / 2], [b.x - 2.2, Y + 0.25, b.z]], { color: PAL.indigo, r: 0.08, k: 1.2, dash: 8 }); K.root.add(bm.g); return bm; });
      const tok = place(K.root, slab(2.4, 1.6, PAL.cyan, 0.3)); const tokL = tag(K.root, '支付订单', 'name', 0.58);
      const ask = beam([[-1.5, Y + 1.0, 3], [2, Y + 8, -10], [4, -3 + Y + 3, -23.5]], { color: PAL.pink, r: 0.07, k: 1.1, dash: 18 }); K.root.add(ask.g);
      const q = tag(K.root, 'PSP 扣了吗？', 'ext', 0.62, 4, -3 + Y + 8.5, -25);
      const fW = place(K.root, flag(PAL.lime), 11.2, Y, 0.6), fL = place(K.root, flag(PAL.lime), 11.6, Y, 4.0);
      const lW = tag(K.root, 'wallet_updated', 'info', 0.55, 12.0, Y + 4.4, 0.6, MONO), lL = tag(K.root, 'ledger_updated', 'info', 0.55, 12.4, Y + 4.4, 4.0, MONO);
      const T = { pads: ['未开始', '执行中、', '成功', '失败'].map((w) => K.say(w, -0.2)), ex: K.say('库里写着执行中', -0.2), no: K.say('不代表', 0), ok: K.say('钱包和账本', -0.6), fl: K.say('各有一个标记', -0.2), upd: K.say('记下自己有没有更新', 0.2), trk: K.say('每一步都能单独追踪') };
      return { pads, lines, tok, tokL, ask, q, vlt, fW, fL, lW, lL, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-14, 30, 34], [-1, 1, 2]], [T.ex, [-8, 24, 30], [0, 1, 1]], [T.no + 0.6, [-10, 20, 26], [1, 2, -10]], [T.ok + 0.4, [-10, 20, 26], [1, 2, -10]], [T.fl + 0.8, [-2, 18, 26], [6, 0, 1]], [d, [1, 17, 25], [6, 0, 1]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      s.pads.forEach((pd, i) => { const a = eBack(P(lt, T.pads[i], T.pads[i] + 0.45)); pd.p.show(eOut(P(lt, 0.3, 1.0))); pd.l1.show(a); pd.l2.show(a); pd.p.color(a > 0.5 ? pd.col : 0x555577, i === 3 ? 0.9 : a > 0.5 ? 1.6 : 0.8); });
      s.lines.forEach((l, i) => l.flow(lt * 0.8).draw(eOut(P(lt, T.pads[i + 1] - 0.2, T.pads[i + 1] + 0.5))));
      // 订单令牌：未开始 → 执行中 → 成功
      const p0 = [s.pads[0].x, Y + 0.4, s.pads[0].z], p1 = [s.pads[1].x, Y + 0.4, s.pads[1].z], p2 = [s.pads[2].x, Y + 0.4, s.pads[2].z];
      const [pos] = route(lt, p0, [{ t0: T.ex, t1: T.ex + 0.7, b: p1, h: 2 }, { t0: T.ok, t1: T.ok + 0.8, b: p2, h: 2.5 }]);
      const col = lt > T.ok + 0.6 ? PAL.lime : lt > T.ex + 0.5 ? PAL.amber : PAL.cyan;
      s.tok.g.position.set(...pos); s.tok.color(col, 2.2).show(eBack(P(lt, 0.8, 1.2)));
      s.tokL.g.position.set(pos[0], pos[1] + 0.5, pos[2] + 1.9); s.tokL.show(inn(lt, 1.0));
      // 执行中 ≠ 已扣款：问号光路伸向远处的 PSP
      const askA = pulse(lt, T.no - 0.2, T.ok + 0.5, 0.3);
      s.ask.flow(lt).draw(eOut(P(lt, T.no - 0.2, T.no + 0.8))).alpha(askA); s.q.show(pulse(lt, T.no + 0.5, T.ok + 0.6, 0.3));
      s.vlt.open(0).inner(PAL.amber, 1.0).sign(lt > T.ok - 0.1 ? PAL.lime : PAL.pink, 1.6 + pulse(lt, T.ok - 0.2, T.ok + 0.8, 0.2) * 1.5);
      // 两面旗：钱包、账本各自记录
      const fa = eBack(P(lt, T.fl, T.fl + 0.5));
      s.fW.g.scale.setScalar(Math.max(0.001, fa)); s.fL.g.scale.setScalar(Math.max(0.001, fa)); s.fW.g.visible = s.fL.g.visible = fa > 0.01;
      const w1 = eOut(P(lt, T.upd, T.upd + 0.5)), w2 = eOut(P(lt, T.upd + 1.1, T.upd + 1.6));
      s.fW.set(w1); s.fL.set(w2);
      s.fW.cloth.rotation.y = Math.sin(lt * 3) * 0.15; s.fL.cloth.rotation.y = Math.sin(lt * 3 + 1) * 0.15;
      s.lW.set(w1 > 0.5 ? 'wallet_updated ✓' : 'wallet_updated', w1 > 0.5 ? '#c8ff9e' : '#e6e4ff').show(fa);
      s.lL.set(w2 > 0.5 ? 'ledger_updated ✓' : 'ledger_updated', w2 > 0.5 ? '#c8ff9e' : '#e6e4ff').show(fa);
    },
    hud(s, lt, d, H) {
      const a = pulse(lt, s.T.no + 0.2, s.T.fl, 0.35);
      H.card(1356, 262, 500, { tag: 'EXECUTING ≠ CHARGED', title: '执行中 ≠ 已扣款', lines: [['库里的状态，只是自己的记录', H.COL.ink], ['PSP 的结果要另外确认', H.COL.mute]], color: H.COL.amber, a });
    },
  },

  // ───────── 复式记账：天平 ─────────
  ledger: {
    mood: 'calm', stage: '装备 · 复式账本',
    build(K) {
      place(K.root, island({ r: 13, seed: 44, tiles: true }), 0, 0, 0);
      const bal = place(K.root, balance(), 0, Y, -1);
      const book = place(K.root, ledgerBook(), 8.5, Y, 3.5); book.g.rotation.y = -0.5;
      const mk = (col) => { const g = new THREE.Group(); const m = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.3, clearcoat: 1 }); g.add(mesh(new RoundedBoxGeometry(1.9, 0.8, 1.5, 3, 0.15), m)); K.root.add(g); return g; };
      const bD = mk(PAL.amber), bC = mk(PAL.amber);
      const lD = tag(K.root, '借方 $1', 'warn', 0.62), lC = tag(K.root, '贷方 $1', 'warn', 0.62);
      const nB = tag(K.root, '买家', 'name', 0.66), nS = tag(K.root, '卖家', 'name', 0.66);
      const st = tag(K.root, '', 'ok', 0.68);
      const T = { d: K.say('买家这边借方', -0.2), c: K.say('卖家那边贷方', -0.2), eq: K.say('借方合计等于贷方合计', -0.2), one: K.say('只记一边', -0.2), both: K.say('两边都记上', -0.3), trace: K.say('钱从哪来') };
      return { bal, book, bD, bC, lD, lC, nB, nS, st, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.cam.orbit([0, 4.2, -1], lerp(-14, 12, eIO(P(lt, 0, d))), lerp(20, 15, eIO(P(lt, 0, d))), 30, 36);
      K.fx.dof(0.5, 0.24, 2.2);
      // 借方块、贷方块的“在盘上”程度：只记一边时贷方被拿走
      const onD = eOut(P(lt, T.d + 0.2, T.d + 0.8));
      const onC = eOut(P(lt, T.c + 0.2, T.c + 0.8)) * (1 - eOut(P(lt, T.one, T.one + 0.5))) + eOut(P(lt, T.both, T.both + 0.6)) * (lt > T.one ? 1 : 0);
      const tiltT = (onD - onC) * 0.2;
      const shakeK = pulse(lt, T.one + 0.2, T.both + 0.2, 0.2);
      s.bal.tilt(tiltT + Math.sin(lt * 9) * 0.01 * shakeK);
      const unbalanced = Math.abs(onD - onC) > 0.5;
      s.bal.glow(unbalanced ? PAL.red : onD > 0.5 && onC > 0.5 ? PAL.lime : PAL.cyan);
      const pD = s.bal.panPos(0), pC = s.bal.panPos(1);
      const place2 = (blk, lab, p, on, from) => {
        const q = mix(from, [p[0], p[1] + 0.4, p[2]], on);
        blk.position.set(q[0], q[1], q[2]); blk.visible = on > 0.01; blk.scale.setScalar(Math.max(0.001, Math.min(1, on * 1.5)));
        lab.g.position.set(q[0], q[1] + 1.3, q[2]); lab.show(on);
      };
      place2(s.bD, s.lD, pD, onD, [pD[0], pD[1] + 6, pD[2]]);
      place2(s.bC, s.lC, pC, onC, [pC[0], pC[1] + 6, pC[2]]);
      s.nB.g.position.set(pD[0], pD[1] - 1.0, pD[2] + 2.2); s.nB.show(inn(lt, T.d - 0.4));
      s.nS.g.position.set(pC[0], pC[1] - 1.0, pC[2] + 2.2); s.nS.show(inn(lt, T.c - 0.4));
      s.st.g.position.set(0, Y + 8.6, -1);
      if (unbalanced && lt > T.one) s.st.set('✕ 失衡', '#ffd1d6'), (s.st.L.bg = 'rgba(80,10,24,0.88)'), (s.st.L.border = '#ff4d5e');
      else s.st.set('借 = 贷 ✓', '#e6ffd6'), (s.st.L.bg = 'rgba(20,60,20,0.88)'), (s.st.L.border = '#9dff6a');
      s.st.show(Math.max(pulse(lt, T.eq, T.one + 0.1, 0.3), pulse(lt, T.one + 0.5, T.both + 0.3, 0.2), inn(lt, T.both + 0.7)));
      s.book.rows(eOut(P(lt, T.d + 0.4, T.d + 1.0)) * 0.5 + eOut(P(lt, T.c + 0.4, T.c + 1.0)) * 0.5 + 1 + eOut(P(lt, T.trace, T.trace + 1.5)) * 2);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.d - 0.2), fadeOut(lt, d)); if (a <= 0) return;
      H.card(1356, 262, 500, { tag: 'DOUBLE-ENTRY · 一张凭证', title: '买家 $1 → 卖家 $1', lines: [['买家　借方 $1', H.COL.amber], ['卖家　贷方 $1', H.COL.amber], ['借方合计 = 贷方合计', H.COL.lime]], color: H.COL.amber, a });
      const b = Math.min(inn(lt, s.T.trace), fadeOut(lt, d));
      H.card(1356, 560, 500, { title: '借、贷不等于减、加', lines: [['方向要看账户类型', H.COL.mute]], color: H.COL.indigo, a: b, size: 24 });
    },
  },

  // ───────── 托管支付页 + webhook ─────────
  hosted: {
    mood: 'action', stage: '装备 · 托管支付页', portrait: { view: { w: 1080 } },
    build(K) {
      place(K.root, island({ r: 6.5, seed: 51, top: 0x3b4f72, deco: false }), -15, -0.8, 5);
      place(K.root, island({ r: 10, seed: 52, tiles: true }), 0, 0, -9);
      place(K.root, island({ r: 7.5, seed: 53, top: 0x5a3f6e, deco: false }), 16, -0.6, 4);
      const br = place(K.root, browser(), -15, -0.8 + Y, 4.5); br.g.rotation.y = 0.45;
      const svc = place(K.root, tower({ w: 3.4, d: 3.4, h: 6.5, color: 0x3b3f82, seed: 261 }), -1.5, Y, -10);
      const db = place(K.root, silo({ r: 1.1, h: 2.4, color: PAL.indigo, layers: 2 }), 3.2, Y, -8.4);
      const vlt = place(K.root, vault({ s: 0.85 }), 16.5, -0.6 + Y, 2.5); vlt.g.rotation.y = -0.35;
      const card = place(K.root, cardProp()); card.g.scale.setScalar(1.5);
      const tok = place(K.root, packet(PAL.amber, 0.5)), tokL = tag(K.root, '令牌 token', 'warn', 0.56);
      const redir = beam([[-13.5, Y + 4.5, 5], [-8, Y + 7.5, -2], [-2.5, Y + 6, -7.6]], { color: PAL.pink, r: 0.07, k: 1.3, dash: 12 });
      const hook = beam([[14.5, Y + 3.5, 3.5], [8, Y + 8, -3], [0.5, Y + 5.5, -8]], { color: PAL.lime, r: 0.08, k: 1.4, dash: 12 });
      K.root.add(redir.g, hook.g);
      const pr = place(K.root, packet(PAL.pink, 0.5)), ph = place(K.root, packet(PAL.lime, 0.5));
      const shield = place(K.root, ring(3.2, { color: PAL.lime, w: 0.16, k: 2 }), -1.5, Y + 0.05, -10);
      const deny = place(K.root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.2 }));
      const L = {
        br: tag(K.root, '浏览器', 'name', 0.6, -15, Y + 6.8, 4.5), svc: tag(K.root, '支付服务（后端）', 'name', 0.6, -1.5, Y + 9.0, -10), psp: tag(K.root, 'PSP', 'ext', 0.62, 16.5, Y + 7.6, 2.5),
        ask: tag(K.root, '卡号存这儿？', 'warn', 0.62, -1.5, Y + 6.2, -6.4),
        red: tag(K.root, '✕ 回跳链接不作凭证', 'bad', 0.6, -7.5, Y + 9.6, -2.5), ok: tag(K.root, '✓ webhook · 验签', 'ok', 0.62, 7.5, Y + 10.2, -2.5),
      };
      const T = { no: K.say('最好不要', -0.2), hp: K.say('托管支付页', -0.4), keep: K.say('卡资料交给 PSP 保管', -0.2), tok: K.say('你只拿回一个令牌', -0.2), red: K.say('别信浏览器', -0.3), hook: K.say('webhook 为准', -0.8), sig: K.say('验过签名', -0.2) };
      return { br, svc, db, vlt, card, tok, tokL, redir, hook, pr, ph, shield, deny, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-4, 18, 36], [-1, 2, -4]], [T.keep + 1.5, [2, 20, 40], [1, 2, -2]], [T.red + 0.5, [-6, 20, 38], [-2, 4, -4]], [d, [6, 21, 38], [2, 4, -4]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      s.svc.blink(lt);
      s.br.bright(0.35 + 0.65 * inn(lt, T.hp));
      // 信用卡：先悬在自家后端头上（✕）→ 回到浏览器的托管页 → 直接交给 PSP
      const cStart = [-1.5, Y + 3.6, -6.4], cBr = [-15, Y + 4.4, 5.6], cV = [16.5, Y + 2.6, 4.6];
      const [cp, air] = route(lt, cStart, [{ t0: T.hp, t1: T.hp + 1.1, b: cBr, h: 3 }, { t0: T.keep + 0.2, t1: T.keep + 2.0, b: cV, h: 6 }]);
      s.card.g.position.set(...cp); s.card.g.rotation.y = air ? lt * 4 : -0.2;
      s.card.show(1.5 * Math.min(inn(lt, 0.4), 1 - P(lt, T.keep + 1.9, T.keep + 2.3)));
      s.L.ask.set(lt > T.no ? '✕ 别存卡号' : '卡号存这儿？').show(pulse(lt, 0.6, T.hp + 0.3, 0.3));
      s.L.ask.L.bg = lt > T.no ? 'rgba(80,10,24,0.88)' : 'rgba(70,46,8,0.88)'; s.L.ask.L.border = lt > T.no ? '#ff4d5e' : '#ffc04d';
      s.vlt.open(Math.max(pulse(lt, T.keep + 1.2, T.keep + 2.8, 0.4), pulse(lt, T.tok - 0.3, T.tok + 0.9, 0.3))).inner(PAL.amber, 1.1);
      // 令牌：PSP → 后端数据库
      const tk = P(lt, T.tok, T.tok + 1.5), tp = arc([16.5, Y + 2.6, 4.6], [3.2, Y + 3.0, -8.4], eIO(tk), 6);
      s.tok.at(tp).show(tk > 0 ? (tk < 1 ? 1 : 0.6) : 0); s.tokL.g.position.set(tp[0], tp[1] + 1.3, tp[2]); s.tokL.show(pulse(lt, T.tok, T.red - 0.2, 0.3));
      s.db.fill(0.35 + 0.2 * eOut(P(lt, T.tok + 1.4, T.tok + 1.8)));
      // 回跳链接：被拒
      s.redir.flow(lt).draw(eOut(P(lt, T.red, T.red + 0.8))).alpha(1 - P(lt, T.hook + 0.4, T.hook + 1.0) * 0.75);
      const rk = P(lt, T.red + 0.5, T.red + 1.6); s.pr.at(s.redir.at(Math.min(rk, 0.92)).toArray()).show(rk > 0 && rk < 1 ? 1 : 0);
      s.deny.at(-2.8, Y + 6, -7.6).play(P(lt, T.red + 1.5, T.red + 2.2));
      s.L.red.show(pulse(lt, T.red + 1.4, d, 0.3));
      // webhook：PSP → 后端，验签后入账
      s.hook.flow(lt * 1.2).draw(eOut(P(lt, T.hook, T.hook + 0.9)));
      const hk = P(lt, T.hook + 0.5, T.hook + 1.8); s.ph.at(s.hook.at(hk).toArray()).show(hk > 0 && hk < 1 ? 1 : 0);
      s.shield.show(eBack(P(lt, T.sig, T.sig + 0.5))); s.shield.color(PAL.lime, 1.6 + Math.sin(lt * 5) * 0.4);
      s.L.ok.show(inn(lt, T.sig));
      const pt = K.U.PORTRAIT ? 1 - inn(lt, T.red + 1.0) : 1; s.L.br.show(inn(lt, 0.5) * pt); s.L.svc.show(inn(lt, 0.5) * pt); s.L.psp.show(inn(lt, 0.5));
    },
    hud(s, lt, d, H) {
      const a = pulse(lt, s.T.keep, s.T.red - 0.1, 0.35);
      H.card(1356, 330, 500, { tag: 'HOSTED PAYMENT PAGE', title: '卡资料不进自家系统', lines: [['卡资料：PSP 保管', H.COL.ink], ['我们只存：令牌', H.COL.amber]], color: H.COL.pink, a });
      const b = Math.min(inn(lt, s.T.sig + 0.2), fadeOut(lt, d));
      H.card(1356, 330, 500, { tag: 'PAYMENT RESULT', title: '付款结果以什么为准', lines: [['✕ 浏览器回跳链接', H.COL.red], ['✓ 验签后的 webhook', H.COL.lime]], color: H.COL.lime, a: b });
    },
  },

  // ───────── 超时迷雾 ─────────
  timeout: {
    mood: 'action', stage: '警报 · 超时迷雾', portrait: { view: { w: 1080 } },
    build(K) {
      const w = bridgeWorld(K.root);
      const fog = fogBank(K.root, 0, 1, 18, 6);
      const req = place(K.root, packet(PAL.cyan, 0.8));
      const gA = place(K.root, packet(PAL.cyan, 0.8)), gB = place(K.root, packet(PAL.lime, 0.8));
      const pop = place(K.root, burst({ color: PAL.indigo, n: 12, size: 0.12, spread: 1.2, up: 1 }));
      const pop2 = place(K.root, burst({ color: PAL.indigo, n: 12, size: 0.12, spread: 1.2, up: 1, seed: 7 }));
      const timer = tag(K.root, '', 'info', 0.66, -16.5, Y + 8.0, -2, MONO);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const gl = { a: tag(K.root, '请求没到？', 'warn', 0.6, -1, Y + 4.2, 1), b: tag(K.root, '已扣款，回复丢了？', 'warn', 0.6, 13.5, Y + 4.6, 4.2), know: tag(K.root, '只知道：没收到回复', 'bad', 0.62, -16.5, Y + 9.8, -2) };
      const T = { req: K.say('执行器请求 PSP', -0.3), wait: K.say('迟迟没有回音', 0), know: K.say('你只知道', -0.2), a: K.say('也许请求根本没到', -0.3), b: K.say('也许钱已经扣了', -0.3), memo: K.say('超时不等于失败', -0.2) };
      return { w, fog, req, gA, gB, pop, pop2, timer, cs, gl, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-6, 12, 34], [-2, 3, 0]], [T.know, [-9, 10, 30], [-4, 3, 0]], [T.a + 0.4, [-6, 9, 25], [-3, 3, 1]], [T.b + 0.4, [5, 10, 26], [6, 3, 0]], [d, [6, 12, 34], [4, 3, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.52, 0.24, 2.2); K.fx.mood(0x2a2a60, 0.25);
      const w = s.w; w.exe.blink(lt); w.vlt.inner(PAL.amber, 1.1);
      const fk = eOut(P(lt, 0.2, T.req + 1.0));
      s.fog.set(lt, fk);
      // 请求：从执行器出发，没入雾中
      const rq = P(lt, T.req, T.req + 2.0), rp = mix(LANE.a, [1.5, LANE.a[1], 1], rq);
      s.req.at(rp).show(rq > 0 ? 1 - P(rq, 0.55, 1) : 0);
      // 计时器
      const el = Math.max(0, lt - T.req);
      const tout = lt > T.know - 0.2;
      s.timer.set(tout ? '超时' : `等待 ${(el * 1.3).toFixed(1)}s`, tout ? '#ff8f9b' : '#e6e4ff').show(inn(lt, T.req) * (K.U.PORTRAIT ? 1 - inn(lt, T.a, 0.3) : 1));
      s.timer.L.border = tout ? '#ff4d5e' : null;
      w.exe.hot(tout ? 0.6 + 0.3 * Math.sin(lt * 6) : 0);
      const off = K.U.PORTRAIT ? 1 - inn(lt, T.a, 0.3) : 1;
      s.gl.know.show(pulse(lt, T.know + 0.3, T.memo + 0.4, 0.3) * off);
      // 可能一：请求根本没到（在雾里消散）
      const ga = P(lt, T.a, T.a + 1.6), gaP = mix(LANE.a, [0.5, LANE.a[1], 1], eOut(ga));
      s.gA.at(gaP).show(ga > 0 && ga < 1 ? 0.8 * (1 - P(ga, 0.75, 1)) : 0).tint(PAL.cyan);
      s.pop.at(0.5, LANE.a[1], 1).play(P(lt, T.a + 1.25, T.a + 2.0));
      s.gl.a.show(pulse(lt, T.a + 0.6, T.b + 0.4, 0.3));
      // 可能二：钱已经扣了（金库收下一枚硬币），回复在雾里丢了
      const chargeK = eOut(P(lt, T.b + 0.2, T.b + 0.8));
      w.vlt.open(pulse(lt, T.b - 0.1, T.b + 1.3, 0.3));
      s.cs.count(lt > T.b + 0.5 ? 4 : 5);
      const gb = P(lt, T.b + 1.0, T.b + 2.6), gbP = mix(LANE.b, [-0.5, LANE.b[1], 1], eOut(gb));
      s.gB.at(gbP).show(gb > 0 && gb < 1 ? 1 - P(gb, 0.7, 1) : 0);
      s.pop2.at(-0.5, LANE.b[1], 1).play(P(lt, T.b + 2.3, T.b + 3.0));
      s.gl.b.show(pulse(lt, T.b + 0.4, T.memo + 0.2, 0.3));
      s.w.names.exe.show(1 - inn(lt, T.req, 0.3)); s.w.names.psp.show(1); s.w.names.db.show(0);
      void chargeK;
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.know + 0.2), fadeOut(lt, d));
      H.card(1356, 590, 500, { tag: 'TIMEOUT', title: '超时 = 结果未知', lines: [['可能：请求没到 PSP', lt > s.T.a ? H.COL.ink : H.COL.dim], ['可能：已扣款，回复丢了', lt > s.T.b ? H.COL.ink : H.COL.dim]], color: H.COL.amber, a });
    },
  },

  // ───────── 首领：重复扣款 ─────────
  dup: {
    mood: 'boss', stage: '首领 · 重复扣款', portrait: { view: { w: 1080 } },
    build(K) {
      const w = bridgeWorld(K.root);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const csL = tag(K.root, '买家的卡', 'name', 0.56, 12.5, Y + 2.0, 5.6);
      const cnt = tag(K.root, '', 'bad', 0.78, 21.5, Y + 4.5, 0.5);
      const pk = place(K.root, packet(PAL.pink, 0.8)), pkL = tag(K.root, '新请求 ID：B2', 'ext', 0.58);
      const fly = coin(); place(K.root, fly);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }));
      const user = place(K.root, bit({ color: PAL.cyan, scale: 1.2 }));
      const btn = place(K.root, slab(1.6, 1.0, PAL.lime, 0.3), -12.5, Y, 4.2);
      const tw = [0, 1].map(() => place(K.root, packet(PAL.cyan, 0.42)));
      const T = { retry: K.say('换一个新的请求标识', -0.4), new: K.say('全新的付款', -0.2), again: K.say('再扣一次', -0.3), two: K.say('扣了两次钱', -0.3), tap: K.say('连点两下', -0.3) };
      return { w, cs, csL, cnt, pk, pkL, fly, boom, user, btn, tw, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-6, 16, 42], [0, 3, 0]], [T.retry + 0.4, [-4, 13, 36], [0, 3, 0]], [T.new, [8, 12, 28], [12, 3, 0]], [T.two + 1.2, [8, 12, 28], [12, 3, 0]], [T.tap + 0.3, [-10, 11, 30], [-10, 2, 1]], [d, [-8, 12, 32], [-8, 2, 1]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.cam.shake(0.25 * pulse(lt, T.again + 0.4, T.again + 1.4, 0.15));
      K.fx.dof(0.52, 0.24, 2.2); K.fx.mood(0xff2244, 0.45);
      const w = s.w; w.exe.blink(lt); w.vlt.inner(PAL.red, 1.2).sign(PAL.red, 1.4);
      Object.values(w.names).forEach((n) => n.show(1)); w.names.db.show(0);
      if (K.U.PORTRAIT) w.names.exe.show(1 - pulse(lt, T.new - 0.5, T.tap - 0.2, 0.3));
      // 换新 ID 重试
      const k = P(lt, T.retry, T.retry + 2.0), pp = mix(LANE.a, LANE.b, eIO(k));
      s.pk.at(pp).show(k > 0 && k < 1 ? 1 : 0); s.pkL.g.position.set(pp[0], pp[1] + 1.4, pp[2]); s.pkL.show(k > 0.02 && k < 0.98 ? 1 : 0);
      w.vlt.open(pulse(lt, T.retry + 1.6, T.two + 0.8, 0.4));
      // 第二枚硬币从买家卡里被扣走
      const c2 = P(lt, T.again, T.again + 0.9);
      const before = 4, after = lt > T.again ? 3 : 4; s.cs.count(after);
      const cp = arc([12.5, Y + 0.08 + before * 0.15 - 0.15, 4.2], [16, Y + 2.3, -0.4], eIO(c2), 3);
      s.fly.g.position.set(...cp); s.fly.g.rotation.set(lt * 6, lt * 4, 0); s.fly.show(c2 > 0 && c2 < 1 ? 1 : 0);
      s.boom.at(16, Y + 2.5, 0).play(P(lt, T.again + 0.8, T.again + 1.8));
      s.cnt.set(lt > T.again + 0.8 ? '扣款 ×2' : '扣款 ×1', lt > T.again + 0.8 ? '#ffd1d6' : '#ffe9c2').show(inn(lt, 0.8));
      s.cnt.L.border = lt > T.again + 0.8 ? '#ff4d5e' : '#ffc04d';
      s.csL.show(1);
      // 同一个坑：用户连点两下
      const u0 = T.tap;
      s.user.at(-12.5, Y + 0.3 + hop(P(lt, u0, u0 + 0.35)) * 0.8 + hop(P(lt, u0 + 0.45, u0 + 0.8)) * 0.8, 6).face(-0.6).show(inn(lt, u0 - 0.8));
      s.btn.show(inn(lt, u0 - 0.8)); s.btn.color(PAL.lime, 1.6 + 1.5 * (pulse(lt, u0 + 0.3, u0 + 0.5, 0.05) + pulse(lt, u0 + 0.75, u0 + 0.95, 0.05)));
      s.tw.forEach((p, i) => { const t0 = u0 + 0.4 + i * 0.45, q = P(lt, t0, t0 + 1.6); p.at(mix([-12.5, Y + 1, 4.2], [-7, Y + 1, 1.4], eOut(q))).show(q > 0 && q < 1 ? 1 : 0); });
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.tap), fadeOut(lt, d));
      H.card(1356, 420, 500, { tag: 'SAME TRAP', title: '用户连点两下付款', lines: [['两个请求，也会扣两次', H.COL.mute]], color: H.COL.red, a });
    },
  },

  // ───────── 幂等键 ─────────
  idem: {
    mood: 'action', stage: '反击 · 幂等键', portrait: { view: { w: 1080 } },
    build(K) {
      const w = bridgeWorld(K.root);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const cnt = tag(K.root, '扣款 ×1', 'ok', 0.74, 21.5, Y + 4.5, 0.5);
      const pk = place(K.root, packet(PAL.cyan, 0.8)), key = place(K.root, keyProp()); key.g.scale.setScalar(1.3);
      const pkL = tag(K.root, '幂等键 = 订单 ID：A1', 'warn', 0.58);
      // PSP 门口的键登记牌
      const board = new THREE.Group(); place(K.root, board, 10.5, Y, 2.8); board.rotation.y = -0.25;
      board.add(mesh(new RoundedBoxGeometry(3.4, 2.6, 0.25, 2, 0.1), mat(0x24264d, { rough: 0.5 }))).children[0].position.y = 2.4;
      const slots = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 0.1), glowMat(i === 1 ? PAL.lime : PAL.indigo, 1.0)); m.position.set(0, 3.2 - i * 0.75, 0.16); board.add(m); return m; });
      const post = mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.2, 8), mat(0x9aa3c7)); post.position.y = 0.6; board.add(post);
      const bL = tag(K.root, 'A1 · 已处理', 'ok', 0.56, 10.2, Y + 4.6, 3.2);
      const shield = place(K.root, ring(2.4, { color: PAL.lime, w: 0.14, k: 2 }), 11.6, Y + 0.05, 1.4);
      const back = place(K.root, packet(PAL.lime, 0.8)), backL = tag(K.root, '返回上次的结果', 'ok', 0.58);
      const dupR = place(K.root, packet(PAL.cyan, 0.6)), dupL = tag(K.root, '✕ 唯一约束：A1 已存在', 'bad', 0.58, -12.4, Y + 5.6, -3.4);
      const bar = place(K.root, ring(1.5, { color: PAL.red, w: 0.12, k: 2.2 }), -12.4, Y + 2.45, -3.4);
      const multi = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan, 0.45)));
      const T = { key: K.say('沿用原来的支付订单', -0.3), go: K.say('PSP 一查', -1.4), chk: K.say('这个键已经处理过', -0.2), no: K.say('不再扣款', -0.2), ret: K.say('直接返回上次的结果', -0.3), db: K.say('你自己的数据库也一样', -0.3), uq: K.say('用唯一约束', -0.2), once: K.say('同一个操作提交多少次', -0.3) };
      return { w, cs, cnt, pk, key, pkL, board, slots, bL, shield, back, backL, dupR, dupL, bar, multi, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-14, 9, 22], [-9, 3, 0]], [T.go + 0.6, [-4, 10, 28], [0, 3, 0]], [T.chk + 0.2, [7, 9, 22], [12, 3, 0]], [T.ret + 0.6, [2, 10, 28], [0, 3, 0]], [T.db + 0.6, [-9, 8, 15], [-12, 3, -2]], [T.once + 0.6, [-2, 12, 34], [0, 3, 0]], [d, [0, 12, 36], [0, 3, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.52, 0.24, 2.2);
      const w = s.w; w.exe.blink(lt); w.vlt.inner(PAL.amber, 1.1).sign(lt > T.chk ? PAL.lime : PAL.pink, 1.6);
      Object.values(w.names).forEach((n) => n.show(1));
      if (K.U.PORTRAIT) { const away = pulse(lt, T.chk - 0.4, T.ret + 0.4, 0.3); w.names.exe.show(1 - away); w.names.db.show(1 - away); }
      s.cs.count(4);
      // 带钥匙的重试请求
      const k = P(lt, T.go, T.go + 1.8), pp = mix(LANE.a, [10.6, LANE.a[1], 1.6], eIO(k));
      const vis = lt > T.key - 0.2 && lt < T.chk + 0.6;
      s.pk.at(pp).show(vis ? eBack(P(lt, T.key - 0.2, T.key + 0.2)) : 0);
      s.key.g.position.set(pp[0], pp[1] + 1.0, pp[2]); s.key.g.rotation.y = lt * 2; s.key.show(vis ? 1.3 * eBack(P(lt, T.key, T.key + 0.4)) : 0);
      s.pkL.g.position.set(pp[0], pp[1] + 2.3, pp[2]); s.pkL.show(vis ? inn(lt, T.key + 0.2) : 0);
      // 登记牌比对 → 护盾
      const hit = pulse(lt, T.chk, T.chk + 1.2, 0.2);
      s.slots.forEach((m, i) => setGlow(m.material, i === 1 ? PAL.lime : PAL.indigo, i === 1 ? 1.0 + 1.6 * hit : 0.9));
      s.bL.show(inn(lt, T.chk - 0.2));
      s.shield.show(eBack(P(lt, T.no - 0.1, T.no + 0.4)) * (1 - P(lt, T.db, T.db + 0.5))); s.shield.color(PAL.lime, 1.8 + 0.5 * Math.sin(lt * 6));
      s.cnt.show(inn(lt, 0.6));
      w.vlt.open(0);
      // 返回上次的结果
      const rb = P(lt, T.ret, T.ret + 1.8), rp = mix([11, LANE.b[1], 1.6], LANE.a, eIO(rb));
      s.back.at(rp).show(rb > 0 && rb < 1 ? 1 : 0); s.backL.g.position.set(rp[0], rp[1] + 1.4, rp[2]); s.backL.show(rb > 0.03 && rb < 0.97 ? 1 : 0);
      // 自己的数据库：重复插入被唯一约束弹开
      const dk = P(lt, T.uq - 0.2, T.uq + 1.4);
      const dy = dk < 0.45 ? lerp(Y + 7, Y + 2.9, eIn(dk / 0.45)) : Y + 2.9 + hop((dk - 0.45) / 0.55) * 2.2;
      const dx = -12.4 + (dk > 0.45 ? (dk - 0.45) * 5 : 0);
      s.dupR.at([dx, dy, -3.4]).show(dk > 0 && dk < 1 ? 1 : 0).tint(dk > 0.45 ? PAL.red : PAL.cyan);
      s.bar.show(pulse(lt, T.uq + 0.3, T.once, 0.2));
      s.dupL.show(pulse(lt, T.uq + 0.5, d, 0.3));
      w.db.fill(0.5);
      // 多次提交，只生效一次
      s.multi.forEach((p, i) => { const t0 = T.once + i * 0.35, q = P(lt, t0, t0 + 1.8); p.at(mix(LANE.a, [10.6, LANE.a[1], 1.6], eIO(q))).show(q > 0 && q < 1 ? 1 : 0); });
      s.cnt.set(lt > T.once + 1.4 ? '扣款 ×1 · 只生效一次' : '扣款 ×1');
    },
  },

  // ───────── 重试节奏：指数退避 + 死信 ─────────
  retry: {
    mood: 'action', stage: '装备 · 指数退避',
    build(K) {
      place(K.root, island({ r: 6, seed: 61, tiles: true }), -19, 0, 0);
      const exe = place(K.root, tower({ w: 2.6, d: 2.6, h: 4.6, color: 0x33437e, seed: 262, light: PAL.cyan }), -20.5, Y, -2);
      // 退避石阶：间隔 1、2、4、8（示意秒），石阶距离与间隔成正比
      const gaps = [1, 2, 4, 8], U = 2.2, x0 = -10;
      const xs = [x0]; gaps.forEach((g) => xs.push(xs[xs.length - 1] + g * U));
      const stM = mat(0x3a3570, { rough: 0.7, flat: true }), capM = mat(0x2c5e58, { rough: 0.8 });
      xs.forEach((x) => {
        const col = mesh(new THREE.CylinderGeometry(0.9, 0.5, 6, 6), stM); col.position.set(x, Y - 3.4, 0); K.root.add(col);
        const cap = mesh(new THREE.CylinderGeometry(1.6, 1.5, 0.5, 6), capM); cap.position.set(x, Y - 0.25, 0); K.root.add(cap);
      });
      const gates = xs.map((x) => place(K.root, ring(1.35, { color: PAL.cyan, w: 0.14, k: 1.8 }), x, Y + 0.02, 0));
      const gl = gaps.map((g, i) => tag(K.root, `等 ${g}s`, 'info', 0.62, (xs[i] + xs[i + 1]) / 2 + 0.9, Y + 2.6, 0, MONO));
      const rq = beam(xs.map((x) => [x, Y + 0.08, 1.9]), { color: PAL.amber, r: 0.07, k: 1.1, dash: 20 }); K.root.add(rq.g);
      const rqL = tag(K.root, '重试队列', 'warn', 0.6, x0 + 4, Y - 0.4, 3.2);
      place(K.root, island({ r: 4, seed: 66, deco: false, top: 0x4a2f4e }), xs[4] + 7, -3.5, 0);
      const dlq = place(K.root, tank({ r: 1.9, h: 2.4, color: PAL.red }), xs[4] + 7, -3.5 + Y, 0);
      const dlqL = tag(K.root, '死信队列 · 留给人调查', 'bad', 0.6, xs[4] + 7, -3.5 + Y + 4.2, 0);
      const pk = place(K.root, packet(PAL.amber, 0.75));
      const wait = place(K.root, ring(1.0, { color: PAL.amber, w: 0.1, k: 1.8 }));
      const fails = xs.map((x) => place(K.root, burst({ color: PAL.red, n: 12, size: 0.12, spread: 1.2, up: 1.2 }), x + 0.6, Y + 1.0, 0));
      const T = { start: K.say('重试也要讲节奏', 0.4), q: K.say('进重试队列', -0.4), dlq: K.say('送进死信队列', -0.6), back: K.say('默认用指数退避', 0) };
      // 时刻表：第 i 次尝试撞门在 att[i]；尝试之间的等待与间隔成正比
      const hopD = 0.55, unit = Math.max(0.16, (T.dlq - 0.8 - T.start - 0.6 - 4 * hopD) / 15);
      const att = [T.start + 0.6]; gaps.forEach((g) => att.push(att[att.length - 1] + g * unit + hopD));
      return { exe, xs, gaps, gates, gl, rq, rqL, dlq, dlqL, pk, wait, fails, T, att, unit, hopD };
    },
    update(s, lt, d, K) {
      const T = s.T, xs = s.xs, A = s.att, top = Y + 0.4;
      // 请求：从执行器跳上第一级 → 撞门失败、弹回 → 等待（地面光圈倒计时）→ 跳到下一级 → … → 掉进死信队列
      let pos = [-16, top, 0], col = PAL.amber, wk = -1;
      if (lt < A[0] - 0.3) pos = arc([-16, top, 0], [xs[0], top, 0], eIO(P(lt, T.start - 0.6, A[0] - 0.3)), 2.5);
      else for (let i = 0; i < A.length; i++) {
        if (lt < A[i] - 0.3) break;
        const bump = P(lt, A[i] - 0.3, A[i] + 0.35); // 冲向门再弹回
        pos = [xs[i] + Math.sin(bump * Math.PI) * 0.6, top + hop(bump) * 0.5, 0];
        if (lt > A[i] && lt < A[i] + 0.5) col = PAL.red;
        const nx = A[i + 1];
        if (nx !== undefined && lt >= A[i] + 0.35) {
          const hs = nx - s.hopD - 0.3;
          if (lt < hs) { wk = P(lt, A[i] + 0.35, hs); }
          else pos = arc([xs[i], top, 0], [xs[i + 1], top, 0], eIO(P(lt, hs, nx - 0.3)), 1.5 + i * 0.8);
        }
        if (nx === undefined && lt > A[i] + 0.6) { const dk = P(lt, A[i] + 0.6, A[i] + 1.5); pos = arc([xs[i], top, 0], [xs[4] + 7, -3.5 + Y + 1.0, 0], eIn(dk), 2.5); col = PAL.red; }
      }
      const inDlq = lt > A[4] + 1.5;
      s.pk.at(pos).tint(col).show(lt < T.start - 0.6 ? 0 : 1);
      s.wait.g.position.set(pos[0], Y + 0.02, 0); s.wait.show(wk > 0 && wk < 1 ? 1 - wk * 0.6 : 0);
      s.gates.forEach((g, i) => { const hit = pulse(lt, A[i] - 0.05, A[i] + 0.7, 0.1); g.color(hit > 0.2 ? PAL.red : PAL.cyan, 1.8 + hit); });
      s.fails.forEach((f, i) => f.play(P(lt, A[i], A[i] + 0.7)));
      s.gl.forEach((l, i) => l.show(inn(lt, A[i] + 0.3)));
      s.rq.flow(lt * 0.6).draw(inn(lt, T.q, 0.8)); s.rqL.show(inn(lt, T.q));
      s.dlq.color(inDlq ? PAL.red : 0x884455); s.dlqL.show(inn(lt, A[4] + 0.6));
      s.exe.blink(lt);
      // 镜头跟着请求
      const fx = clamp(pos[0], -12, xs[4] + 5);
      const cx = lerp(fx, xs[4] + 3, P(lt, A[4] + 0.5, A[4] + 2.0) * 0.5);
      K.cam.set([cx - 1, 13, 28], [cx + 3, Y, 0], 42);
      K.fx.dof(0.5, 0.25, 2.0);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.back), fadeOut(lt, d));
      H.card(1356, 330, 500, { tag: 'EXPONENTIAL BACKOFF', title: '每次等待翻一倍', lines: [['1s → 2s → 4s → 8s（示意）', H.COL.ink], ['到上限仍失败 → 死信队列', H.COL.red]], color: H.COL.amber, a });
    },
  },
  // ───────── 对账 ─────────
  recon: {
    mood: 'calm', stage: '最后防线 · 对账',
    build(K) {
      place(K.root, island({ r: 14, seed: 81, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 6, seed: 82, top: 0x5a3f6e, deco: false }), -6, -6, -36);
      const vlt = place(K.root, vault({ s: 0.75 }), -6, -6 + Y, -37);
      const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 32, 20), glowMat(0xe6e8ff, 1.05)); moon.position.set(60, 55, -160); K.root.add(moon);
      const mh = halo(0xc8d0ff, 40, 0.35); mh.position.copy(moon.position); K.root.add(mh);
      const rows = [
        ['A1  $3.15  成功', 'A1  $3.15  成功', 0], ['A2  $8.00  成功', 'A2  $8.00  成功', 0], ['A3  $5.20  成功', 'A3  $5.20  执行中', 1],
        ['A4  $2.75  成功', 'A4  $2.75  成功', 0], ['A5  $9.40  成功', 'A5  ——  无记录', 2],
      ];
      const z0 = -6.5, dz = 2.2, xL = -3.6, xR = 3.6;
      const L = rows.map(([a, b, kind], i) => ({ psp: place(K.root, recTile(a, PAL.pink), xL, Y, z0 + i * dz), own: place(K.root, recTile(b, PAL.cyan), xR, Y, z0 + i * dz), kind, z: z0 + i * dz }));
      const fix = place(K.root, recTile('A3  补正：成功', PAL.lime), xR, Y, z0 + 5 * dz);
      const fixLink = beam([[xR + 2.8, Y + 0.5, z0 + 2 * dz], [xR + 4.5, Y + 0.8, z0 + 3.5 * dz], [xR + 2.8, Y + 0.5, z0 + 5 * dz]], { color: PAL.lime, r: 0.07, k: 1.3, dash: 8 }); K.root.add(fixLink.g);
      const scroll = new THREE.Group(); K.root.add(scroll);
      { const m = mesh(new THREE.CylinderGeometry(0.45, 0.45, 3.4, 20), mat(0xf1e6cf, { rough: 0.8 })); m.rotation.z = Math.PI / 2; scroll.add(m); for (const sx of [-1, 1]) { const e = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.2, 20), mat(PAL.pink, { rough: 0.4 })); e.rotation.z = Math.PI / 2; e.position.x = sx * 1.75; scroll.add(e); } }
      const scan = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.08, 0.22), glowMat(PAL.cyan, 2.2)); K.root.add(scan);
      const desk = new THREE.Group(); place(K.root, desk, 10.5, Y, 7);
      { const top = mesh(new RoundedBoxGeometry(3.4, 0.25, 2.0, 2, 0.08), mat(0x8a5a3c, { rough: 0.6 })); top.position.y = 1.3; desk.add(top); for (const [x, z] of [[-1.4, -0.8], [1.4, -0.8], [-1.4, 0.8], [1.4, 0.8]]) { const lg = mesh(new THREE.BoxGeometry(0.16, 1.3, 0.16), mat(0x5a3b36)); lg.position.set(x, 0.65, z); desk.add(lg); } }
      const fin = place(K.root, bit({ color: PAL.amber, scale: 1.1 }), 10.5, Y, 8.7);
      const card5 = place(K.root, recTile('A5  $9.40  成功', PAL.amber));
      const lab = { psp: tag(K.root, 'PSP 结算文件', 'ext', 0.6, xL, Y + 1.6, z0 - 1.6), own: tag(K.root, '内部记录', 'name', 0.6, xR, Y + 1.6, z0 - 1.6), fix: tag(K.root, '新增补正 · 原记录保留', 'ok', 0.58, xR + 1.2, Y + 0.6, z0 + 5 * dz + 1.9), fin: tag(K.root, '财务团队 · 手工处理', 'warn', 0.58, 10.5, Y + 3.6, 7), A3: tag(K.root, '状态不一致', 'bad', 0.55, 0, Y + 1.4, z0 + 2 * dz), A5: tag(K.root, '内部缺记录', 'bad', 0.55, 0, Y + 1.4, z0 + 4 * dz) };
      const T = { file: K.say('PSP 发来结算文件', -0.6), cmp: K.say('逐笔比对', -0.6), diff: K.say('找出差异', -0.2), std: K.say('按标准流程调整', -0.3), man: K.say('交给财务团队', -0.4), fix: K.say('新增补正记录', -0.3) };
      return { vlt, L, fix, fixLink, scroll, scan, desk, fin, card5, lab, T, z0, dz, xL, xR };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-10, 22, 30], [-3, 1, -10]], [T.file + 1.6, [-4, 24, 22], [0, 0, -2]], [T.std, [0, 24, 20], [1, 0, -1]], [T.man + 0.6, [6, 22, 22], [4, 0, 1]], [d, [8, 22, 24], [4, 0, 1]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.26, 2.0); K.fx.mood(0x10205a, 0.35);
      s.vlt.inner(PAL.amber, 1.0).open(pulse(lt, T.file - 0.6, T.file + 1.0, 0.3));
      // 结算文件：卷轴从远处 PSP 飞来，落下就展开成左列
      const fk = P(lt, T.file - 0.4, T.file + 1.4);
      s.scroll.position.set(...arc([-6, -6 + Y + 3, -33], [s.xL, Y + 1.0, s.z0 - 1.5], eIO(fk), 8)); s.scroll.rotation.x = lt * 3;
      s.scroll.visible = fk > 0 && fk < 1;
      const scanT0 = T.cmp, per = Math.max(0.5, (T.std - 0.3 - scanT0) / 5);
      s.L.forEach((r, i) => {
        r.psp.show(eBack(P(lt, T.file + 1.2 + i * 0.12, T.file + 1.6 + i * 0.12)));
        r.own.show(inn(lt, 0.3 + i * 0.1));
        const pass = scanT0 + (i + 0.5) * per, hit = lt > pass;
        const col = !hit ? null : r.kind === 0 ? PAL.lime : PAL.red;
        r.psp.color(col ?? PAL.pink, col ? 2.0 : 1.4); r.own.color(col ?? PAL.cyan, col ? 2.0 : 1.4);
        if (r.kind === 1 && lt > T.std + 0.8) r.own.color(0x666688, 1.0);
        if (r.kind === 2 && lt > T.man + 0.4) { r.psp.color(PAL.amber, 1.6); }
      });
      const sp = clamp((lt - scanT0) / (per * 5));
      s.scan.position.set(0, Y + 0.7, s.z0 - 0.8 + sp * (5 * s.dz)); s.scan.visible = lt > scanT0 - 0.1 && sp < 1;
      s.lab.A3.show(pulse(lt, scanT0 + 2.5 * per, T.std + 0.8, 0.25)); s.lab.A5.show(pulse(lt, scanT0 + 4.5 * per, T.man + 0.4, 0.25));
      // 已知差异：新增补正记录（原记录保留、变暗）
      s.fix.show(eBack(P(lt, T.std + 0.4, T.std + 0.9))); s.fix.color(PAL.lime, 1.6 + pulse(lt, T.fix, T.fix + 1.6, 0.3) * 1.2);
      s.fixLink.flow(lt).draw(eOut(P(lt, T.std + 0.2, T.std + 0.9)));
      s.lab.fix.show(inn(lt, T.fix));
      // 不能自动处理：交给财务
      const mk = P(lt, T.man, T.man + 1.4);
      const cp = arc([s.xL, Y + 0.4, s.z0 + 4 * s.dz], [10.5, Y + 1.45, 7], eIO(mk), 4);
      s.card5.g.position.set(...cp); s.card5.g.scale.setScalar(lerp(1, 0.55, mk)); s.card5.g.visible = mk > 0; s.card5.color(PAL.amber, 1.6);
      s.desk.visible = true; s.fin.at(10.5, Y + hop((lt * 1.2) % 1) * 0.1 * (lt > T.man + 1.4 ? 1 : 0), 8.7).face(Math.PI).show(inn(lt, T.man - 0.6));
      s.lab.fin.show(inn(lt, T.man + 0.6));
      s.lab.psp.show(inn(lt, T.file + 1.2)); s.lab.own.show(inn(lt, 0.4));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.std - 0.2), fadeOut(lt, d));
      H.card(1356, 262, 500, { tag: 'RECONCILIATION', title: '差异分三类', lines: [['已知类型 → 标准流程调整', H.COL.lime], ['可分类、不能自动 → 手工调整', H.COL.amber], ['无法分类 → 先调查再调整', H.COL.amber]], color: H.COL.cyan, a, size: 23 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = archipelago(K.root);
      const fw = Array.from({ length: 8 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const cs = Array.from({ length: 10 }, (_, i) => courier(K.root, [PAL.lime, PAL.cyan, PAL.amber][i % 3]));
      K.meta.stars[0].at = K.say('幂等键，', -0.3); K.meta.stars[1].at = K.say('对账，', -0.3); K.meta.stars[2].at = K.say('复式记账，', -0.3);
      return { w, fw, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-30, -40, p), lerp(20, 30, p), lerp(40, 50, p)], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      const w = s.w; w.svc.blink(lt); w.exe.blink(lt); w.vlt.open(0.6).inner(PAL.lime, 1.2).sign(PAL.lime, 1.6);
      w.br.flow(lt).draw(1); w.br2.flow(lt).draw(1); w.book.rows(6); w.wal.fill(0.8);
      Object.values(w.names).forEach((n) => n.show(0));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.2; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 10; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.cs.forEach(({ b, c }, i) => { const a = (i / 10) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 7.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, Math.sin(a) * 7.5 + 4).face(a + Math.PI).show(1); c.g.rotation.y = lt * 3 + i; });
    },
    cues: () => Array.from({ length: 8 }, (_, i) => [0.6 + i * 1.2, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.flow.cues = (K, s) => [[s.T.u, 'pop', 0.5], [s.T.s, 'jump', 0.5], [s.T.sdb + 0.7, 'drop', 0.5], [s.T.e, 'jump', 0.5], [s.T.edb + 0.7, 'drop', 0.5], [s.T.p, 'jump', 0.6], [s.T.c, 'coin', 0.7], [s.T.c + 0.4, 'clink', 0.5], [s.T.done, 'jump', 0.5], [s.T.wal + 0.5, 'coin', 0.5], [s.T.led + 1.0, 'tick', 0.6]];
scenes.state.cues = (K, s) => [...s.T.pads.map((t) => [t, 'pop', 0.5]), [s.T.ex, 'jump', 0.5], [s.T.no, 'warn', 0.0], [s.T.ok, 'pass', 0.6], [s.T.upd, 'chime', 0.5], [s.T.upd + 1.1, 'chime', 0.5]].filter((c) => c[2] > 0);
scenes.ledger.cues = (K, s) => [[s.T.d + 0.7, 'drop', 0.6], [s.T.c + 0.7, 'drop', 0.6], [s.T.eq + 0.2, 'chime', 0.5], [s.T.one + 0.3, 'deny', 0.6], [s.T.both + 0.5, 'drop', 0.6], [s.T.both + 0.8, 'pass', 0.6]];
scenes.hosted.cues = (K, s) => [[s.T.hp, 'whoosh', 0.4], [s.T.keep + 0.3, 'packet', 0.5], [s.T.keep + 2.0, 'lock', 0.6], [s.T.tok, 'coin', 0.5], [s.T.red + 1.5, 'deny', 0.7], [s.T.hook + 0.5, 'packet', 0.5], [s.T.sig, 'shield', 0.7]];
scenes.timeout.cues = (K, s) => [[s.T.req, 'packet', 0.6], [s.T.know - 0.2, 'tick', 0.6], [s.T.a + 1.3, 'pop', 0.4], [s.T.b + 0.3, 'coin', 0.5], [s.T.b + 2.4, 'pop', 0.4]];
scenes.dup.cues = (K, s) => [[s.T.retry, 'packet', 0.6], [s.T.again, 'coin', 0.7], [s.T.again + 0.8, 'impact', 0.9], [s.T.tap + 0.35, 'select', 0.6], [s.T.tap + 0.8, 'select', 0.6]];
scenes.idem.cues = (K, s) => [[s.T.key, 'select', 0.6], [s.T.go, 'packet', 0.5], [s.T.chk, 'chime', 0.6], [s.T.no, 'shield', 0.8], [s.T.ret, 'packet', 0.5], [s.T.uq + 0.4, 'deny', 0.7], [s.T.once, 'packet', 0.4]];
scenes.retry.cues = (K, s) => [...s.att.map((a) => [a, 'deny', 0.5]), ...s.att.slice(1).map((a) => [a - s.hopD - 0.3, 'jump', 0.4]), [s.att[4] + 1.5, 'drop', 0.7]];
scenes.recon.cues = (K, s) => [[s.T.file, 'whoosh', 0.5], [s.T.file + 1.3, 'drop', 0.5], [s.T.cmp, 'ff', 0.4], [s.T.std + 0.5, 'pass', 0.6], [s.T.man + 1.3, 'drop', 0.5], [s.T.fix, 'chime', 0.5]];
