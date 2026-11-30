/* What to change after a shot: the smallest change, checked by simulation, that would have done the job.
 * Pure, no DOM, no wording. The search is a generator so the app can spread it over frames; drain() runs it
 * to the end in one go (tests, Node).
 *
 * Coaching rule behind the order of the search: change one thing at a time, speed first, then tip height,
 * then side spin, and only then two things together.
 *
 * Advice shapes:
 *   { kind: 'aim', err, phi, window, contactMm, thinner }      the pot had a window; the aim was outside it
 *   { kind: 'stroke', goal, change, from, to }                  goal: 'pot' | 'ring' | 'noScratch';
 *        change: 'speed' | 'tip' | 'side' | 'both' | 'closest'; from/to: { v, a, b } (to also phi, d, window)
 *   { kind: 'good', ring }                                      nothing to change
 *   { kind: 'none', reason }                                    no advice from here ('cuePot', 'noFix')
 */
import { solveAim, geoAim, minElevation, wrap } from './aim.js';
import { simulate } from './simulate.js';
import { V_MIN, V_MAX, MAX_ELEVATION } from './presets.js';

const clampV = (v) => Math.min(V_MAX, Math.max(V_MIN, Math.round(v * 100) / 100));
const SPEED_STEPS = [0.95, 1.05, 0.9, 1.1, 0.85, 1.15, 0.8, 1.2, 0.7, 1.3, 0.6, 1.45, 0.5, 1.65, 1.9, 2.2];
const TIP_HEIGHTS = [-0.5, -0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5];
const BOTH_HEIGHTS = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5];
const MISCUE = 0.5;

/**
 * Replay the shot with another speed and tip. A pot is re-aimed at the middle of its window, as a player would;
 * a shot without a pocket (lag, break) keeps its line.
 */
export function replayWith(T, ctx, p) {
  const s = ctx.shot, m = Math.hypot(p.a, p.b), a = m > MISCUE ? p.a * MISCUE / m : p.a, b = m > MISCUE ? p.b * MISCUE / m : p.b;
  // Cue elevation as the planner sets it: the player's own, raised if the rail or a ball is in the way.
  const user = ctx.userElev ?? s.elev, elevAt = (dir) => Math.max(user, Math.min(MAX_ELEVATION, minElevation(T, ctx.pre, 0, dir, b).angle));
  let phi = s.phi, window = null;
  if (ctx.pocket != null) {
    const sp = { speed: p.v, a, b, elev: elevAt(geoAim(T, ctx.pre, 0, ctx.chain, ctx.pocket).phi), squirt: s.squirt };
    const aim = solveAim(T, ctx.pre, 0, ctx.chain, ctx.pocket, sp);
    if (!aim.window) return { v: p.v, a, b, phi, made: false, scratch: false, d: Infinity, window: null };
    phi = aim.phi; window = aim.margin;
  }
  const sim = simulate(T, ctx.pre, { cueId: 0, phi, speed: p.v, a, b, elev: elevAt(phi), squirt: s.squirt }, {});
  const made = ctx.target == null || sim.pocketed.some((q) => q.id === ctx.target && q.pocket === ctx.pocket);
  const scratch = sim.pocketed.some((q) => q.id === 0), end = sim.final[0];
  const d = ctx.cbTarget && !scratch ? Math.hypot(end.x - ctx.cbTarget.x, end.y - ctx.cbTarget.y) : scratch ? Infinity : 0;
  return { v: p.v, a, b, phi, made, scratch, d, window };
}

/** The diagnosis: what the shot needed and did not get. */
function goalOf(T, ctx) {
  const f = ctx.facts, ringR = ctx.cbTarget ? ctx.cbTarget.r || 0.1 : 0;
  const end = f.cueEnd, missedRing = ctx.cbTarget && (f.scratch || Math.hypot(end.x - ctx.cbTarget.x, end.y - ctx.cbTarget.y) > ringR);
  if (ctx.target != null && !f.made) return 'pot';
  if (missedRing) return 'ring';
  if (f.scratch) return 'noScratch';
  return null;
}

