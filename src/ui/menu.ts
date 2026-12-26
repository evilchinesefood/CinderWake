import { FACTIONS, FACTION_IDS, ROLE_NAME, STRONG_VS, TICK, UNITS, unitsOf } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import type { Level } from '../sim/ai.ts';
import { MAPS, buildMap } from '../sim/map.ts';
import { GAP } from '../render/palette.ts';
import type { MapData } from '../sim/map.ts';
import { WILD, biomeOf } from '../render/biome.ts';
import { Diorama } from '../render/diorama.ts';
import { icon, stage } from '../render/stage.ts';
import { music, play, unlock } from './audio.ts';
import { clock, el, glyph, store } from './dom.ts';
import { guide } from './guide.ts';
import { waiting } from './keep.ts';
import mark from './mark.svg';
import { MEDALS, book } from './record.ts';
import type { Medal } from './record.ts';
import { full, install } from './screen.ts';
import { button, choice, flipSound, save, settingRows } from './settings.ts';
import type { MatchResult, MatchSetup } from './game.ts';

const LEVEL: Record<Level, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
const LEVEL_TEXT: Record<Level, string> = { easy: 'Slow to build and slow to attack', normal: 'Expands, counters and retreats', hard: 'Fast, greedy and rarely idle' };

/** Painted horizon, for browsers that cannot draw the live scene. */
function backdrop(): [HTMLCanvasElement, () => void] {
  const cv = el('canvas', { class: 'back' }), c = cv.getContext('2d')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, w = 0, h = 0, still: HTMLCanvasElement;
  const embers = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), s: 0.02 + Math.random() * 0.05, r: 0.6 + Math.random() * 1.8, p: Math.random() * 6 }));
  const paint = () => {
    const d = Math.min(2, devicePixelRatio || 1), b = cv.getBoundingClientRect();
    w = cv.width = Math.max(1, b.width * d); h = cv.height = Math.max(1, b.height * d);
    still = document.createElement('canvas'); still.width = w; still.height = h;
    const g = still.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#07080f'); sky.addColorStop(0.45, '#1a0f1e'); sky.addColorStop(0.68, '#5a1f1c'); sky.addColorStop(0.78, '#c9542a'); sky.addColorStop(1, '#2a0f12');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const sx = w * 0.74, sy = h * 0.5, sr = Math.min(w, h) * 0.3, sun = g.createRadialGradient(sx, sy, sr * 0.9, sx, sy, sr * 2.2);
    sun.addColorStop(0, 'rgba(255,140,80,.4)'); sun.addColorStop(1, 'rgba(255,120,70,0)'); g.fillStyle = sun; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0b0a14'; g.beginPath(); g.arc(sx, sy, sr, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,170,110,.85)'; g.lineWidth = 2 * d; g.beginPath(); g.arc(sx, sy, sr, 0.5, 3.6); g.stroke();
    // Three ridges, darker as they come closer.
    ['#4a1a1e', '#26101a', '#0a0911'].forEach((col, i) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let k = 0; k <= 60; k++) {
        const t = k / 60, y = 0.7 + i * 0.08 - 0.07 * Math.abs(Math.sin(t * (5 + i * 3) + i * 2)) - 0.03 * Math.sin(t * 31 + i) + (k % 2) * 0.008;
        g.lineTo(t * w, y * h);
      }
      g.lineTo(w, h); g.fill();
    });
  };
  const draw = (t: number) => {
    c.drawImage(still, 0, 0);
    for (const e of embers) {
      const y = (e.y - (t / 1000) * e.s) % 1, x = e.x + Math.sin(t / 1500 + e.p) * 0.012;
      c.fillStyle = `rgba(255,${130 + e.r * 40},90,${0.35 + 0.35 * Math.sin(t / 400 + e.p)})`; c.beginPath(); c.arc(x * w, (y < 0 ? y + 1 : y) * h, e.r * (h / 700 + 0.6), 0, 7); c.fill();
    }
    if (!calm) raf = requestAnimationFrame(draw);
  };
  const ro = new ResizeObserver(() => { paint(); if (calm) draw(0); });
  ro.observe(cv);
  requestAnimationFrame(() => { paint(); draw(0); });
  return [cv, () => { cancelAnimationFrame(raf); ro.disconnect(); }];
}

