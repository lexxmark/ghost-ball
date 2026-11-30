/* Turn the declared shot (S.sel, S.shot) into an aimed, simulated plan. */
import { S, cfg } from './store.js';
import { DEG } from '../core/constants.js';
import { CUE_SQUIRT, MAX_ELEVATION } from '../core/presets.js';
import { geoAim, solveAim, solveCarom, minElevation } from '../core/aim.js';
import { simulate } from '../core/simulate.js';
import { firstCueHit } from '../core/shotfacts.js';
import { tableStatus } from '../games/index.js';

/**
 * @returns plan: { mode: 'pot' | 'ball' | 'free' | null, phi, shot, sim, solve?, carom?, me, look?, legal, illegal }
 *   carom = the cue ball itself is to drop, played off sel.chain[0].
 *   The simulation in the plan is the shot itself: Shoot replays plan.sim, so every guide line is exact.
 */
export function computePlan() {
  const T = S.T, balls = S.balls, sel = S.sel, st = S.shot, c = balls[0], squirt = CUE_SQUIRT[cfg.cue] || 0;
  const plan = { mode: null, phi: null }; S.plan = plan;
  sel.chain = sel.chain.filter((id) => balls[id].on);
  if (!c.on || tableStatus(S.game, S.gameState, balls) !== 'play') return plan;
  let phi = null;
  if (sel.chain.length === 1 && sel.pocket != null && sel.potCue && S.game.cuePotCounts) {
    const ob = balls[sel.chain[0]], base = Math.atan2(ob.y - c.y, ob.x - c.x);
    const elev = Math.max(st.elev * DEG, Math.min(MAX_ELEVATION, minElevation(T, balls, 0, base, st.b).angle));
    plan.solve = solveCarom(T, balls, 0, sel.chain[0], sel.pocket, { speed: st.speed, a: st.a, b: st.b, elev, squirt });
    phi = plan.solve.phi + st.aimOff * DEG; plan.mode = 'pot'; plan.carom = true;
  } else if (sel.chain.length && sel.pocket != null && S.game.progressive) {
    // Scored drill: the cue starts at the centre of the first ball and the player turns it, as at the table.
    // The solution is still worked out, but only for the breakdown after the shot.
    const ob = balls[sel.chain[0]], geo = geoAim(T, balls, 0, sel.chain, sel.pocket);
    const elev = Math.max(st.elev * DEG, Math.min(MAX_ELEVATION, minElevation(T, balls, 0, geo.phi, st.b).angle));
    plan.solve = solveAim(T, balls, 0, sel.chain, sel.pocket, { speed: st.speed, a: st.a, b: st.b, elev, squirt });
    phi = Math.atan2(ob.y - c.y, ob.x - c.x) + st.aimOff * DEG; plan.mode = 'pot'; plan.manual = true;
  } else if (sel.chain.length && sel.pocket != null) {
    const geo = geoAim(T, balls, 0, sel.chain, sel.pocket);
    const elev = Math.max(st.elev * DEG, Math.min(MAX_ELEVATION, minElevation(T, balls, 0, geo.phi, st.b).angle));
    plan.solve = solveAim(T, balls, 0, sel.chain, sel.pocket, { speed: st.speed, a: st.a, b: st.b, elev, squirt });
    phi = (cfg.comp === '1' ? plan.solve.phi : plan.solve.geo.phi) + st.aimOff * DEG; plan.mode = 'pot';
  } else if (sel.chain.length) {
    const b = balls[sel.chain[0]]; phi = Math.atan2(b.y - c.y, b.x - c.x) + st.aimOff * DEG; plan.mode = 'ball';
  } else if (sel.free) {
    phi = Math.atan2(sel.free.y - c.y, sel.free.x - c.x) + st.aimOff * DEG; plan.mode = 'free';
  }
  if (phi == null) return plan;
  plan.me = minElevation(T, balls, 0, phi, st.b); plan.phi = phi;
  plan.shot = { cueId: 0, phi, speed: st.speed, a: st.a, b: st.b, elev: Math.max(st.elev * DEG, Math.min(MAX_ELEVATION, plan.me.angle)), squirt };
  plan.sim = simulate(T, balls, plan.shot, { events: true, frames: true });
  const hit = firstCueHit(plan.sim);
  if (hit) plan.look = { x: hit.ax, y: hit.ay }; else if (sel.free) plan.look = { x: sel.free.x, y: sel.free.y };
  plan.legal = S.game.legalFirst(S.gameState, balls);
  plan.illegal = !!(plan.legal && hit && !plan.legal.includes(hit.b));
  return plan;
}
