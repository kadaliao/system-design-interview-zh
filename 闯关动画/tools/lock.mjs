// 跨进程锁（目录锁）。多个章节 agent 并行时，用它限制同时占用 GPU / TTS 的数量。
import { mkdirSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs';
const DIR = '/Volumes/Data-External/MacCache/tmp';
mkdirSync(DIR, { recursive: true });
const held = new Set();
const releaseAll = () => { for (const p of held) rmSync(p, { recursive: true, force: true }); held.clear(); };
process.on('exit', releaseAll);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { console.error(`收到 ${s}，退出`); process.exit(1); });
// 残留判定：持锁进程已不在就是残留；进程还活着就一直有效（渲染可能超过一小时）。读不到 pid 时才退回按时间判断。
function isStale(p, staleSec) {
  let pid = 0; try { pid = +readFileSync(`${p}/pid`, 'utf8'); } catch {}
  if (pid > 0) { try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; } }
  return (Date.now() - statSync(p).mtimeMs) / 1000 > staleSec;
}
function tryTake(name, slots, staleSec) {
  for (let k = 0; k < slots; k++) {
    const p = `${DIR}/sd-quest-${name}-${k}.lock`;
    try { mkdirSync(p); writeFileSync(`${p}/pid`, String(process.pid)); held.add(p); return p; }
    catch { try { if (isStale(p, staleSec)) rmSync(p, { recursive: true, force: true }); } catch {} }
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
