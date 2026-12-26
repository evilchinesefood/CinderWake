// Maps are authored for one player and rotated 180 degrees for the other, so they are always fair.
export interface MapDef {
  id: string; name: string; blurb: string; w: number; h: number;
  start: [number, number];
  /** Wall ellipses: [cx, cy, rx, ry]. Each one is also placed at its rotated position. */
  walls: [number, number, number, number][];
  /** Chasms: rounded boxes, [cx, cy, half width, half height]. Only flyers cross them. Placed twice, like walls. */
  gaps?: [number, number, number, number][];
  /** Bridge decks, in the same form. Units walk on them but nothing can be built there. */
  decks?: [number, number, number, number][];
  nodes: [number, number][];
  wells: [number, number][];
}
export interface MapData {
  def: MapDef; w: number; h: number; /** 1 where nobody can walk: rock or chasm. */ wall: Uint8Array; /** 1 on a bridge. */ deck: Uint8Array; /** 1 over a chasm. */ gap: Uint8Array;
  starts: [number, number][]; nodes: [number, number][]; wells: [number, number][];
}

// Start is the core's center, so it always ends in .5 (cores are three tiles wide). Wells are the corner shared by the four cells a tap covers.
const LAYOUTS: MapDef[] = [
  {
    id: 'throat', name: 'The Throat', blurb: 'Two wide lanes around a dead crater. Good first map.',
    w: 60, h: 40, start: [9.5, 30.5],
    walls: [[30, 20, 5.5, 3.4], [17, 20.5, 2.6, 2.4], [24, 33, 3, 2], [27, 39.5, 7, 1.6], [2, 14, 2.6, 3]],
    nodes: [[4, 28], [3, 29], [3, 31], [3, 33], [4, 34], [6, 36], [8, 36], [10, 36], [6, 13], [7, 12], [9, 11], [11, 11], [12, 12], [35, 34], [36, 35], [38, 35], [39, 34]],
    wells: [[14, 36], [5, 17], [24, 27]],
  },
  {
    id: 'ossuary', name: 'Ossuary Flats', blurb: 'Open ground and scattered ribs. Armies meet early.',
    w: 58, h: 38, start: [9.5, 19.5],
    walls: [[29, 19, 1.6, 4.6], [19.5, 10, 2.4, 1.4], [19.5, 28, 2.4, 1.4], [15.5, 1, 4, 1.8], [15.5, 37, 4, 1.8], [28, 7, 1.5, 2.4]],
    nodes: [[4, 21], [3, 20], [3, 18], [3, 16], [4, 15], [6, 13], [8, 13], [10, 13], [8, 33], [7, 32], [6, 31], [10, 34], [12, 33], [28, 33], [29, 34], [31, 34], [32, 33]],
    wells: [[14, 14], [13, 31], [23, 19]],
  },
  {
    id: 'sump', name: 'The Sump', blurb: 'Tight chokes and one contested heart. Rewards siege and flyers.',
    w: 64, h: 42, start: [9.5, 9.5],
    walls: [[20, 6, 2.2, 6.6], [7, 21.5, 6, 1.8], [22, 21, 3.4, 4], [32, 12, 2.6, 3.4], [33, 0, 5, 3], [15, 34, 2.2, 3]],
    nodes: [[4, 7], [3, 9], [3, 11], [4, 13], [6, 4], [8, 3], [10, 3], [12, 4], [4, 27], [3, 29], [3, 31], [4, 33], [5, 35], [27, 28], [26, 29], [26, 31], [27, 32]],
    wells: [[14, 15], [8, 37], [31, 21]],
  },
  {
    id: 'hollow', name: 'Pale Hollow', blurb: 'Close quarters around one great stump. Fights start early.',
    w: 54, h: 36, start: [9.5, 26.5],
    walls: [[27, 18, 4.4, 3.2], [17, 16.5, 2.8, 2], [24, 35.5, 5, 2.2], [1, 18.5, 2.6, 1.8]],
    nodes: [[4, 24], [3, 25], [3, 27], [3, 29], [4, 30], [6, 32], [8, 32], [10, 32], [5, 9], [5, 7], [6, 5], [8, 4], [10, 4]],
    wells: [[14, 32], [11, 9], [26, 28]],
  },
  {
    id: 'whitefall', name: 'Whitefall', blurb: 'A broken ridge splits the ice. Hold the gaps, or go around.',
    w: 73, h: 45, start: [9.5, 35.5],
    walls: [[16.5, 7.5, 4.4, 2], [28.5, 16, 3.8, 2.8], [21.5, 27, 2.8, 2.2], [1.5, 25, 2.6, 1.7]],
    nodes: [[4, 33], [3, 34], [3, 36], [3, 38], [4, 39], [6, 41], [8, 41], [10, 41], [5, 16], [6, 15], [8, 14], [10, 14], [11, 15], [30, 40], [31, 41], [33, 41], [34, 40]],
    wells: [[14, 41], [5, 20], [26, 37]],
  },
  {
    id: 'yards', name: 'Breaker Yards', blurb: 'Five fields a side and many ways in. Expand, and watch your flanks.',
    w: 88, h: 58, start: [15.5, 41.5],
    walls: [[44, 29, 3.4, 2.2], [23, 34, 1.8, 2.6], [21, 14.5, 3, 1.8], [38, 45, 2.2, 1.8], [2, 34.5, 3, 2], [45, 57.5, 5.4, 2.4]],
    nodes: [[10, 39], [9, 40], [9, 42], [9, 44], [10, 45], [12, 47], [14, 47], [16, 47], [6, 28], [5, 26], [5, 24], [6, 22], [8, 21], [27, 53], [29, 54], [31, 54], [33, 54], [35, 53], [5, 11], [4, 9], [5, 7], [7, 5], [9, 4], [31, 34], [32, 35], [34, 36], [36, 36]],
    wells: [[20, 47], [13, 22], [24, 51], [13, 7], [37, 32]],
  },
  {
    id: 'span', name: 'The Long Span', blurb: 'One bridge over a chasm. Hold it, slip past on a thin ledge, or fly across.',
    w: 76, h: 42, start: [9.5, 28.5],
    gaps: [[38, 8.5, 3.6, 9.5]], decks: [[38, 21, 4.6, 3]],
    walls: [[20, 17.5, 2.6, 2], [26, 29, 1.8, 1.5], [1, 18.5, 2.4, 1.6], [22, 1, 3, 1.8]],
    nodes: [[4, 26], [3, 27], [3, 29], [3, 31], [4, 32], [6, 34], [8, 34], [10, 34], [5, 9], [6, 8], [8, 7], [10, 7], [11, 8], [25, 38], [26, 39], [28, 39], [29, 38]],
    wells: [[14, 34], [5, 14], [29, 11]],
  },
  {
    id: 'ring', name: 'The Black Ring', blurb: 'One huge field in the middle, thin paths along the sides. Win the center.',
    w: 76, h: 47, start: [9.5, 23.5],
    walls: [[38, 6, 8, 2.6], [27.5, 9.5, 3, 2.6], [48.5, 9.5, 3, 2.6], [22, 14.5, 1.9, 3], [54, 14.5, 1.9, 3]],
    nodes: [[4, 21], [3, 22], [3, 24], [3, 26], [4, 27], [6, 29], [8, 29], [10, 29], [5, 9], [6, 8], [8, 7], [10, 7], [11, 8], [34, 13], [36, 12], [38, 12], [40, 13]],
    wells: [[14, 29], [5, 14], [30, 23]],
  },
];

