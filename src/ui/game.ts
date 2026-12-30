import { AI } from '../sim/ai.ts';
import type { Level } from '../sim/ai.ts';
import { BUILDINGS, FACTIONS, ROLE_NAME, STRONG_VS, TICK, UNITS, UPGRADE, buildingsOf, unitsOf } from '../sim/data.ts';
import type { BuildingDef, FactionId, UnitDef } from '../sim/data.ts';
import type { MapDef } from '../sim/map.ts';
import { World, dist } from '../sim/world.ts';
import type { Building, Command, Entity, Team, Unit } from '../sim/world.ts';
import { biomeOf } from '../render/biome.ts';
import { FOE, FRIEND, GOLD, ORE, Renderer } from '../render/renderer.ts';
import type { ViewState } from '../render/renderer.ts';
import { icon } from '../render/stage.ts';
import { ambience, heat, music, play, suspend } from './audio.ts';
import { guide } from './guide.ts';
import { forget, keep } from './keep.ts';
import type { Kept } from './keep.ts';
import { enter } from './record.ts';
import type { Medal } from './record.ts';
import { button, settingRows } from './settings.ts';
import { clock, el, glyph, press, store } from './dom.ts';
import type { Drag } from './dom.ts';
import { DOUBLE, attachInput } from './input.ts';

export interface MatchSetup { mine: FactionId; theirs: FactionId; level: Level; map: MapDef; /** The map's rough-weather version. Looks and sound only. */ storm?: boolean; seed: number }
export interface MatchResult { won: boolean; time: number; stats: World['teams'][0]['stats']; level: Level; /** What this match earned. */ medals: Medal[]; best: boolean }
interface Card { slot: HTMLElement; root: HTMLButtonElement; count: HTMLElement; /** What it is waiting for, in place of the price. */ need: HTMLElement; /** How far along the one being made is. */ bar: HTMLElement; /** Tiny enemy portrait: what this unit is good against right now. */ foe: HTMLImageElement; again: HTMLButtonElement | null; id: string; key: string }

const ME: Team = 0;

/** Short reasons that fit on a card. */
const WAIT: Record<string, string> = { 'Army cap reached': 'No room', 'Army is full': 'Army full', 'Queue is full': 'Queue full', 'In progress': 'Working', 'Fully upgraded': 'Complete' };

export class Game {
  world: World; ai: AI; r: Renderer; view: ViewState = { me: ME, selected: new Set(), ghost: null, box: null, send: null };
  root: HTMLElement; paused = false; ended = false;
  private squads: number[][] = [[], [], []];
  private acc = 0; private last = 0; private raf = 0; private hudT = 0; private detach: () => void; private ro: ResizeObserver;
  private cards: Card[] = []; private pings: { x: number; y: number; t: number }[] = [];
  private toastT = 0; private tip = 0; private tipsOn = !store.get('tipsDone', false); private panned = 0; private overT = 2.2; private shown = false; private skipAt = 0;
  private ui: Record<string, HTMLElement> = {}; private mini: HTMLCanvasElement; private squadBtns: HTMLElement[] = [];
  private onExit: (r: MatchResult | null) => void; private lastAll = 0; private homeAt = 0; private jump: [number, number] | null = null; private open: 'train' | 'build' | null = null; private lastSquad = [0, 0, 0]; private selKey = '';
  /** Enemy fighters seen and not yet known dead. */ private foes = new Map<number, UnitDef>(); private finger: [number, number] = [0, 0]; private loose = false;
  /** What the last tap picked, an order that waits to see whether a second tap follows, and until when a stray third tap is ignored. */ private hit = 0; private later = 0; private held: (() => void) | null = null; private calm = 0;
  private setup: MatchSetup; /** When the match was last written down, and whether that worked. */ private savedAt = 0; private safe = false; private result: MatchResult | null = null;
  /** How hard the fighting in view is, 0 to 1. The music follows it. */ private fury = 0;
  private keys = (e: KeyboardEvent) => this.key(e);
  /** Phones may close a page without warning, so the match is written down whenever it goes out of sight. */
  private away = () => { this.put(); };
  private vis = () => { if (document.hidden && !this.ended) this.setPaused(true); suspend(document.hidden); };

