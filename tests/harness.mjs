// Launches Chromium with the extension loaded and serves a local watch page at youtube.com.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const here = fileURLToPath(new URL('.', import.meta.url));
export const EXT = join(here, '../extension');
const cache = join(here, '.cache'), webm = join(cache, 'lecture.webm');

const slide = (title, body, n) => `<body style="margin:0;width:1280px;height:720px;background:#f7f5ee;color:#22301a;font-family:Georgia,serif;box-sizing:border-box;padding:70px 90px">
<div style="font-size:54px;margin-bottom:36px">${title}</div>${body}<div style="position:absolute;right:40px;bottom:36px;font:20px Arial;color:#77806c">${n}</div></body>`;
const line = s => `<p style="font-size:38px;margin:0 0 22px">${s}</p>`;
const curve = `<svg width="1000" height="430" fill="none" stroke-width="5"><path d="M60 400H960M100 420V20" stroke="#999"/><path d="M110 390C400 380 560 250 800 30" stroke="#22301a"/><path d="M300 420L820 90" stroke="#c4472b"/><circle cx="560" cy="256" r="10" fill="#c4472b"/><text x="600" y="300" font-size="32" fill="#c4472b" stroke="none">slope = f&#8242;(x)</text></svg>`;
const SLIDES = [
  slide('The derivative, from first principles', line('What does it mean to change <i>right now</i>?'), 1),
  slide('The tangent line', curve, 2),
  slide('The limit definition', line('f&#8242;(x) = lim<sub>h&#8594;0</sub> [ f(x + h) &#8722; f(x) ] / h') + line('Shrink h until the secant becomes the tangent.'), 3),
  slide('The chain rule', line('d/dx f(g(x)) = f&#8242;(g(x)) &#183; g&#8242;(x)') + line('Outside first, then inside.'), 4),
];

async function lecture(browser) { // a 10 minute, 1 fps lecture made of our own slides
  if (existsSync(webm)) return;
  mkdirSync(cache, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const shots = [];
  for (const s of SLIDES) { await page.setContent(s); shots.push(await page.screenshot({ type: 'jpeg', quality: 90 })); }
  await page.close();
  const frames = Buffer.concat(Array.from({ length: 600 }, (_, i) => shots[Math.floor(i / 150)]));
  const ffmpeg = process.env.FFMPEG || 'ffmpeg';
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '1', '-i', '-', '-c:v', 'libvpx', '-b:v', '300k', '-g', '10', '-deadline', 'realtime', '-cpu-used', '8', webm], { input: frames, maxBuffer: 1e9 });
}

export async function launch({ dark = false, viewport = { width: 1280, height: 800 }, scale = 1 } = {}) {
  const maker = await chromium.launch();
  await lecture(maker);
  await maker.close();
  const profile = mkdtempSync(join(tmpdir(), 'sidemark-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', viewport, deviceScaleFactor: scale, colorScheme: dark ? 'dark' : 'light', acceptDownloads: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
  });
  ctx.setDefaultTimeout(6000);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://www.youtube.com' });
  const titles = { deriv000001: 'The derivative, from first principles', cells000002: 'Cell respiration in 12 minutes' };
  await ctx.route('https://www.youtube.com/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/fixture.webm') return route.fulfill({ body: readFileSync(webm), contentType: 'video/webm' });
    const body = readFileSync(join(here, 'watch-page.html'), 'utf8')
      .replaceAll('__TITLE__', titles[url.searchParams.get('v')] || 'A lecture').replace('__ID__', url.searchParams.get('v')).replace('__CAPTION__', 'the slope of the tangent line');
    return route.fulfill({ body: dark ? body.replace('<html ', '<html dark ') : body, contentType: 'text/html' });
  });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  // The first-run library tab; close it so it does not steal focus.
  for (let i = 0; i < 20; i++) { const p = ctx.pages().find(p => p.url().includes('library.html')); if (p) { await p.close(); break; } await new Promise(r => setTimeout(r, 100)); }
  const errors = [], requests = [];
  ctx.on('request', r => { if (/^https?:|^wss?:/.test(r.url())) requests.push(new URL(r.url()).origin + new URL(r.url()).pathname); });
  const watchErrors = p => p.on('pageerror', e => errors.push(e.message));
  ctx.pages().forEach(watchErrors);
  ctx.on('page', watchErrors);
  return {
    ctx, sw, errors, requests,
    ext: path => `chrome-extension://${id}/src/${path}`,
    // Playwright cannot press browser-level shortcuts, so send what the shortcut handler sends.
    command: name => sw.evaluate(async c => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return toTab(tab, { command: c }); }, name),
    stored: () => sw.evaluate(() => chrome.storage.local.get(null)),
    async watch(vid = 'deriv000001') {
      const page = await ctx.newPage();
      await page.goto('https://www.youtube.com/watch?v=' + vid);
      await page.waitForFunction(() => document.querySelector('video').duration > 500);
      await page.locator('.sidemark-side .composer').waitFor();
      return page;
    },
    async close() { await ctx.close(); rmSync(profile, { recursive: true, force: true }); },
  };
}
export const seek = (page, t) => page.evaluate(async t => { const v = document.querySelector('video'); v.pause(); v.currentTime = t; await new Promise(r => v.addEventListener('seeked', r, { once: true })); }, t);
export const now = page => page.evaluate(() => document.querySelector('video').currentTime);
