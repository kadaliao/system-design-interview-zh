// 跨进程锁（目录锁）。多个章节 agent 并行时，用它限制同时占用 GPU / TTS 的数量。
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
const DIR = '/Volumes/Data-External/MacCache/tmp';
mkdirSync(DIR, { recursive: true });
const held = new Set();
const releaseAll = () => { for (const p of held) rmSync(p, { recursive: true, force: true }); held.clear(); };
process.on('exit', releaseAll);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(1));
function tryTake(name, slots, staleSec) {
  for (let k = 0; k < slots; k++) {
    const p = `${DIR}/sd-quest-${name}-${k}.lock`;
    try { mkdirSync(p); writeFileSync(`${p}/pid`, String(process.pid)); held.add(p); return p; }
    catch { try { if ((Date.now() - statSync(p).mtimeMs) / 1000 > staleSec) rmSync(p, { recursive: true, force: true }); } catch {} }
  }
  return null;
}
/** 异步取锁：name 锁名，slots 槽位数，staleSec 超过这么久的锁视为残留 */
export async function acquire(name, slots = 1, staleSec = 1800) {
  for (;;) { const p = tryTake(name, slots, staleSec); if (p) return () => { rmSync(p, { recursive: true, force: true }); held.delete(p); }; await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500)); }
}
/** 同步取锁（给同步脚本用） */
export function acquireSync(name, slots = 1, staleSec = 300) {
  const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  for (;;) { const p = tryTake(name, slots, staleSec); if (p) return () => { rmSync(p, { recursive: true, force: true }); held.delete(p); }; nap(1000 + Math.random() * 1000); }
}
