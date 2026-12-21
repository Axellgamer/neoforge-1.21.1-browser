// Headless Chromium boot check for AxolochiCraft / IdeunClient HTML files.
// Usage: node boot_check.mjs <file.html> [--timeout 240] [--shot boot.png] [--mobile]
// Needs: npm i playwright-core && npx playwright-core install --with-deps chromium
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const file = path.resolve(args[0] || '');
let timeout = 240, shot = 'boot.png', mobile = false;
for (let i = 1; i < args.length; i++) {
  if (args[i] === '--timeout') timeout = Number(args[++i]);
  else if (args[i] === '--shot') shot = args[++i];
  else if (args[i] === '--mobile') mobile = true;
}
if (!fs.existsSync(file)) { console.error('missing HTML:', file); process.exit(2); }

// Markers printed by the game once Minecraft has reached the title screen.
const OK = [/train hat configurations/, /OpenAL initialized/, /Created: 2048x2048x0 minecraft:textures\/atlas\/blocks\.png-atlas/];
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
  const ctxOpts = mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' } : { viewport: { width: 1024, height: 640 } };
  const page = await (await browser.newContext(ctxOpts)).newPage();
  let crashed = false, done = false;
  const tail = [];
  const finish = async (ok, why) => {
    if (done) return; done = true;
    try { await page.screenshot({ path: shot }); log('SHOT', shot); } catch {}
    await browser.close(); server.close();
    if (ok) { log('BOOT OK:', why); process.exit(0); }
    log('BOOT FAIL:', why); console.log(tail.slice(-25).join('\n')); process.exit(1);
  };
  page.on('console', (m) => {
    const t = m.text(); tail.push(t); if (tail.length > 200) tail.shift();
    if (OK.some((r) => r.test(t))) finish(true, t.slice(0, 160));
  });
  page.on('pageerror', (e) => { tail.push('PAGEERROR ' + String(e)); });
  page.on('crash', () => { crashed = true; finish(false, 'page crashed'); });
  log('open', `http://127.0.0.1:${port}/`);
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 120000 });
  setTimeout(() => { if (!done && !crashed) finish(false, `timeout after ${timeout}s`); }, timeout * 1000);
} catch (e) {
  console.error('CHECK ERROR', e);
  try { await browser?.close(); } catch {}
  server.close(); process.exit(2);
}
