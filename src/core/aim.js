/* Aiming: ghost-ball geometry, refinement against the simulation, cue clearance. Pure, no DOM. */
import { G, DEG } from './constants.js';
import { simulate } from './simulate.js';

export function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
function find(balls, id) { for (let i = 0; i < balls.length; i++) if (balls[i].id === id) return balls[i]; return null; }
function segDist(px, py, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
  let u = l2 > 0 ? ((px - ax) * ex + (py - ay) * ey) / l2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
  return Math.hypot(px - ax - ex * u, py - ay - ey * u);
}

/* Plain ghost-ball geometry for cue -> chain[0] -> ... -> chain[last] -> pocket */
export function geoAim(T, balls, cueId, chain, pocketIdx) {
  const D = 2 * T.R, p = T.pockets[pocketIdx], c = find(balls, cueId);
  let tx = p.tx, ty = p.ty; const ghosts = [];
  for (let i = chain.length - 1; i >= 0; i--) {
    const b = find(balls, chain[i]); let dx = tx - b.x, dy = ty - b.y; const d = Math.hypot(dx, dy) || 1e-9; dx /= d; dy /= d;
    ghosts[i] = { x: b.x - dx * D, y: b.y - dy * D, dx: dx, dy: dy, run: d };
    tx = ghosts[i].x; ty = ghosts[i].y;
  }
  const cuts = []; let blockedBy = null;
  for (let i = 0; i < chain.length; i++) {
    const from = i === 0 ? c : find(balls, chain[i - 1]), g = ghosts[i];
    const ax = g.x - from.x, ay = g.y - from.y, d = Math.hypot(ax, ay) || 1e-9;
    const cs = Math.max(-1, Math.min(1, (ax * g.dx + ay * g.dy) / d));
    cuts[i] = { angle: Math.acos(cs), sign: (ax * g.dy - ay * g.dx) >= 0 ? 1 : -1, dist: d };
    for (let k = 0; k < balls.length; k++) {
      const o = balls[k]; if (o.on === false || o === from || o.id === chain[i]) continue;
      if (segDist(o.x, o.y, from.x, from.y, g.x, g.y) < D - 1e-4) blockedBy = blockedBy === null ? o.id : blockedBy;
    }
  }
  const lb = find(balls, chain[chain.length - 1]);
  for (let k = 0; k < balls.length; k++) {
    const o = balls[k]; if (o.on === false || o === lb) continue;
    if (o.id === cueId) continue;
    if (segDist(o.x, o.y, lb.x, lb.y, p.tx, p.ty) < D - 1e-4) blockedBy = blockedBy === null ? o.id : blockedBy;
  }
  const g0 = ghosts[0];
  let maxCut = 0; cuts.forEach(function (q) { if (q.angle > maxCut) maxCut = q.angle; });
  return { phi: Math.atan2(g0.y - c.y, g0.x - c.x), ghosts: ghosts, cuts: cuts, blockedBy: blockedBy, possible: maxCut < 86 * DEG };
}

