// Draws every app icon from one picture: a burning cinder shard in front of an eclipse. Usage: node scripts/icons.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

// The shard's corners. Each face lists the corners it joins and how much light it catches.
const P = { top: [51, 9], l1: [36.5, 33], l2: [33, 58], r1: [64, 29], r2: [68.5, 55], m1: [47, 36], m2: [50.5, 60], bl: [42, 86], br: [58, 86] };
const faces = [['top l1 m1', '#ffd9a0', '#ff9a45'], ['top m1 r1', '#ff8a35', '#f0561c'], ['l1 l2 m2 m1', '#ffab55', '#ff6d22'], ['m1 m2 r2 r1', '#e2501b', '#a92a10'], ['l2 bl br m2', '#f2601d', '#b42f10'], ['m2 br r2', '#8e210e', '#5c120b']];
const at = k => P[k].join(' '), poly = s => `M${s.split(' ').map(at).join('L')}z`;
const outline = poly('top r1 r2 br bl l2 l1');
/** Small shards at the foot of the big one: tip, left foot, middle, right foot. */
const chip = (tx, ty, x, w, y = 86) => `<path d="M${tx} ${ty}L${x - w} ${y - 9}L${x - w * 0.7} ${y}H${x}z" fill="url(#c1)"/><path d="M${tx} ${ty}L${x + w} ${y - 10}L${x + w * 0.8} ${y}H${x}z" fill="url(#c2)"/>`;
const shard = `${faces.map(([s], i) => `<path d="${poly(s)}" fill="url(#f${i})" stroke="url(#f${i})" stroke-width=".35" stroke-linejoin="round"/>`).join('')}<path d="M51 9L47 36L36.5 33" fill="none" stroke="#fff1d6" stroke-width=".8" stroke-linejoin="round" opacity=".9"/><path d="M47 36L50.5 60L33 58" fill="none" stroke="#ffd296" stroke-width=".6" stroke-linejoin="round" opacity=".75"/>`;
const grads = faces.map(([, a, b], i) => `<linearGradient id="f${i}" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('');

/** Broken rock the shards stand in, drawn over their feet. */
const ground = 'M-40 84L-12 87L8 84L19 86.5L26 82.5L33 85L39 81.5L46 84.5L52 81.8L59 85L66 81.6L74 84.8L81 82.6L92 86.5L112 84L140 87';
const picture = (zoom = 1) => `<defs>${grads}
<linearGradient id="c1" x2=".2" y2="1"><stop stop-color="#ffb865"/><stop offset="1" stop-color="#c93d14"/></linearGradient><linearGradient id="c2" x2=".2" y2="1"><stop stop-color="#d4481a"/><stop offset="1" stop-color="#5c120b"/></linearGradient>
<radialGradient id="sky" cx="50" cy="47" r="72" gradientUnits="userSpaceOnUse"><stop offset=".38" stop-color="#e2551f"/><stop offset=".52" stop-color="#8e2a16"/><stop offset=".74" stop-color="#3a1214"/><stop offset="1" stop-color="#12090e"/></radialGradient>
<radialGradient id="disc" cx="50" cy="60" r="40" gradientUnits="userSpaceOnUse"><stop stop-color="#5a1c10"/><stop offset=".5" stop-color="#1c0b0d"/><stop offset="1" stop-color="#0a0609"/></radialGradient>
<linearGradient id="ring" x1="22" y1="80" x2="80" y2="16" gradientUnits="userSpaceOnUse"><stop stop-color="#fff3d8"/><stop offset=".45" stop-color="#ffb45e"/><stop offset="1" stop-color="#f0642a" stop-opacity=".55"/></linearGradient>
<linearGradient id="land" x2="0" y2="1"><stop stop-color="#2a100e"/><stop offset=".5" stop-color="#0c0709"/></linearGradient>
<linearGradient id="front" x1="0" y1="81" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop stop-color="#3a140d"/><stop offset=".45" stop-color="#170a0a"/><stop offset="1" stop-color="#0a0608"/></linearGradient><filter id="b1" filterUnits="userSpaceOnUse" x="-60" y="-60" width="220" height="220"><feGaussianBlur stdDeviation="2.6"/></filter><filter id="b2" filterUnits="userSpaceOnUse" x="-60" y="-60" width="220" height="220"><feGaussianBlur stdDeviation="5"/></filter></defs>
<rect x="-20" y="-20" width="140" height="140" fill="url(#sky)"/>
<g transform="translate(50 50) scale(${zoom}) translate(-50 -50)">
<circle cx="50" cy="47" r="36" fill="none" stroke="#ff8a3a" stroke-width="7" filter="url(#b1)" opacity=".85"/>
<circle cx="50" cy="47" r="35" fill="url(#disc)"/><circle cx="50" cy="47" r="35" fill="none" stroke="url(#ring)" stroke-width="2.6"/>
<path d="M-40 140V84L-12 80L4 77L17 82L28 79L40 85H61L73 80L84 83L97 76L112 81L140 84V140z" fill="url(#land)"/>
<ellipse cx="50" cy="86" rx="30" ry="6" fill="#ff6a22" filter="url(#b2)" opacity=".8"/>
<path d="${outline}" fill="#ff7a2c" filter="url(#b2)" opacity=".75"/>
${chip(25, 63, 30, 5.2)}${chip(76, 60, 71, 5.6)}${shard}
<path d="${ground}V150H-40V84z" fill="url(#front)"/><path d="${ground}" fill="none" stroke="#ff7a2c" stroke-width="3" filter="url(#b1)" opacity=".6"/><path d="M19 86.5L26 82.5L33 85L39 81.5L46 84.5L52 81.8L59 85L66 81.6L74 84.8L81 82.6" fill="none" stroke="#ffb469" stroke-width=".9" stroke-linejoin="round" stroke-linecap="round"/>
<g fill="#ff7428"><path d="M46 84.5L43.4 89L36 91.5L30 97L38 93L44.6 90.4z"/><path d="M59 85L60.4 89.6L69 92L77 98.5L70 90.6L62 88.4z"/><path d="M52 81.8L51 88L53.4 93L52 101L55.2 93L53 88z"/></g>
</g>`;
const svg = (body, s, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 100 100"${extra}>${body}</svg>`;
/** The mark by itself: eclipse ring and shard. Used on the browser tab and beside the game's name. */
const mark = `<defs>${grads}<linearGradient id="ring" x1="22" y1="80" x2="80" y2="16" gradientUnits="userSpaceOnUse"><stop stop-color="#fff3d8"/><stop offset=".45" stop-color="#ffb45e"/><stop offset="1" stop-color="#f0642a"/></linearGradient></defs><circle cx="50" cy="50" r="43" fill="#14090b" stroke="url(#ring)" stroke-width="6"/><g transform="translate(-1.5 3)">${shard}</g>`;
/** One flat color, for phones that tint icons to match the wallpaper. The ring breaks where the shard crosses it. */
const flat = `<g transform="translate(50 50) scale(.72) translate(-50 -50)"><path d="M33.6 82.6A36 36 0 1 1 66.4 82.6" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="${poly('top r1 r2 br bl l2 l1')}" fill="#fff" stroke="#000" stroke-width="5" paint-order="stroke"/></g>`;

/** The tile for a games menu: the same picture in a six-sided metal frame, like the ones beside it. */
const hex = 'M65 4Q75-1 85 4l55 32q10 6 10 17v62q0 11-10 17l-55 32q-10 5-20 0l-55-32q-10-6-10-17V53q0-11 10-17Z';
const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="168" viewBox="0 0 150 168"><title>Cinderwake</title><defs><clipPath id="hex"><path d="${hex}"/></clipPath>
<linearGradient id="rim" x2=".7" y2="1"><stop stop-color="#e9d3c0"/><stop offset=".3" stop-color="#7a5a4c"/><stop offset=".62" stop-color="#2c1d1b"/><stop offset="1" stop-color="#a8512a"/></linearGradient></defs>
<g clip-path="url(#hex)"><g transform="translate(-9 -1) scale(1.68)">${picture(0.95)}</g><path d="${hex}" fill="none" stroke="#0d0708" stroke-width="17"/><path d="${hex}" fill="none" stroke="url(#rim)" stroke-width="13"/><path d="${hex}" fill="none" stroke="#fff" stroke-width="2" opacity=".35"/></g></svg>`;

const out = process.argv[2] ?? 'public'; mkdirSync(out, { recursive: true });
const b = await chromium.launch(), p = await b.newPage();
const draw = async (name, s, body, round = 0) => {
  await p.setViewportSize({ width: s, height: s });
  await p.setContent(`<body style="margin:0;background:transparent"><div style="width:${s}px;height:${s}px;overflow:hidden;border-radius:${round * 100}%">${svg(body, s, ' style="display:block"')}</div></body>`);
  await p.screenshot({ path: `${out}/${name}.png`, omitBackground: true });
};
// iPhone cuts its own corners, so that one is a full square. Android cuts a circle or any other shape from the maskable one.
await draw('icon-180', 180, picture(1.06));
for (const s of [192, 512]) { await draw(`icon-${s}`, s, picture(1.06), 0.22); await draw(`icon-mask-${s}`, s, picture(0.82)); }
await draw('icon-mono-512', 512, flat);
writeFileSync(`${out}/icon.svg`, svg(mark, 100));
writeFileSync(`${out === 'public' ? 'art' : out}/menu-tile.svg`, tile);
if (out === 'public') writeFileSync('src/ui/mark.svg', svg(mark, 100));
await b.close();
