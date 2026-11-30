/* Progressive drills (Bob Jewett's method, used in the Billiard University exams): make the shot and the next
 * attempt is one level harder, miss and it is one level easier. Pure, no DOM.
 *
 * Every drill is built from the table's own size and pockets, so the same drill plays on a pool, snooker or
 * pyramid table. make(T, level) returns a setup:
 *   balls   {id: [x, y]}            where the balls go
 *   ball, pocket                    the object ball and the pocket it must go in (pot drills)
 *   aim     [x, y]                  where the cue first points (lag drill, no object ball)
 *   target  [x, y] | null, radius   where the cue ball must stop, and how close
 *   axis    [dx, dy]                the drill's main line, used by tests to search for a solution
 *   params  numbers for the goal text: d, cut, back, fwd (metres or degrees), r (centimetres across)
 */
import { lineUp } from './setups.js';

export const LEVELS = 10, ATTEMPTS = 10;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const inside = (T, p) => Math.abs(p[0]) <= T.hl - T.R && Math.abs(p[1]) <= T.hw - T.R;

/** A point `frac` table lengths from a pocket, on the line from that pocket to the middle of the table. */
function fromPocket(T, pocket, frac) {
  const p = T.pockets[pocket], n = Math.hypot(p.tx, p.ty);
  return [p.tx - p.tx / n * frac * T.L, p.ty - p.ty / n * frac * T.L];
}
/** lineUp with the cut taken to whichever side keeps the cue ball on the table. */
function lineUpInside(T, pocket, ob, dist, cut) {
  const u = lineUp(T, pocket, ob, dist, cut);
  return inside(T, u.cb) || !cut ? u : lineUp(T, pocket, ob, dist, -cut);
}
const pot = (u, ob, extra) => ({ balls: { 0: u.cb, 1: ob }, ball: 1, pocket: 3, target: null, radius: 0, axis: u.d, ...extra });

export const PROGRESSIVE = [
  { id: 'cut', cat: 'shotmaking', kind: 'pot',
    make(T, lv) { const ob = fromPocket(T, 3, 0.33), d = T.L * (0.2 + 0.01 * lv), cut = 6 * lv; return pot(lineUpInside(T, 3, ob, d, cut), ob, { params: { d, cut } }); } },
  { id: 'long', cat: 'shotmaking', kind: 'pot',
    make(T, lv) { const ob = fromPocket(T, 3, 0.12), d = T.L * (0.12 + 0.072 * (lv - 1)), cut = 8; return pot(lineUpInside(T, 3, ob, d, cut), ob, { params: { d, cut } }); } },
  { id: 'stop', cat: 'control', kind: 'pot',
    make(T, lv) { const ob = fromPocket(T, 3, 0.22), d = T.L * (0.06 + 0.05 * (lv - 1)), u = lineUp(T, 3, ob, d, 0);
      return pot(u, ob, { target: u.g, radius: 3 * T.R, params: { d } }); } },
  { id: 'draw', cat: 'control', kind: 'pot',
    make(T, lv) { const ob = fromPocket(T, 3, 0.25), u = lineUp(T, 3, ob, 0.15 * T.L, 0), back = T.L * 0.04 * lv;
      return pot(u, ob, { target: [u.g[0] - u.d[0] * back, u.g[1] - u.d[1] * back], radius: 0.04 * T.L, params: { back } }); } },
  { id: 'follow', cat: 'control', kind: 'pot',
    make(T, lv) { const ob = fromPocket(T, 3, 0.5), u = lineUp(T, 3, ob, 0.12 * T.L, 0), fwd = T.L * 0.04 * lv;
      return pot(u, ob, { target: [ob[0] + u.d[0] * fwd, ob[1] + u.d[1] * fwd], radius: 0.04 * T.L, params: { fwd } }); } },
  { id: 'lag', cat: 'speed', kind: 'lag',
    make(T, lv) { // up to the far cushion and back, to stop in a ring that shrinks by a fifth each level
      const radius = Math.max(1.5 * T.R, 0.06 * T.L * Math.pow(0.8, lv - 1));
      return { balls: { 0: [-T.L / 4, 0] }, ball: null, pocket: null, aim: [T.hl, 0], target: [-T.hl + 0.08 * T.L, 0], radius, axis: [-1, 0],
        params: { r: 2 * radius * 100 } };
    } }
];
export const CATEGORIES = ['shotmaking', 'control', 'speed'];

/** Did the shot meet the drill? Judged from the simulation alone, whatever the player declared. */
export function attemptMade(drill, setup, sim) {
  if (sim.pocketed.some((p) => p.id === 0)) return false;
  if (drill.kind === 'pot' && !sim.pocketed.some((p) => p.id === setup.ball && p.pocket === setup.pocket)) return false;
  if (setup.target) { const c = sim.final.find((b) => b.id === 0); if (Math.hypot(c.x - setup.target[0], c.y - setup.target[1]) > setup.radius) return false; }
  return true;
}

/** A run of ATTEMPTS shots. Each make scores its level, so the score rewards both success and difficulty. */
export function startRun(level = 1) { return { level: clamp(Math.round(level) || 1, 1, LEVELS), attempt: 1, score: 0, made: 0, log: [], done: false }; }
export function recordAttempt(run, made) {
  if (run.done) return run;
  const attempt = run.attempt + 1;
  return { level: clamp(run.level + (made ? 1 : -1), 1, LEVELS), attempt, score: run.score + (made ? run.level : 0), made: run.made + (made ? 1 : 0),
    log: run.log.concat([{ level: run.level, made }]), done: attempt > ATTEMPTS };
}