/** Open ground added around every layout, so bases are never pressed into a corner. */
export const PAD = 4;
const shift = (l: [number, number, number, number][]) => l.map(([x, y, a, b]): [number, number, number, number] => [x + PAD, y + PAD, a, b]);
/** How far inside a rounded box a point is. Negative outside. */
export function inBox(dx: number, dy: number, hx: number, hy: number): number {
  const r = Math.min(hx, hy) * 0.25, x = Math.abs(dx) - hx + r, y = Math.abs(dy) - hy + r;
  return r - Math.hypot(Math.max(0, x), Math.max(0, y)) - Math.min(0, Math.max(x, y));
}
export const MAPS: MapDef[] = LAYOUTS.map(m => ({
  ...m, w: m.w + PAD * 2, h: m.h + PAD * 2, start: [m.start[0] + PAD, m.start[1] + PAD],
  walls: shift(m.walls), gaps: shift(m.gaps ?? []), decks: shift(m.decks ?? []),
  nodes: m.nodes.map(([x, y]) => [x + PAD, y + PAD]), wells: m.wells.map(([x, y]) => [x + PAD, y + PAD]),
}));

export function buildMap(def: MapDef): MapData {
  const { w, h } = def;
  const wall = new Uint8Array(w * h), deck = new Uint8Array(w * h), gap = new Uint8Array(w * h);
  for (const [cx, cy, rx, ry] of def.walls)
    for (const [ex, ey] of [[cx, cy], [w - cx, h - cy]])
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - ex) / rx, dy = (y + 0.5 - ey) / ry;
        if (dx * dx + dy * dy <= 1) wall[y * w + x] = 1;
      }
  const box = (l: [number, number, number, number][], on: (i: number) => void) => {
    for (const [cx, cy, hx, hy] of l) for (const [ex, ey] of [[cx, cy], [w - cx, h - cy]])
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inBox(x + 0.5 - ex, y + 0.5 - ey, hx, hy) >= 0) on(y * w + x);
  };
  box(def.gaps ?? [], i => { wall[i] = gap[i] = 1; }); box(def.decks ?? [], i => { if (!wall[i]) deck[i] = 1; });
  const both = (a: [number, number][], off: number) => {
    const out: [number, number][] = [];
    for (const [x, y] of a) {
      out.push([x, y]);
      const mx = w - off - x, my = h - off - y;
      if (mx !== x || my !== y) out.push([mx, my]);
    }
    return out;
  };
  return {
    def, w, h, wall, deck, gap, starts: both([def.start], 0),
    nodes: both(def.nodes, 1), wells: both(def.wells, 0),
  };
}