export function showMenu(host: HTMLElement, start: (s: MatchSetup) => void, resume: () => void, page: 'home' | 'setup' | 'help' = 'home') {
  const body = el('div', { class: 'screen' }), root = el('div', { class: 'menu' }, body); let scene: Diorama | null = null, stop = () => {}, gone = false, solo: string | null = null, rest = false;
  const close = () => { gone = true; scene?.dispose(); stop(); root.remove(); };
  // The words come first. The scene fades in behind them once it is ready.
  requestAnimationFrame(() => setTimeout(() => {
    if (gone) return;
    try { prepareGraphics(); scene = new Diorama(root, choice.mine, choice.map, choice.storm); sync(); ready = true; for (const f of late) f(); }
    catch (e) { console.warn('No live scene:', e); const [cv, end] = backdrop(); stop = end; root.prepend(cv); }
  }, 30));
  const sync = () => { if (!scene) return; scene.asleep = rest; if (!rest) scene.show(solo); };
  /** What the scene behind a page should do: show the camp, one unit, or rest. */
  const behind = (unit: string | null, sleep = false) => { solo = unit; rest = sleep; sync(); };
  const go = (fn: () => HTMLElement[]) => { body.replaceChildren(...fn()); body.scrollTop = 0; };

  /** Portraits need the 3D models, so on the first visit they arrive with the scene, after the words. */
  let ready = false; const late: (() => void)[] = [];
  const portrait = (id: string, foe = false) => { const i = el('img', { alt: '', hidden: true }), put = () => { i.src = icon(id, foe); i.hidden = false; }; if (ready) put(); else late.push(put); return i; };

  const home = () => {
    body.className = 'screen home'; scene?.set(choice.mine, choice.map, choice.storm); behind(null);
    const round = (g: () => string, label: () => string, fn: () => void | Promise<void>) => {
      const say = () => { b.replaceChildren(glyph(g())); b.setAttribute('aria-label', label()); b.title = label(); };
      const b = el('button', { type: 'button', class: 'round', onclick: async () => { unlock(); await fn(); say(); play('tap'); } }); say(); return { b, say };
    };
    const help = el('p', { class: 'fullhelp', role: 'status', hidden: true }), tell = (why: string | null) => { help.textContent = why ?? ''; help.hidden = !why; };
    const sound = round(() => (choice.sound ? 'sound' : 'mute'), () => (choice.sound ? 'Turn sound off' : 'Turn sound on'), flipSound);
    const wide = round(() => (full.on() ? 'shrink' : 'grow'), () => (full.on() ? 'Exit full screen' : 'Full screen'), async () => tell(await full.toggle())); full.watch(wide.b, wide.say);
    const link = (g: string, label: string, fn: () => void) => { const b = button('', fn); b.append(glyph(g), el('span', {}, label)); return b; };
    const add = link('phone', 'Add to phone', async () => tell(await install.ask())), offer = () => { add.hidden = !install.ready(); }; offer(); install.changed(offer);
    // A match that was left waiting comes first. Otherwise Play starts the one on the card.
    const old = waiting(), m = old ?? choice;
    const begin = button('', () => { close(); if (old) resume(); else start(resolve()); }, 'primary play'); begin.append(glyph('play'), el('span', {}, old ? 'Resume' : 'Play'));
    const front = (id: FactionId) => unitsOf(id).find(u => u.role === 'front')!.id, map = MAPS.find(v => v.id === m.map)!;
    const match = old ? el('div', { class: 'match saved' }) : button('', () => go(setup), 'match'); if (!old) match.setAttribute('aria-label', 'Change match');
    match.append(el('span', { class: 'duel' }, portrait(front(m.mine)), m.theirs === 'any' ? glyph('any') : portrait(front(m.theirs), true)),
      el('span', { class: 'what' }, el('b', {}, `${FACTIONS[m.mine].name} against ${m.theirs === 'any' ? 'anyone' : FACTIONS[m.theirs].name.replace('The', 'the')}`),
        el('small', {}, `${old ? `${clock(old.world.tick / TICK)} played, ` : ''}${LEVEL[m.level]}, ${map.name}${m.storm ? `, ${WILD[map.id].name.toLowerCase()}` : ''}`)), ...(old ? [] : [el('span', { class: 'change' }, 'Change')]));
    return [el('div', { class: 'corner' }, sound.b, ...(full.needed() ? [wide.b] : []), round(() => 'gear', () => 'Settings', () => go(settings)).b),
      el('div', { class: 'name' }, el('img', { src: mark, alt: '' }), el('h1', {}, 'Cinderwake')), el('p', { class: 'lead' }, 'Build a base, raise an army and break the enemy core.'),
      el('div', { class: 'begin' }, begin, match), el('nav', {}, old ? link('plus', 'New match', () => go(setup)) : null, link('help', 'How to play', () => go(helpPage)), link('army', 'Factions', () => go(factions)), link('medal', 'Record', () => go(record)), add), help];
  };
  const settings = () => {
    body.className = 'screen text options'; behind(null, true);
    return [head('Settings'), el('div', { class: 'sets' }, ...settingRows(() => scene?.size(), { get: () => !store.get('tipsDone', false), set: v => store.set('tipsDone', !v) }))];
  };
  function head(t: string, extra?: HTMLElement) { return el('header', {}, el('button', { type: 'button', class: 'round', 'aria-label': 'Back', onclick: () => { play('tap'); go(home); } }, glyph('back')), el('h2', {}, t), extra); }

  const setup = () => {
    body.className = 'screen setup'; behind(null);
    const pick = el('div', { class: 'facs', role: 'radiogroup', 'aria-label': 'Your faction' }), opts = el('div', { class: 'opts' });
    const draw = () => {
      pick.replaceChildren(...FACTION_IDS.map(id => {
        const f = FACTIONS[id];
        return el('button', { type: 'button', role: 'radio', 'aria-checked': String(choice.mine === id), class: 'fac', style: `--fac:${f.color}`, onclick: () => { choice.mine = id; save(); music(id); play('tap'); draw(); scene?.set(id, choice.map, choice.storm); } },
          el('div', { class: 'troop' }, ...unitsOf(id).filter(u => ['front', 'siege', 'flyer'].includes(u.role)).map(u => el('img', { src: icon(u.id), alt: '' }))),
          el('strong', {}, f.name), el('span', { class: 'trait' }, f.trait), el('span', { class: 'say' }, f.traitText));
      }));
      const seg = <T extends string>(label: string, list: [T, string][], cur: T, set: (v: T) => void, note: string | null = '') => el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, note === null ? null : el('small', {}, label, note ? el('i', {}, note) : null),
        el('div', {}, ...list.map(([v, n]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === cur), onclick: () => { set(v); save(); play('tap'); draw(); } }, n))));
      const map = MAPS.find(m => m.id === choice.map)!;
      opts.replaceChildren(
        seg('Opponent', [['any', 'Random'], ...FACTION_IDS.map(id => [id, FACTIONS[id].name.replace('The ', '')] as [FactionId, string])], choice.theirs, v => { choice.theirs = v; }),
        seg('Difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], choice.level, v => { choice.level = v; }, LEVEL_TEXT[choice.level]),
        el('div', { class: 'seg' }, el('small', {}, 'Map', el('i', {}, `${map.name}, ${size(map).toLowerCase()}`)), el('div', { class: 'maps', role: 'radiogroup', 'aria-label': 'Map' }, ...MAPS.map(m => el('button', { type: 'button', role: 'radio', 'aria-checked': String(m.id === choice.map), 'aria-label': `${m.name}, ${size(m).toLowerCase()}`, onclick: () => { choice.map = m.id; save(); play('tap'); scene?.set(choice.mine, m.id, choice.storm); draw(); } }, mapThumb(m.id, choice.storm))))),
        el('div', { class: 'brief' }, mapThumb(choice.map, choice.storm), el('div', {}, el('p', {}, map.blurb),
          seg('Weather', [['calm', 'Calm'], ['wild', WILD[map.id].name]], choice.storm ? 'wild' : 'calm', v => { choice.storm = v === 'wild'; scene?.set(choice.mine, choice.map, choice.storm); }, null))));
      // The row of maps can be wider than the screen. The one that is picked stays in view.
      const on = opts.querySelector<HTMLElement>('.maps [aria-checked=true]')!, row = on.parentElement!; row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    };
    draw();
    // Only one match can wait at a time, so starting another one over it takes a second tap.
    let sure = !waiting(); const begin = button('Start match', () => { if (sure) { close(); start(resolve()); return; } sure = true; begin.textContent = 'Drop saved match?'; begin.classList.add('sure'); }, 'primary go');
    return [head('New match', begin), pick, opts];
  };
  const helpPage = () => { body.className = 'screen text guide'; behind(null, true); return [head('How to play'), ...guide(choice.mine)]; };
  const record = () => {
    body.className = 'screen text record'; behind(null, true); const b = book(), tile = (n: string | number, what: string) => el('div', {}, el('b', {}, typeof n === 'number' ? n.toLocaleString() : n), el('span', {}, what));
    const most = Math.max(1, ...FACTION_IDS.map(f => b.by[f]?.played ?? 0)), mapName = (id: string) => MAPS.find(m => m.id === id)?.name ?? 'an old map', got = MEDALS.filter(m => b.medals[m.id]).length;
    return [head('Record'),
      el('div', { class: 'sum' }, tile(b.played, b.played === 1 ? 'match' : 'matches'), tile(b.won, b.won === 1 ? 'win' : 'wins'), tile(b.longest, 'longest streak'), tile(b.killed, 'enemies destroyed')),
      el('h3', {}, 'Medals', el('small', {}, `${got} of ${MEDALS.length}`)),
      el('ul', { class: 'medals' }, ...MEDALS.map(m => { const on = !!b.medals[m.id], far = on ? undefined : m.far?.(b); return el('li', { class: on ? 'got' : '' }, badge(m), el('span', {}, el('b', {}, m.name), el('small', {}, m.how), far ? el('i', {}, `${far[0].toLocaleString()} of ${far[1].toLocaleString()}`) : null)); })),
      el('div', { class: 'halves' },
        el('section', {}, el('h3', {}, 'Wins by faction'), ...FACTION_IDS.map(f => { const t = b.by[f] ?? { played: 0, won: 0 }; return el('div', { class: 'tally', style: `--fac:${FACTIONS[f].color}` }, portrait(unitsOf(f).find(u => u.role === 'front')!.id), el('b', {}, FACTIONS[f].name), el('span', {}, t.played ? `${t.won} of ${t.played}` : 'Not played yet'), el('i', { class: 'bar' }, el('s', { style: `width:${(t.played / most) * 100}%` }), el('u', { style: `width:${(t.won / most) * 100}%` }))); })),
        el('section', {}, el('h3', {}, 'Fastest wins'), ...(Object.keys(LEVEL) as Level[]).map(l => { const t = b.best[l]; return el('div', { class: 'row2' }, el('b', {}, LEVEL[l]), el('span', {}, t ? `${mapName(t.map)}, ${FACTIONS[t.mine].name.replace('The ', '')}` : 'None yet'), el('strong', {}, t ? clock(t.time) : '')); }))),
      el('h3', {}, 'Last matches'), ...(b.last.length ? b.last.map(m => el('div', { class: 'row2' }, el('b', { class: m.won ? 'good' : 'bad' }, m.won ? 'Won' : 'Lost'), el('span', {}, `${FACTIONS[m.mine].name.replace('The ', '')} against ${FACTIONS[m.theirs].name.replace('The ', '')}`, el('small', {}, `${LEVEL[m.level]}, ${mapName(m.map)}${m.storm && WILD[m.map] ? `, ${WILD[m.map].name.toLowerCase()}` : ''}`)), el('strong', {}, clock(m.time)))) : [el('p', {}, 'Finish a match and it will be written down here.')])];
  };
  let shown: FactionId = choice.mine;
  const factions = () => {
    body.className = 'screen lore'; let unit = unitsOf(shown).find(u => u.role === 'front')!.id;
    const tabs = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Faction' }), info = el('section', {}), units = el('div', { class: 'units', role: 'radiogroup', 'aria-label': 'Unit' });
    const draw = () => {
      const f = FACTIONS[shown], u = UNITS[unit]; body.style.setProperty('--fac', f.color);
      tabs.replaceChildren(el('div', {}, ...FACTION_IDS.map(id => el('button', { type: 'button', role: 'radio', 'aria-checked': String(id === shown), onclick: () => { play('tap'); shown = id; unit = unitsOf(id).find(v => v.role === 'front')!.id; scene?.set(id, choice.map, choice.storm); draw(); } }, FACTIONS[id].name.replace('The ', '')))));
      info.replaceChildren(el('p', {}, f.tagline), el('p', {}, el('b', {}, `${f.trait}. `), f.traitText), el('h3', {}, u.name, el('small', {}, ROLE_NAME[u.role])), el('p', {}, u.blurb),
        ...(STRONG_VS[u.role].length ? [el('p', { class: 'good' }, `Strong against ${STRONG_VS[u.role].map(r => ROLE_NAME[r].toLowerCase()).join(' and ')}`)] : []));
      units.replaceChildren(...unitsOf(shown).map(v => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v.id === unit), 'aria-label': v.name, onclick: () => { play('tap'); unit = v.id; draw(); } }, el('img', { src: icon(v.id), alt: '' }))));
      behind(unit);
    };
    scene?.set(shown, choice.map, choice.storm); draw();
    return [head('Factions'), tabs, info, units];
  };
  host.append(root); go(page === 'setup' ? setup : page === 'help' ? helpPage : home);
}
/** Throws when the browser has no 3D graphics, so call it where that can be explained. */
export function prepareGraphics() { const s = stage(); s.mode = choice.gfx; s.shake = choice.shake; s.nights = choice.night; }
export function resolve(): MatchSetup {
  const theirs = choice.theirs === 'any' ? FACTION_IDS[Math.floor(Math.random() * 3)] : choice.theirs;
  return { mine: choice.mine, theirs, level: choice.level, map: MAPS.find(m => m.id === choice.map)!, storm: choice.storm, seed: Math.floor(Math.random() * 1e9) };
}
/** How big a map is, in a word. */
export const size = (m: { w: number; h: number }) => (m.w * m.h > 4600 ? 'Large' : m.w * m.h < 2850 ? 'Small' : 'Medium');
/** A medal: a six-sided plate with its picture. */
const badge = (m: Medal) => el('span', { class: 'badge', 'aria-hidden': 'true' }, glyph(m.art));
const layouts = new Map<string, MapData>();
function mapThumb(id: string, storm: boolean) {
  const m = layouts.get(id) ?? buildMap(MAPS.find(v => v.id === id)!); layouts.set(id, m); const cv = el('canvas', { width: m.w * 3, height: m.h * 3 }), c = cv.getContext('2d')!;
  const [low, high] = biomeOf(id, storm).mini; c.scale(3, 3); c.fillStyle = low; c.fillRect(0, 0, m.w, m.h); c.fillStyle = high;
  m.wall.forEach((v, i) => { if (v || m.deck[i]) { c.fillStyle = m.gap[i] ? GAP : high; c.fillRect(i % m.w, Math.floor(i / m.w), 1, 1); } });
  c.fillStyle = '#ff7a3d'; for (const [x, y] of m.nodes) c.fillRect(x, y, 1, 1);
  c.fillStyle = '#5b8cff'; for (const [x, y] of m.wells) c.fillRect(x - 1, y - 1, 2, 2);
  m.starts.forEach(([x, y], i) => { c.fillStyle = i ? '#ff4d5e' : '#5ce1ff'; c.fillRect(x - 1.5, y - 1.5, 3, 3); });
  return cv;
}
export function showResult(host: HTMLElement, r: MatchResult, again: () => void, menu: () => void) {
  const won = r.medals.length ? el('ul', { class: 'earned', 'aria-label': 'Medals earned' }, ...r.medals.map(m => el('li', { title: m.how }, badge(m), el('b', {}, m.name)))) : null;
  const rows: [string, number][] = [['Cinder gathered', r.stats.gathered], ['Units trained', r.stats.trained], ['Enemies destroyed', r.stats.killed], ['Losses', r.stats.lost]];
  const root = el('div', { class: `veil end ${r.won ? 'won' : 'lost'}` }, el('div', { class: `panel${won ? ' rich' : ''}` },
    el('div', { class: 'story' }, el('h2', {}, r.won ? 'Victory' : 'Defeat'),
      el('p', {}, `${r.won ? 'Their core is ash.' : 'Your core went dark.'} The match lasted ${clock(r.time)}.`, r.best ? el('b', { class: 'good' }, ` Your fastest win on ${LEVEL[r.level]}.`) : null),
      el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v.toLocaleString())]))),
    el('div', { class: 'ways' }, won && el('h3', {}, r.medals.length > 1 ? 'New medals' : 'New medal'), won, button('Play again', () => { root.remove(); again(); }, 'primary'), button('Change match', () => { root.remove(); menu(); }))));
  // A second tap meant to skip the ending must not press a button here.
  root.inert = true; setTimeout(() => { root.inert = false; }, 500);
  host.append(root);
}
