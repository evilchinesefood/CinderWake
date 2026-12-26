// Plays the AI against itself across every pairing and map. Usage: npm run balance -- [seedsPerMapSide] [level] [map,map or all] [seed shift, for matches not played before]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { FACTION_IDS, TICK } from '../src/sim/data.ts';
import type { FactionId } from '../src/sim/data.ts';
import { MAPS } from '../src/sim/map.ts';
import { World } from '../src/sim/world.ts';
import { AI } from '../src/sim/ai.ts';
import type { Level } from '../src/sim/ai.ts';

interface Job { a: FactionId; b: FactionId; map: number; seed: number; la: Level; lb: Level }
interface Result { job: Job; winner: number | null; time: number }
const CAP = 20 * 60 * TICK;

function play(job: Job): Result {
  const w = new World(MAPS[job.map], [job.a, job.b], job.seed);
  const ais = [new AI(w, 0, job.la, job.seed), new AI(w, 1, job.lb, job.seed + 77)];
  while (w.winner === null && w.tick < CAP) { for (const a of ais) a.step(); w.step(); w.events.length = 0; }
  return { job, winner: w.winner, time: w.tick / TICK };
}

if (!isMainThread) {
  for (const j of workerData as Job[]) parentPort!.postMessage(play(j));
} else {
  const n = Number(process.argv[2] ?? 5), level = (process.argv[3] ?? 'hard') as Level, only = process.argv[4] && process.argv[4] !== 'all' ? process.argv[4].split(',') : null, shift = Number(process.argv[5] ?? 0), maps = MAPS.map((_, i) => i).filter(i => !only || only.includes(MAPS[i].id));
  const jobs: Job[] = [];
  const pairs: [FactionId, FactionId][] = [];
  for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) pairs.push([FACTION_IDS[i], FACTION_IDS[j]]);
  for (const [a, b] of pairs) for (const map of maps) for (let k = 0; k < n; k++) {
    jobs.push({ a, b, map, seed: shift + 1000 + k * 17 + map * 101, la: level, lb: level });
    jobs.push({ a: b, b: a, map, seed: shift + 5000 + k * 17 + map * 101, la: level, lb: level });
  }
  const ladder: Job[] = [];
  for (const [la, lb] of [['normal', 'easy'], ['hard', 'normal']] as [Level, Level][])
    for (let k = 0; k < n * 3; k++) ladder.push({ a: FACTION_IDS[k % 3], b: FACTION_IDS[(k + 1) % 3], map: maps[k % maps.length], seed: shift + 9000 + k, la, lb });
  const all = [...jobs, ...ladder], threads = Math.min(availableParallelism(), all.length), out: Result[] = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: threads }, (_, i) => new Promise<void>((ok, bad) => {
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: all.filter((_, k) => k % threads === i) });
    wk.on('message', (r: Result) => out.push(r)); wk.on('error', bad); wk.on('exit', () => ok());
  })));
  const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const time = (rs: Result[]) => { const t = rs.map(r => r.time).sort((p, q) => p - q); return `median ${fmt(t[t.length >> 1])}, range ${fmt(t[0])} to ${fmt(t[t.length - 1])}`; };
  const same = out.filter(r => r.job.la === r.job.lb);
  for (const [a, b] of pairs) {
    const rs = same.filter(r => (r.job.a === a && r.job.b === b) || (r.job.a === b && r.job.b === a));
    const wins = rs.filter(r => r.winner !== null && (a === b ? r.winner === 0 : [r.job.a, r.job.b][r.winner] === a)).length;
    const draws = rs.filter(r => r.winner === null).length;
    console.log(`${a} vs ${b}: ${a === b ? 'first side' : a} wins ${wins}/${rs.length - draws} (${Math.round((100 * wins) / Math.max(1, rs.length - draws))}%), unfinished ${draws}, ${time(rs)}`);
  }
  for (const f of FACTION_IDS) {
    const rs = same.filter(r => r.job.a !== r.job.b && (r.job.a === f || r.job.b === f) && r.winner !== null);
    const w = rs.filter(r => [r.job.a, r.job.b][r.winner!] === f).length;
    console.log(`${f} overall: ${Math.round((100 * w) / Math.max(1, rs.length))}% of ${rs.length}`);
  }
  maps.forEach(i => { const m = MAPS[i], rs = same.filter(r => r.job.map === i); console.log(`${m.name}: first side wins ${rs.filter(r => r.winner === 0).length}/${rs.length}, ${FACTION_IDS.map(f => { const q = rs.filter(r => r.job.a !== r.job.b && (r.job.a === f || r.job.b === f) && r.winner !== null); return `${f} ${q.filter(r => [r.job.a, r.job.b][r.winner!] === f).length}/${q.length}`; }).join(', ')}, ${time(rs)}`); });
  for (const [la, lb] of [['normal', 'easy'], ['hard', 'normal']]) {
    const rs = out.filter(r => r.job.la === la && r.job.lb === lb);
    console.log(`${la} beats ${lb}: ${rs.filter(r => r.winner === 0).length}/${rs.length}`);
  }
  for (const r of same.filter(q => q.winner === null)) console.log('unfinished:', JSON.stringify(r.job));
  console.log(`${out.length} matches in ${((Date.now() - t0) / 1000).toFixed(0)}s on ${threads} threads`);
}
