// Headless harness for IdeunClient HTML builds.
// Usage: node run.js <html-file> <seconds> [screenshot.png]
// Steps come from the STEPS env var (JSON): [{wait, click:[x,y], type, key, eval, shot}].
// Needs: npm i playwright-core, a Chromium binary (CHROME env), and an X-less
// system with the shared libraries Chromium needs (see TEST_REPORT.md).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const [htmlFile, waitSec = '120', shot = 'shot.png'] = process.argv.slice(2);
const root = path.resolve(__dirname, '..');
const served = '/' + path.basename(htmlFile);

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const abs = path.isAbsolute(htmlFile) ? htmlFile : path.resolve(root, htmlFile);
  const f = u === served ? abs : path.join(root, u.replace(/^\/+/, ''));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    env: { ...process.env, ...(process.env.LD_LIBRARY_PATH ? {} : {}) },
    headless: true,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
      '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']
  });
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  const page = await ctx.newPage();
  const logs = [];
  const t0 = Date.now();
  const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
  page.on('console', (m) => { const t = m.text(); logs.push(m.type() + ': ' + t); log('CONSOLE', m.type(), t.slice(0, 300)); });
  page.on('pageerror', (e) => log('PAGEERROR', String(e).slice(0, 500)));
  page.on('crash', () => log('PAGE CRASHED'));
  log('open', `http://127.0.0.1:${port}/aero1.21.1.html`);
  await page.goto(`http://127.0.0.1:${port}/aero1.21.1.html`, { waitUntil: 'load', timeout: 120000 });
  log('loaded');
  const steps = process.env.STEPS ? JSON.parse(process.env.STEPS) : null;
  const end = Date.now() + Number(waitSec) * 1000;
  if (steps) {
    for (const s of steps) {
      const left = end - Date.now();
      if (left <= 0) break;
      if (s.wait) await page.waitForTimeout(Math.min(s.wait, left));
      if (s.key) { await page.keyboard.press(s.key); log('KEY', s.key); }
      if (s.click) { await page.mouse.click(s.click[0], s.click[1]); log('CLICK', s.click); }
      if (s.type) { await page.keyboard.type(s.type, { delay: 15 }); log('TYPE', s.type); }
      if (s.eval) { try { const v = await page.evaluate(s.eval); log('EVAL', JSON.stringify(v).slice(0, 1500)); } catch (e) { log('EVALERR', String(e).slice(0, 300)); } }
      if (s.shot) { await page.screenshot({ path: s.shot }); log('SHOT', s.shot); }
    }
  }
  const left = end - Date.now();
  if (left > 0) await page.waitForTimeout(left);
  try { await page.screenshot({ path: shot }); log('SHOT', shot); } catch (e) { log('SHOTERR', String(e).slice(0, 200)); }
  try {
    const status = await page.evaluate(() => ({
      title: document.title, status: (document.getElementById('status') || {}).textContent,
      hasEP: typeof EP !== 'undefined', mem: EP && EP.mem ? EP.mem.buffer.byteLength : 0,
      net: typeof EP !== 'undefined' && EP.net ? Object.keys(EP.net) : null,
      cookies: document.cookie.length
    }));
    log('STATE', JSON.stringify(status));
  } catch (e) { log('STATEERR', String(e).slice(0, 200)); }
  fs.writeFileSync(path.join(__dirname, 'last-console.log'), logs.join('\n'));
  await browser.close();
  server.close();
  process.exit(0);
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(1); });