  /** `from` carries on a saved match instead of starting a new one. */
  constructor(host: HTMLElement, s: MatchSetup, onExit: (r: MatchResult | null) => void, from?: Kept) {
    this.onExit = onExit; this.setup = s;
    this.world = from?.world ?? new World(s.map, [s.mine, s.theirs], s.seed); this.savedAt = this.world.tick;
    this.ai = from?.ai ?? new AI(this.world, 1, s.level, s.seed);
    this.r = new Renderer(this.world, this.view, s.storm); const canvas = this.r.canvas; this.r.cue = play;
    this.mini = el('canvas', { class: 'mini', width: s.map.w * 4, height: s.map.h * 4 });
    this.mini.style.aspectRatio = `${s.map.w}/${s.map.h}`;
    this.root = el('div', { class: 'game', style: `--fac:${FACTIONS[s.mine].color}` }, canvas, this.r.over, this.buildHud(s.mine), this.ui.fin = el('div', { class: 'fin', hidden: true, role: 'status' }));
    host.append(this.root); this.r.resize();
    const core = this.world.buildings.find(b => b.team === ME)!;
    // Show the base and the ground around it: at least 14 tiles tall and 14 wide.
    this.r.cam.zoom = Math.max(18, Math.min(42, this.r.cam.vh / 11.2, this.r.cam.vw / 14));
    if (from) this.r.cam.zoom = from.seat.spot[2]; this.insets(); if (from) this.look(from.seat.spot[0], from.seat.spot[1]); else this.look(core.x, core.y);
    this.detach = attachInput(canvas, {
      tap: (x, y, d) => this.tap(x, y, d),
      pan: (dx, dy) => { this.r.cam.pan(dx, dy); this.panned += Math.abs(dx) + Math.abs(dy); },
      zoom: (f, x, y) => { this.r.cam.stop(); const c = this.r.cam, [wx, wy] = c.toWorld(x, y); c.zoom *= f; c.clamp(); const [nx, ny] = c.toWorld(x, y); c.x += wx - nx; c.y += wy - ny; c.clamp(); },
      box: (x0, y0, x1, y1, done) => { this.view.box = done ? null : { x0, y0, x1, y1 }; if (done) this.boxSelect(x0, y0, x1, y1); },
      boxCancel: () => { this.view.box = null; },
      grab: (x, y) => { const g = this.view.ghost; if (!g) return false; const [wx, wy] = this.r.cam.toWorld(x, y); return Math.abs(wx - g.cx - g.def.size / 2) < g.def.size / 2 + 0.8 && Math.abs(wy - g.cy - g.def.size / 2) < g.def.size / 2 + 0.8; },
      drag: (x, y) => { const [wx, wy] = this.r.cam.toWorld(x, y); this.moveGhost(wx, wy); },
      command: (x, y) => { const [wx, wy] = this.r.cam.toWorld(x, y); this.order(wx, wy, false); },
    });
    this.ro = new ResizeObserver(() => { this.r.resize(); this.insets(); });
    this.ro.observe(this.root); this.ro.observe(canvas);
    addEventListener('keydown', this.keys);
    document.addEventListener('visibilitychange', this.vis); addEventListener('pagehide', this.away);
    ambience(true, biomeOf(s.map.id, s.storm).storm); music(s.mine);
    if (from) {
      const { squads, foes, tip } = from.seat; this.squads = squads; this.tip = tip;
      for (const id of foes) { const e = this.world.byId.get(id); if (e?.kind === 'unit') this.foes.set(id, e.def); }
    }
    this.setTab(null); this.showTip(); if (from) this.toast(`Back in the match at ${clock(this.world.tick / TICK)}`, 2.6);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  destroy() {
    cancelAnimationFrame(this.raf); clearTimeout(this.later); this.detach(); this.ro.disconnect(); ambience(false);
    removeEventListener('keydown', this.keys); document.removeEventListener('visibilitychange', this.vis); removeEventListener('pagehide', this.away);
    this.r.dispose(); this.root.remove();
  }

  // ---------------------------------------------------------------- loop

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!this.paused && !this.ended) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= 1 / TICK && n++ < 4 && !this.ended) { this.tick(); this.acc -= 1 / TICK; }
      if (n >= 4) this.acc = 0;
      if (this.world.tick - this.savedAt >= 10 * TICK) this.put();
    }
    if (this.view.send) this.steer(dt);
    this.r.calm = this.paused || this.shown;
    this.r.draw(this.paused || this.ended ? 1 : Math.min(1, this.acc * TICK), dt);
    if ((this.hudT -= dt) <= 0) {
      this.hudT = 0.12; this.updateHud(); this.fury *= 0.975; heat(this.paused || this.ended ? 0 : this.fury);
      for (const p of this.pings) p.t += 0.12;
      this.pings = this.pings.filter(p => p.t < 4);
      this.r.minimap(this.mini, this.pings);
    }
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.ui.toast.classList.remove('show');
    if (this.ended && !this.shown && (this.r.ending ? this.r.settled : (this.overT -= dt) <= 0)) {
      this.shown = true; play(this.result!.won ? 'win' : 'lose'); this.ui.fin.remove(); this.onExit(this.result);
    }
  };
  /** Writes the match down as it stands. */
  private put() {
    if (this.ended) return; const c = this.r.cam; this.savedAt = this.world.tick;
    this.safe = keep(this.setup, this.world, this.ai, { squads: this.squads, spot: [...c.spot(), c.zoom], foes: [...this.foes.keys()], tip: this.tip });
  }
  /** Advance one simulation step and react to what happened in it. */
  tick() {
    const w = this.world;
    this.ai.step(); w.step();
    const ev = w.events; w.events = [];
    this.r.consume(ev);
    const cam = this.r.cam, last = ev.some(e => e.k === 'over');
    for (const e of ev) {
      if (e.k === 'over') { this.finish(e.winner === ME); continue; }
      if (e.k === 'upgraded') { if (e.team === ME) { play('upgrade'); this.toast(`Upgrade ${w.teams[ME].upgrade} complete. Every fighter just got stronger.`, 2.6); } continue; }
      const x = e.k === 'shot' ? e.x1 : e.x, y = e.k === 'shot' ? e.y1 : e.y;
      if (e.k === 'alert') {
        if (e.team === ME && !this.onScreen(x, y)) {
          this.fury = Math.max(this.fury, 0.35); play('alert'); this.toast('Under attack. Tap to look.', 4); this.jump = [x, y]; this.ui.toast.classList.add('alarm'); this.pings.push({ x, y, t: 0 });
        }
        continue;
      }
      // The last core has its own sounds, in step with the slow collapse.
      if (last && e.k === 'death' && e.building) continue;
      if (e.team === ME && e.k === 'built') { play('built'); this.toast(`${BUILDINGS[e.def].name} complete`); }
      else if (e.team === ME && e.k === 'trained') play('trained');
      else if (w.teams[ME].visible[w.cell(x, y)]) {
        if (e.k === 'shot' || e.k === 'blast') this.fury = Math.min(1, this.fury + (e.k === 'blast' ? 0.05 : 0.025));
        const v = Math.max(0, 1 - dist(x, y, cam.x, cam.y) / 22);
        if (v > 0 && (e.k === 'shot' || e.k === 'blast' || e.k === 'death')) play(e.k === 'death' && e.building ? 'blast' : e.k, v);
      }
    }
    for (const id of this.view.selected) if (!w.byId.has(id)) this.view.selected.delete(id);
    if (this.view.ghost && w.tick % 5 === 0) this.checkGhost();
    if (w.tick % 5 === 0) {
      for (const u of w.units) if (u.team !== ME && u.def.role !== 'worker' && w.canSee(ME, u)) this.foes.set(u.id, u.def);
      for (const id of this.foes.keys()) if (!w.byId.has(id)) this.foes.delete(id);
    }
  }
  private finish(won: boolean) {
    // The books are closed here, not on the result screen, so quitting during the ending changes nothing.
    const s = this.setup, time = this.world.tick / TICK, stats = this.world.teams[ME].stats; forget(); music(null);
    this.result = { won, time, stats, level: s.level, ...enter({ mine: s.mine, theirs: s.theirs, level: s.level, map: s.map.id, storm: !!s.storm, won, time, killed: stats.killed, lost: stats.lost, when: Date.now() }) };
    this.ended = true; this.view.ghost = this.view.box = this.view.send = null; this.view.selected.clear(); this.ui.tip.hidden = true; this.root.classList.add('ending'); this.skipAt = performance.now() + 1100; this.detach(); this.detach = () => {};
    this.ui.fin.append(el('strong', {}, won ? 'Their last core is coming down' : 'Your last core is coming down'), el('span', {}, 'Tap to skip')); this.ui.fin.hidden = false;
    this.root.addEventListener('pointerdown', () => this.skip());
  }
  private skip() { if (this.ended && !this.shown && performance.now() > this.skipAt) this.r.settle(); }
  setPaused(v: boolean) {
    if (this.ended) return;
    this.paused = v; this.ui.pause.hidden = !v; this.view.send = null; this.leaving = false; if (v) this.put(); this.ui.leave.textContent = this.safe ? 'Save and leave' : 'Leave match'; this.ui.leave.classList.remove('sure'); this.read(false); this.about(false);
    // Built afresh each time, because tips and full screen can also change outside the panel.
    this.ui.sets.replaceChildren(...(v ? settingRows(() => this.r.resize(), { get: () => this.tipsOn && this.tip < this.tips().length, set: on => { this.tipsOn = on; store.set('tipsDone', !on); if (on && this.tip >= this.tips().length) this.tip = 0; this.showTip(); } }) : []));
  }

  // ---------------------------------------------------------------- commands

  private do(c: Command, sound: 'order' | 'tap' = 'order'): boolean {
    // A newer order to the group replaces one that is still waiting.
    if (c.t === 'move' || c.t === 'attack' || c.t === 'gather' || c.t === 'assist') this.held = null;
    const err = this.world.issue(ME, c);
    if (err) { this.toast(err === 'Army cap reached' ? 'No room for more units. Tap the numbers at the top to see why.' : err, err === 'Army cap reached' ? 3 : undefined); this.lack(err); play('deny'); return false; }
    play(sound); return true;
  }
  look(x: number, y: number, glide = false) { this.r.cam.look(x, y, glide); }
  /** Tell the camera which strips of the screen are covered. */
  private insets() {
    if (this.ended) return;
    const h = this.root.clientHeight, box = (e: HTMLElement) => e.getBoundingClientRect(), base = box(this.root).top;
    this.r.cam.top = box(this.ui.res).bottom - base; this.r.cam.bottom = Math.max(0, h - (box(this.ui.menu).top - base)); this.r.cam.clamp();
  }
  /** Back to base. Tapping again visits the next core. */
  private home() {
    const cores = this.world.buildings.filter(b => b.team === ME && b.def.role === 'core'); if (!cores.length) return;
    const b = cores[this.homeAt++ % cores.length]; this.look(b.x, b.y, true); play('tap');
  }
  private picked(): Unit[] {
    const out: Unit[] = [];
    for (const id of this.view.selected) { const e = this.world.byId.get(id); if (e?.kind === 'unit') out.push(e); }
    return out;
  }
  private pickedBuildings(): Building[] { return [...this.view.selected].map(id => this.world.byId.get(id)).filter((e): e is Building => e?.kind === 'building'); }
  private army() { return this.world.units.filter(u => u.team === ME && u.def.role !== 'worker'); }
  /** Takes every unit or building of the same kind, wherever they are. The one that was tapped comes first. */
  private alike(e: Entity) {
    const all: Entity[] = e.kind === 'unit' ? this.world.units : this.world.buildings;
    this.held = null; this.select([e.id, ...all.filter(v => v !== e && v.team === ME && v.def === e.def).map(v => v.id)]); this.calm = performance.now() + DOUBLE; play('tap');
  }
  /** Gives the waiting order now, before anything else changes. */
  private flush() { clearTimeout(this.later); const f = this.held; this.held = null; if (f && !this.ended) f(); }
  select(ids: number[]) { this.flush(); this.view.selected.clear(); for (const i of ids) this.view.selected.add(i); this.updateHud(); }

  private onScreen(x: number, y: number, h = 0) { const c = this.r.cam, [sx, sy] = c.toScreen(x, y, h); return sx > 0 && sy > 0 && sx < c.vw && sy < c.vh; }

  /** What stands under a screen point, with `px` of forgiveness around units. */
  private under(sx: number, sy: number, mine: boolean, px: number): Entity | null {
    const cam = this.r.cam, w = this.world; let best: Entity | null = null, bd = Infinity;
    for (const u of w.units) {
      if ((u.team === ME) !== mine || (!mine && !w.canSee(ME, u))) continue;
      const [ux, uy] = cam.toScreen(u.x, u.y, this.r.lift(u)), d = dist(sx, sy, ux, uy) - u.def.radius * cam.zoom * 1.15 - px;
      if (d < 0 && d < bd) { bd = d; best = u; }
    }
    // A unit that merely stands beside your building must not catch a tap that landed on the building.
    const near = mine && best && bd > -px ? best : null; if (near) best = null;
    // Buildings stand up off the map, so a tap on a wall or roof counts too.
    if (!best) for (const h of [0, 0.7]) { const [bx, by] = cam.toWorld(sx, sy, h); for (const b of w.buildings) if (!best && (b.team === ME) === mine && (mine || w.canSee(ME, b)) && Math.abs(bx - b.x) < b.def.size / 2 && Math.abs(by - b.y) < b.def.size / 2) best = b; }
    return best ?? near;
  }
  private strike(ids: number[], foe: Entity) { if (this.do({ t: 'attack', ids, target: foe.id })) this.r.fx.ping(foe.x, foe.y, FOE, 1.3); }

  // ---------------------------------------------------------------- drag to send

  /** Dragging a group's button onto the map sends that group there. */
  private sender(group: () => number[], none: string): Drag {
    return {
      start: () => {
        const ids = group(); if (this.ended || this.paused) return false;
        if (!ids.length) { this.toast(none); play('deny'); return false; }
        this.view.send = { ids, x: 0, y: 0, foe: 0, on: false, fx: 0, fy: 0 }; this.loose = false; navigator.vibrate?.(8); return true;
      },
      move: (x, y) => { const b = this.root.getBoundingClientRect(); this.finger = [x - b.left, y - b.top]; this.aim(); },
      end: drop => {
        const s = this.view.send; this.view.send = null; if (!s || !drop || !s.on) return;
        const ids = s.ids.filter(id => this.world.byId.has(id)), foe = s.foe ? this.world.byId.get(s.foe) : undefined; if (!ids.length) return;
        this.setTab(null); this.select(ids);
        if (foe) this.strike(ids, foe); else if (this.do({ t: 'move', ids, x: s.x, y: s.y, run: false })) this.r.fx.ping(s.x, s.y, GOLD);
      },
    };
  }
  /** Works out what the finger is over: the buttons it came from (which cancels), the minimap, an enemy or open ground. */
  private aim() {
    const s = this.view.send; if (!s) return;
    const [x, y] = this.finger, w = this.world, base = this.root.getBoundingClientRect(), over = (e: HTMLElement, m: number) => { const b = e.getBoundingClientRect(), l = b.left - base.left, t = b.top - base.top; return b.width && x > l - m && x < l + b.width + m && y > t - m && y < t + b.height + m ? [(x - l) / b.width, (y - t) / b.height] : null; };
    const map = over(this.mini, 4); s.fx = x; s.fy = y; s.foe = 0; s.on = !over(this.ui.army, 6) && (!!map || ![this.ui.res, this.ui.nav, this.ui.menu, this.ui.acts, this.ui.cards].some(e => over(e, 0)));
    if (map) { s.x = Math.max(0, Math.min(1, map[0])) * w.map.w; s.y = Math.max(0, Math.min(1, map[1])) * w.map.h; return map; }
    const foe = this.under(x, y, false, 16); if (foe) { s.foe = foe.id; s.x = foe.x; s.y = foe.y; } else { const [wx, wy] = this.r.cam.toWorld(x, y); s.x = Math.max(0, Math.min(w.map.w, wx)); s.y = Math.max(0, Math.min(w.map.h, wy)); }
    return null;
  }
  /** Holding a dragged group against the edge of the screen scrolls the view. */
  private steer(dt: number) {
    const c = this.r.cam, [x, y] = this.finger, m = 30, ex = x < m ? x - m : Math.max(0, x - c.vw + m), ey = y < m ? y - m : Math.max(0, y - c.vh + m), map = this.aim();
    // The buttons sit at an edge themselves, so this waits until the finger has been out in the open.
    if (!ex && !ey) this.loose = true; else if (this.loose && !map && this.view.send!.on) c.pan(-ex * dt * 15, -ey * dt * 15);
  }

  private tap(sx: number, sy: number, dbl: boolean) {
    if (this.ended) return;
    const [x, y] = this.r.cam.toWorld(sx, sy), w = this.world;
    if (this.view.ghost) { this.moveGhost(x, y); play('tap'); return; }
    // The second tap means whatever the first one picked, even if that has walked on since.
    const first = dbl ? w.byId.get(this.hit) : undefined; this.hit = 0; if (first) { this.alike(first); return; }
    const some = this.picked().length > 0;
    if (some) { const foe = this.under(sx, sy, false, 16); if (foe) { this.strike([...this.view.selected], foe); return; } }
    // With an army selected, near misses should give an order, not grab one unit.
    const own = this.under(sx, sy, true, some ? 3 : 18); if (own && performance.now() < this.calm) return; if (own) this.hit = own.id;
    // Units crowd the spot they were sent to, so tapping one that is already selected orders the ground beneath it.
    if (own && !(own.kind === 'unit' && this.view.selected.size > 1 && this.view.selected.has(own.id))) {
      const workers = this.picked().filter(u => u.def.role === 'worker').map(u => u.id);
      if (own.kind === 'building' && workers.length && (!own.done || own.hp < own.def.hp)) { this.do({ t: 'assist', ids: workers, building: own.id }); return; }
      this.select([own.id]); play('tap'); return;
    }
    // That order waits a moment, because a second tap would mean all of this kind instead.
    if (own) { this.flush(); this.held = () => this.order(x, y, false); this.later = window.setTimeout(() => this.flush(), DOUBLE + 20); return; }
    this.order(x, y, dbl);
  }
  private order(x: number, y: number, run: boolean) {
    const us = this.picked(), bs = this.pickedBuildings(), w = this.world;
    if (us.length) {
      const node = w.nodes.find(n => dist(n.x, n.y, x, y) < 0.9), workers = us.filter(u => u.def.role === 'worker');
      if (node && workers.length === us.length) { if (this.do({ t: 'gather', ids: us.map(u => u.id), node: node.id })) this.r.fx.ping(node.x, node.y, ORE); return; }
      if (this.do({ t: 'move', ids: us.map(u => u.id), x, y, run })) this.r.fx.ping(x, y, run ? FRIEND : GOLD, run ? 1.3 : 0.9);
    } else if (bs.some(b => ['core', 'hall', 'forge'].includes(b.def.role))) {
      // One tap sets the same gather point for all of them. A building still going up keeps it for when it is done.
      for (const b of bs) w.issue(ME, { t: 'rally', building: b.id, x, y }); play('order'); this.r.fx.ping(x, y, FRIEND); if (bs.length > 1) this.toast(`All ${bs.length} gather here now`);
    } else if (bs.length) this.select([]);
  }
  private boxSelect(ax: number, ay: number, bx: number, by: number) {
    const x0 = Math.min(ax, bx) - 8, x1 = Math.max(ax, bx) + 8, y0 = Math.min(ay, by) - 8, y1 = Math.max(ay, by) + 8;
    const hit = this.world.units.filter(u => { if (u.team !== ME) return false; const [x, y] = this.r.cam.toScreen(u.x, u.y, this.r.lift(u)); return x > x0 && x < x1 && y > y0 && y < y1; });
    const fighters = hit.filter(u => u.def.role !== 'worker');
    // Fighters win over workers caught in the same box.
    if (hit.length) { this.select((fighters.length ? fighters : hit).map(u => u.id)); play('tap'); }
  }
  /** Buttons act on the selection, or on the whole army when nothing is selected. */
  private actors(): number[] {
    let us = this.picked().filter(u => u.def.role !== 'worker');
    if (!us.length) { us = this.army(); this.select(us.map(u => u.id)); }
    if (!us.length) { this.toast('No army yet. Train some units.'); play('deny'); }
    return us.map(u => u.id);
  }
  private charge() {
    const ids = this.actors(); if (!ids.length) return;
    const w = this.world, us = this.picked(), x = us.reduce((s, u) => s + u.x, 0) / us.length, y = us.reduce((s, u) => s + u.y, 0) / us.length;
    let to = w.map.starts[1], bd = Infinity;
    for (const b of w.teams[ME].seen.values()) { const d = dist(x, y, b.x, b.y); if (d < bd) { bd = d; to = [b.x, b.y]; } }
    if (this.do({ t: 'move', ids, x: to[0], y: to[1], run: false })) this.toast(bd < Infinity ? 'Advancing on enemy base' : 'Advancing on suspected enemy base');
  }
  private retreat() {
    const ids = this.actors(); if (!ids.length) return;
    const w = this.world, us = this.picked(), cores = w.buildings.filter(b => b.team === ME && b.def.role === 'core');
    if (!cores.length) return;
    const b = cores.reduce((p, q) => (dist(us[0].x, us[0].y, p.x, p.y) < dist(us[0].x, us[0].y, q.x, q.y) ? p : q));
    const d = dist(b.x, b.y, w.map.w / 2, w.map.h / 2) || 1;
    if (this.do({ t: 'move', ids, x: b.x + ((w.map.w / 2 - b.x) / d) * 4.5, y: b.y + ((w.map.h / 2 - b.y) / d) * 4.5, run: true })) this.toast('Falling back');
  }
  private squad(i: number) {
    const live = this.squads[i].filter(id => this.world.byId.has(id));
    if (!live.length) { this.setSquad(i); return; }
    const now = performance.now();
    if (now - this.lastSquad[i] < 400) this.center(live);
    this.lastSquad[i] = now; this.setTab(null);
    this.select(live); play('tap');
  }
  private setSquad(i: number) {
    const ids = this.picked().map(u => u.id);
    if (!ids.length) { this.toast(`Select units, then tap ${i + 1} to save them as a squad`); return; }
    // A unit belongs to one squad at a time.
    this.squads = this.squads.map((s, k) => (k === i ? ids : s.filter(id => !ids.includes(id))));
    this.toast(`Squad ${i + 1} saved. Tap ${i + 1} to pick it again.`); play('tap'); this.updateHud();
  }
  private center(ids: number[]) {
    const us = ids.map(i => this.world.byId.get(i)!).filter(Boolean);
    if (us.length) this.look(us.reduce((s, u) => s + u.x, 0) / us.length, us.reduce((s, u) => s + u.y, 0) / us.length, true);
  }

  // ---------------------------------------------------------------- building placement

  private startGhost(d: BuildingDef) {
    const why = this.world.buildBlock(ME, d.id);
    if (why) { this.toast(why); this.lack(why); play('deny'); return; }
    const w = this.world, cam = this.r.cam, core = w.buildings.find(b => b.team === ME && b.def.role === 'core');
    let ox = cam.x, oy = cam.y;
    if (core && dist(ox, oy, core.x, core.y) > 14) { ox = core.x; oy = core.y; }
    let best: [number, number] | null = null, bd = Infinity;
    for (let y = 0; y < w.map.h; y++) for (let x = 0; x < w.map.w; x++) {
      const cx = x + d.size / 2, cy = y + d.size / 2, g = dist(cx, cy, ox, oy) + (core && dist(cx, cy, core.x, core.y) < 4.2 ? 4 : 0);
      if (g < bd && (d.role !== 'core' || !w.nodes.some(n => dist(n.x, n.y, cx, cy) < 3)) && w.canPlace(ME, d, x, y)) { bd = g; best = [x, y]; }
    }
    if (!best) { this.toast(d.role === 'tap' ? 'No free ichor well found. Explore to find one.' : 'No room here'); play('deny'); return; }
    this.view.selected.clear();
    this.view.ghost = { def: d, cx: best[0], cy: best[1], ok: true };
    const [sx, sy] = cam.toScreen(best[0], best[1]);
    if (sx < 60 || sy < 60 || sx > cam.vw - 130 || sy > cam.vh - 110) this.look(best[0] + 1, best[1] + 1, true);
    play('tap'); this.updateHud();
  }
  private moveGhost(x: number, y: number) {
    const g = this.view.ghost; if (!g) return;
    const w = this.world;
    if (g.def.role === 'tap') {
      const o = w.wells.filter(v => !v.building).sort((p, q) => dist(p.x, p.y, x, y) - dist(q.x, q.y, x, y))[0];
      if (o && dist(o.x, o.y, x, y) < 2.5) { x = o.x; y = o.y; }
    }
    g.cx = Math.max(0, Math.min(w.map.w - g.def.size, Math.round(x - g.def.size / 2)));
    g.cy = Math.max(0, Math.min(w.map.h - g.def.size, Math.round(y - g.def.size / 2)));
    this.checkGhost();
  }
  private checkGhost() { const g = this.view.ghost!; g.ok = this.world.canPlace(ME, g.def, g.cx, g.cy); }
  private confirmGhost() {
    const g = this.view.ghost; if (!g) return;
    if (this.do({ t: 'build', def: g.def.id, cx: g.cx, cy: g.cy })) { this.view.ghost = null; this.setTab(null); }
  }

  // ---------------------------------------------------------------- HUD

  private buildHud(f: FactionId): HTMLElement {
    const u = this.ui, btn = (cls: string, g: string, label: string, fn: () => void, hold?: () => void) => {
      const b = el('button', { class: cls, type: 'button' }, glyph(g), el('span', {}, label)); press(b, fn, hold); return b;
    };
    u.cin = el('b'); u.ich = el('b'); u.pop = el('b'); u.time = el('span', { class: 'time' });
    u.res = el('button', { class: 'res', type: 'button', title: 'What these are for', 'aria-expanded': 'false' },
      el('span', { class: 'cin', 'aria-label': 'Cinder' }, el('i'), u.cin), el('span', { class: 'ich', 'aria-label': 'Ichor' }, el('i'), u.ich),
      el('span', { class: 'pop', 'aria-label': 'Army size' }, glyph('army'), u.pop), u.time);
    press(u.res, () => { this.about(!!this.ui.about.hidden); play('tap'); });
    u.about = el('div', { class: 'about', hidden: true }); press(u.about, () => this.about(false));
    const pauseBtn = btn('round', 'pause', 'Pause', () => this.setPaused(true));
    u.toast = el('div', { class: 'toast', role: 'status' });
    press(u.toast, () => { if (this.jump) this.look(...this.jump, true); this.jump = null; this.ui.toast.classList.remove('show', 'alarm'); });
    u.tip = el('div', { class: 'tip' });
    u.info = el('div', { class: 'info', hidden: true });
    u.sel = el('div', { class: 'sel', hidden: true });
    u.cards = el('div', { class: 'cards' });
    u.tTrain = btn('tab', 'train', 'Train', () => { this.setTab(this.open === 'train' ? null : 'train'); play('tap'); }); u.busy = el('em', { hidden: true, 'aria-label': 'Repeat is on' }, glyph('repeat')); u.tTrain.append(u.busy);
    u.tBuild = btn('tab', 'build', 'Build', () => { this.setTab(this.open === 'build' ? null : 'build'); play('tap'); });
    u.menu = el('div', { class: 'tabs' }, u.tTrain, u.tBuild);
    u.dock = el('div', { class: 'dock' }, u.info, u.sel, u.cards);
    u.ghost = el('div', { class: 'ghost', hidden: true }, el('p', {}, 'Drag or tap to position'),
      btn('no', 'close', 'Cancel', () => { this.view.ghost = null; this.updateHud(); }), btn('yes', 'check', 'Build here', () => this.confirmGhost()));
    this.squadBtns = [0, 1, 2].map(i => { const b = el('button', { class: 'squad', type: 'button', 'aria-label': `Squad ${i + 1}` }, el('b', {}, String(i + 1)), el('span')); press(b, () => this.squad(i), () => this.setSquad(i), undefined, this.sender(() => this.squads[i].filter(id => this.world.byId.has(id)), `Squad ${i + 1} is empty`)); return b; });
    const all = el('button', { class: 'big all', type: 'button' }, glyph('all'), el('span', {}, 'Army'));
    press(all, () => {
      const ids = this.army().map(v => v.id), now = performance.now();
      if (!ids.length) { this.toast('No army yet. Train some units.'); return; }
      if (now - this.lastAll < 400) this.center(ids);
      this.lastAll = now; this.setTab(null); this.select(ids); play('tap');
    }, undefined, undefined, this.sender(() => this.army().map(v => v.id), 'No army yet. Train some units.'));
    u.army = el('div', { class: 'row' }, ...this.squadBtns, all);
    u.acts = el('div', { class: 'row acts', hidden: true },
      btn('big', 'hold', 'Hold', () => { const ids = this.actors(); if (ids.length && this.do({ t: 'hold', ids })) this.toast('Holding position'); }),
      btn('big ret', 'retreat', 'Retreat', () => this.retreat()),
      btn('big atk', 'attack', 'Attack', () => this.charge()));
    u.pad = el('div', { class: 'pad' }, u.acts, u.army);
    // The match is kept, so leaving is one tap. Where it cannot be kept, leaving throws it away and takes a second one.
    u.leave = button('Leave match', () => { if (this.safe || this.leaving) { this.onExit(null); return; } this.leaving = true; u.leave.textContent = 'Tap again to leave'; u.leave.classList.add('sure'); });
    u.pause = el('div', { class: 'veil', hidden: true }, el('div', { class: 'panel wide' }, el('div', { class: 'ways' }, el('h2', {}, 'Paused'),
      button('Resume', () => this.setPaused(false), 'primary'), button('How to play', () => this.read(true)), u.leave),
      u.sets = el('div', { class: 'sets' })));
    u.guide = el('div', { class: 'screen text guide', hidden: true });
    const mini = this.mini, jump = (e: PointerEvent) => { const b = mini.getBoundingClientRect(); this.look(((e.clientX - b.left) / b.width) * this.world.map.w, ((e.clientY - b.top) / b.height) * this.world.map.h); this.panned += 99; };
    mini.addEventListener('pointerdown', e => { e.preventDefault(); mini.setPointerCapture(e.pointerId); jump(e); });
    mini.addEventListener('pointermove', e => { if (e.buttons) jump(e); });
    void f;
    return el('div', { class: 'hud' }, el('div', { class: 'top' }, u.res, u.nav = el('div', { class: 'nav' }, btn('round', 'home', 'Go to base', () => this.home()), pauseBtn, mini)), u.toast, u.tip, u.about, u.menu, u.dock, u.pad, u.ghost, u.pause, u.guide);
  }
  private leaving = false; private aboutKey = '';
  /** Opens or closes the picture guide over the pause panel. */
  private read(on: boolean) {
    const g = this.ui.guide; g.hidden = !on; if (!on) { g.replaceChildren(); return; }
    const back = el('button', { type: 'button', class: 'round', 'aria-label': 'Back' }, glyph('back')); press(back, () => { this.read(false); play('tap'); });
    g.replaceChildren(el('header', {}, back, el('h2', {}, 'How to play')), ...guide(this.world.teams[ME].faction)); g.scrollTop = 0;
  }
  /** What the numbers at the top stand for, opened by tapping them. */
  private about(on: boolean) {
    if (!on && this.ui.about.hidden) return;
    const p = this.ui.about, w = this.world, f = w.teams[ME].faction, nm = (r: string) => buildingsOf(f).find(b => b.role === r)!.name; p.hidden = !on; this.ui.res.setAttribute('aria-expanded', String(on)); this.ui.tip.classList.toggle('under', on); if (!on) return;
    const n = w.units.filter(u => u.team === ME && u.def.role === 'worker').length, pumps = w.buildings.filter(b => b.team === ME && b.done && b.def.role === 'tap').length;
    const row = (cls: string, mark: Element, name: string, text: string) => el('p', { class: cls }, mark, el('span', {}, el('b', {}, name), ` ${text}`));
    const key = [n, pumps, w.pop(ME), w.popCap(ME)].join(); if (key === this.aboutKey && p.childElementCount) return; this.aboutKey = key;
    p.replaceChildren(row('cin', el('i'), 'Cinder', `pays for everything. ${n} ${n === 1 ? 'worker digs' : 'workers dig'} it up.`),
      row('ich', el('i'), 'Ichor', `pays for strong units and upgrades. ${pumps ? `${pumps} ${nm('tap')}${pumps > 1 ? 's draw' : ' draws'} it.` : `Build a ${nm('tap')} on a blue well.`}`),
      row('pop', glyph('army'), 'Army', `${w.pop(ME)} of ${w.popCap(ME)}. More ${nm('core')}, ${nm('hall')} or ${nm('forge')} buildings make room for more.`));
  }
  /** Opens one drawer, or closes it to give the battlefield the space back. */
  private setTab(t: 'train' | 'build' | null) {
    this.open = t; this.ui.cards.hidden = !t;
    this.ui.tTrain.classList.toggle('on', t === 'train'); this.ui.tBuild.classList.toggle('on', t === 'build');
    const f = this.world.teams[ME].faction;
    if (!t) { this.cards = []; this.ui.info.hidden = true; this.updateHud(); return; }
    this.cards = (t === 'train' ? unitsOf(f) : buildingsOf(f)).map(d => this.card(d.id, d.name, d.cinder, d.ichor, d));
    if (t) this.about(false);
    if (t === 'build') this.cards.push(this.card(UPGRADE.id, 'Upgrade', 0, 0, null));
    this.ui.cards.replaceChildren(...this.cards.map(c => c.slot));
    this.updateHud();
  }
  private card(id: string, name: string, cin: number, ich: number, d: UnitDef | BuildingDef | null): Card {
    const count = el('em', { hidden: true });
    const pic = d ? el('img', { src: icon(id), alt: '', draggable: false }) : glyph('up');
    const root = el('button', { class: 'card', type: 'button' }, pic, el('span', { class: 'nm' }, name), el('span', { class: 'cost' }), count);
    this.cost(root, cin, ich);
    const need = el('span', { class: 'need', hidden: true }), bar = el('s', { hidden: true }); root.append(need, bar, glyph('lock')); root.lastElementChild!.classList.add('shutter');
    press(root, () => {
      if (this.missing(id)) return;
      if (d && 'size' in d) this.startGhost(d);
      else { this.do({ t: 'train', unit: id }, 'tap'); this.updateHud(); }
    }, () => this.info(d), () => { this.ui.info.hidden = true; });
    const foe = el('img', { class: 'foe', alt: '', hidden: true }); root.append(foe); let again: HTMLButtonElement | null = null;
    if (d && 'role' in d && !('size' in d)) {
      again = el('button', { class: 'again', type: 'button', 'aria-label': `Keep training ${name}`, 'aria-pressed': 'false' }, glyph('repeat'), el('span', {}, 'Repeat')); press(again, () => this.keep(d as UnitDef));
    }
    return { slot: el('div', { class: 'slot' }, again, root), root, count, need, bar, foe, again, id, key: '' };
  }
  /** A card that waits for a building shows where to get that building. */
  private missing(id: string): boolean {
    const w = this.world, why = UNITS[id] || id === UPGRADE.id ? w.trainBlock(ME, id) : w.buildBlock(ME, id); if (!why?.startsWith('Needs')) return false;
    const d = buildingsOf(w.teams[ME].faction).find(b => why.endsWith(b.name))!; play('deny');
    if (w.buildings.some(b => b.team === ME && b.def === d)) { this.toast(`${d.name} is not finished yet`); return true; }
    this.setTab('build'); this.toast(`Build a ${d.name} first`, 2.6); this.cards.find(c => c.id === d.id)?.root.classList.add('here'); return true;
  }
  /** Repeat keeps every building that can make a unit busy with it. */
  private keep(d: UnitDef) {
    const on = !this.world.teams[ME].repeat.includes(d.id);
    if (this.do({ t: 'repeat', unit: d.id, on }, 'tap')) this.toast(on ? `${d.name}: training until you stop it` : `${d.name}: repeat off`); this.updateHud();
  }
  /** Your best two answers to the enemy fighters seen so far, each with the enemy it beats most of. */
  private answers(): Map<string, UnitDef> {
    const seen = new Map<UnitDef, number>(); for (const d of this.foes.values()) seen.set(d, (seen.get(d) ?? 0) + d.pop / d.batch);
    const list = unitsOf(this.world.teams[ME].faction).map(u => {
      let k = 0, most = 0, foe: UnitDef | null = null;
      for (const [d, n] of seen) { if (STRONG_VS[u.role].includes(d.role)) { k += n; if (n > most) { most = n; foe = d; } } if (STRONG_VS[d.role].includes(u.role)) k -= n * 0.6; }
      return { id: u.id, foe, k };
    });
    return new Map(list.filter(v => v.foe).sort((a, b) => b.k - a.k).filter((v, i) => !i || (i < 2 && v.k > 0)).map(v => [v.id, v.foe!]));
  }
  private cost(root: HTMLElement, cin: number, ich: number) {
    root.querySelector('.cost')!.replaceChildren(el('i', { class: 'c' }, String(cin)), ich ? el('i', { class: 'q' }, String(ich)) : '');
  }
  private info(d: UnitDef | BuildingDef | null) {
    const p = this.ui.info; p.hidden = false;
    if (!d) { p.replaceChildren(el('b', {}, 'Upgrade'), el('p', {}, 'Two levels. Each gives every unit 12% more damage and 8% more toughness.')); return; }
    if ('size' in d) { p.replaceChildren(el('b', {}, d.name), el('p', {}, d.blurb)); return; }
    const strong = STRONG_VS[d.role].map(r => ROLE_NAME[r]).join(', ');
    const weak = (Object.keys(STRONG_VS) as (keyof typeof STRONG_VS)[]).filter(r => STRONG_VS[r].includes(d.role)).map(r => ROLE_NAME[r]).join(', ');
    p.replaceChildren(el('b', {}, d.name), el('small', {}, ROLE_NAME[d.role] + (d.batch > 1 ? `, ${d.batch} per order` : '')), el('p', {}, d.blurb),
      strong ? el('p', { class: 'good' }, `Strong against ${strong}`) : '', weak ? el('p', { class: 'bad' }, `Weak against ${weak}`) : '');
  }
  /** Marks the number that is too low, so a refusal shows what is missing. */
  private lack(err: string) {
    const e = this.ui.res.querySelector(err.includes('cinder') ? '.cin' : err.includes('ichor') ? '.ich' : err.startsWith('Army') ? '.pop' : 'none'); if (!e) return;
    e.classList.remove('lack'); void (e as HTMLElement).offsetWidth; e.classList.add('lack');
  }
  toast(msg: string, t = 1.8) { this.jump = null; this.ui.toast.classList.remove('alarm'); this.ui.toast.textContent = msg; this.ui.toast.classList.add('show'); this.toastT = t; }

  updateHud() {
    if (!this.r) return;
    const w = this.world, ts = w.teams[ME], u = this.ui, set = (e: HTMLElement, v: string) => { if (e.textContent !== v) e.textContent = v; };
    set(u.cin, String(Math.floor(ts.cinder))); set(u.ich, String(Math.floor(ts.ichor)));
    const pop = w.pop(ME), cap = w.popCap(ME); set(u.pop, `${pop}/${cap}`); u.pop.classList.toggle('full', pop >= cap - 1);
    set(u.time, clock(w.tick / TICK));
    const good = this.open === 'train' ? this.answers() : null, alt = w.teams[0].faction === w.teams[1].faction; u.busy.hidden = !ts.repeat.length;
    for (const c of this.cards) {
      const up = c.id === UPGRADE.id, why = up || UNITS[c.id] ? w.trainBlock(ME, c.id) : w.buildBlock(ME, c.id);
      let n = 0;
      for (const b of w.buildings) if (b.team === ME) { if (BUILDINGS[c.id]) n += !b.done && b.def.id === c.id ? 1 : 0; else for (const q of b.queue) if (q.id === c.id) n++; }
      const lvl = up ? UPGRADE.levels[Math.min(1, ts.upgrade)] : null, foe = good?.get(c.id), on = ts.repeat.includes(c.id), price = lvl ?? UNITS[c.id] ?? BUILDINGS[c.id], short = [ts.cinder < price.cinder, ts.ichor < price.ichor], key = `${why ?? ''}|${n}|${ts.upgrade}|${foe?.id ?? ''}|${on}|${short}`;
      let far = 0; for (const b of w.buildings) if (b.team === ME) { const q = b.queue[0]; far = Math.max(far, !b.done && b.def.id === c.id ? b.progress : q?.id === c.id ? 1 - q.left / q.total : 0); }
      c.bar.hidden = !n; c.bar.style.transform = `scaleX(${far.toFixed(3)})`;
      if (key === c.key) continue;
      c.key = key;
      c.root.classList.toggle('off', !!why); c.root.classList.toggle('locked', !!why && !why.startsWith('Not enough'));
      c.count.hidden = !n; c.count.textContent = String(n);
      if (lvl) this.cost(c.root, lvl.cinder, lvl.ichor);
      const need = why ? (why.startsWith('Needs') ? why : WAIT[why]) : undefined; c.need.hidden = !need;
      const first = !!why?.startsWith('Needs'); c.need.textContent = first ? why!.slice(6) : need ?? ''; c.root.classList.toggle('shut', first); // A lock and the building that opens it.
      if (first) c.root.setAttribute('aria-label', `${BUILDINGS[c.id]?.name ?? UNITS[c.id]?.name ?? 'Upgrade'}, ${why!.toLowerCase()}`); else c.root.removeAttribute('aria-label'); c.root.querySelector<HTMLElement>('.cost')!.hidden = !!need;
      c.root.querySelector('.cost .c')?.classList.toggle('short', short[0]); c.root.querySelector('.cost .q')?.classList.toggle('short', short[1]);
      c.root.classList.toggle('answer', !!foe); c.foe.hidden = !foe; if (foe) { c.foe.src = icon(foe.id, true, alt); c.foe.alt = `Good against ${foe.name}`; }
      if (c.again) { c.again.hidden = !on && !!why?.startsWith('Needs'); c.again.classList.toggle('on', on); c.again.setAttribute('aria-pressed', String(on)); }
    }
    if (!this.ui.about.hidden) this.about(true);
    // An empty squad only shows up when there is a new group to put in it.
    const sizes = this.squads.map(s => s.filter(id => w.byId.has(id)).length), group = this.picked(), spare = group.some(v => v.def.role !== 'worker') && !this.squads.some((s, i) => sizes[i] === group.length && group.every(v => s.includes(v.id))) ? sizes.indexOf(0) : -1;
    sizes.forEach((n, i) => { const b = this.squadBtns[i]; set(b.querySelector('b')!, n ? String(i + 1) : '+'); set(b.querySelector('span')!, n ? String(n) : 'Save'); b.classList.toggle('set', n > 0); b.classList.toggle('gone', !n && i !== spare); b.setAttribute('aria-label', n ? `Squad ${i + 1}, ${n} units` : `Save as squad ${i + 1}`); });
    const placing = !!this.view.ghost;
    u.ghost.hidden = !placing; u.dock.hidden = u.menu.hidden = placing;
    // Army controls appear once there is an army, and orders once something is selected.
    const army = this.army().length > 0; u.pad.hidden = placing || !army; u.acts.hidden = !this.picked().some(v => v.def.role !== 'worker');
    this.selection(); this.checkTip();
  }
  private selection() {
    const s = this.ui.sel, us = this.picked(), bs = this.pickedBuildings(), b = bs.find(v => v.done) ?? bs[0] ?? null, many = bs.length > 1, w = this.world;
    const kinds = new Map<UnitDef, number[]>();
    for (const v of us) { const a = kinds.get(v.def); if (a) a.push(v.id); else kinds.set(v.def, [v.id]); }
    const trains = !!b && ['core', 'hall', 'forge'].includes(b.def.role), makes = trains && b.done && this.open !== 'train', kin = b && !many ? w.buildings.filter(v => v.team === ME && v.def === b.def).length : 0, key = b ? `b${b.id}|${bs.length}|${kin}|${b.done}|${makes}|${b.queue.map(q => q.id)}|${Math.round((b.hp / b.def.hp) * 20)}` : [...kinds].map(([d, a]) => d.id + a.length).join();
    // With a drawer open, a selected army steps aside so the battlefield stays in view.
    s.hidden = !key || (!b && !!this.open); if (key === this.selKey) return;
    this.selKey = key; s.replaceChildren();
    if (!key) return;
    if (b) {
      s.append(el('img', { src: icon(b.def.id), alt: '' }), el('b', {}, b.def.name), el('small', {}, many ? `${bs.length} selected` : !b.done ? 'Under construction' : b.hp < b.def.hp ? `Health ${Math.ceil((b.hp / b.def.hp) * 100)}%` : ''));
      if (!many) for (const q of b.queue) s.append(q.id === UPGRADE.id ? glyph('up') : el('img', { src: icon(q.id), alt: UNITS[q.id].name }));
      if (!many && (b.queue.length || !b.done)) { const c = el('button', { type: 'button', class: 'txt' }, b.done ? 'Undo last' : 'Cancel'); press(c, () => { const n = w.teams[ME].repeat.length; if (this.do({ t: 'cancel', building: b.id }) && w.teams[ME].repeat.length < n) this.toast('Repeat off'); }); s.append(c); }
      if (!many && !b.done && trains) s.append(el('small', { class: 'hint' }, 'Tap the ground to set where its units will gather'));
      if (trains && b.done && (many || !b.queue.length)) s.append(el('small', { class: 'hint' }, many ? 'Tap the ground to set where they all gather' : kin > 1 ? `Tap the ground to set where units gather, or the building twice to pick all ${kin}` : 'Tap the ground to choose where new units gather'));
      if (makes) { const c = el('button', { type: 'button', class: 'txt' }, 'Train'); press(c, () => { this.setTab('train'); play('tap'); }); s.append(c); }
    } else for (const [d, ids] of kinds) {
      // Tapping a type narrows the selection to it.
      const c = el('button', { type: 'button', class: 'kind', 'aria-label': `${ids.length} ${d.name}` }, el('img', { src: icon(d.id), alt: '' }), el('b', {}, String(ids.length)));
      press(c, () => { this.select(ids); play('tap'); }); s.append(c);
    }
    const x = el('button', { type: 'button', class: 'x', 'aria-label': 'Clear selection' }, glyph('close')); press(x, () => this.select([])); s.append(x);
  }

  // ---------------------------------------------------------------- first-match tips

  private tips(): [string, () => boolean][] {
    const w = this.world, f = w.teams[ME].faction, n = (r: string) => w.buildings.some(b => b.team === ME && b.def.role === r), nm = (r: string) => buildingsOf(f).find(b => b.role === r)!.name;
    return [
      ['Drag to look around. Pinch to zoom. Workers gather cinder by themselves.', () => this.panned > 80],
      [`Open Train and tap ${unitsOf(f)[0].name} to train more workers. More workers means more cinder.`, () => w.buildings.some(b => b.team === ME && b.queue.length > 0) || w.units.filter(v => v.team === ME).length > 6],
      [`Open Build and place a ${nm('hall')}. It trains your first fighters.`, () => n('hall')],
      [`Build a ${nm('tap')} on the blue well beside your base to draw ichor.`, () => n('tap')],
      ['Open Train and queue some fighters. Cards with a green edge beat what the enemy has shown. Repeat keeps a unit coming.', () => this.army().length >= 4],
      ['Drag from Army to a spot on the ground or the minimap to send everyone. Tapping Army, then the ground, works too.', () => this.army().some(v => v.order.t === 'move' && this.view.selected.has(v.id))],
      ['Hold one finger still, then drag, to box-select. Tap Save to keep a group as a squad. Good luck.', () => false],
    ];
  }
  private tipAt = 0;
  private showTip() {
    const t = this.ui.tip, all = this.tips();
    if (!this.tipsOn || this.tip >= all.length) { t.hidden = true; if (this.tip >= all.length) store.set('tipsDone', true); return; }
    const skip = el('button', { type: 'button' }, 'Hide tips'); press(skip, () => { this.tipsOn = false; store.set('tipsDone', true); this.showTip(); });
    t.hidden = false; const next = el('button', { type: 'button' }, 'Next'); press(next, () => this.nextTip());
    t.replaceChildren(el('p', {}, all[this.tip][0]), next, skip); this.tipAt = this.world.tick;
  }
  /** Moves on, passing over anything the player has already done. */
  private nextTip() {
    const all = this.tips();
    do this.tip++; while (this.tip < all.length && all[this.tip][1]());
    this.showTip();
  }
  private checkTip() {
    if (!this.tipsOn || this.ended || this.ui.tip.hidden) return;
    const all = this.tips(), end = this.tip === all.length - 1 && this.world.tick - this.tipAt > 12 * TICK;
    if (end || all[this.tip][1]()) this.nextTip();
  }
  private key(e: KeyboardEvent) {
    if (e.repeat || e.metaKey || e.ctrlKey) return;
    const k = e.key.toLowerCase(); if (this.ended) { if (k === 'escape' || k === 'enter' || k === ' ') this.skip(); return; }
    if ('123'.includes(k)) { if (e.shiftKey) this.setSquad(+k - 1); else this.squad(+k - 1); }
    else if (k === 'a') this.charge(); else if (k === 'r') this.retreat(); else if (k === 'h') this.home(); else if (k === 'e') this.select(this.army().map(u => u.id));
    else if (k === 'escape') { if (!this.ui.guide.hidden) this.read(false); else if (this.view.ghost) { this.view.ghost = null; this.updateHud(); } else if (this.view.selected.size) this.select([]); else this.setPaused(!this.paused); }
  }
}
