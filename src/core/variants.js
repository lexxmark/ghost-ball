/* "What if" versions of one shot: other tip heights, and a search for speed and spin that reach a target. Pure. */
import { geoAim, solveAim, minElevation } from './aim.js';
import { simulate } from './simulate.js';
import { MAX_ELEVATION } from './presets.js';

/**
 * Play the same pot with different stroke settings, re-aimed so it still goes in.
 * @param {{speed:number,a:number,b:number,squirt:number,elevMin?:number}} p
 */
export function trialShot(T, balls, chain, pocket, p, wantFrames) {
  const geo = geoAim(T, balls, 0, chain, pocket);
  const elev = Math.max(p.elevMin || 0, Math.min(MAX_ELEVATION, minElevation(T, balls, 0, geo.phi, p.b).angle));
  const sp = { speed: p.speed, a: p.a, b: p.b, elev, squirt: p.squirt };
  const s = solveAim(T, balls, 0, chain, pocket, sp, { noWindow: true });
  const shot = { cueId: 0, phi: s.phi, ...sp };
  const sim = simulate(T, balls, shot, { events: !!wantFrames, frames: !!wantFrames });
  const tid = chain[chain.length - 1];
  return { sim, shot, made: sim.pocketed.some((q) => q.id === tid && q.pocket === pocket), scratch: sim.pocketed.some((q) => q.id === 0), end: sim.final[0] };
}

/** Tip height that makes the cue ball arrive as stun at this speed. reachable is false when even the lowest hit arrives rolling. */
export function findStunTip(T, balls, chain, pocket, speed) {
  const geo = geoAim(T, balls, 0, chain, pocket);
  function rollAt(b) {
    const r = simulate(T, balls, { cueId: 0, phi: geo.phi, speed, a: 0, b, elev: 0, squirt: 0 }, { stopAfterPair: [0, chain[0]], tMax: 15 });
    const e = r.stopEvent; if (!e) return null; const s = Math.hypot(e.avx0, e.avy0) || 1e-9;
    return T.R * (-e.awx0 * e.avy0 + e.awy0 * e.avx0) / (s * s);
  }
  let lo = -0.5, hi = 0.15; const rl = rollAt(lo);
  if (rl === null || rl > 0.05) return { b: -0.5, reachable: false };
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2, r = rollAt(m); if (r !== null && r < 0) lo = m; else hi = m; }
  return { b: (lo + hi) / 2, reachable: true };
}

const SPEED_GRID = [0.7, 1.0, 1.3, 1.7, 2.2, 2.8, 3.5, 4.4, 5.5], TIP_B = [-0.5, -0.35, -0.2, 0, 0.2, 0.4], TIP_A = [0, -0.3, 0.3];
/**
 * Try a grid of speeds and tip positions; keep those that pot without scratching, nearest the target first.
 * Side spin and power carry a small penalty: the simplest shot that works is usually right.
 * @returns {Array<{d:number,v:number,a:number,b:number}>} up to `keep` results with distinct tip positions
 */
export function searchPosition(T, balls, chain, pocket, target, base, keep = 3) {
  const res = [];
  TIP_A.forEach((a) => TIP_B.forEach((b) => SPEED_GRID.forEach((v) => {
    const t = trialShot(T, balls, chain, pocket, { speed: v, a, b, squirt: base.squirt, elevMin: base.elevMin }, false);
    if (!t.made || t.scratch) return;
    const d = Math.hypot(t.end.x - target.x, t.end.y - target.y);
    res.push({ d, score: d + (a ? 0.05 : 0) + (v > 4 ? 0.03 : 0), v, a, b });
  })));
  res.sort((p, q) => p.score - q.score);
  const out = [];
  res.forEach((r) => { if (out.length < keep && !out.some((s) => s.a === r.a && s.b === r.b)) out.push(r); });
  return out;
}
