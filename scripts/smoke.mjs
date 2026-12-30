// Plays the built game on emulated phones with real touch input. Usage: npm run build && npm run smoke -- [screenshot folder]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
// Full quality pictures are slow without a graphics chip, so they are only taken when a folder is given.
const fine = !!process.argv[2], out = process.argv[2] ?? 'dist/shots'; mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4179, strictPort: true } });
const launch = () => chromium.launch({ executablePath: process.env.CHROME_BIN });
const fails = [];
const t0 = Date.now(), check = (n, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${String(Math.round((Date.now() - t0) / 1000)).padStart(3)}s ${n} ${extra}`); if (!ok) fails.push(n); };

/** Part 'menu' covers the home screen, part 1 the camera and building, part 2 fighting. They run side by side to save time. */
async function phone(name, device, faction, part) {
  // Each phone gets its own browser: one browser draws all its pages on a single processor core.
  const browser = await launch(), ctx = await browser.newContext({ ...device, ...(fine ? {} : { deviceScaleFactor: 1 }) }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  // The checks run on the light picture because there is no graphics chip here; screenshots use the full one.
  const quality = m => page.evaluate(q => { if (window.game) { game.r.s.mode = q; game.r.resize(); game.r.draw(1, 0.016); } }, m);
  const shot = async (n, full = false) => { if (!fine) return; if (full) await quality('high'); await page.screenshot({ path: `${out}/${name}-${n}.png` }); if (full) await quality('auto'); };
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const g = f => page.evaluate(f);
  if (!fine) await page.addInitScript(() => { if (!localStorage.getItem('cinderwake.choice')) localStorage.setItem('cinderwake.choice', '{"gfx":"light"}'); });
  await page.goto('http://localhost:4179/?debug'); await page.waitForTimeout(500);
  if (part === 'menu') {
    await page.waitForSelector('.menu canvas.field'); check('home screen shows the live scene', true);
    await shot('home');
    const small = () => g(() => [...document.querySelectorAll('.menu button')].filter(b => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44) && !b.closest('.seg')).map(b => b.textContent || b.ariaLabel));
    const tiny = await small(); check('home screen buttons are big enough for a thumb', !tiny.length, tiny.join(', '));
    const lap = await g(() => { const e = [...document.querySelectorAll('.home button, .home h1')].filter(b => b.offsetParent).map(b => [b.textContent || b.ariaLabel, b.getBoundingClientRect()]); return e.flatMap(([a, p], i) => e.slice(i + 1).filter(([, q]) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom).map(([b]) => `${a} over ${b}`)); }); check('nothing on the home screen overlaps', !lap.length, lap.join(', '));
    const full = () => g(() => !!document.fullscreenElement);
    await page.getByRole('button', { name: 'Full screen', exact: true }).tap(); await page.waitForTimeout(300); const went = await full();
    await page.getByRole('button', { name: 'Exit full screen' }).tap(); await page.waitForTimeout(300);
    check('full screen turns on and off', went && !(await full()));
    // iPhone Safari has no full screen for web pages, so the button has to explain what to do instead.
    await g(() => { Object.defineProperty(document, 'fullscreenEnabled', { get: () => false, configurable: true }); }); await page.getByRole('button', { name: 'Full screen', exact: true }).tap();
    check('iPhone gets home screen steps', /Add to Home Screen/.test(await page.locator('.fullhelp').innerText())); await shot('fullhelp'); await g(() => { delete document.fullscreenEnabled; });
    // Every switch in Settings has to change, say so, and still be there after a reload.
    await page.getByRole('button', { name: 'Settings' }).tap(); const flips = [];
    for (const n of ['Sound', 'Screen shake', 'Nightfall', 'Tips']) { const s = page.getByRole('switch', { name: n }), a = await s.getAttribute('aria-checked'); await s.tap(); flips.push(a === 'true' && (await s.getAttribute('aria-checked')) === 'false'); }
    // Music needs the sound on, so asking for it brings both back, and it says so.
    const on = async n => (await page.getByRole('switch', { name: n }).getAttribute('aria-checked')) === 'true', hush = !(await on('Music')); await page.getByRole('switch', { name: 'Music' }).tap(); const both = await on('Music') && await on('Sound');
    await page.getByRole('switch', { name: 'Music' }).tap(); check('Music follows Sound and has its own switch', hush && both && !(await on('Music')) && await on('Sound')); await page.getByRole('switch', { name: 'Sound' }).tap();
    await page.getByRole('radio', { name: 'Auto' }).tap(); await shot('settings'); const kept = await g(() => { const c = JSON.parse(localStorage.getItem('cinderwake.choice')); return !c.sound && !c.music && !c.shake && !c.night && c.gfx === 'auto' && localStorage.getItem('cinderwake.tipsDone') === 'true'; });
    check('settings change and are kept', flips.every(Boolean) && kept, `${flips} ${kept}`);
    for (const n of ['Music', 'Screen shake', 'Nightfall', 'Tips']) await page.getByRole('switch', { name: n }).tap(); await page.getByRole('radio', { name: 'Light' }).tap(); await page.getByRole('button', { name: 'Back' }).tap();
    await page.getByRole('button', { name: 'How to play' }).tap(); await shot('help');
    const art = await g(() => ({ pics: document.querySelectorAll('.guide .pic').length, blank: [...document.querySelectorAll('.guide .pic')].filter(p => !p.children.length || p.innerHTML.includes('undefined') || p.innerHTML.includes('NaN')).length, beats: document.querySelectorAll('.beats li').length })); check('the guide has a picture for every step', art.pics >= 16 && !art.blank && art.beats === 5, JSON.stringify(art)); await page.getByRole('button', { name: 'Back' }).tap();
    check(`${name}: no errors`, !errors.length, errors.join(' | ')); await browser.close(); return;
  }
  if (name === 'portrait') {
    // Simulate the strip visible through Safari's toolbar without moving the HUD.
    await page.addStyleTag({ content: ':root { --bleed: 112px; --st: 83px }' });
    await page.waitForSelector('.menu canvas.field');
    check('portrait: menu extends below the buttons', await g(() => {
      const rect = sel => document.querySelector(sel).getBoundingClientRect();
      return rect('.field').height === innerHeight + 112 && rect('.home').height === innerHeight &&
        rect('.corner').top >= 83 && rect('h1').top >= rect('.corner').bottom;
    }));
    await page.getByRole('button', { name: 'Settings' }).tap();
    check('portrait: Settings clears the status bar', (await page.locator('.options header').boundingBox()).y >= 83);
    await page.getByRole('button', { name: 'Back' }).tap();
  }
  await page.getByRole('button', { name: 'Change match' }).tap();
  await page.getByRole('radio', { name: faction }).first().tap(); await page.waitForTimeout(150);
  // Half the phones play in rough weather, so both versions of the map get every check below.
  const wild = part === 1 || name === 'portrait'; if (wild) { await page.getByRole('radio', { name: 'Eruption' }).tap(); await page.waitForTimeout(150); }
  await shot('setup');
  const sb = await page.getByRole('button', { name: 'Start match' }).boundingBox();
  check(`${name}: Start match is on screen`, sb && sb.y >= 0 && sb.y + sb.height <= page.viewportSize().height);
  await page.getByRole('button', { name: 'Start match' }).tap(); await page.waitForTimeout(900);
  check(`${name}: plays in the weather that was picked`, (await g(() => game.r.bio.storm ?? 0)) === (wild ? 1 : 0)); await shot('start', true);
  if (name === 'portrait') {
    const aligned = () => g(() => {
      const { s, cam, over } = game.r, b = game.world.buildings[0];
      const point = s.cam.position.clone().set(b.x, 0, b.y).project(s.cam);
      const [x, y] = cam.toScreen(b.x, b.y);
      return over.clientHeight === innerHeight && cam.vh === innerHeight && s.drawHeight === innerHeight + 112 &&
        Math.abs(x - (1 + point.x) * s.canvas.clientWidth / 2) < 1 &&
        Math.abs(y - (1 - point.y) * s.canvas.clientHeight / 2) < 1;
    });
    check('portrait: projected base lines up with touch coordinates', await aligned());
    const size = page.viewportSize();
    await page.setViewportSize({ ...size, height: size.height - 60 });
    await page.waitForTimeout(400);
    check('portrait: base stays aligned when the toolbar changes height', await aligned());
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
  }
  // The base must sit in the clear middle of the screen, not under a button or against an edge.
  const spot = await g(() => { const b = game.world.buildings[0], h = b.def.size / 2, [l, t] = game.r.cam.toScreen(b.x - h, b.y - h), [r, d] = game.r.cam.toScreen(b.x + h, b.y + h), over = [...document.querySelectorAll('.res,.nav,.tabs,.pad,.tip')].filter(e => { const q = e.getBoundingClientRect(); return q.width && l < q.right && r > q.left && t < q.bottom && d > q.top; }).map(e => e.className); return { cx: (l + r) / 2 / innerWidth, cy: (t + d) / 2 / innerHeight, over }; });
  check(`${name}: base starts centered and uncovered`, Math.abs(spot.cx - 0.5) < 0.06 && Math.abs(spot.cy - 0.5) < 0.12 && !spot.over.length, JSON.stringify(spot));
  // With no drawer open, the interface should leave most of the screen to the battlefield.
  const free = await g(() => 1 - [...document.querySelectorAll('.res,.nav,.tabs,.pad')].reduce((a, e) => { const q = e.getBoundingClientRect(); return a + q.width * q.height; }, 0) / (innerWidth * innerHeight));
  check(`${name}: battlefield is clear`, free > 0.85, `(${Math.round(free * 100)}%)`);
  await page.locator('.tab', { hasText: 'Train' }).tap(); await shot('train');
  // A card that waits for a building leads to that building.
  await page.locator('.card').nth(4).tap(); await page.waitForTimeout(200);
  check(`${name}: a locked card shows what to build`, /^Build a .* first$/.test(await page.locator('.toast').innerText()) && await g(() => !document.querySelector('.cards').hidden && document.querySelectorAll('.card.here').length === 1)); await shot('locked');
  await page.locator('.tab', { hasText: 'Train' }).tap(); await page.waitForTimeout(100);
  const { width: W, height: H } = page.viewportSize();
  // Nothing in the HUD may overlap or leave the screen.
  const boxes = await g(() => ['.res', '.nav', '.tabs', '.cards', '.pad', '.tip'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { s, on: r.width > 0, l: r.left, t: r.top, r: r.right, b: r.bottom }; }).filter(b => b.on));
  const hits = []; boxes.forEach((a, i) => { if (a.l < 0 || a.t < 0 || a.r > W || a.b > H) hits.push(`${a.s} off screen`); boxes.slice(i + 1).forEach(b => { if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) hits.push(`${a.s} over ${b.s}`); }); });
  check(`${name}: HUD fits`, !hits.length, hits.join(', '));
  const clipped = await g(() => [...document.querySelectorAll('.nm,.need:not([hidden])')].filter(e => e.scrollWidth > e.parentElement.clientWidth + 1).map(e => e.textContent));
  check(`${name}: unit names fit`, !clipped.length, clipped.join(', '));
  if (!part) { check(`${name}: no errors`, !errors.length, errors.join(' | ')); await browser.close(); return; }

  if (part === 1) {
  const cam0 = await g(() => ({ x: game.r.cam.x, z: game.r.cam.zoom }));
  // Fingers do not wait for the game to keep up, so neither does this.
  await Promise.all([touch('touchStart', [W / 2, H / 2]), ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => touch('touchMove', [W / 2 - i * 15, H / 2]))]); await page.waitForTimeout(90); await touch('touchEnd');
  check('one finger pans', (await g(() => game.r.cam.x)) > cam0.x + 1);
  await touch('touchStart', [W / 2 - 40, H / 2], [W / 2 + 40, H / 2]); for (let i = 1; i <= 6; i++) await touch('touchMove', [W / 2 - 40 - i * 6, H / 2], [W / 2 + 40 + i * 6, H / 2]); await touch('touchEnd');
  check('pinch zooms', (await g(() => game.r.cam.zoom)) > cam0.z * 1.2);
  await page.getByRole('button', { name: 'Go to base' }).tap(); await page.waitForTimeout(700);
  check('base button returns home', await g(() => Math.abs(game.r.cam.x - game.world.buildings[0].x) < 0.3));
  // Up close the view lowers toward the horizon, and everything still works by touch.
  const low = await g(() => { const c = game.r.cam, b = game.world.buildings[0]; c.zoom = 30; const far = c.tilt; c.zoom = 999; game.look(b.x, b.y); const [x, y] = c.toScreen(b.x, b.y), mid = (c.top + c.vh - c.bottom) / 2; return { drop: ((far - c.tilt) * 180) / Math.PI, off: Math.hypot(x - c.vw / 2, y - mid), at: [x, y] }; });
  check('zooming all the way in lowers the view', low.drop > 15, low.drop.toFixed(1)); check('the base stays in the middle up close', low.off < 2, low.off.toFixed(2));
  await page.touchscreen.tap(...low.at); await page.waitForTimeout(200); check('a tap up close lands on what is under it', await g(() => game.view.selected.has(game.world.buildings[0].id))); await shot('close');
  await Promise.all([touch('touchStart', [W / 2, H / 2]), ...[1, 2, 3, 4, 5].map(i => touch('touchMove', [W / 2, H / 2 + i * 14]))]); await page.waitForTimeout(150); await touch('touchEnd'); const slid = await page.evaluate(([x, y]) => { const b = game.world.buildings[0], [sx, sy] = game.r.cam.toScreen(b.x, b.y); return [Math.round(sx - x), Math.round(sy - y)]; }, low.at); check('panning up close follows the finger', slid[1] > 40 && slid[1] < 110 && Math.abs(slid[0]) < 12, slid.join());
  await g(() => { game.select([]); game.r.cam.zoom = 30; const c = game.world.buildings[0]; game.look(c.x, c.y); });
  }

  // A spot of open ground on screen with no button near it, because browsers pull a tap onto the closest one. Then two quick taps sent without waiting in between, so a busy machine cannot stretch the gap past a real double-tap.
  const clear = () => g(() => { const c = game.r.cam, w = game.world; for (let y = 90; y < c.vh - 120; y += 24) for (let x = 120; x < c.vw - 220; x += 30) { const [a, b] = c.toWorld(x, y); if ([[0, 0], [-24, 0], [24, 0], [0, -24], [0, 24]].every(([i, j]) => document.elementFromPoint(x + i, y + j)?.className === 'field') && !w.map.wall[w.cell(a, b)] && ![...w.units, ...w.nodes].some(u => Math.hypot(u.x - a, u.y - b) < 1.6) && !w.buildings.some(u => Math.hypot(u.x - a, u.y - b) < 3.4)) return { p: [x, y], at: [a, b] }; } }), twice = ([x, y]) => Promise.all([touch('touchStart', [x, y]), touch('touchEnd'), touch('touchStart', [x, y]), touch('touchEnd')]);
  await page.locator('.card').first().tap(); await page.waitForTimeout(200);
  check('tapping a card trains', (await g(() => game.world.buildings[0].queue.length)) === 1);
  await page.getByRole('button', { name: 'Build', exact: true }).tap(); await page.locator('.card').nth(2).tap(); await page.waitForTimeout(150);
  check('build shows a placement ghost', await g(() => !!game.view.ghost && game.view.ghost.ok)); await shot('place');
  await page.getByRole('button', { name: 'Build here' }).tap(); await page.waitForTimeout(200);
  check('confirm places the building', (await g(() => game.world.buildings.filter(b => b.team === 0).length)) === 2);

  if (part === 1) {
    // A building that is still going up already takes a gather point, and keeps it.
    const site = await g(() => { const b = game.world.buildings.find(v => v.team === 0 && !v.done); game.select([]); game.look(b.x, b.y); return b.id; }); await page.waitForTimeout(400);
    await page.touchscreen.tap(...await page.evaluate(i => { const b = game.world.byId.get(i); return game.r.cam.toScreen(b.x, b.y); }, site)); await page.waitForTimeout(150); const says = await page.locator('.sel').innerText(); await shot('site');
    const away = await clear(); await page.touchscreen.tap(...away.p); await page.waitForTimeout(150); const goal = await page.evaluate(i => { const b = game.world.byId.get(i); return { done: b.done, rally: b.rally }; }, site);
    check('an unfinished building takes a gather point', !goal.done && !!goal.rally && Math.hypot(goal.rally[0] - away.at[0], goal.rally[1] - away.at[1]) < 0.6 && /will gather/.test(says), JSON.stringify(goal));
    // Even with one building selected, orders are shared between every building that can fill them.
    const pair = await g(() => { const w = game.world, a = w.buildings[0]; w.teams[0].cinder = 900; a.queue.length = 0; const b = w.placeBuilding(0, a.def, a.cx + 6, a.cy - 5); b.done = true; b.progress = 1; b.hp = b.def.hp; game.select([a.id]); return [a.id, b.id]; });
    await page.locator('.tab', { hasText: 'Train' }).tap(); for (let i = 0; i < 2; i++) await page.locator('.card').first().tap();
    const lens = await page.evaluate(ids => ids.map(i => game.world.byId.get(i).queue.length), pair); check('two orders go to two buildings', lens.join() === '1,1', `(${lens})`);
    // Repeat keeps both buildings at work without another tap, until it is switched off.
    const again = page.locator('.again').first(), busy = () => g(() => game.world.buildings.filter(b => b.team === 0 && b.queue.length).length); await again.tap(); await page.waitForTimeout(200);
    check('Repeat switches on', (await g(() => game.world.teams[0].repeat.length)) === 1 && (await again.getAttribute('aria-pressed')) === 'true' && await page.locator('.tab em').isVisible()); await shot('repeat');
    await g(() => { for (const b of game.world.buildings) b.queue.length = 0; game.world.teams[0].cinder = 900; for (let i = 0; i < 25; i++) game.tick(); }); check('Repeat fills idle buildings', (await busy()) >= 2);
    await again.tap(); await page.waitForTimeout(200); await g(() => { for (const b of game.world.buildings) b.queue.length = 0; for (let i = 0; i < 25; i++) game.tick(); }); check('Repeat switches off', (await busy()) === 0 && (await again.getAttribute('aria-pressed')) === 'false');
    // Two taps on a building take every one of its kind, and the next tap on the ground sets one gather point for all of them.
    await page.evaluate(ids => { game.setTab(null); game.select([]); game.toast(''); const a = game.world.byId.get(ids[0]); game.look(a.x, a.y); }, pair); await page.waitForTimeout(400);
    const core = await page.evaluate(ids => { const a = game.world.byId.get(ids[0]); return game.r.cam.toScreen(a.x, a.y); }, pair); await twice(core); await page.waitForTimeout(150);
    check('double-tapping a building takes all of its kind', (await g(() => [...game.view.selected].join())) === pair.join() && /2 selected/.test(await page.locator('.sel').innerText())); await shot('kind');
    const spot = await clear(); await page.touchscreen.tap(...spot.p); await page.waitForTimeout(150);
    const set = await page.evaluate(ids => ids.map(i => game.world.byId.get(i).rally), pair); check('one tap sets the gather point for all of them', set.every(r => r && Math.hypot(r[0] - spot.at[0], r[1] - spot.at[1]) < 0.6), JSON.stringify(set)); await g(() => game.select([]));
    await page.getByRole('button', { name: 'Pause' }).tap(); await shot('pause');
    await page.getByRole('button', { name: 'How to play' }).tap(); await shot('pause-help'); const read = await page.locator('.hud .guide .pic').count(); await page.locator('.hud .guide').getByRole('button', { name: 'Back' }).tap(); check('the guide opens during a match', read >= 16 && !(await page.locator('.hud .guide').isVisible()) && await g(() => game.paused));
    // Leaving is safe when the match could be saved. When the phone refuses to store it, leaving has to ask twice.
    const easy = await page.getByRole('button', { name: 'Save and leave' }).isVisible(); await page.getByRole('button', { name: 'Resume' }).tap(); await g(() => { window.setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await page.getByRole('button', { name: 'Pause' }).tap(); await page.getByRole('button', { name: 'Leave match' }).tap(); check('leaving an unsaved match takes a second tap', easy && await page.getByRole('button', { name: 'Tap again to leave' }).isVisible() && await g(() => game.paused));
    await g(() => { Storage.prototype.setItem = window.setItem; }); await page.getByRole('button', { name: 'Resume' }).tap();
    const hide = page.getByRole('button', { name: 'Hide tips' }); if (await hide.isVisible()) await hide.tap(); await page.getByRole('button', { name: 'Pause' }).tap(); const tips = page.getByRole('switch', { name: 'Tips' }), off = await tips.getAttribute('aria-checked'); await tips.tap(); check('the Tips switch follows the match', off === 'false' && (await tips.getAttribute('aria-checked')) === 'true' && await g(() => !document.querySelector('.tip').hidden)); await page.getByRole('button', { name: 'Resume' }).tap();
    await page.locator('.res').tap(); check('the numbers at the top explain themselves', /Cinder.*Ichor.*Army/s.test(await page.locator('.about').innerText())); await shot('about'); await page.locator('.about').tap(); check('and close again', !(await page.locator('.about').isVisible()));
  }
  if (part === 1) { check(`${name}: no errors`, !errors.length, errors.join(' | ')); await browser.close(); return; }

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
  // The first lamp is already there before the renderer catches up with the new buildings.
  await page.waitForFunction(() => game.r.decor[0].pieces.some(p => p.name === 'duct'), null, { timeout: 8000 }).catch(() => {});
  const around = await g(() => game.r.decor[0].pieces.map(p => p.name));
  check('lamps and pipes gather around a growing base', around.includes('post') && around.includes('duct'), [...new Set(around)].join());
  // The clock is only borrowed for one reading, so the match itself never notices.
  const light = await g(() => { const r = game.r, w = game.world, now = w.tick, at = m => { w.tick = m * 1200; r.dusk(); return r.s.sun.intensity; }, seen = [0, 3, 8].map(at); w.tick = now; r.dusk(); return seen; }); check('it gets darker as the match goes on', light[0] > light[1] && light[1] > light[2] && light[2] < light[0] * 0.6, light.map(v => v.toFixed(1)).join(' > '));
  await page.locator('.tab', { hasText: 'Train' }).tap();
  for (const i of [1, 2, 3, 4, 5]) await page.locator('.card').nth(i).tap();
  await g(() => { for (let i = 0; i < 20 * 45; i++) game.tick(); });
  for (const i of [1, 2, 4]) await page.locator('.card').nth(i).tap();
  await g(() => { for (let i = 0; i < 20 * 40; i++) game.tick(); });
  await page.locator('.pad').getByRole('button', { name: 'Army' }).tap(); await page.waitForTimeout(150);
  await shot('save'); check('only one empty squad is offered', (await g(() => [...document.querySelectorAll('.squad')].map(b => (getComputedStyle(b).visibility === 'visible' ? b.innerText.replace(/\s+/g, ' ') : '-')).join('|'))) === '+ Save|-|-');
  const army = await g(() => game.view.selected.size); check('Army closes the drawer', await g(() => document.querySelector('.cards').hidden)); check('Army selects fighters', army >= 5, `(${army})`);
  await page.getByRole('button', { name: 'Squad 1' }).tap(); await page.getByRole('button', { name: 'Clear selection' }).tap(); await page.getByRole('button', { name: 'Squad 1' }).tap();
  check('squads save and recall', (await g(() => game.view.selected.size)) === army);
  await g(() => { const u = game.world.units.find(v => v.team === 0 && v.def.role !== 'worker'); game.look(u.x, u.y); }); await page.waitForTimeout(150);
  // These drags are about the controls, so nobody may die on the way.
  await g(() => { for (const u of game.army()) u.hp = 1e6; });
  // Pull the army out of its button and drop it on the map, on the minimap, and back where it came from.
  const pull = async (label, [x1, y1], back, rest = 0) => { const b = await page.locator('.pad').getByRole('button', { name: label }).boundingBox(), x0 = b.x + b.width / 2, y0 = b.y + b.height / 2; await touch('touchStart', [x0, y0]); if (rest) await page.waitForTimeout(rest); for (let i = 1; i <= 6; i++) await touch('touchMove', [x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6]); await page.waitForTimeout(120); if (label === 'Army' && !back) await shot('drag'); if (back) { await touch('touchMove', [x0, y0]); await page.waitForTimeout(250); } const s = await g(() => game.view.send && { on: game.view.send.on, n: game.view.send.ids.length }); await touch('touchEnd'); await page.waitForTimeout(100); return s; };
  await g(() => { const w = game.world, go = w.issue.bind(w); window.orders = 0; w.issue = (t, c) => { if (t === 0) window.orders++; return go(t, c); }; }); const count = () => g(() => window.orders), gone = () => g(() => game.view.send === null);
  await g(() => game.select([])); const open = await clear();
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
  await twice([tx + 5, ty]); await page.waitForTimeout(60);
  check('double-tapping ground runs', await g(() => [...game.view.selected].some(i => { const o = game.world.byId.get(i).order; return o.t === 'move' && o.run; })));
  await page.waitForTimeout(400);
  const [ux, uy] = await g(() => { /* On a slow machine a running unit would leave the spot before the tap gets there. */ for (const i of game.view.selected) { const v = game.world.byId.get(i); v.order = { t: 'hold' }; v.px = v.x; v.py = v.y; } const u = game.world.byId.get([...game.view.selected][0]); game.look(u.x, u.y); return game.r.cam.toScreen(u.x, u.y); });
  await page.touchscreen.tap(ux, uy); await page.waitForTimeout(80);
  check('tapping through a selected army keeps it selected', (await g(() => game.view.selected.size)) === army);
  const n2 = await count(); await page.waitForTimeout(450); check('that tap still orders the ground beneath', (await count()) === n2 + 1);
  // Two taps on one of them narrows the group to its kind, wherever the others are, and gives no order.
  const at = await g(() => { const us = game.army(), of = d => us.filter(v => v.def === d).length, u = us.find(v => game.view.selected.has(v.id) && of(v.def) > 1) ?? us[0], far = us.find(v => v !== u && v.def === u.def); if (far) { far.x = far.px = game.world.map.starts[0][0]; far.y = far.py = game.world.map.starts[0][1] - 5; } game.look(u.x, u.y); window.kind = u.def.id; return game.r.cam.toScreen(u.x, u.y); });
  const n3 = await count(); await twice(at); await page.waitForTimeout(500); const kin = await g(() => { const got = [...game.view.selected].map(i => game.world.byId.get(i)), d = got[0].def; return { got: got.length, all: game.army().filter(v => v.def === d).length, same: got.every(v => v.def === d) }; });
  check('double-tapping a unit takes all of its kind and orders nothing', kin.same && kin.got === kin.all && kin.got < army && (await count()) === n3, JSON.stringify(kin)); await shot('kind');
  // Moving on to another group at once must not lose the order just given.
  const kept = await g(() => { game.select(game.army().map(u => u.id)); const u = game.army()[0], n = window.orders; game.look(u.x, u.y); game.tap(...game.r.cam.toScreen(u.x, u.y), false); const mid = window.orders - n; game.squad(0); return [mid, window.orders - n]; }); check('switching groups right after a tap keeps the order', kept.join() === '0,1', kept.join());
  await g(() => game.select([])); await page.waitForTimeout(350);
  await touch('touchStart', [150, 70]); await page.waitForTimeout(330); for (let i = 1; i <= 6; i++) await touch('touchMove', [150 + (i * (W - 330)) / 6, 70 + (i * (H - 190)) / 6]); await shot('box'); await touch('touchEnd');
  check('hold and drag box-selects', (await g(() => game.view.selected.size)) > 0);
  await page.locator('.pad').getByRole('button', { name: 'Army' }).tap(); await page.getByRole('button', { name: 'Attack' }).tap();
  await g(() => { for (let i = 0; i < 20 * 60 && game.world.teams[1].stats.lost + game.world.teams[0].stats.lost < 3; i++) game.tick(); const u = game.world.units.find(v => v.team === 0 && v.target) ?? game.world.units.find(v => v.team === 0 && v.def.role !== 'worker'); if (u) game.look(u.x, u.y); });
  await page.waitForTimeout(700); await shot('battle', true);
  const fps = await g(() => (window.everyFrame = true) && new Promise(ok => { let n = 0; const t = performance.now(); const f = () => { if (++n < 90) requestAnimationFrame(f); else ok((n * 1000) / (performance.now() - t)); }; requestAnimationFrame(f); }));
  console.log(`     about ${Math.round(fps)} frames per second here (software rendering)`);
  const squad = () => g(() => game.squads[0].filter(i => game.world.byId.has(i)).length), full = await squad(); await g(() => game.select([game.world.units.find(u => u.team === 0).id])); const n0 = await count(), slow = await pull('Squad 1', open.p, false, 600);
  check('resting on a squad before dragging still sends it', slow?.on && slow.n === full && (await squad()) === full && (await count()) > n0, `(${full}, ${await squad()})`);
  const pb = await page.getByRole('button', { name: 'Pause' }).boundingBox(), n1 = await count(), stray = await pull('Army', [pb.x + pb.width / 2, pb.y + pb.height / 2]); check('dropping on another button cancels', stray && !stray.on && (await count()) === n1 && !(await g(() => game.paused)));
  // Whatever the enemy has shown, the Train cards point at something that beats it.
  await g(() => { const w = game.world, d = Object.values(defs.UNITS).find(v => v.faction === w.teams[1].faction && v.role === 'ranged'); game.foes.set(w.buildings.find(b => b.team === 1).id, d); }); await page.locator('.tab', { hasText: 'Train' }).tap(); await page.waitForTimeout(300);
  const lit = await page.locator('.card.answer').count(), hint = lit ? await page.locator('.card.answer .foe').first().getAttribute('alt') : ''; check('Train cards show what beats the enemy', lit >= 1 && lit <= 2 && /^Good against/.test(hint), `(${lit}, ${hint})`); await shot('answers');
  await g(() => { const w = game.world; for (const v of w.buildings.filter(b => b.team === 1 && b.def.role === 'core')) w.damage(null, 'siege', 1e5, v); });
  await page.waitForSelector('.game.ending'); await page.waitForTimeout(1500);
  check('the ending plays before the results', await g(() => { const F = game.r.finale; return !!F && Math.abs(game.r.cam.x - F.x) < 2.5 && getComputedStyle(document.querySelector('.hud')).opacity < 0.2; }) && !(await page.locator('.end').count())); await shot('ending', true);
  await page.touchscreen.tap(W / 2, H / 2); await page.waitForSelector('.end', { timeout: 2500 }).catch(() => {}); await page.waitForTimeout(700);
  check('match ends with a result screen', await page.locator('.end').isVisible()); await shot('result');
  check(`${name}: no errors`, !errors.length, errors.join(' | '));
  await browser.close();
}
const D = devices, small = { ...D['iPhone SE landscape'], viewport: { width: 667, height: 325 } };
/** Play starts at once with the last choices, whatever they were. */
async function again() {
  const browser = await launch(), ctx = await browser.newContext({ ...D['iPhone 15 landscape'], deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('cinderwake.choice', JSON.stringify({ mine: 'choir', theirs: 'bloom', level: 'hard', map: 'gone-map', gfx: 'light', sound: false })));
  await page.goto('http://localhost:4179/?debug'); await page.waitForTimeout(600); const card = await page.getByRole('button', { name: 'Change match' }).innerText();
  await page.getByRole('button', { name: 'Play', exact: true }).tap(); await page.waitForFunction(() => window.game);
  const got = await page.evaluate(() => [game.world.teams.map(t => t.faction).join(), game.world.map.w > 0]);
  check('Play starts the match shown on the card', got[0] === 'choir,bloom' && got[1] && /Choir against the Bloom/.test(card) && /Hard/.test(card), `${got} (${card.replace(/\s+/g, ' ')})`); check('Play: no errors', !errors.length, errors.join(' | ')); await browser.close();
}
/** Leaving, closing the app, coming back, and what is written down about finished matches. */
async function kept(name, device, map, title, level) {
  const browser = await launch(), ctx = await browser.newContext({ ...device, deviceScaleFactor: 1 }), errors = []; let page;
  const open = async () => { page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text())); await page.goto('http://localhost:4179/?debug'); await page.waitForSelector('.menu canvas.field'); };
  const g = f => page.evaluate(f), tap = n => page.getByRole('button', { name: n, exact: true }).first().tap(), shot = async n => { if (fine) await page.screenshot({ path: `${out}/${name}-${n}.png` }); };
  // What the player would notice missing: their squad, the view, every building, and the time on the clock.
  const mark = () => g(() => { const w = game.world, c = game.r.cam, [x, y] = c.spot(); return { tick: w.tick, squad: game.squads[0].length, built: w.buildings.map(b => b.def.id).join(), at: [Math.round(x), Math.round(y)].join() }; });
  await ctx.addInitScript(() => { if (!localStorage.getItem('cinderwake.choice')) { localStorage.setItem('cinderwake.choice', '{"mine":"bloom","theirs":"compact","gfx":"light","sound":false}'); localStorage.setItem('cinderwake.tipsDone', 'true'); } });
  await open(); await tap('Change match'); const pics = await page.locator('.maps button').count(); await page.getByRole('radio', { name: title }).tap(); await page.getByRole('radio', { name: level }).tap(); await shot('setup'); await tap('Start match'); await page.waitForFunction(() => window.game);
  check(`${name}: plays the map that was picked`, pics === 8 && (await g(() => game.world.map.def.id)) === map, `(${pics} maps)`);
  await g(() => { game.world.teams[0].cinder = 900; for (let i = 0; i < 20 * 90; i++) game.tick(); game.squads[0] = game.world.units.filter(u => u.team === 0).map(u => u.id); game.look(30, 25); });
  await tap('Pause'); const was = await mark(); await tap('Save and leave'); await page.waitForSelector('.home'); await shot('waiting');
  // Closing the page is the real thing: nothing but what was written down is left.
  await page.close(); await open(); const card = (await page.locator('.match.saved').innerText()).replace(/\s+/g, ' '); await tap('Resume'); await page.waitForFunction(() => window.game);
  await tap('Pause'); const now = await mark(), late = now.tick - was.tick;
  check(`${name}: a closed match comes back where it was`, late >= 0 && late < 100 && now.squad === was.squad && now.squad >= 6 && now.built === was.built && now.at === was.at && /1:3\d played/.test(card), `(${card}, ${late} ticks later, ${was.at} ${now.at})`);
  // Nothing is lost by accident: a new match first asks about the one that is waiting.
  await tap('Save and leave'); await page.waitForSelector('.home'); await tap('New match'); await tap('Start match'); const asks = await page.getByRole('button', { name: 'Drop saved match?' }).isVisible() && !(await page.locator('.hud').count()); await shot('drop'); await tap('Back'); check(`${name}: a new match asks before dropping the old one`, asks && await page.getByRole('button', { name: 'Resume' }).isVisible());
  await tap('Resume'); await page.waitForSelector('.hud'); await g(() => { const w = game.world; for (const v of w.buildings.filter(b => b.team === 1 && b.def.role === 'core')) w.damage(null, 'siege', 1e5, v); });
  await page.waitForSelector('.game.ending'); await page.waitForTimeout(1500); await page.touchscreen.tap(300, 150); await page.waitForSelector('.end'); await page.waitForTimeout(500); await shot('medals'); const won = await page.locator('.earned .badge').count();
  const fit = await g(() => { const p = document.querySelector('.end .panel').getBoundingClientRect(); return p.top >= 0 && p.bottom <= innerHeight && p.left >= 0 && p.right <= innerWidth; });
  check(`${name}: winning shows new medals, on screen`, won >= 2 && fit, `(${won})`);
  await page.close(); await open(); const plain = !(await page.getByRole('button', { name: 'Resume' }).count()); await tap('Record'); await shot('record');
  const page1 = await page.locator('.record').innerText(), got = await page.locator('.medals .got').count(); check(`${name}: the record remembers it`, plain && got === won && /1\s*match\b/.test(page1) && /1 of 1/.test(page1), `(${got} medals)`);
  check(`${name}: no errors`, !errors.length, errors.join(' | ')); await browser.close();
}
const only = process.env.ONLY;
if (only) await phone(only, D['iPhone 15 landscape'], only === 'menu' ? null : /Compact/, { menu: 'menu', controls: 1, combat: 2 }[only]);
else await Promise.all([
  again(),
  kept('large map', D['iPhone 15 landscape'], 'yards', /^Breaker Yards/, 'Normal'), kept('bridge map', small, 'span', /^The Long Span/, 'Hard'),
  phone('menu', D['iPhone 15 landscape'], null, 'menu'),
  phone('controls', D['iPhone 15 landscape'], /Compact/, 1),
  phone('combat', D['iPhone 15 landscape'], /Compact/, 2),
  phone('small', small, /Bloom/, 0),
  phone('portrait', D['iPhone 15'], /Choir/, 0),
]);
await new Promise(ok => server.httpServer.close(ok));
if (fails.length) { console.error(`${fails.length} failed`); process.exit(1); }
