/* How forgiving is a shot? Replay it with small execution errors. Pure, no DOM. */
import { DEG } from './constants.js';
import { simulate } from './simulate.js';
import { gaussian } from './rng.js';

export function newTrialStats() { return { n: 0, pot: 0, scratch: 0, near: 0, ends: [] }; }

/**
 * Add `count` error-perturbed replays to `stats`. Call repeatedly to spread the work over frames.
 * @param {{ball:number,pocket:number,cbTarget?:{x:number,y:number}|null,nearRadius?:number}} goal
 * @param {{aim:number,speed:number,tip:number}} skill standard deviations (deg, fraction, ball radii)
 */
export function addTrials(stats, count, T, balls, shot, goal, skill, rnd) {
  const near = goal.nearRadius ?? 0.25;
  for (let i = 0; i < count; i++) {
    let a = (shot.a || 0) + gaussian(rnd) * skill.tip, b = (shot.b || 0) + gaussian(rnd) * skill.tip;
    const m = Math.hypot(a, b); if (m > 0.55) { a *= 0.55 / m; b *= 0.55 / m; }
    const r = simulate(T, balls, { cueId: shot.cueId, phi: shot.phi + gaussian(rnd) * skill.aim * DEG,
      speed: shot.speed * Math.max(0.3, 1 + gaussian(rnd) * skill.speed), a, b, elev: shot.elev, squirt: shot.squirt }, {});
    const made = r.pocketed.some((p) => p.id === goal.ball && p.pocket === goal.pocket), scr = r.pocketed.some((p) => p.id === shot.cueId);
    stats.n++; if (made) stats.pot++; if (scr) stats.scratch++;
    if (!scr) {
      const c = r.final.find((q) => q.id === shot.cueId); stats.ends.push([c.x, c.y, made]);
      if (goal.cbTarget && made && Math.hypot(c.x - goal.cbTarget.x, c.y - goal.cbTarget.y) < near) stats.near++;
    }
  }
  return stats;
}
