/* Lines and markers drawn on the cloth: selections, aim, predicted paths, trails, coach overlays. */
import { THREE } from './three.js';
import { S, cfg, requestRender } from './store.js';
import { gfx, clearGroup } from './scene.js';
import { GUIDE } from './theme.js';
import { firstCueHit } from '../core/shotfacts.js';

function flat(group, geo, color, opacity, x, y, z) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.renderOrder = 1; group.add(m); return m;
}
/** A flat strip along a polyline of [x, y] points. `dash` is the dash length in metres, 0 for solid. */
function ribbon(group, pts, w, color, opacity, dash = 0) {
  const pos = [], h = w / 2; let acc = 0;
  const quad = (ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-7) return;
    const nx = -dy / l * h, ny = dx / l * h;
    pos.push(ax + nx, ay + ny, 0, ax - nx, ay - ny, 0, bx + nx, by + ny, 0, bx + nx, by + ny, 0, ax - nx, ay - ny, 0, bx - nx, by - ny, 0);
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], ay = pts[i][1], bx = pts[i + 1][0], by = pts[i + 1][1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
    if (l < 1e-7) continue;
    if (!dash) { quad(ax, ay, bx, by); continue; }
    let s = 0;
    while (s < l - 1e-9) {
      const ph = (acc + s) % (2 * dash), lit = ph < dash, seg = Math.max(1e-5, Math.min(l - s, (lit ? dash : 2 * dash) - ph));
      if (lit) quad(ax + dx / l * s, ay + dy / l * s, ax + dx / l * (s + seg), ay + dy / l * (s + seg));
      s += seg;
    }
    acc += l;
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return flat(group, g, color, opacity, 0, 0, 0.0016);
}
const ring = (group, x, y, r, w, color, opacity) => flat(group, new THREE.RingGeometry(r, r + w, 40), color, opacity, x, y, 0.0019);
const dot = (group, x, y, r, color, opacity) => flat(group, new THREE.CircleGeometry(r, 20), color, opacity, x, y, 0.002);

/** Where ball `id` went between two times of a recorded shot, as [x, y] points. Stops when it drops. */
export function pathOf(sim, id, t0, t1) {
  const pts = [], f = sim.frames, k0 = Math.max(0, Math.ceil(t0 / sim.fdt));
  let k1 = Math.min(f.length - 2, Math.floor(t1 / sim.fdt)); if (t1 >= sim.t - 1e-9) k1 = f.length - 1;
  for (let k = k0; k <= k1; k++) { const z = f[k][id * 7 + 2]; if (z !== z || z < 0) break; pts.push([f[k][id * 7], f[k][id * 7 + 1]]); }
  return pts;
}
/** Line width in metres that stays visible in the current view. */
export function lineWidth() { return Math.max(0.006, 1.9 * S.worldPerPx); }