/* Refine the aim against the real physics (throw, squirt, swerve) and find the pot window. */
export function solveAim(T, balls, cueId, chain, pocketIdx, sp, o) {
  o = o || {};
  const geo = geoAim(T, balls, cueId, chain, pocketIdx);
  const out = { geo: geo, phi: geo.phi, phiComp: geo.phi, refined: false, window: null, margin: 0 };
  if (!geo.possible) return out;
  const last = chain[chain.length - 1], prev = chain.length > 1 ? chain[chain.length - 2] : cueId;
  const lb = find(balls, last), p = T.pockets[pocketIdx], want = Math.atan2(p.ty - lb.y, p.tx - lb.x);
  function mk(phi) { return { cueId: cueId, phi: phi, speed: sp.speed, a: sp.a, b: sp.b, elev: sp.elev, squirt: sp.squirt }; }
  function g(phi) {
    const r = simulate(T, balls, mk(phi), { stopAfterPair: [prev, last], tMax: 15 });
    const e = r.stopEvent; if (!e) return null;
    const vx = e.b === last ? e.bvx : e.avx, vy = e.b === last ? e.bvy : e.avy;
    return wrap(Math.atan2(vy, vx) - want);
  }
  let x0 = geo.phi, f0 = g(x0);
  if (f0 !== null) {
    let x1 = x0 + 1e-3, f1 = g(x1);
    for (let it = 0; it < 10 && f1 !== null && Math.abs(f1) > 2e-5 && f1 !== f0; it++) {
      let x2 = x1 - f1 * (x1 - x0) / (f1 - f0);
      if (Math.abs(wrap(x2 - geo.phi)) > 10 * DEG) break;
      x0 = x1; f0 = f1; x1 = x2; f1 = g(x1);
    }
    if (f1 !== null && Math.abs(f1) < 2e-3) { out.phiComp = x1; out.refined = true; }
    else if (Math.abs(f0) < 2e-3) { out.phiComp = x0; out.refined = true; }
  }
  out.phi = out.phiComp;
  if (o.noWindow) return out;
  function pot(phi) {
    const r = simulate(T, balls, mk(phi), { watch: last, tMax: 25 });
    for (let i = 0; i < r.pocketed.length; i++) if (r.pocketed[i].id === last && r.pocketed[i].pocket === pocketIdx) return true;
    return false;
  }
  let c = out.phiComp, ok = pot(c);
  if (!ok) {
    for (let k = 1; k <= 40 && !ok; k++) { // steps of 0.02 degrees: pyramid windows can be that narrow
      const e = 0.02 * DEG * k;
      if (pot(out.phiComp + e)) { c = out.phiComp + e; ok = true; } else if (pot(out.phiComp - e)) { c = out.phiComp - e; ok = true; }
    }
  }
  if (!ok) return out;
  function edge(dir) {
    let good = 0, e = 0.1 * DEG, bad = -1;
    while (e < 8 * DEG) { if (pot(c + dir * e)) { good = e; e *= 1.7; } else { bad = e; break; } }
    if (bad < 0) return good;
    for (let it = 0; it < 7; it++) { const m = (good + bad) / 2; if (pot(c + dir * m)) good = m; else bad = m; }
    return good;
  }
  const hi = edge(1), lo = edge(-1);
  out.window = { lo: c - lo, hi: c + hi };
  out.phi = (out.window.lo + out.window.hi) / 2;
  out.margin = (lo + hi) / 2;
  return out;
}

/* Smallest cue elevation that clears the rail and any ball behind the cue ball. */
export function minElevation(T, balls, cueId, phi, tipB) {
  const c = find(balls, cueId), R = T.R, fx = Math.cos(phi), fy = Math.sin(phi);
  const zh = R + tipB * R; let need = 0, why = null;
  const back = Math.sqrt(Math.max(0, 1 - tipB * tipB)) * R;
  let dr = 1e9;
  if (fx > 1e-9) dr = Math.min(dr, (c.x + T.hl) / fx); else if (fx < -1e-9) dr = Math.min(dr, (c.x - T.hl) / fx);
  if (fy > 1e-9) dr = Math.min(dr, (c.y + T.hw) / fy); else if (fy < -1e-9) dr = Math.min(dr, (c.y - T.hw) / fy);
  const railH = 0.0425;
  if (railH > zh && dr < 1.4) {
    const run = Math.max(0.004, dr - back), e = Math.atan2(railH - zh, run);
    if (e > need) { need = e; why = 'rail'; }
  }
  for (let k = 0; k < balls.length; k++) {
    const o = balls[k]; if (o.on === false || o.id === cueId) continue;
    const rx = c.x - o.x, ry = c.y - o.y;           // o behind cue ball along -f
    const along = rx * fx + ry * fy, lat = Math.abs(rx * fy - ry * fx);
    if (along <= 0 || along > 1.3 || lat > R + 0.008) continue;
    const top = R + Math.sqrt(Math.max(0, R * R - Math.min(lat, R) * Math.min(lat, R))) + 0.008;
    const run = Math.max(0.004, along - back), e = Math.atan2(top - zh, run);
    if (e > need) { need = e; why = 'ball'; }
  }
  return { angle: need, why: why, reach: dr };
}

export function rollDistance(T, speed) {
  const vr = speed * 5 / 7;
  return 12 * speed * speed / (49 * T.muS * G) + vr * vr / (2 * T.muR * G);
}

/**
 * Aim so the cue ball itself drops in a pocket after hitting an object ball (pyramid's "свояк").
 * Scans the hittable angles for the cue ball's settled direction pointing at the pocket, then confirms and
 * centres the aim with full simulations, exactly as solveAim does for an object ball.
 * @returns same shape as solveAim: { phi, phiComp, window, margin, refined, geo: { cuts, ghosts, blockedBy, possible } }
 */
