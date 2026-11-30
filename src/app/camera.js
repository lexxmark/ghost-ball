/* Views a player could really take up, plus the plan view from above; and turning screen taps into table points. */
import { THREE } from './three.js';
import { S, cfg, requestRender } from './store.js';
import { gfx, stage } from './scene.js';
import { DEG } from '../core/constants.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const EYE_STANDING = 0.87; // eye height above the cloth for a standing player, metres

function fitFov(vBase, hMin, asp) { return Math.min(96, Math.max(vBase, 2 * Math.atan(Math.tan(hMin * DEG / 2) / asp) / DEG)); }
/** Textbook sighting position: eyes over the cue, chin nearly on it, a little behind the bridge. */
export const SIGHT_EYE = { h: 0.12, side: 0, back: 0.72 };
const STAND_BACK = 1.15;   // standing: roughly where the grip hand is

/** Where the player is: the planned shot while planning, the shot just played afterwards (the player has not moved). */
function aimFrame() {
  const L = S.last, played = S.phase !== 'plan' && L, c = played ? L.pre[0] : S.balls[0], plan = played ? L.plan : S.plan;
  const ph = plan && plan.phi != null ? plan.phi : Math.atan2(-c.y, -c.x || 1e-6);
  const look = plan && plan.look ? plan.look : { x: c.x + Math.cos(ph) * 0.9, y: c.y + Math.sin(ph) * 0.9 };
  return { c, fx: Math.cos(ph), fy: Math.sin(ph), look, elev: plan && plan.shot ? plan.shot.elev : 0, reach: Math.max(0.4, Math.hypot(look.x - c.x, look.y - c.y)) };
}

export function updateCamera() {
  const T = S.T, w = stage.clientWidth || 1, h = stage.clientHeight || 1, asp = w / h, R = T.R, persp = gfx.persp, ortho = gfx.ortho;
  const mx = T.hl + T.cb + 0.11 + 0.05, my = T.hw + T.cb + 0.11 + 0.05;
  if (S.view === 'top') {
    // Leave room for the toolbars, then turn the table whichever way draws it larger.
    const usable = Math.max(0.5, (h - 164) / h), hL = Math.max(my / usable, mx / asp), hP = Math.max(mx / usable, my / asp);
    let hh; if (hL <= hP) { ortho.up.set(0, 1, 0); hh = hL; } else { ortho.up.set(1, 0, 0); hh = hP; }
    ortho.left = -hh * asp; ortho.right = hh * asp; ortho.top = hh; ortho.bottom = -hh;
    ortho.position.set(0, 0, 6); ortho.lookAt(0, 0, 0); ortho.updateProjectionMatrix();
    gfx.camera = ortho; S.worldPerPx = 2 * hh / h;
  } else {
    const f = aimFrame(), c = f.c; persp.aspect = asp;
    if (S.view === 'stand') {
      let out = 1e9;
      if (f.fx > 1e-6) out = Math.min(out, (c.x + mx) / f.fx); else if (f.fx < -1e-6) out = Math.min(out, (c.x - mx) / f.fx);
      if (f.fy > 1e-6) out = Math.min(out, (c.y + my) / f.fy); else if (f.fy < -1e-6) out = Math.min(out, (c.y - my) / f.fy);
      // Upright behind the cue. A player can lean a little over the rail, but cannot stand on the table.
      const back = Math.max(STAND_BACK, clamp(out, 0.2, 4) - 0.25);
      persp.position.set(c.x - f.fx * back, c.y - f.fy * back, EYE_STANDING);
      persp.fov = fitFov(44, 58, asp); persp.lookAt((c.x + f.look.x) / 2, (c.y + f.look.y) / 2, 0);
    } else if (S.view === 'sight' || S.view === 'mine') {
      // Down on the shot. The eye point is measured from the cue itself: `back` behind the tip, `h` above the
      // cue, `side` to the player's right. So it moves with side spin (the cue shifts) and rises with elevation.
      // Sight is the textbook position; "mine" is the player's own, saved in cfg.eye.
      const eye = S.view === 'mine' ? cfg.eye : SIGHT_EYE;
      const se = Math.sin(f.elev), ce = Math.cos(f.elev), a = S.shot.a, b = S.shot.b;
      const tipX = c.x + R * a * f.fy - R * f.fx, tipY = c.y - R * a * f.fx - R * f.fy, tipZ = R + R * b;
      const ex = tipX - f.fx * ce * eye.back, ey = tipY - f.fy * ce * eye.back, ez = tipZ + se * eye.back;
      persp.position.set(ex + se * f.fx * eye.h + f.fy * eye.side, ey + se * f.fy * eye.h - f.fx * eye.side, ez + ce * eye.h);
      persp.fov = fitFov(34, 44, asp); persp.lookAt(c.x + R * a * f.fy + f.fx * f.reach, c.y - R * a * f.fx + f.fy * f.reach, R);
    } else if (S.view === 'pocket') {
      const sel = S.sel, L = S.last;
      let p = sel.pocket != null ? T.pockets[sel.pocket] : null, b = sel.chain.length ? S.balls[sel.chain[sel.chain.length - 1]] : null;
      if (L && S.phase !== 'plan' && L.pocket != null && L.target != null) { p = T.pockets[L.pocket]; b = L.pre[L.target]; }
      if (!p) p = T.pockets[3];
      const bx = b ? b.x : 0, by = b ? b.y : 0;
      let dx = p.x - bx, dy = p.y - by; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      persp.position.set(p.x + dx * 0.5, p.y + dy * 0.5, 0.42);
      persp.fov = fitFov(34, 44, asp); persp.lookAt(bx, by, R);
    } else { // walk round the table
      persp.position.set((T.hl + 0.95) * Math.cos(S.walkA), (T.hw + 0.95) * Math.sin(S.walkA), S.walkH);
      persp.fov = fitFov(46, 72, asp); persp.lookAt(0, 0, -0.08);
    }
    persp.updateProjectionMatrix(); gfx.camera = persp; S.worldPerPx = 0.0035;
  }
  requestRender();
}

