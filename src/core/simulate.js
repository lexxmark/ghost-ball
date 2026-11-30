/* Shot simulation: pure and deterministic, no DOM. */
import { G, DEG } from './constants.js';

const STEP = 0.004, DT_MIN = 1e-4, DT_MAX = 1e-2;

function qmulInto(q, ax, ay, az, ang) { // q <- rot(axis,ang) * q
  const h = ang / 2, s = Math.sin(h), dx = ax * s, dy = ay * s, dz = az * s, dw = Math.cos(h);
  const x = q[0], y = q[1], z = q[2], w = q[3];
  q[0] = dw * x + dx * w + dy * z - dz * y;
  q[1] = dw * y - dx * z + dy * w + dz * x;
  q[2] = dw * z + dx * y - dy * x + dz * w;
  q[3] = dw * w - dx * x - dy * y - dz * z;
}

/**
 * Simulate one shot to rest.
 * @param {object} T table from makeTable
 * @param {Array<{id:number,x:number,y:number,on?:boolean,q?:number[]}>} ballsIn positions, indexed in any order
 * @param {{cueId:number,phi:number,speed:number,a?:number,b?:number,elev?:number,squirt?:number}} shot
 *   phi = cue direction (rad), speed = ball speed along the cue (m/s), a/b = tip offset in ball radii
 *   (right +, up +), elev = cue elevation (rad), squirt = degrees of deflection at a = 0.5
 * @param {{events?:boolean,frames?:boolean,stopAfterPair?:number[],watch?:number,tMax?:number}} [opt]
 * @returns result with pocketed, firstHit, events, frames (120 Hz, 7 floats per ball), final
 */
