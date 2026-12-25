// Renders the art samples. Usage: node art/shoot.mjs <output folder> [style ...]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'art/samples', want = process.argv.slice(3), styles = want.length ? want : ['forge', 'dusk', 'ink']; mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', define: { __SINGLE__: 'false' }, logLevel: 'error', server: { port: 4190, hmr: false }, optimizeDeps: { include: ['three'] } }); await server.listen();
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
await Promise.all(styles.map(async s => {
  const t = Date.now(), p = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2 });
  const broke = new Promise((_, bad) => p.on('pageerror', e => bad(e)));
  p.on('console', m => ['error', 'warning'].includes(m.type()) && !/GPU stall|deprecated/.test(m.text()) && console.log(s, m.text().slice(0, 600)));
  try {
    await p.goto(`http://localhost:4190/art/index.html?style=${s}`);
    await Promise.race([broke, p.waitForFunction(() => document.title === 'done', null, { timeout: 90000 })]);
    await p.screenshot({ path: `${out}/${s}.png`, timeout: 60000 }); console.log(s, ((Date.now() - t) / 1000).toFixed(0) + 's');
  } catch (e) { failed = true; console.log(s, 'failed:', e.message); }
}));
// Lay the real game interface over each sample, with icons drawn from the same models.
const names = ['hauler', 'breaker', 'riveter', 'skiff', 'pilehammer', 'gallows'];
const CSS = {
  forge: '', dusk: ':root{--glass:rgba(38,26,22,.9)!important;--edge:rgba(255,205,160,.28)!important}',
  ink: ':root{--glass:#241a30!important;--edge:#0e0913!important;--fac:#f0a02e!important}.hud button,.res,.sel,.mini{border-width:2.5px!important;border-radius:7px!important}',
};
if (!failed) for (const s of styles) {
  const icons = await Promise.all(names.map(async n => {
    const q = await b.newPage({ viewport: { width: 60, height: 60 }, deviceScaleFactor: 3 });
    await q.goto(`http://localhost:4190/art/index.html?style=${s}&icon=compact.${n}`); await q.waitForFunction(() => document.title === 'done');
    const d = (await q.screenshot({ omitBackground: true })).toString('base64'); await q.close(); return `data:image/png;base64,${d}`;
  }));
  const p = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, hasTouch: true });
  await p.addInitScript(() => localStorage.setItem('cinderwake.tipsDone', 'true'));
  await p.goto('http://localhost:4190/?debug'); await p.getByRole('button', { name: 'Play', exact: true }).tap(); await p.getByRole('radio', { name: /Compact/ }).first().tap(); await p.getByRole('button', { name: 'Start match' }).tap(); await p.waitForTimeout(500);
  await p.evaluate(() => { // Give the interface believable mid-match numbers.
    const g = window.game, w = g.world, c = w.buildings[0]; g.setPaused(true); document.querySelector('.veil').hidden = true;
    w.teams[0].cinder = 640; w.teams[0].ichor = 185; w.tick = 20 * 254; for (const r of ['muster', 'heavyworks']) { const d = Object.assign({}, c, { id: 9000 + r.length, queue: [], def: { ...c.def, role: r === 'muster' ? 'hall' : 'forge', pop: 10 } }); w.buildings.push(d); } g.updateHud();
  });
  await p.addStyleTag({ content: `html,body,#app,.game{background:transparent!important}.field,.toast{visibility:hidden}${CSS[s]}` });
  await p.evaluate(u => document.querySelectorAll('.card img').forEach((e, i) => (e.src = u[i])), icons); await p.waitForTimeout(250);
  const hud = (await p.screenshot({ omitBackground: true })).toString('base64'), { readFileSync } = await import('node:fs');
  await p.goto('about:blank'); await p.setContent(`<style>*{margin:0}img{position:absolute;inset:0;width:852px;height:393px}</style><img src="data:image/png;base64,${readFileSync(`${out}/${s}.png`).toString('base64')}"><img src="data:image/png;base64,${hud}">`);
  await p.waitForTimeout(200); await p.screenshot({ path: `${out}/${s}-ingame.png` }); await p.close();
}
await b.close(); await server.close();
process.exit(failed ? 1 : 0);
