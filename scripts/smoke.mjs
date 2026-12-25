// Plays the built game on emulated phones with real touch input. Usage: npm run build && npm run smoke -- [screenshot folder]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'dist/shots'; mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4179, strictPort: true } });
const browser = await chromium.launch(), fails = [];
const check = (n, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n} ${extra}`); if (!ok) fails.push(n); };

async function phone(name, device, faction, full) {
  const ctx = await browser.newContext({ ...device }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = n => page.screenshot({ path: `${out}/${name}-${n}.png` });
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const g = f => page.evaluate(f);
  const at = (x, y) => page.evaluate(([a, b]) => window.game.r.cam.toScreen(a, b), [x, y]);
  await page.goto('http://localhost:4179/?debug'); await page.waitForTimeout(500);
  if (full) await shot('home');
  await page.getByRole('button', { name: 'Play', exact: true }).tap();
  await page.getByRole('radio', { name: faction }).first().tap(); await page.waitForTimeout(150);
  await shot('setup');
  const sb = await page.getByRole('button', { name: 'Start match' }).boundingBox();
  check(`${name}: Start match is on screen`, sb && sb.y >= 0 && sb.y + sb.height <= page.viewportSize().height);
  await page.getByRole('button', { name: 'Start match' }).tap(); await page.waitForTimeout(900);
  await shot('start');
  // The base must sit in the clear middle of the screen, not under a button or against an edge.
  const spot = await g(() => { const b = game.world.buildings[0], h = b.def.size / 2, [l, t] = game.r.cam.toScreen(b.x - h, b.y - h), [r, d] = game.r.cam.toScreen(b.x + h, b.y + h), over = [...document.querySelectorAll('.res,.nav,.tabs,.pad,.tip')].filter(e => { const q = e.getBoundingClientRect(); return q.width && l < q.right && r > q.left && t < q.bottom && d > q.top; }).map(e => e.className); return { cx: (l + r) / 2 / innerWidth, cy: (t + d) / 2 / innerHeight, over }; });
  check(`${name}: base starts centered and uncovered`, Math.abs(spot.cx - 0.5) < 0.06 && Math.abs(spot.cy - 0.5) < 0.12 && !spot.over.length, JSON.stringify(spot));
  // With no drawer open, the interface should leave most of the screen to the battlefield.
  const free = await g(() => 1 - [...document.querySelectorAll('.res,.nav,.tabs,.pad')].reduce((a, e) => { const q = e.getBoundingClientRect(); return a + q.width * q.height; }, 0) / (innerWidth * innerHeight));
  check(`${name}: battlefield is clear`, free > 0.85, `(${Math.round(free * 100)}%)`);
  await page.getByRole('button', { name: 'Train', exact: true }).tap(); await shot('train');
  const { width: W, height: H } = page.viewportSize();
  // Nothing in the HUD may overlap or leave the screen.
  const boxes = await g(() => ['.res', '.nav', '.tabs', '.cards', '.pad', '.tip'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { s, on: r.width > 0, l: r.left, t: r.top, r: r.right, b: r.bottom }; }).filter(b => b.on));
  const hits = []; boxes.forEach((a, i) => { if (a.l < 0 || a.t < 0 || a.r > W || a.b > H) hits.push(`${a.s} off screen`); boxes.slice(i + 1).forEach(b => { if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) hits.push(`${a.s} over ${b.s}`); }); });
  check(`${name}: HUD fits`, !hits.length, hits.join(', '));
  const clipped = await g(() => [...document.querySelectorAll('.nm')].filter(e => e.scrollWidth > e.parentElement.clientWidth + 1).map(e => e.textContent));
  check(`${name}: unit names fit`, !clipped.length, clipped.join(', '));
  if (!full) { check(`${name}: no errors`, !errors.length, errors.join(' | ')); await ctx.close(); return; }

  const cam0 = await g(() => ({ x: game.r.cam.x, z: game.r.cam.zoom }));
  await touch('touchStart', [W / 2, H / 2]); for (let i = 1; i <= 8; i++) await touch('touchMove', [W / 2 - i * 15, H / 2]); await page.waitForTimeout(90); await touch('touchEnd');
  check('one finger pans', (await g(() => game.r.cam.x)) > cam0.x + 1);
  await touch('touchStart', [W / 2 - 40, H / 2], [W / 2 + 40, H / 2]); for (let i = 1; i <= 6; i++) await touch('touchMove', [W / 2 - 40 - i * 6, H / 2], [W / 2 + 40 + i * 6, H / 2]); await touch('touchEnd');
  check('pinch zooms', (await g(() => game.r.cam.zoom)) > cam0.z * 1.2);
  await page.getByRole('button', { name: 'Go to base' }).tap(); await page.waitForTimeout(700);
  check('base button returns home', await g(() => Math.abs(game.r.cam.x - game.world.buildings[0].x) < 0.3));
  await g(() => { game.r.cam.zoom = 30; const c = game.world.buildings[0]; game.look(c.x, c.y); });

  await page.locator('.card').first().tap(); await page.waitForTimeout(200);
  check('tapping a card trains', (await g(() => game.world.buildings[0].queue.length)) === 1);
  await page.getByRole('button', { name: 'Build', exact: true }).tap(); await page.locator('.card').nth(2).tap(); await page.waitForTimeout(150);
  check('build shows a placement ghost', await g(() => !!game.view.ghost && game.view.ghost.ok)); await shot('place');
  await page.getByRole('button', { name: 'Build here' }).tap(); await page.waitForTimeout(200);
  check('confirm places the building', (await g(() => game.world.buildings.filter(b => b.team === 0).length)) === 2);

  // Skip ahead with a real army so the fight controls can be exercised.
  await g(() => { const t = game.world.teams[0]; t.cinder = 6000; t.ichor = 3000; for (let i = 0; i < 20 * 30; i++) game.tick(); });
  check('drawer closes after placing', await g(() => document.querySelector('.cards').hidden));
  await page.getByRole('button', { name: 'Build', exact: true }).tap(); await page.locator('.card').nth(1).tap(); await page.waitForTimeout(100); await page.getByRole('button', { name: 'Build here' }).tap();
  await g(() => { for (let i = 0; i < 20 * 25; i++) game.tick(); });
  await page.getByRole('button', { name: 'Build', exact: true }).tap(); await page.locator('.card').nth(3).tap(); await page.waitForTimeout(100); await page.getByRole('button', { name: 'Build here' }).tap();
  await g(() => { for (let i = 0; i < 20 * 35; i++) game.tick(); });
  check('all three production buildings finish', await g(() => ['core', 'hall', 'forge'].every(r => game.world.has(0, r))));
  await page.getByRole('button', { name: 'Train', exact: true }).tap();
  for (const i of [1, 2, 3, 4, 5]) await page.locator('.card').nth(i).tap();
  await g(() => { for (let i = 0; i < 20 * 45; i++) game.tick(); });
  for (const i of [1, 2, 4]) await page.locator('.card').nth(i).tap();
  await g(() => { for (let i = 0; i < 20 * 40; i++) game.tick(); });
  await page.getByRole('button', { name: 'Army' }).tap(); await page.waitForTimeout(150);
  const army = await g(() => game.view.selected.size); check('Army closes the drawer', await g(() => document.querySelector('.cards').hidden)); check('Army selects fighters', army >= 5, `(${army})`);
  await page.getByRole('button', { name: 'Squad 1' }).tap(); await page.getByRole('button', { name: 'Clear selection' }).tap(); await page.getByRole('button', { name: 'Squad 1' }).tap();
  check('squads save and recall', (await g(() => game.view.selected.size)) === army);
  await g(() => { const u = game.world.units.find(v => v.team === 0 && v.def.role !== 'worker'); game.look(u.x, u.y); }); await page.waitForTimeout(150);
  await shot('army');
  const c = await g(() => ({ x: game.r.cam.x, y: game.r.cam.y })), [tx, ty] = await at(c.x + 2, c.y - 2);
  await page.touchscreen.tap(tx, ty); await page.waitForTimeout(120);
  check('tapping ground advances', await g(() => [...game.view.selected].some(i => { const o = game.world.byId.get(i).order; return o.t === 'move' && !o.run; })));
  await page.waitForTimeout(400);
  // Sent without waiting in between, so a busy machine cannot stretch the gap past a real double-tap.
  await Promise.all([touch('touchStart', [tx + 5, ty]), touch('touchEnd'), touch('touchStart', [tx + 5, ty]), touch('touchEnd')]); await page.waitForTimeout(60);
  check('double-tapping ground runs', await g(() => [...game.view.selected].some(i => { const o = game.world.byId.get(i).order; return o.t === 'move' && o.run; })));
  await page.waitForTimeout(400);
  const [ux, uy] = await g(() => { const u = game.world.byId.get([...game.view.selected][0]); game.look(u.x, u.y); return game.r.cam.toScreen(u.x, u.y); });
  await page.touchscreen.tap(ux, uy); await page.waitForTimeout(80);
  check('tapping through a selected army keeps it selected', (await g(() => game.view.selected.size)) === army);
  await g(() => game.select([])); await page.waitForTimeout(350);
  await touch('touchStart', [150, 70]); await page.waitForTimeout(330); for (let i = 1; i <= 6; i++) await touch('touchMove', [150 + (i * (W - 330)) / 6, 70 + (i * (H - 190)) / 6]); await shot('box'); await touch('touchEnd');
  check('hold and drag box-selects', (await g(() => game.view.selected.size)) > 0);
  await page.getByRole('button', { name: 'Army' }).tap(); await page.getByRole('button', { name: 'Attack' }).tap();
  await g(() => { for (let i = 0; i < 20 * 60 && game.world.teams[1].stats.lost + game.world.teams[0].stats.lost < 3; i++) game.tick(); const u = game.world.units.find(v => v.team === 0 && v.target) ?? game.world.units.find(v => v.team === 0 && v.def.role !== 'worker'); if (u) game.look(u.x, u.y); });
  await page.waitForTimeout(700); await shot('battle');
  const fps = await g(() => new Promise(ok => { let n = 0; const t = performance.now(); const f = () => { if (++n < 90) requestAnimationFrame(f); else ok((n * 1000) / (performance.now() - t)); }; requestAnimationFrame(f); }));
  console.log(`     about ${Math.round(fps)} frames per second here (software rendering)`);
  await g(() => { const w = game.world; for (const v of w.buildings.filter(b => b.team === 1 && b.def.role === 'core')) w.damage(null, 'siege', 1e5, v); });
  await page.waitForSelector('.end', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(150);
  check('match ends with a result screen', await page.locator('.end').isVisible()); await shot('result');
  check(`${name}: no errors`, !errors.length, errors.join(' | '));
  await ctx.close();
}
const D = devices, small = { ...D['iPhone SE landscape'], viewport: { width: 667, height: 325 } };
await Promise.all([
  phone('iphone15', D['iPhone 15 landscape'], /Compact/, true),
  phone('small', small, /Bloom/, false),
  phone('portrait', D['iPhone 15'], /Choir/, false),
]);
await browser.close(); await new Promise(ok => server.httpServer.close(ok));
if (fails.length) { console.error(`${fails.length} failed`); process.exit(1); }
