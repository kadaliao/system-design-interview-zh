// usage: node tools/cues.mjs chXX [--lang en]  → build/cues.json（场景情绪 + 音效事件，供 audio.py 合成配乐与音效）
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { serve } from './serve.mjs';
import { acquire } from './lock.mjs';
import { takeLang, chapterPaths, openPlayer } from './paths.mjs';
const a = process.argv.slice(2), ch = a.shift(), lang = takeLang(a), PA = chapterPaths(ch, lang);
const relGpu = await acquire('peek', 2, 600); // 全机最多 2 个取帧浏览器
const srv = await serve(); const { br, pages: [pg] } = await openPlayer(chromium, srv.address().port, ch, lang);
const c = await pg.evaluate(() => window.collectCues()); await br.close(); srv.close(); relGpu();
mkdirSync(PA.build, { recursive: true }); writeFileSync(`${PA.build}/cues.json`, JSON.stringify(c, null, 1));
console.log(`cues ${c.cues.length}, moods ${c.moods.map((m) => m.mood[0]).join('')}`);
