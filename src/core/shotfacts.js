/* Turn a finished simulation into plain facts about the shot. Pure, no DOM, no wording. */
import { wrap } from './aim.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** First ball-to-ball contact that involves the cue ball (id 0, always listed as `a`). */
export function firstCueHit(sim) {
  for (let i = 0; i < sim.events.length; i++) { const e = sim.events[i]; if (e.type === 'bb' && e.a === 0) return e; }
  return null;
}

/**
 * @param {object} T table
 * @param {object} sim result of simulate() with events and frames
 * @param {{pre:Array, chain:number[], pocket:number|null, target:number|null, solve?:object}} ctx
 *   pre = balls before the shot, target = id of the ball meant to drop
 * @returns facts: hit, firstBall, potted (object balls), scratch, made, cut, roll (1 = natural roll, 0 = stun,
 *   negative = draw), side, throwAngle, travel, deflect (rad or null), miss ({kind, ...} or null), cueEnd
 */
export function shotFacts(T, sim, ctx) {
  const ev = sim.events, hit = firstCueHit(sim), R = T.R;
  const all = sim.pocketed.map((p) => p.id), scratch = all.includes(0);
  const made = ctx.target != null && sim.pocketed.some((p) => p.id === ctx.target && p.pocket === ctx.pocket);
  const f = { hit: !!hit, firstBall: hit ? hit.b : null, potted: all.filter((id) => id !== 0), scratch, made,
    railAfterHit: sim.railAfterHit, cueRails: sim.cueRails, cueEnd: sim.final[0],
    cut: 0, roll: 0, side: 0, throwAngle: 0, travel: 0, deflect: null, miss: null };
  if (!hit) { if (ctx.target != null) f.miss = { kind: 'no-contact' }; return f; }

  const vi = Math.hypot(hit.avx0, hit.avy0) || 1e-9, dx = hit.avx0 / vi, dy = hit.avy0 / vi;
  let nx = hit.bx - hit.ax, ny = hit.by - hit.ay; const nd = Math.hypot(nx, ny) || 1e-9; nx /= nd; ny /= nd;
  f.cut = Math.acos(clamp(dx * nx + dy * ny, -1, 1));
  f.roll = R * (-hit.awx0 * dy + hit.awy0 * dx) / vi;
  f.side = R * hit.awz0 / vi;
  f.throwAngle = wrap(Math.atan2(hit.bvy, hit.bvx) - Math.atan2(ny, nx));
  f.travel = Math.hypot(hit.ax - ctx.pre[0].x, hit.ay - ctx.pre[0].y);

  // Direction the cue ball settles into after contact, before its next collision.
  let tNext = sim.t;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]; if (e.t <= hit.t + 1e-5) continue;
    if ((e.type === 'bb' && (e.a === 0 || e.b === 0)) || ((e.type === 'rail' || e.type === 'pocket') && e.ball === 0)) { tNext = e.t; break; }
  }
  const te = Math.min(tNext, hit.t + 1.2), k1 = Math.min(sim.frames.length - 2, Math.floor(te / sim.fdt) - 1), k0 = Math.max(Math.ceil(hit.t / sim.fdt), k1 - 2);
  if (k1 > k0) {
    const A = sim.frames[k0], B = sim.frames[k1], mx = B[0] - A[0], my = B[1] - A[1];
    if (Math.hypot(mx, my) > 0.003) f.deflect = Math.abs(wrap(Math.atan2(my, mx) - Math.atan2(dy, dx)));
  }

  if (ctx.target != null && !made) {
    if (hit.b !== ctx.chain[0]) f.miss = { kind: 'wrong-ball', ball: hit.b };
    else if (all.includes(ctx.target)) f.miss = { kind: 'other-pocket' };
    else if (ctx.target === 0) f.miss = { kind: 'carom' }; // the cue ball itself was meant to drop
    else if (ctx.chain.length === 1) {
      const p = T.pockets[ctx.pocket], ob = ctx.pre[ctx.target], dist = Math.hypot(p.tx - ob.x, p.ty - ob.y);
      const err = wrap(Math.atan2(hit.bvy, hit.bvx) - Math.atan2(p.ty - ob.y, p.tx - ob.x));
      f.miss = { kind: 'off-line', err, wide: Math.abs(Math.sin(err)) * dist, tooFull: ctx.solve ? f.cut < ctx.solve.geo.cuts[0].angle : null };
    } else f.miss = { kind: 'combination' };
  }
  return f;
}
