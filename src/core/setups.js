/* Practice set-ups: drills and a random open table. Pure, no DOM. */
import { DEG } from './constants.js';

/** Line a cue ball up behind an object ball for a given pocket and cut angle. */
export function lineUp(T, pocket, ob, dist, cutDeg) {
  const p = T.pockets[pocket], R = T.R; let dx = p.tx - ob[0], dy = p.ty - ob[1]; const d = Math.hypot(dx, dy); dx /= d; dy /= d;
  const g = [ob[0] - 2 * R * dx, ob[1] - 2 * R * dy], c = Math.cos(cutDeg * DEG), s = Math.sin(cutDeg * DEG);
  const ax = dx * c - dy * s, ay = dx * s + dy * c;
  return { d: [dx, dy], g, a: [ax, ay], cb: [g[0] - ax * dist, g[1] - ay * dist] };
}

/**
 * Each drill has an id (its name and goal are i18n keys 'drill.<id>.name' and 'drill.<id>.goal') and
 * make(T), which returns { balls: {id: [x, y]}, chain: number[], pocket: number, target: [x, y] | null }.
 */
export const DRILLS = [
  { id: 'stop',
    make(T) { const ob = [T.hl * 0.42, T.hw * 0.3], u = lineUp(T, 3, ob, 0.55, 0); return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 3, target: u.g }; } },
  { id: 'follow',
    make(T) { const ob = [T.hl * 0.05, -T.hw * 0.1], u = lineUp(T, 3, ob, 0.45, 0); return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 3, target: [ob[0] + u.d[0] * 0.35, ob[1] + u.d[1] * 0.35] }; } },
  { id: 'draw',
    make(T) { const ob = [T.hl * 0.42, T.hw * 0.3], u = lineUp(T, 3, ob, 0.4, 0); return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 3, target: [u.g[0] - u.d[0] * 0.32, u.g[1] - u.d[1] * 0.32] }; } },
  { id: 'rule30',
    make(T) { const ob = [T.hl * 0.5, T.hw * 0.05], u = lineUp(T, 3, ob, 0.5, -30); return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 3, target: null }; } },
  { id: 'stun',
    make(T) {
      const ob = [T.hl * 0.5, T.hw * 0.05], u = lineUp(T, 3, ob, 0.5, -30), k = u.a[0] * u.d[0] + u.a[1] * u.d[1];
      let tx = u.a[0] - k * u.d[0], ty = u.a[1] - k * u.d[1]; const n = Math.hypot(tx, ty); tx /= n; ty /= n;
      return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 3, target: [u.g[0] + tx * 0.4, u.g[1] + ty * 0.4] };
    } },
  { id: 'rail',
    make(T) { const ob = [T.hl * 0.3, T.hw - T.R - 0.0004], u = lineUp(T, 3, ob, 0.5, 25); return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 3, target: null }; } },
  { id: 'side',
    make(T) { const ob = [-T.hl * 0.22, T.hw * 0.35], u = lineUp(T, 4, ob, 0.45, -20); return { balls: { 0: u.cb, 1: ob }, chain: [1], pocket: 4, target: null }; } },
  { id: 'combo',
    make(T) {
      const b2 = [T.hl * 0.62, T.hw * 0.5], u2 = lineUp(T, 3, b2, 0.22, 8), b1 = u2.cb, R = T.R;
      const g1 = [b1[0] - 2 * R * u2.a[0], b1[1] - 2 * R * u2.a[1]], c = Math.cos(-10 * DEG), s = Math.sin(-10 * DEG);
      const ax = u2.a[0] * c - u2.a[1] * s, ay = u2.a[0] * s + u2.a[1] * c;
      return { balls: { 0: [g1[0] - ax * 0.45, g1[1] - ay * 0.45], 1: b1, 2: b2 }, chain: [1, 2], pocket: 3, target: null };
    } },
  { id: 'position',
    make(T) {
      const ob = [T.hl * 0.35, -T.hw * 0.55], u = lineUp(T, 2, ob, 0.5, 20), b2 = [-T.hl * 0.45, T.hw * 0.35], p = T.pockets[5];
      let dx = b2[0] - p.tx, dy = b2[1] - p.ty; const d = Math.hypot(dx, dy); dx /= d; dy /= d;
      return { balls: { 0: u.cb, 1: ob, 2: b2 }, chain: [1], pocket: 2, target: [b2[0] + dx * 0.5, b2[1] + dy * 0.5] };
    } }
];

/** Random spread of the cue ball and `count` object balls: [id, x, y] entries. */
export function scatter(T, count = 6, rnd = Math.random) {
  const out = [];
  for (let id = 0; id <= count; id++) out.push([id, (rnd() * 2 - 1) * (T.hl - 0.12), (rnd() * 2 - 1) * (T.hw - 0.12)]);
  return out;
}