export function updateGuides() {
  const g = gfx.guides, T = S.T, R = T.R, w = lineWidth(), sel = S.sel, plan = S.plan, L = S.last;
  clearGroup(g);
  if (S.cbTarget) { ring(g, S.cbTarget.x, S.cbTarget.y, S.cbTarget.r || 0.1, w, GUIDE.target, 0.85); dot(g, S.cbTarget.x, S.cbTarget.y, w * 1.2, GUIDE.target, 0.9); }
  if (S.guess) { ring(g, S.guess.x, S.guess.y, R * 1.1, w, GUIDE.guess, 0.95); dot(g, S.guess.x, S.guess.y, w, GUIDE.guess, 0.95); }
  if (S.phase === 'debrief' && L) { // trails of what happened
    const sim = L.sim, shown = {};
    ribbon(g, pathOf(sim, 0, 0, sim.t), w * 0.8, GUIDE.aim, 0.8);
    (L.chain.length ? L.chain : (sim.firstHit != null ? [sim.firstHit] : [])).forEach((id) => {
      if (shown[id]) return; shown[id] = 1; ribbon(g, pathOf(sim, id, 0, sim.t), w * 0.8, GUIDE.ob, 0.8);
    });
    if (L.pocket != null) { const p = T.pockets[L.pocket]; ring(g, p.x, p.y, p.r + 0.006, w, GUIDE.ob, 0.8); }
  }
  if (S.phase !== 'plan') { requestRender(); return; }
  sel.chain.forEach((id) => { const b = S.balls[id]; ring(g, b.x, b.y, R * 1.22, w, GUIDE.ob, 0.95); });
  if (sel.pocket != null) { const p = T.pockets[sel.pocket]; ring(g, p.x, p.y, p.r + 0.006, w, GUIDE.ob, 0.95); }
  // A scored drill is played as at the table: no lines at all, only the cue.
  const assist = S.game.progressive ? 'none' : cfg.assist === 'predict' ? 'aim' : cfg.assist;
  if (plan && plan.phi != null && assist !== 'none') {
    const sim = plan.sim, hit = firstCueHit(sim), firstRail = sim.events.find((e) => e.type === 'rail' && e.ball === 0);
    let pts;
    if (hit) { pts = pathOf(sim, 0, 0, hit.t - 1e-6); pts.push([hit.ax, hit.ay]); }
    else pts = pathOf(sim, 0, 0, firstRail && assist !== 'full' ? firstRail.t : sim.t);
    ribbon(g, pts, w, GUIDE.aim, 0.9, hit ? 0 : 0.03);
    if (hit) { // the ghost ball: where the cue ball will be at contact
      const ghost = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }));
      ghost.position.set(hit.ax, hit.ay, R); g.add(ghost);
      ring(g, hit.ax, hit.ay, R - w * 0.6, w * 0.6, GUIDE.aim, 0.8);
    }
    if (plan.carom) { // the cue ball is the one going in: show its line from the contact to the pocket
      if (hit) ribbon(g, [[hit.ax, hit.ay], [T.pockets[sel.pocket].tx, T.pockets[sel.pocket].ty]], w * 0.7, GUIDE.ob, 0.5);
    } else if (plan.mode === 'pot') {
      const gs = plan.solve.geo.ghosts, p = T.pockets[sel.pocket];
      sel.chain.forEach((id, i) => {
        const b = S.balls[id], to = i === sel.chain.length - 1 ? [p.tx, p.ty] : [gs[i + 1].x, gs[i + 1].y];
        ribbon(g, [[b.x, b.y], to], w * 0.7, GUIDE.ob, 0.5);
      });
    }
    if (assist === 'full' && hit) {
      ribbon(g, [[hit.ax, hit.ay]].concat(pathOf(sim, 0, hit.t + 1e-6, sim.t)), w, GUIDE.aim, 0.8, 0.028);
      const fin = sim.final[0], pk = sim.pocketed.find((q) => q.id === 0);
      if (fin.on) ring(g, fin.x, fin.y, R, w * 0.7, GUIDE.aim, 0.85);
      else if (pk) { const p = T.pockets[pk.pocket]; ring(g, p.x, p.y, p.r * 0.6, w * 1.2, S.game.cuePotCounts ? GUIDE.ob : GUIDE.bad, 0.95); } // a scratch, unless the game lets the cue ball score
      ribbon(g, pathOf(sim, hit.b, hit.t, sim.t), w * 0.8, GUIDE.ob, 0.85, 0.028);
    }
  }
  requestRender();
}

/** Coach drawings from S.overlay: { paths: [{pts, color, dash, end}], dots: [[x, y, potted]] }. */
export function drawOverlay() {
  const g = gfx.overlay, o = S.overlay, w = lineWidth(); clearGroup(g);
  if (o) {
    (o.paths || []).forEach((p) => { ribbon(g, p.pts, w, p.color, 0.9, p.dash || 0); if (p.end) ring(g, p.end[0], p.end[1], S.T.R, w * 0.8, p.color, 0.95); });
    (o.dots || []).forEach((d) => dot(g, d[0], d[1], Math.max(0.009, w * 1.1), d[2] ? 0xffffff : GUIDE.bad, d[2] ? 0.5 : 0.6));
  }
  requestRender();
}