/** @param ctx { pre, shot, chain, pocket, target, cbTarget: {x, y, r} | null, solve, facts, potCue, userElev } */
export function* adviseSteps(T, ctx) {
  if (ctx.potCue) return { kind: 'none', reason: 'cuePot' };
  const goal = goalOf(T, ctx), s = ctx.shot, from = { v: s.speed, a: s.a || 0, b: s.b || 0 };
  if (!goal) return { kind: 'good', ring: !!ctx.cbTarget };

  // A pot with a window, missed: the aim was off. Say which way, in degrees and at the object ball.
  if (goal === 'pot' && ctx.solve && ctx.solve.window) {
    const err = wrap(s.phi - ctx.solve.phi), cue = ctx.pre[0], ob = ctx.pre[ctx.chain[0]];
    const base = Math.atan2(ob.y - cue.y, ob.x - cue.x), dist = Math.hypot(ob.x - cue.x, ob.y - cue.y);
    return { kind: 'aim', err, phi: ctx.solve.phi, window: ctx.solve.margin,
      contactMm: Math.max(1, Math.round(dist * Math.abs(err) / 2 * 1000)), thinner: Math.abs(wrap(s.phi - base)) < Math.abs(wrap(ctx.solve.phi - base)) };
  }

  const ringR = ctx.cbTarget ? ctx.cbTarget.r || 0.1 : 0;
  const ok = (r) => r.made && !r.scratch && (goal !== 'ring' || r.d <= ringR);
  const usable = (r) => r.made && !r.scratch;
  let best = null;
  const keep = (r) => { if (usable(r) && (!best || r.d < best.d)) best = r; return r; };
  const result = (change, to) => ({ kind: 'stroke', goal, change, from, to });

  /** Speeds near `v` for a given tip; for a ring, refine the closest by halving steps. */
  function* speeds(a, b) {
    let local = null;
    for (const f of SPEED_STEPS) {
      const r = keep(replayWith(T, ctx, { v: clampV(from.v * f), a, b })); yield;
      if (ok(r)) return r;
      if (usable(r) && (!local || r.d < local.d)) local = r;
    }
    if (!local || goal !== 'ring') return null;
    for (let step = 0.04; step > 0.004; step /= 2) {
      for (const dir of [-1, 1]) {
        const r = keep(replayWith(T, ctx, { v: clampV(local.v * (1 + dir * step)), a, b })); yield;
        if (ok(r)) return r;
        if (usable(r) && r.d < local.d) local = r;
      }
    }
    return null;
  }
  // 1. Speed only.
  let r = yield* speeds(from.a, from.b); if (r) return result('speed', r);
  // 2. Tip height only, nearest heights first.
  for (const b of TIP_HEIGHTS.filter((x) => Math.abs(x - from.b) > 0.04).sort((x, y) => Math.abs(x - from.b) - Math.abs(y - from.b))) {
    r = keep(replayWith(T, ctx, { v: from.v, a: from.a, b })); yield;
    if (ok(r)) return result('tip', r);
  }
  // 3. Side spin off, with the speed adjusted if need be.
  if (Math.abs(from.a) > 0.05) { r = yield* speeds(0, from.b); if (r) return result('side', r); }
  // 4. Speed and tip height together.
  for (const b of BOTH_HEIGHTS.slice().sort((x, y) => Math.abs(x - from.b) - Math.abs(y - from.b))) {
    r = yield* speeds(0, b); if (r) return result('both', r);
  }
  return best && goal === 'ring' ? result('closest', best) : { kind: 'none', reason: 'noFix' };
}

/** Run a generator to the end. */
export function drain(gen) { let s = gen.next(); while (!s.done) s = gen.next(); return s.value; }
