/* Table geometry and friction constants. Pure, no DOM. */
import { DEG } from './constants.js';

/** Rolling resistance by cloth condition. */
export const CLOTH_FRICTION = { slow: 0.0135, standard: 0.0105, fast: 0.0075 };

// Counter-clockwise from bottom-left. The index is the pocket's identity everywhere, including its name: i18n key 'pocket.<index>'.
const POCKET_ORDER = [[-1, -1], [0, -1], [1, -1], [1, 1], [0, 1], [-1, 1]];

/**
 * Build a table. Every dimension has a pool default, so a new game is a different spec, not new code.
 * Origin at the centre, x along the length, y across. Units are metres.
 * @param {object} [spec]
 * @param {number} [spec.length] playing length, cushion nose to nose
 * @param {number} [spec.width] playing width (default length / 2)
 * @param {number} [spec.ballRadius]
 * @param {number} [spec.cornerMouth] corner pocket opening, point to point
 * @param {number} [spec.sideMouth]
 * @param {number} [spec.cornerFacing] jaw cut angle in degrees (142 for pool)
 * @param {number} [spec.sideFacing]
 * @param {number} [spec.cornerHole] radius of the drop
 * @param {number} [spec.sideHole]
 * @param {number} [spec.cornerShelf] mouth line to the drop edge
 * @param {number} [spec.sideShelf]
 * @param {number} [spec.cornerJawRadius] rounding of the pocket points; 0 = sharp (pool)
 * @param {number} [spec.sideJawRadius]
 * @param {number} [spec.cushionDepth]
 * @param {number} [spec.slidingFriction] @param {number} [spec.rollingFriction]
 */
export function makeTable(spec = {}) {
  const L = spec.length ?? 1.9812, W = spec.width ?? L / 2, R = spec.ballRadius ?? 0.028575;
  const mc = spec.cornerMouth ?? 0.1143, ms = spec.sideMouth ?? mc + 0.0127;
  const fc = spec.cornerFacing ?? 142, fs = spec.sideFacing ?? 103;
  const rc = spec.cornerHole ?? 0.06, rs = spec.sideHole ?? 0.056;
  const shelfC = spec.cornerShelf ?? 0.028, shelfS = spec.sideShelf ?? 0.008;
  const cb = spec.cushionDepth ?? 0.047;
  const rjC = spec.cornerJawRadius ?? 0, rjS = spec.sideJawRadius ?? 0;
  const hl = L / 2, hw = W / 2, c = mc / Math.SQRT2;
  const segs = [], rails = [], pockets = [];

  /**
   * The jaw at one end of a cushion, as a polyline from the nose line into the pocket.
   * (px, py) is the pocket "point", where the nose line would meet the facing; (dx, dy) runs along the rail away
   * from the pocket; (ox, oy) points away from the table. With a jaw radius the point is rounded off (snooker).
   */
  function jaw(px, py, dx, dy, ox, oy, corner) {
    const ang = (corner ? fc : fs) * DEG, fl = corner ? 0.075 : 0.05, rj = corner ? rjC : rjS, pts = [];
    const fx = Math.cos(ang) * dx + Math.sin(ang) * ox, fy = Math.cos(ang) * dy + Math.sin(ang) * oy;
    if (rj > 0) {
      const turn = Math.PI - ang, tl = rj * Math.tan(turn / 2), cx = px + dx * tl + ox * rj, cy = py + dy * tl + oy * rj;
      const at = (a) => [cx + (-ox * Math.cos(a) + oy * Math.sin(a)) * rj, cy + (-oy * Math.cos(a) - ox * Math.sin(a)) * rj];
      const ex = px + fx * tl, ey = py + fy * tl, far = (q) => Math.hypot(q[0] - ex, q[1] - ey), sgn = far(at(turn)) < far(at(-turn)) ? 1 : -1;
      for (let k = 0; k <= 6; k++) pts.push(at(sgn * turn * k / 6));
      pts.push([px + fx * (tl + fl), py + fy * (tl + fl)]);
    } else pts.push([px, py], [px + fx * fl, py + fy * fl]);
    for (let k = 0; k < pts.length - 1; k++) segs.push({ ax: pts[k][0], ay: pts[k][1], bx: pts[k + 1][0], by: pts[k + 1][1] });
    return pts;
  }
  /** One cushion between pocket points a and b, with its two jaws. (ox, oy) points away from the table. */
  function addRail(ax, ay, bx, by, ox, oy, cornerA, cornerB) {
    const len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len;
    const ja = jaw(ax, ay, dx, dy, ox, oy, cornerA), jb = jaw(bx, by, -dx, -dy, ox, oy, cornerB);
    segs.push({ ax: ja[0][0], ay: ja[0][1], bx: jb[0][0], by: jb[0][1] });
    rails.push({ outline: ja.slice().reverse().concat(jb), ox, oy }); // polygon of the cushion, for drawing
  }
  addRail(-hl + c, -hw, -ms / 2, -hw, 0, -1, true, false);
  addRail(ms / 2, -hw, hl - c, -hw, 0, -1, false, true);
  addRail(-hl + c, hw, -ms / 2, hw, 0, 1, true, false);
  addRail(ms / 2, hw, hl - c, hw, 0, 1, false, true);
  addRail(-hl, -hw + c, -hl, hw - c, -1, 0, true, true);
  addRail(hl, -hw + c, hl, hw - c, 1, 0, true, true);

  POCKET_ORDER.forEach(([sx, sy]) => {
    if (sx !== 0) {
      const ox = sx / Math.SQRT2, oy = sy / Math.SQRT2;
      const mx = sx * hl - ox * mc / 2, my = sy * hw - oy * mc / 2;
      pockets.push({ kind: 'corner', sx, sy, ox, oy, mx, my, r: rc,
        x: mx + ox * (shelfC + rc), y: my + oy * (shelfC + rc), tx: mx + ox * 0.02, ty: my + oy * 0.02 });
    } else {
      pockets.push({ kind: 'side', sx: 0, sy, ox: 0, oy: sy, mx: 0, my: sy * hw, r: rs,
        x: 0, y: sy * (hw + shelfS + rs), tx: 0, ty: sy * (hw + 0.012) });
    }
  });

  const sinA = 0.3; // cushion nose contacts the ball this far above its centre, as a fraction of R
  return {
    L, W, hl, hw, R, mc, ms, cb, segs, rails, pockets,
    muS: spec.slidingFriction ?? 0.2, muR: spec.rollingFriction ?? CLOTH_FRICTION.standard, spinDecel: 10.9,
    eC: 0.85, muC: 0.2, sinA, cosA: Math.sqrt(1 - sinA * sinA), eB: 0.95
  };
}
