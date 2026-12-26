// Plays the built game on emulated phones with real touch input. Usage: npm run build && npm run smoke -- [screenshot folder]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'dist/shots'; mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4179, strictPort: true } });
const browser = await chromium.launch(), fails = [];
const check = (n, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n} ${extra}`); if (!ok) fails.push(n); };

/** `part` 1 covers the camera and building, part 2 covers fighting. They run side by side to save time. */
async function phone(name, device, faction, part) {
  const ctx = await browser.newContext({ ...device }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  // The checks run on the light picture because there is no graphics chip here; screenshots use the full one.
  const quality = m => page.evaluate(q => { if (window.game) { game.r.s.mode = q; game.r.resize(); game.r.draw(1, 0.016); } }, m);
  const shot = async (n, full = false) => { if (full) await quality('high'); await page.screenshot({ path: `${out}/${name}-${n}.png` }); if (full) await quality('auto'); };
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const g = f => page.evaluate(f);
  await page.goto('http://localhost:4179/?debug'); await page.waitForTimeout(500);
  if (part === 1) {
    await page.waitForSelector('.menu canvas.field'); check('home screen shows the live scene', true);
    const shake = page.getByRole('button', { name: /^Shake/ }), first = await shake.innerText(); await shake.tap(); const flipped = await shake.innerText(); await shake.tap(); check('shake turns off and on', first === 'Shake on' && flipped === 'Shake off' && (await shake.innerText()) === 'Shake on');
    await shot('home');
    const full = () => g(() => !!document.fullscreenElement);
    await page.getByRole('button', { name: 'Full screen', exact: true }).tap(); await page.waitForTimeout(300); const went = await full();
    await page.getByRole('button', { name: 'Exit full screen' }).tap(); await page.waitForTimeout(300);
    check('full screen turns on and off', went && !(await full()));
    // iPhone Safari has no full screen for web pages, so the button has to explain what to do instead.
    await g(() => { Object.defineProperty(document, 'fullscreenEnabled', { get: () => false, configurable: true }); }); await page.getByRole('button', { name: 'Full screen', exact: true }).tap();
    check('iPhone gets home screen steps', /Add to Home Screen/.test(await page.locator('.fullhelp').innerText())); await shot('fullhelp'); await g(() => { delete document.fullscreenEnabled; });
  }
  await page.getByRole('button', { name: 'Play', exact: true }).tap();
  await page.getByRole('radio', { name: faction }).first().tap(); await page.waitForTimeout(150);
  // Half the phones play in rough weather, so both versions of the map get every check below.
  const wild = part === 1 || name === 'portrait'; if (wild) { await page.getByRole('radio', { name: 'Eruption' }).tap(); await page.waitForTimeout(150); }
  await shot('setup');
  const sb = await page.getByRole('button', { name: 'Start match' }).boundingBox();
  check(`${name}: Start match is on screen`, sb && sb.y >= 0 && sb.y + sb.height <= page.viewportSize().height);
  await page.getByRole('button', { name: 'Start match' }).tap(); await page.waitForTimeout(900);
  check(`${name}: plays in the weather that was picked`, (await g(() => game.r.bio.storm ?? 0)) === (wild ? 1 : 0)); await shot('start', true);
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
  if (!part) { check(`${name}: no errors`, !errors.length, errors.join(' | ')); await ctx.close(); return; }

  if (part === 1) {
  const cam0 = await g(() => ({ x: game.r.cam.x, z: game.r.cam.zoom }));
  // Fingers do not wait for the game to keep up, so neither does this.
  await Promise.all([touch('touchStart', [W / 2, H / 2]), ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => touch('touchMove', [W / 2 - i * 15, H / 2]))]); await page.waitForTimeout(90); await touch('touchEnd');
  check('one finger pans', (await g(() => game.r.cam.x)) > cam0.x + 1);
  await touch('touchStart', [W / 2 - 40, H / 2], [W / 2 + 40, H / 2]); for (let i = 1; i <= 6; i++) await touch('touchMove', [W / 2 - 40 - i * 6, H / 2], [W / 2 + 40 + i * 6, H / 2]); await touch('touchEnd');
  check('pinch zooms', (await g(() => game.r.cam.zoom)) > cam0.z * 1.2);
  await page.getByRole('button', { name: 'Go to base' }).tap(); await page.waitForTimeout(700);
  check('base button returns home', await g(() => Math.abs(game.r.cam.x - game.world.buildings[0].x) < 0.3));
  await g(() => { game.r.cam.zoom = 30; const c = game.world.buildings[0]; game.look(c.x, c.y); });
  }

  await page.locator('.card').first().tap(); await page.waitForTimeout(200);
  check('tapping a card trains', (await g(() => game.world.buildings[0].queue.length)) === 1);
  await page.getByRole('button', { name: 'Build', exact: true }).tap(); await page.locator('.card').nth(2).tap(); await page.waitForTimeout(150);
  check('build shows a placement ghost', await g(() => !!game.view.ghost && game.view.ghost.ok)); await shot('place');
  await page.getByRole('button', { name: 'Build here' }).tap(); await page.waitForTimeout(200);
  check('confirm places the building', (await g(() => game.world.buildings.filter(b => b.team === 0).length)) === 2);

  if (part === 1) {
    // Even with one building selected, orders are shared between every building that can fill them.
    const pair = await g(() => { const w = game.world, a = w.buildings[0]; w.teams[0].cinder = 900; a.queue.length = 0; const b = w.placeBuilding(0, a.def, a.cx + 6, a.cy - 5); b.done = true; b.progress = 1; b.hp = b.def.hp; game.select([a.id]); return [a.id, b.id]; });
    await page.getByRole('button', { name: 'Train', exact: true }).tap(); for (let i = 0; i < 2; i++) await page.locator('.card').first().tap();
    const lens = await page.evaluate(ids => ids.map(i => game.world.byId.get(i).queue.length), pair); check('two orders go to two buildings', lens.join() === '1,1', `(${lens})`);
    // Repeat keeps both buildings at work without another tap, until it is switched off.
    const again = page.locator('.again').first(), busy = () => g(() => game.world.buildings.filter(b => b.team === 0 && b.queue.length).length); await again.tap(); await page.waitForTimeout(200);
    check('Repeat switches on', (await g(() => game.world.teams[0].repeat.length)) === 1 && (await again.getAttribute('aria-pressed')) === 'true' && await page.locator('.tab em').isVisible()); await shot('repeat');
    await g(() => { for (const b of game.world.buildings) b.queue.length = 0; game.world.teams[0].cinder = 900; for (let i = 0; i < 25; i++) game.tick(); }); check('Repeat fills idle buildings', (await busy()) >= 2);
    await again.tap(); await page.waitForTimeout(200); await g(() => { for (const b of game.world.buildings) b.queue.length = 0; for (let i = 0; i < 25; i++) game.tick(); }); check('Repeat switches off', (await busy()) === 0 && (await again.getAttribute('aria-pressed')) === 'false');
    await page.getByRole('button', { name: 'Pause' }).tap(); await shot('pause'); await page.getByRole('button', { name: 'Resume' }).tap();
  }
  if (part === 1) { check(`${name}: no errors`, !errors.length, errors.join(' | ')); await ctx.close(); return; }

  // Drawing every third frame leaves the fight checks quicker without skipping any. The first half draws them all.
  await g(() => { const r = game.r, d = r.draw.bind(r); let n = 0, owed = 0; window.everyFrame = false; r.draw = (a, dt) => { owed += dt; if (!window.everyFrame && n++ % 3) return; d(a, owed); owed = 0; }; });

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
  // These drags are about the controls, so nobody may die on the way.
  await g(() => { for (const u of game.army()) u.hp = 1e6; });
  // Pull the army out of its button and drop it on the map, on the minimap, and back where it came from.
  const pull = async (label, [x1, y1], back, rest = 0) => { const b = await page.getByRole('button', { name: label }).boundingBox(), x0 = b.x + b.width / 2, y0 = b.y + b.height / 2; await touch('touchStart', [x0, y0]); if (rest) await page.waitForTimeout(rest); for (let i = 1; i <= 6; i++) await touch('touchMove', [x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6]); await page.waitForTimeout(120); if (label === 'Army' && !back) await shot('drag'); if (back) { await touch('touchMove', [x0, y0]); await page.waitForTimeout(250); } const s = await g(() => game.view.send && { on: game.view.send.on, n: game.view.send.ids.length }); await touch('touchEnd'); await page.waitForTimeout(100); return s; };
  await g(() => { const w = game.world, go = w.issue.bind(w); window.orders = 0; w.issue = (t, c) => { if (t === 0) window.orders++; return go(t, c); }; }); const count = () => g(() => window.orders), gone = () => g(() => game.view.send === null);
  await g(() => game.select([])); const open = await g(() => { const c = game.r.cam, w = game.world; for (let y = 90; y < c.vh - 120; y += 24) for (let x = 120; x < c.vw - 220; x += 30) { const [a, b] = c.toWorld(x, y); if (!w.map.wall[w.cell(a, b)] && ![...w.units, ...w.nodes].some(u => Math.hypot(u.x - a, u.y - b) < 1.6) && !w.buildings.some(u => Math.hypot(u.x - a, u.y - b) < 3.4)) return { p: [x, y], at: [a, b] }; } });
  const held = await pull('Army', open.p), sent = await page.evaluate(at => game.army().filter(u => u.order.t === 'move' && !u.order.run && Math.hypot(u.order.gx - at[0], u.order.gy - at[1]) < 6).length, open.at);
  check('dragging Army onto the ground sends it there', held?.on && held.n === army && sent >= army - 1 && await gone(), `(${sent} of ${army})`);
  const was = await count(), off = await pull('Army', [W * 0.4, H * 0.4], true); check('dragging back to the buttons cancels', off && !off.on && (await count()) === was && await gone(), JSON.stringify(off));
  const mini = await page.locator('.mini').boundingBox(); await pull('Squad 1', [mini.x + mini.width * 0.5, mini.y + mini.height * 0.3]);
  check('dropping a squad on the minimap sends it there', await g(() => game.army().some(u => u.order.t === 'move' && Math.abs(u.order.gx - game.world.map.w * 0.5) < 7 && Math.abs(u.order.gy - game.world.map.h * 0.3) < 7)));
  await shot('army', true);
  // Open ground near the army: nothing to tap by accident, and clear of the interface.
  const [tx, ty] = await g(() => { const w = game.world, c = game.r.cam; for (let r = 2; r < 7; r += 0.5) for (let a = 0; a < 6.28; a += 0.4) { const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r, [sx, sy] = c.toScreen(x, y); if (sx < 40 || sy < 70 || sx > c.vw - 40 || sy > c.vh - 110 || w.map.wall[w.cell(x, y)] || [...w.units, ...w.nodes].some(u => Math.hypot(u.x - x, u.y - y) < 2) || [...w.buildings, ...w.wells].some(b => Math.hypot(b.x - x, b.y - y) < 3.2)) continue; return [sx, sy]; } throw new Error('no open ground on screen'); });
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
  await page.waitForTimeout(700); await shot('battle', true);
  const fps = await g(() => (window.everyFrame = true) && new Promise(ok => { let n = 0; const t = performance.now(); const f = () => { if (++n < 90) requestAnimationFrame(f); else ok((n * 1000) / (performance.now() - t)); }; requestAnimationFrame(f); }));
  console.log(`     about ${Math.round(fps)} frames per second here (software rendering)`);
  const squad = () => g(() => game.squads[0].filter(i => game.world.byId.has(i)).length), full = await squad(); await g(() => game.select([game.world.units.find(u => u.team === 0).id])); const n0 = await count(), slow = await pull('Squad 1', open.p, false, 600);
  check('resting on a squad before dragging still sends it', slow?.on && slow.n === full && (await squad()) === full && (await count()) > n0, `(${full}, ${await squad()})`);
  const pb = await page.getByRole('button', { name: 'Pause' }).boundingBox(), n1 = await count(), stray = await pull('Army', [pb.x + pb.width / 2, pb.y + pb.height / 2]); check('dropping on another button cancels', stray && !stray.on && (await count()) === n1 && !(await g(() => game.paused)));
  // Whatever the enemy has shown, the Train cards point at something that beats it.
  await g(() => { const w = game.world, d = Object.values(defs.UNITS).find(v => v.faction === w.teams[1].faction && v.role === 'ranged'); game.foes.set(w.buildings.find(b => b.team === 1).id, d); }); await page.getByRole('button', { name: 'Train', exact: true }).tap(); await page.waitForTimeout(300);
  const lit = await page.locator('.card.answer').count(), hint = lit ? await page.locator('.card.answer .foe').first().getAttribute('alt') : ''; check('Train cards show what beats the enemy', lit >= 1 && lit <= 2 && /^Good against/.test(hint), `(${lit}, ${hint})`); await shot('answers');
  await g(() => { const w = game.world; for (const v of w.buildings.filter(b => b.team === 1 && b.def.role === 'core')) w.damage(null, 'siege', 1e5, v); });
  await page.waitForSelector('.game.ending'); await page.waitForTimeout(1500);
  check('the ending plays before the results', await g(() => { const F = game.r.finale; return !!F && Math.abs(game.r.cam.x - F.x) < 2.5 && getComputedStyle(document.querySelector('.hud')).opacity < 0.2; }) && !(await page.locator('.end').count())); await shot('ending', true);
  await page.touchscreen.tap(W / 2, H / 2); await page.waitForSelector('.end', { timeout: 2500 }).catch(() => {}); await page.waitForTimeout(700);
  check('match ends with a result screen', await page.locator('.end').isVisible()); await shot('result');
  check(`${name}: no errors`, !errors.length, errors.join(' | '));
  await ctx.close();
}
const D = devices, small = { ...D['iPhone SE landscape'], viewport: { width: 667, height: 325 } };
await Promise.all([
  phone('controls', D['iPhone 15 landscape'], /Compact/, 1),
  phone('combat', D['iPhone 15 landscape'], /Compact/, 2),
  phone('small', small, /Bloom/, 0),
  phone('portrait', D['iPhone 15'], /Choir/, 0),
]);
await browser.close(); await new Promise(ok => server.httpServer.close(ok));
if (fails.length) { console.error(`${fails.length} failed`); process.exit(1); }
