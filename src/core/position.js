/* Ball positions: creating, copying, finding room, and a compact text code. Pure, no DOM. */

/** A starting orientation so the numbers do not all face the same way. */
export function initialSpin(id) {
  const ax = id * 2.4, t = 0.35 + 0.25 * Math.sin(id * 1.7), s = Math.sin(t / 2);
  return [Math.cos(ax) * s, Math.sin(ax) * s, 0, Math.cos(t / 2)];
}
/** Sixteen balls indexed by id, all off the table. Id 0 is the cue ball. */
export function emptyBalls(count = 16) {
  return Array.from({ length: count }, (_, id) => ({ id, x: 0, y: 0, on: false, q: initialSpin(id) }));
}
export function cloneBalls(balls) {
  return balls.map((b) => ({ id: b.id, x: b.x, y: b.y, on: b.on, q: b.q ? b.q.slice() : [0, 0, 0, 1] }));
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
/** Nearest place to (x, y) where a ball fits without touching another. */
export function freeSpot(T, balls, x, y) {
  for (let k = 0; k < 600; k++) {
    const a = k * 2.399963, r = 0.012 * Math.sqrt(k);
    const px = clamp(x + r * Math.cos(a), -T.hl + T.R, T.hl - T.R), py = clamp(y + r * Math.sin(a), -T.hw + T.R, T.hw - T.R);
    if (balls.every((b) => !b.on || Math.hypot(b.x - px, b.y - py) > 2 * T.R + 0.001)) return [px, py];
  }
  return [x, y];
}
/** Put listed balls on the table: entries are [id, x, y]. Overlaps are nudged apart unless `exact` (racks, drills). */
export function placeBalls(T, balls, entries, exact = false) {
  entries.forEach(([id, x, y]) => {
    const b = balls[id]; if (!b) return;
    b.on = false;
    const p = exact ? [x, y] : freeSpot(T, balls, x, y); b.x = p[0]; b.y = p[1]; b.on = true;
  });
  return balls;
}

const mm = (v) => Math.max(0, Math.round(v * 1000)).toString(36).padStart(3, '0');
/** Text code for a position: lower-case letters and digits only. */
export function encodePosition(T, balls) {
  let s = 'gb1' + Math.round(T.L * 1000).toString(36).padStart(3, '0');
  balls.forEach((b) => { if (b.on) s += b.id.toString(36) + mm(b.x + T.hl) + mm(b.y + T.hw); });
  return s;
}
/** @returns {Array<[number, number, number]>|null} [id, x, y] entries scaled to this table, or null if the code is not valid */
export function decodePosition(T, code) {
  const m = /^gb1([0-9a-z]{3})((?:[0-9a-z][0-9a-z]{6})+)$/.exec(String(code || '').trim().toLowerCase());
  if (!m) return null;
  const L = parseInt(m[1], 36) / 1000; if (!(L > 0.5 && L < 6)) return null;
  const k = T.L / L, out = [], seen = {};
  for (let i = 0; i < m[2].length; i += 7) {
    const id = parseInt(m[2][i], 36); if (seen[id]) return null; seen[id] = true;
    const x = (parseInt(m[2].substr(i + 1, 3), 36) / 1000 - L / 2) * k, y = (parseInt(m[2].substr(i + 4, 3), 36) / 1000 - L / 4) * k;
    out.push([id, clamp(x, -T.hl + T.R, T.hl - T.R), clamp(y, -T.hw + T.R, T.hw - T.R)]);
  }
  return out;
}
