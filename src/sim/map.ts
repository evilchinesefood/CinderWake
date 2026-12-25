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