let ray = null, tmp = null;
/** Table point to stage pixels: [x, y, depth]. Depth above 1 means behind the camera. */
export function toScreen(x, y, z) {
  if (!tmp) tmp = new THREE.Vector3();
  tmp.set(x, y, z).project(gfx.camera);
  return [(tmp.x + 1) / 2 * stage.clientWidth, (1 - tmp.y) / 2 * stage.clientHeight, tmp.z];
}
/** Stage pixels to the point on the horizontal plane at height z, or null. */
export function pickPoint(px, py, z) {
  if (!ray) ray = new THREE.Raycaster();
  ray.setFromCamera({ x: px / stage.clientWidth * 2 - 1, y: -(py / stage.clientHeight) * 2 + 1 }, gfx.camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (Math.abs(d.z) < 1e-6) return null;
  const t = (z - o.z) / d.z; if (t <= 0) return null;
  return { x: o.x + d.x * t, y: o.y + d.y * t };
}
/** Nearest ball within `tol` pixels: {ball, d} or null. */
export function pickBall(px, py, tol, withCue) {
  let best = null, bd = tol;
  S.balls.forEach((b) => {
    if (!b.on || (!withCue && b.id === 0)) return;
    const s = toScreen(b.x, b.y, S.T.R); if (s[2] > 1) return;
    const d = Math.hypot(s[0] - px, s[1] - py); if (d < bd) { bd = d; best = b; }
  });
  return best ? { ball: best, d: bd } : null;
}
export function pickPocket(px, py, tol) {
  let best = -1, bd = tol;
  S.T.pockets.forEach((p, i) => {
    const s = toScreen(p.x, p.y, 0); if (s[2] > 1) return;
    const d = Math.hypot(s[0] - px, s[1] - py); if (d < bd) { bd = d; best = i; }
  });
  return best >= 0 ? { pocket: best, d: bd } : null;
}
