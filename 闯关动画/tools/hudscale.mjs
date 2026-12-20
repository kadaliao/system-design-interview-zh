// usage: node tools/hudscale.mjs chXX [chYY…] [--lang en]   竖屏诊断：列出信息卡缩放小于 1 的场景（越小字越小）
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { acquire } from './lock.mjs';
import { takeLang, openPlayer } from './paths.mjs';
const a = process.argv.slice(2), lang = takeLang(a), rel = await acquire('peek', 2, 600), srv = await serve();
for (const ch of a) {
  const { br, pages: [pg] } = await openPlayer(chromium, srv.address().port, ch, lang, 1, '9x16');
  for (const [id, segs] of await pg.evaluate(() => window.hudScales())) for (const [t, k, box] of segs) if (k < 1) console.log(ch.split('/').pop(), lang, `${id}:${t}s`, `×${k}`, box.join(','));
  await br.close();
}
srv.close(); rel();
