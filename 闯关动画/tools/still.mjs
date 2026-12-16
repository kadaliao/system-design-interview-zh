// usage: node tools/still.mjs chXX [--lang en] --scene <id> 1 4 8 [--sheet sheet.jpg]  或直接给全局秒数
// 导出静帧到 build/stills/；--sheet 拼成 2 列总览图（路径相对 chXX/）
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.mjs';
import { acquire } from './lock.mjs';
import { buildTimeline } from '../engine/timeline.js';
import { takeLang, takeFmt, chapterPaths, openPlayer } from './paths.mjs';
const a = process.argv.slice(2), ch = a.shift(), lang = takeLang(a), fmt = takeFmt(a), PA = chapterPaths(ch, lang, fmt);
const take = (k) => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : null; };
const sheet = take('--sheet'), sceneId = take('--scene');
const TL = buildTimeline(JSON.parse(readFileSync(PA.script, 'utf8')), JSON.parse(readFileSync(PA.durations, 'utf8')));
let ts = a.map(Number);
if (sceneId) { const sc = TL.scenes.find((s) => s.id === sceneId); if (!sc) throw new Error('no scene ' + sceneId); ts = ts.map((t) => +(sc.start + (t < 0 ? sc.dur + t : t)).toFixed(2)); }
const D = `${PA.build}/stills`; mkdirSync(D, { recursive: true });
const relGpu = await acquire('peek', 2, 600); // 全机最多 2 个取帧浏览器
const srv = await serve(); const { br, pages: [pg] } = await openPlayer(chromium, srv.address().port, ch, lang, 1, fmt);
const files = [];
for (const t of ts) { await pg.evaluate((n) => window.renderFrame(n), Math.round(t * 30)); const f = `${D}/s${t}.jpg`; await pg.screenshot({ path: f, type: 'jpeg', quality: 90 }); files.push(f); }
await br.close(); srv.close(); relGpu();
if (sheet) {
  const out = `${PA.base}/${sheet}`, cols = files.length === 1 ? 1 : 2;
  if (files.length === 1) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', files[0], '-vf', fmt ? 'scale=810:1440' : 'scale=1440:810', out]);
  else execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}:v]scale=${fmt ? '540:960' : '960:540'}[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${(i % cols) * (fmt ? 540 : 960)}_${Math.floor(i / cols) * (fmt ? 960 : 540)}`).join('|')}${files.length % 2 ? ':fill=black' : ''}`, '-frames:v', '1', out]);
  console.log('sheet:', out);
} else console.log(files.join('\n'));
