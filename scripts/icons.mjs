// Draws the home-screen icons: an eclipsed ember over a dark ridge. Usage: node scripts/icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(), p = await b.newPage();
for (const s of [180, 192, 512]) {
  await p.setViewportSize({ width: s, height: s });
  await p.setContent(`<body style="margin:0"><svg width="${s}" height="${s}" viewBox="0 0 100 100"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#120b18"/><stop offset=".6" stop-color="#7a2a1f"/><stop offset="1" stop-color="#e8743a"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="50" cy="45" r="25" fill="#0b0a14"/><path d="M69 61A25 25 0 0 1 26 38" fill="none" stroke="#ffc48a" stroke-width="3.4" stroke-linecap="round"/><path d="M0 100V78L16 70 30 80 50 66 66 79 82 69 100 80V100z" fill="#0b0912"/></svg></body>`);
  await p.screenshot({ path: `public/icon-${s}.png` });
}
await b.close();
