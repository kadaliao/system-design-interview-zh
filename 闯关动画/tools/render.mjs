// usage: node tools/render.mjs chXX [--lang en] [--portrait] [--from 秒] [--to 秒] [--workers 2] [--encode-only]
// 逐帧渲染（GPU 无头 Chrome）+ 混入 build/audio/mix.wav → out/chXX-标题.mp4。全局最多 1 个渲染（GPU 独占，目录锁）。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readdirSync, unlinkSync, existsSync, readFileSync, rmSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.mjs';
import { buildTimeline, FPS } from '../engine/timeline.js';
import { takeLang, takeFmt, chapterPaths, metaOf, openPlayer, chName } from './paths.mjs';
import { acquire } from './lock.mjs';
const [ch, ...a] = process.argv.slice(2), opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const lang = takeLang(a), fmt = takeFmt(a), PA = chapterPaths(ch, lang, fmt), B = PA.build; mkdirSync(B, { recursive: true }); mkdirSync(PA.out, { recursive: true });
const TL = buildTimeline(JSON.parse(readFileSync(PA.script, 'utf8')), JSON.parse(readFileSync(PA.durations, 'utf8')));
const from = +opt('--from', 0), to = Math.min(TL.total, +opt('--to', TL.total)), workers = +opt('--workers', 2), partial = from > 0 || to < TL.total;
const title = metaOf(PA.scenes, readFileSync).title || chName(ch);
const out = `${PA.out}/${partial ? `preview-${from}-${to}` : `${chName(ch)}-${title.replace(/\s*[:/]\s*/g, ' - ')}`}.mp4`;
const dir = `${B}/frames${fmt ? `-${fmt}` : ''}`; mkdirSync(dir, { recursive: true });
const f0 = Math.round(from * FPS), f1 = Math.round(to * FPS);
if (!a.includes('--encode-only')) {
  if (!partial) for (const f of readdirSync(dir)) if (f.endsWith('.jpg')) unlinkSync(`${dir}/${f}`);
  console.log('waiting for render slot…'); const release = await acquire('render', 1, 3600); console.log('rendering');
  try {
    const srv = await serve(), { br, pages } = await openPlayer(chromium, srv.address().port, ch, lang, workers, fmt), t0 = Date.now(); let done = 0;
    await Promise.all(pages.map(async (pg, k) => {
      for (let i = f0 + k; i < f1; i += workers) {
        const b64 = await pg.evaluate((n) => window.grab(n), i);
        writeFileSync(`${dir}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(b64, 'base64'));
        if (++done % 300 === 0) console.log(`${done}/${f1 - f0}  ${(done / ((Date.now() - t0) / 1000)).toFixed(1)} fps`);
      }
    }));
    console.log(`frames ${f1 - f0} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    await br.close(); srv.close();
  } finally { release(); }
}
// 先编码到 build/，成功后再改名到 out/：中途被停不会留下看着像成片的残片
const tmp = `${B}/encoding${fmt ? `-${fmt}` : ''}${partial ? `-${f0}-${f1}` : ''}.mp4`;
const args = ['-v', 'error', '-y', '-framerate', String(FPS), '-start_number', String(f0), '-i', `${dir}/%05d.jpg`];
if (existsSync(`${B}/audio/mix.wav`)) args.push('-ss', String(from), '-t', String(to - from), '-i', `${B}/audio/mix.wav`, '-c:a', 'aac', '-b:a', '192k');
args.push('-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
  '-profile:v', 'high', '-r', String(FPS), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-shortest', '-movflags', '+faststart', tmp);
{ // 编码限 2 路并行（8 核机器上同时跑太多 x264 会拖慢渲染）
  console.log('waiting for encode slot…'); const rel = await acquire('encode', 2, 3600);
  try { execFileSync('ffmpeg', args, { stdio: 'inherit' }); renameSync(tmp, out); } finally { rel(); }
}
console.log('video:', out);
// 整片编码成功后删掉中间帧（每章约 2 GB）
if (!partial && !a.includes('--keep-frames')) for (const f of readdirSync(dir)) if (f.endsWith('.jpg')) unlinkSync(`${dir}/${f}`);
