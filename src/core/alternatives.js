/* Which ball, which pocket? Rank every plain pot on the table by how often it goes in. Pure, no DOM. */
import { DEG } from './constants.js';
import { geoAim, solveAim, minElevation } from './aim.js';
import { addTrials, newTrialStats } from './evaluate.js';
import { mulberry32 } from './rng.js';
import { MAX_ELEVATION } from './presets.js';

/**
 * @param {object} T @param {Array} balls
 * @param {{legal?:number[]|null, speed?:number, squirt?:number, skill:object, trials?:number, seed?:number, maxCut?:number}} opt
 *   legal = ids that may be hit first (null = any). Every candidate is played the same way, a medium rolling
 *   ball, so the ranking compares the shots and not the stroke.
 * @returns {Array<{ball:number,pocket:number,cut:number,reach:number,run:number,margin:number,pot:number,scratch:number}>} best first
 */
export function rankShots(T, balls, opt) {
  const cueId = 0, speed = opt.speed ?? 2.0, squirt = opt.squirt ?? 0, trials = opt.trials ?? 40, maxCut = (opt.maxCut ?? 75) * DEG, tipB = 0.2;
  const out = [];
  balls.forEach((b) => {
    if (!b.on || b.id === cueId) return;
    if (opt.legal && !opt.legal.includes(b.id)) return;
    T.pockets.forEach((p, pi) => {
      const dx = p.tx - b.x, dy = p.ty - b.y, d = Math.hypot(dx, dy) || 1e-9;
      if ((dx * p.ox + dy * p.oy) / d < 0.25) return; // the pocket faces away from this ball
      const geo = geoAim(T, balls, cueId, [b.id], pi);
      if (!geo.possible || geo.blockedBy !== null || geo.cuts[0].angle > maxCut) return;
      const sp = { speed, a: 0, b: tipB, elev: Math.min(MAX_ELEVATION, minElevation(T, balls, cueId, geo.phi, tipB).angle), squirt };
      const solve = solveAim(T, balls, cueId, [b.id], pi, sp);
      if (!solve.window) return;
      const stats = addTrials(newTrialStats(), trials, T, balls, { cueId, phi: solve.phi, ...sp }, { ball: b.id, pocket: pi }, opt.skill, mulberry32(opt.seed ?? 7));
      out.push({ ball: b.id, pocket: pi, cut: geo.cuts[0].angle, reach: geo.cuts[0].dist, run: geo.ghosts[0].run,
        margin: solve.margin, pot: stats.pot / stats.n, scratch: stats.scratch / stats.n });
    });
  });
  out.sort((x, y) => y.pot - x.pot || y.margin - x.margin);
  return out;
}
