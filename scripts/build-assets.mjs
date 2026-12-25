// Regenerates icons and privacy.html (from PRIVACY.md). Usage: npm run assets
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const svg = readFileSync(new URL('scripts/icon.svg', root), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  // The store asks for a 96px mark inside the 128px icon.
  const pad = size === 128 ? 16 : 0;
  await page.setContent(`<style>body{margin:0;padding:${pad}px}svg{display:block;width:${size - 2 * pad}px;height:${size - 2 * pad}px}</style>${svg}`);
  await page.screenshot({ path: new URL(`extension/icons/${size}.png`, root).pathname, omitBackground: true });
}
await browser.close();

const inline = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const html = readFileSync(new URL('PRIVACY.md', root), 'utf8').trim().split(/\n\n+/).map(b => {
  if (b.startsWith('## ')) return `<h2>${inline(b.slice(3))}</h2>`;
  if (b.startsWith('# ')) return `<h1>${inline(b.slice(2))}</h1>`;
  if (b.startsWith('- ')) return `<ul>${b.split('\n').map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
  return `<p>${inline(b)}</p>`;
}).join('\n');
writeFileSync(new URL('extension/src/privacy.html', root), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sidemark privacy policy</title>
<style>
:root { color-scheme: light dark; }
body { max-width: 66ch; margin: 0 auto; padding: 48px 24px 96px; font: 17px/1.6 system-ui, sans-serif; }
h1 { line-height: 1.2; } h2 { margin-top: 2em; font-size: 1.15em; }
</style>
</head>
<body>
${html}
</body>
</html>
`);
