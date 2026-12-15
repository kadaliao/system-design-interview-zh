// usage: node tools/dump.mjs chXX [--lang en]   打印每个场景的起点/时长/旁白时长，并写 build/timeline.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildTimeline } from '../engine/timeline.js';
import { takeLang, chapterPaths } from './paths.mjs';
const a = process.argv.slice(2), lang = takeLang(a), PA = chapterPaths(a[0], lang);
const tl = buildTimeline(JSON.parse(readFileSync(PA.script, 'utf8')), JSON.parse(readFileSync(PA.durations, 'utf8')));
mkdirSync(PA.build, { recursive: true }); writeFileSync(`${PA.build}/timeline.json`, JSON.stringify(tl, null, 1));
console.log(tl.scenes.map((s) => `${s.id.padEnd(10)} start ${s.start.toFixed(1).padStart(6)}s  dur ${s.dur.toFixed(1).padStart(5)}  voice ${s.lead}→${(s.lead + s.voiceDur).toFixed(1)}`).join('\n'), `\n总长 ${tl.total.toFixed(1)}s`);