export function solveCarom(T, balls, cueId, obId, pocketIdx, sp) {
  const c = find(balls, cueId), ob = find(balls, obId), p = T.pockets[pocketIdx], R = T.R;
  const dist = Math.hypot(ob.x - c.x, ob.y - c.y) || 1e-9, base = Math.atan2(ob.y - c.y, ob.x - c.x), span = Math.asin(Math.min(0.999, 2 * R / dist)) * 0.985;
  const geo = { phi: base, cuts: [{ angle: 0, sign: 1, dist }], ghosts: [], blockedBy: null, possible: false };
  const out = { geo, phi: base, phiComp: base, refined: false, window: null, margin: 0, carom: true };
  const mk = (phi) => ({ cueId, phi, speed: sp.speed, a: sp.a, b: sp.b, elev: sp.elev, squirt: sp.squirt });
  let contact = null;
  /** Signed angle between where the cue ball will run once it stops sliding and the line to the pocket. */
  function err(phi) {
    const r = simulate(T, balls, mk(phi), { stopAfterPair: [cueId, obId], tMax: 15 }), e = r.stopEvent;
    if (!e || r.firstHit !== obId) return null;
    const A = e.a === cueId, vx = A ? e.avx : e.bvx, vy = A ? e.avy : e.bvy, wx = A ? e.awx : e.bwx, wy = A ? e.awy : e.bwy, x = A ? e.ax : e.bx, y = A ? e.ay : e.by;
    const fx = vx - (2 / 7) * (vx - R * wy), fy = vy - (2 / 7) * (vy + R * wx);
    if (Math.hypot(fx, fy) < 0.08) return null;
    const v0x = A ? e.avx0 : e.bvx0, v0y = A ? e.avy0 : e.bvy0, ox = (A ? e.bx : e.ax) - x, oy = (A ? e.by : e.ay) - y, v0 = Math.hypot(v0x, v0y) || 1e-9, od = Math.hypot(ox, oy) || 1e-9;
    contact = { cut: Math.acos(Math.max(-1, Math.min(1, (v0x * ox + v0y * oy) / (v0 * od)))) };
    return wrap(Math.atan2(fy, fx) - Math.atan2(p.ty - y, p.tx - x));
  }
  function pot(phi) {
    const r = simulate(T, balls, mk(phi), { watch: cueId, tMax: 25 });
    return r.firstHit === obId && r.pocketed.some((q) => q.id === cueId && q.pocket === pocketIdx);
  }
  function edge(mid, dir) {
    let good = 0, e = 0.05 * DEG, bad = -1;
    while (e < 6 * DEG) { if (pot(mid + dir * e)) { good = e; e *= 1.7; } else { bad = e; break; } }
    if (bad < 0) return good;
    for (let it = 0; it < 7; it++) { const m = (good + bad) / 2; if (pot(mid + dir * m)) good = m; else bad = m; }
    return good;
  }
  const N = 56; let prev = null, prevPhi = 0, best = null;
  for (let i = 0; i <= N; i++) {
    const phi = base - span + 2 * span * i / N, v = err(phi);
    if (v !== null && prev !== null && prev * v <= 0 && Math.abs(prev - v) < 1.2) {
      let lo = prevPhi, hi = phi, flo = prev;
      for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2, fm = err(m); if (fm === null) break; if (fm * flo <= 0) hi = m; else { lo = m; flo = fm; } }
      let mid = (lo + hi) / 2, ok = pot(mid);
      for (let k = 1; k <= 10 && !ok; k++) { const e = 0.05 * DEG * k; if (pot(mid + e)) { mid += e; ok = true; } else if (pot(mid - e)) { mid -= e; ok = true; } }
      geo.possible = true; err(mid);
      const cand = { phi: mid, cut: contact ? contact.cut : 0, lo: 0, hi: 0, ok };
      if (ok) { cand.hi = edge(mid, 1); cand.lo = edge(mid, -1); }
      if (!best || (cand.ok && (!best.ok || cand.lo + cand.hi > best.lo + best.hi))) best = cand;
    }
    prev = v; prevPhi = phi;
  }
  if (!best) return out;
  geo.cuts[0].angle = best.cut; out.refined = true; out.phi = out.phiComp = best.phi;
  if (best.ok) { out.window = { lo: best.phi - best.lo, hi: best.phi + best.hi }; out.phi = out.phiComp = (out.window.lo + out.window.hi) / 2; out.margin = (best.lo + best.hi) / 2; }
  geo.phi = out.phi;
  return out;
}