export function simulate(T, ballsIn, shot, opt) {
  opt = opt || {};
  const R = T.R, n = ballsIn.length, hl = T.hl, hw = T.hw, D = 2 * R;
  const aS = T.muS * G, aR = T.muR * G, kS = 2.5 * aS / R, eB = T.eB, eC = T.eC, muC = T.muC, sA = T.sinA, cA = T.cosA;
  const segs = T.segs, pockets = T.pockets, wantQ = !!opt.frames;
  const B = [], byId = {};
  for (let i = 0; i < n; i++) {
    const s = ballsIn[i];
    const b = { id: s.id, i: i, x: s.x, y: s.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: s.on !== false, start: s.on !== false,
      moved: false, q: wantQ ? (s.q ? s.q.slice() : [0, 0, 0, 1]) : null, pk: -1, dropT: 0 };
    B.push(b); byId[s.id] = b;
  }
  const res = { events: [], pocketed: [], firstHit: null, hitT: -1, railAfterHit: false, cueRails: 0, cueRailsBefore: 0,
    t: 0, frames: null, fdt: 1 / 120, stopEvent: null, final: null };
  const cue = byId[shot.cueId];
  const wantEv = !!opt.events, sp = opt.stopAfterPair || null;
  const watch = opt.watch != null ? byId[opt.watch] : null, tMax = opt.tMax || 40;
  const frames = opt.frames ? [] : null;
  let t = 0, nextF = 0;

  function writeFrame() {
    const f = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) {
      const b = B[i], k = i * 7;
      f[k] = b.x; f[k + 1] = b.y; f[k + 2] = 0;
      if (!b.on) {
        if (!b.start || b.pk < 0) f[k + 2] = NaN;
        else {
          const u = (t - b.dropT) / 0.2;
          if (u >= 1) f[k + 2] = NaN;
          else { const p = pockets[b.pk]; f[k] = b.x + (p.x - b.x) * u; f[k + 1] = b.y + (p.y - b.y) * u; f[k + 2] = -2.2 * R * u * u; }
        }
      }
      const q = b.q; f[k + 3] = q[0]; f[k + 4] = q[1]; f[k + 5] = q[2]; f[k + 6] = q[3];
    }
    frames.push(f);
  }
  function finish() {
    res.t = t;
    if (frames) { writeFrame(); res.frames = frames; }
    res.final = B.map(function (b) { return { id: b.id, x: b.x, y: b.y, on: b.on, q: b.q }; });
    return res;
  }
  if (!cue || !cue.on) return finish();

  { // strike
    const a = shot.a || 0, bb = shot.b || 0, el = shot.elev || 0, sq = (shot.squirt || 0) * DEG * (a / 0.5);
    const ph = shot.phi, phv = ph + sq, ce = Math.cos(el), se = Math.sin(el);
    cue.vx = shot.speed * ce * Math.cos(phv); cue.vy = shot.speed * ce * Math.sin(phv);
    const fx = Math.cos(ph), fy = Math.sin(ph), sx = fy, sy = -fx, k = 2.5 * shot.speed / R;
    cue.wx = k * (a * se * fx - bb * sx); cue.wy = k * (a * se * fy - bb * sy); cue.wz = k * a * ce;
    cue.moved = true;
  }
  if (frames) { writeFrame(); nextF = res.fdt; }

  function advance(b, dt) {
    let tl = dt;
    const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u = Math.sqrt(ux * ux + uy * uy);
    if (u > 1e-4) {
      const ts = u / (3.5 * aS), tau = tl < ts ? tl : ts, ex = ux / u, ey = uy / u;
      b.x += b.vx * tau - 0.5 * aS * ex * tau * tau; b.y += b.vy * tau - 0.5 * aS * ey * tau * tau;
      b.vx -= aS * ex * tau; b.vy -= aS * ey * tau;
      b.wx -= kS * ey * tau; b.wy += kS * ex * tau;
      tl -= tau;
      if (tau < ts) return;
    }
    b.wx = -b.vy / R; b.wy = b.vx / R;
    if (tl > 0) {
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (v > 0) {
        const tr = v / aR, tau = tl < tr ? tl : tr, ex = b.vx / v, ey = b.vy / v;
        b.x += b.vx * tau - 0.5 * aR * ex * tau * tau; b.y += b.vy * tau - 0.5 * aR * ey * tau * tau;
        if (tau >= tr) { b.vx = 0; b.vy = 0; } else { b.vx -= aR * ex * tau; b.vy -= aR * ey * tau; }
        b.wx = -b.vy / R; b.wy = b.vx / R;
      }
    }
  }

  function collide(a, b) {
    let nx = b.x - a.x, ny = b.y - a.y; const d = Math.sqrt(nx * nx + ny * ny) || 1e-12; nx /= d; ny /= d;
    const rvx = a.vx - b.vx, rvy = a.vy - b.vy, vn = rvx * nx + rvy * ny;
    if (vn <= 0) return false;
    const jn = 0.5 * (1 + eB) * vn;
    const sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
    let tx = rvx - R * sz * ny, ty = rvy + R * sz * nx; const tz = R * (sx * ny - sy * nx);
    const tn = tx * nx + ty * ny; tx -= tn * nx; ty -= tn * ny;
    const ts = Math.sqrt(tx * tx + ty * ty + tz * tz);
    a.vx -= jn * nx; a.vy -= jn * ny; b.vx += jn * nx; b.vy += jn * ny;
    if (ts > 1e-9) {
      const mu = 9.951e-3 + 0.108 * Math.exp(-1.088 * ts);
      const jt = Math.min(mu * jn, ts / 7);
      const fx = -jt * tx / ts, fy = -jt * ty / ts, fz = -jt * tz / ts;
      a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
      const k = 2.5 / R, cx = ny * fz, cy = -nx * fz, cz = nx * fy - ny * fx;
      a.wx += k * cx; a.wy += k * cy; a.wz += k * cz;
      b.wx += k * cx; b.wy += k * cy; b.wz += k * cz;
    }
    return true;
  }

  function cushion(b, Nx, Ny) {
    const vn = b.vx * Nx + b.vy * Ny;
    const rx = -R * cA * Nx, ry = -R * cA * Ny, rz = R * sA;
    let sx = b.vx + (b.wy * rz - b.wz * ry), sy = b.vy + (b.wz * rx - b.wx * rz), sz = b.wx * ry - b.wy * rx;
    const ncx = cA * Nx, ncy = cA * Ny, ncz = -sA, sn = sx * ncx + sy * ncy + sz * ncz;
    sx -= sn * ncx; sy -= sn * ncy; sz -= sn * ncz;
    const jn = (1 + eC) * (-vn), P = jn / cA;
    b.vx += jn * Nx; b.vy += jn * Ny;
    const ss = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (ss > 1e-9) {
      const jt = Math.min(muC * P, ss / 3.5);
      const fx = -jt * sx / ss, fy = -jt * sy / ss, fz = -jt * sz / ss;
      b.vx += fx; b.vy += fy;
      const k = 2.5 / (R * R);
      b.wx += k * (ry * fz - rz * fy); b.wy += k * (rz * fx - rx * fz); b.wz += k * (rx * fy - ry * fx);
    }
  }

  function drop(b, pi) {
    b.on = false; b.pk = pi; b.dropT = t; b.vx = 0; b.vy = 0;
    res.pocketed.push({ id: b.id, pocket: pi, t: t });
    if (res.firstHit !== null) res.railAfterHit = true;
    if (wantEv) res.events.push({ t: t, type: 'pocket', ball: b.id, pocket: pi });
  }

  function bounds(b, dt) {
    for (let p = 0; p < 6; p++) {
      const pk = pockets[p], dx = b.x - pk.x, dy = b.y - pk.y;
      if (dx * dx + dy * dy < pk.r * pk.r) { drop(b, p); return; }
    }
    const axx = b.x < 0 ? -b.x : b.x, ayy = b.y < 0 ? -b.y : b.y;
    if (axx < hl - R && ayy < hw - R) return;
    if (axx > hl + 0.11 || ayy > hw + 0.11) {
      let best = 0, bd = 1e9;
      for (let p = 0; p < 6; p++) { const d = Math.hypot(b.x - pockets[p].x, b.y - pockets[p].y); if (d < bd) { bd = d; best = p; } }
      drop(b, best); return;
    }
    for (let s = 0; s < segs.length; s++) {
      const g = segs[s], ex = g.bx - g.ax, ey = g.by - g.ay;
      let u = ((b.x - g.ax) * ex + (b.y - g.ay) * ey) / (ex * ex + ey * ey);
      if (u < 0) u = 0; else if (u > 1) u = 1;
      const px = b.x - (g.ax + ex * u), py = b.y - (g.ay + ey * u), d2 = px * px + py * py;
      if (d2 >= R * R || d2 < 1e-18) continue;
      const d = Math.sqrt(d2), Nx = px / d, Ny = py / d, vn = b.vx * Nx + b.vy * Ny;
      if (vn >= 0) { b.x += Nx * (R - d); b.y += Ny * (R - d); continue; }
      let back = (R - d) / (-vn); if (back > dt) back = dt;
      b.x -= b.vx * back; b.y -= b.vy * back;
      cushion(b, Nx, Ny);
      b.x += b.vx * back; b.y += b.vy * back;
      if (res.firstHit !== null) { res.railAfterHit = true; if (b === cue) res.cueRails++; }
      else if (b === cue) res.cueRailsBefore++;
      if (wantEv) res.events.push({ t: t, type: 'rail', ball: b.id, x: b.x, y: b.y });
    }
  }

  const mov = new Uint8Array(n);
  let guard = 0, stop = false;
  while (t < tMax && guard++ < 600000 && !stop) {
    let vmax = 0, any = false;
    for (let i = 0; i < n; i++) {
      const b = B[i];
      if (!b.on) { mov[i] = 0; continue; }
      const v2 = b.vx * b.vx + b.vy * b.vy, ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u2 = ux * ux + uy * uy;
      const m = v2 > 0 || u2 > 1e-8;
      mov[i] = m ? 1 : 0;
      if (m) { any = true; const s = Math.sqrt(v2) + 0.3 * Math.sqrt(u2); if (s > vmax) vmax = s; }
    }
    if (!any) break;
    if (watch && (!watch.on || (watch.moved && watch !== cue && !mov[watch.i]))) break;
    let dt = STEP / vmax; if (dt < DT_MIN) dt = DT_MIN; else if (dt > DT_MAX) dt = DT_MAX;
    if (frames && t + dt > nextF - 1e-9) dt = Math.max(nextF - t, 1e-6);

    for (let i = 0; i < n; i++) {
      const b = B[i];
      if (!b.on) continue;
      if (b.wz !== 0) { const d = T.spinDecel * dt; b.wz = Math.abs(b.wz) <= d ? 0 : b.wz - (b.wz > 0 ? d : -d); }
      if (mov[i]) advance(b, dt);
    }
    for (let i = 0; i < n && !stop; i++) {
      const a = B[i]; if (!a.on) continue;
      for (let j = i + 1; j < n; j++) {
        if (!mov[i] && !mov[j]) continue;
        const b = B[j]; if (!b.on) continue;
        const dx = b.x - a.x; if (dx >= D || dx <= -D) continue;
        const dy = b.y - a.y, d2 = dx * dx + dy * dy; if (d2 >= D * D) continue;
        const wx = b.vx - a.vx, wy = b.vy - a.vy, dw = dx * wx + dy * wy, w2 = wx * wx + wy * wy;
        if (dw >= 0 || w2 < 1e-14) {
          const d = Math.sqrt(d2) || 1e-9, push = (D - d) / 2 + 1e-7;
          a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push;
          continue;
        }
        let s = (dw + Math.sqrt(dw * dw - w2 * (d2 - D * D))) / w2; if (s > dt) s = dt;
        a.x -= a.vx * s; a.y -= a.vy * s; b.x -= b.vx * s; b.y -= b.vy * s;
        const isPair = sp && ((a.id === sp[0] && b.id === sp[1]) || (a.id === sp[1] && b.id === sp[0]));
        let ev = null;
        if (wantEv || isPair) ev = { t: t + dt - s, type: 'bb', a: a.id, b: b.id, ax: a.x, ay: a.y, bx: b.x, by: b.y,
          avx0: a.vx, avy0: a.vy, awx0: a.wx, awy0: a.wy, awz0: a.wz, bvx0: b.vx, bvy0: b.vy };
        collide(a, b);
        if (ev) { ev.avx = a.vx; ev.avy = a.vy; ev.bvx = b.vx; ev.bvy = b.vy; ev.awx = a.wx; ev.awy = a.wy; ev.bwx = b.wx; ev.bwy = b.wy; if (wantEv) res.events.push(ev); }
        a.x += a.vx * s; a.y += a.vy * s; b.x += b.vx * s; b.y += b.vy * s;
        mov[i] = 1; mov[j] = 1; a.moved = true; b.moved = true;
        if (res.firstHit === null && (a === cue || b === cue)) { res.firstHit = a === cue ? b.id : a.id; res.hitT = t + dt - s; }
        if (isPair) { res.stopEvent = ev; stop = true; break; }
      }
    }
    if (stop) { t += dt; break; }
    for (let i = 0; i < n; i++) if (mov[i] && B[i].on) bounds(B[i], dt);
    t += dt;
    if (frames) {
      for (let i = 0; i < n; i++) {
        const b = B[i]; if (!b.on) continue;
        const w = Math.sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);
        if (w > 1e-6) qmulInto(b.q, b.wx / w, b.wy / w, b.wz / w, w * dt);
      }
      if (t >= nextF - 1e-9) { writeFrame(); nextF += res.fdt; }
    }
  }
  return finish();
}
