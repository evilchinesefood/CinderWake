// Small helpers for writing a match down as plain JSON and reading it back exactly.
/** Turns a grid of small numbers into text: each run of equal values becomes "value.count". */
export function pack(a: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < a.length;) { let n = 1; while (a[i + n] === a[i]) n++; out.push(`${a[i].toString(36)}.${n.toString(36)}`); i += n; }
  return out.join(' ');
}
export function unpack(s: string, size: number): Uint8Array {
  const a = new Uint8Array(size); let i = 0;
  for (const r of s.split(' ')) { const [v, n] = r.split('.').map(k => parseInt(k, 36)); a.fill(v, i, i + n); i += n; }
  if (i !== size) throw new Error('Saved grid has the wrong size');
  return a;
}
/** Replaces a definition with its id, so a save stays small and always uses the current numbers. */
export const strip = <T extends { def: { id: string } }>(v: T) => ({ ...v, def: v.def.id });
/** The definition for an id, or an error when this version of the game no longer has it. */
export function find<D>(from: Record<string, D>, id: string): D { const d = from[id]; if (!d) throw new Error(`Unknown ${id}`); return d; }
