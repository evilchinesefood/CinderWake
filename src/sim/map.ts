// Maps are authored for one player and rotated 180 degrees for the other, so they are always fair.
export interface MapDef {
  id: string; name: string; blurb: string; w: number; h: number;
  start: [number, number];
  /** Wall ellipses: [cx, cy, rx, ry]. Each one is also placed at its rotated position. */
  walls: [number, number, number, number][];
  nodes: [number, number][];
  wells: [number, number][];
}
export interface MapData {
  def: MapDef; w: number; h: number; wall: Uint8Array;
  starts: [number, number][]; nodes: [number, number][]; wells: [number, number][];
}

// Start is the core's center. Wells are the corner shared by the four cells a tap covers.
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
    w: 56, h: 38, start: [9.5, 19.5],
    walls: [[28, 19, 1.6, 4.6], [19, 10, 2.4, 1.4], [19, 28, 2.4, 1.4], [15, 1, 4, 1.8], [15, 37, 4, 1.8], [27, 7, 1.5, 2.4]],
    nodes: [[4, 15], [3, 16], [3, 18], [3, 20], [3, 22], [4, 23], [6, 25], [6, 13], [8, 33], [7, 32], [6, 31], [10, 34], [12, 33], [27, 33], [28, 34], [30, 34], [31, 33]],
    wells: [[10, 13], [13, 31], [22, 19]],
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
    w: 64, h: 42, start: [9.5, 32.5],
    walls: [[15, 7.5, 4.4, 2], [24.5, 14.5, 3.4, 2.6], [29.5, 19.6, 1.6, 1.3], [20, 25.5, 2.4, 2], [1.5, 23, 2.6, 1.7]],
    nodes: [[4, 30], [3, 31], [3, 33], [3, 35], [4, 36], [6, 38], [8, 38], [10, 38], [5, 16], [6, 15], [8, 14], [10, 14], [11, 15], [28, 37], [29, 38], [31, 38], [32, 37]],
    wells: [[14, 38], [5, 20], [24, 34]],
  },
  {
    id: 'yards', name: 'Breaker Yards', blurb: 'Five fields a side and many ways in. Expand, and watch your flanks.',
    w: 88, h: 58, start: [12.5, 43.5],
    walls: [[44, 29, 4.6, 2.8], [23, 34, 2.8, 4.4], [21, 14.5, 4.2, 2.2], [38, 45, 3.2, 2.6], [2, 34.5, 3, 2], [32.5, 21, 2.4, 3.4], [45, 57.5, 5.4, 2.4]],
    nodes: [[7, 41], [6, 42], [6, 44], [6, 46], [7, 47], [9, 49], [11, 49], [13, 49], [6, 28], [5, 26], [5, 24], [6, 22], [8, 21], [27, 53], [29, 54], [31, 54], [33, 54], [35, 53], [5, 11], [4, 9], [5, 7], [7, 5], [9, 4], [31, 34], [32, 35], [34, 36], [36, 36]],
    wells: [[17, 49], [13, 22], [24, 51], [13, 7], [37, 32]],
  },
];

/** Open ground added around every layout, so bases are never pressed into a corner. */
export const PAD = 4;
export const MAPS: MapDef[] = LAYOUTS.map(m => ({
  ...m, w: m.w + PAD * 2, h: m.h + PAD * 2, start: [m.start[0] + PAD, m.start[1] + PAD],
  walls: m.walls.map(([x, y, rx, ry]) => [x + PAD, y + PAD, rx, ry]),
  nodes: m.nodes.map(([x, y]) => [x + PAD, y + PAD]), wells: m.wells.map(([x, y]) => [x + PAD, y + PAD]),
}));

export function buildMap(def: MapDef): MapData {
  const { w, h } = def;
  const wall = new Uint8Array(w * h);
  for (const [cx, cy, rx, ry] of def.walls)
    for (const [ex, ey] of [[cx, cy], [w - cx, h - cy]])
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - ex) / rx, dy = (y + 0.5 - ey) / ry;
        if (dx * dx + dy * dy <= 1) wall[y * w + x] = 1;
      }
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
    def, w, h, wall, starts: both([def.start], 0),
    nodes: both(def.nodes, 1), wells: both(def.wells, 0),
  };
}
