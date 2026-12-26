import { FACTIONS, FACTION_IDS, ROLE_NAME, STRONG_VS, UNITS, unitsOf } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import type { Level } from '../sim/ai.ts';
import { MAPS, buildMap } from '../sim/map.ts';
import { WILD, biomeOf } from '../render/biome.ts';
import { Diorama } from '../render/diorama.ts';
import { icon, stage } from '../render/stage.ts';
import { play, unlock } from './audio.ts';
import { el, glyph, store } from './dom.ts';
import { guide } from './guide.ts';
import mark from './mark.svg';
import { full, install } from './screen.ts';
import { button, choice, flipSound, save, settingRows } from './settings.ts';
import type { MatchResult, MatchSetup } from './game.ts';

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

export function showMenu(host: HTMLElement, start: (s: MatchSetup) => void, page: 'home' | 'setup' | 'help' = 'home') {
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
    const begin = button('', () => { close(); start(resolve()); }, 'primary play'); begin.append(glyph('play'), el('span', {}, 'Play'));
    const front = (id: FactionId) => unitsOf(id).find(u => u.role === 'front')!.id, map = MAPS.find(m => m.id === choice.map)!;
    const match = button('', () => go(setup), 'match'); match.setAttribute('aria-label', 'Change match');
    match.append(el('span', { class: 'duel' }, portrait(front(choice.mine)), choice.theirs === 'any' ? glyph('any') : portrait(front(choice.theirs), true)),
      el('span', { class: 'what' }, el('b', {}, `${FACTIONS[choice.mine].name} against ${choice.theirs === 'any' ? 'anyone' : FACTIONS[choice.theirs].name.replace('The', 'the')}`),
        el('small', {}, `${{ easy: 'Easy', normal: 'Normal', hard: 'Hard' }[choice.level]}, ${map.name}${choice.storm ? `, ${WILD[map.id].name.toLowerCase()}` : ''}`)), el('span', { class: 'change' }, 'Change'));
    return [el('div', { class: 'corner' }, sound.b, ...(full.needed() ? [wide.b] : []), round(() => 'gear', () => 'Settings', () => go(settings)).b),
      el('div', { class: 'name' }, el('img', { src: mark, alt: '' }), el('h1', {}, 'Cinderwake')), el('p', { class: 'lead' }, 'Build a base, raise an army and break the enemy core.'),
      el('div', { class: 'begin' }, begin, match), el('nav', {}, link('help', 'How to play', () => go(helpPage)), link('army', 'Factions', () => go(factions)), add), help];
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
        return el('button', { type: 'button', role: 'radio', 'aria-checked': String(choice.mine === id), class: 'fac', style: `--fac:${f.color}`, onclick: () => { choice.mine = id; save(); play('tap'); draw(); scene?.set(id, choice.map, choice.storm); } },
          el('div', { class: 'troop' }, ...unitsOf(id).filter(u => ['front', 'siege', 'flyer'].includes(u.role)).map(u => el('img', { src: icon(u.id), alt: '' }))),
          el('strong', {}, f.name), el('span', { class: 'trait' }, f.trait), el('span', { class: 'say' }, f.traitText));
      }));
      const seg = <T extends string>(label: string, list: [T, string][], cur: T, set: (v: T) => void, note: string | null = '') => el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, note === null ? null : el('small', {}, label, note ? el('i', {}, note) : null),
        el('div', {}, ...list.map(([v, n]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === cur), onclick: () => { set(v); save(); play('tap'); draw(); } }, n))));
      const map = MAPS.find(m => m.id === choice.map)!;
      opts.replaceChildren(
        seg('Opponent', [['any', 'Random'], ...FACTION_IDS.map(id => [id, FACTIONS[id].name.replace('The ', '')] as [FactionId, string])], choice.theirs, v => { choice.theirs = v; }),
        seg('Difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], choice.level, v => { choice.level = v; }, LEVEL_TEXT[choice.level]),
        seg('Map', MAPS.map(m => [m.id, m.name]), choice.map, v => { choice.map = v; scene?.set(choice.mine, v, choice.storm); }),
        el('div', { class: 'brief' }, mapThumb(choice.map, choice.storm), el('div', {}, el('p', {}, map.blurb),
          seg('Weather', [['calm', 'Calm'], ['wild', WILD[map.id].name]], choice.storm ? 'wild' : 'calm', v => { choice.storm = v === 'wild'; scene?.set(choice.mine, choice.map, choice.storm); }, null))));
    };
    draw();
    return [head('New match', button('Start match', () => { close(); start(resolve()); }, 'primary go')), pick, opts];
  };
  const helpPage = () => { body.className = 'screen text guide'; behind(null, true); return [head('How to play'), ...guide(choice.mine)]; };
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
export function prepareGraphics() { const s = stage(); s.mode = choice.gfx; s.shake = choice.shake; }
export function resolve(): MatchSetup {
  const theirs = choice.theirs === 'any' ? FACTION_IDS[Math.floor(Math.random() * 3)] : choice.theirs;
  return { mine: choice.mine, theirs, level: choice.level, map: MAPS.find(m => m.id === choice.map)!, storm: choice.storm, seed: Math.floor(Math.random() * 1e9) };
}
function mapThumb(id: string, storm: boolean) {
  const m = buildMap(MAPS.find(v => v.id === id)!), cv = el('canvas', { width: m.w * 3, height: m.h * 3 }), c = cv.getContext('2d')!;
  const [low, high] = biomeOf(id, storm).mini; c.scale(3, 3); c.fillStyle = low; c.fillRect(0, 0, m.w, m.h); c.fillStyle = high;
  m.wall.forEach((v, i) => { if (v) c.fillRect(i % m.w, Math.floor(i / m.w), 1, 1); });
  c.fillStyle = '#ff7a3d'; for (const [x, y] of m.nodes) c.fillRect(x, y, 1, 1);
  c.fillStyle = '#5b8cff'; for (const [x, y] of m.wells) c.fillRect(x - 1, y - 1, 2, 2);
  m.starts.forEach(([x, y], i) => { c.fillStyle = i ? '#ff4d5e' : '#5ce1ff'; c.fillRect(x - 1.5, y - 1.5, 3, 3); });
  return cv;
}
export function showResult(host: HTMLElement, r: MatchResult, again: () => void, menu: () => void) {
  const rows: [string, number][] = [['Cinder gathered', r.stats.gathered], ['Units trained', r.stats.trained], ['Enemies destroyed', r.stats.killed], ['Losses', r.stats.lost]];
  const root = el('div', { class: `veil end ${r.won ? 'won' : 'lost'}` }, el('div', { class: 'panel' }, el('h2', {}, r.won ? 'Victory' : 'Defeat'),
    el('p', {}, `${r.won ? 'Their core is ash.' : 'Your core went dark.'} The match lasted ${Math.floor(r.time / 60)} min ${Math.floor(r.time % 60)} s.`),
    el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v.toLocaleString())])),
    button('Play again', () => { root.remove(); again(); }, 'primary'), button('Change match', () => { root.remove(); menu(); })));
  // A second tap meant to skip the ending must not press a button here.
  root.inert = true; setTimeout(() => { root.inert = false; }, 500);
  host.append(root);
}
