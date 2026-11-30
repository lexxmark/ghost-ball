/* Pointer input on the table: tapping to declare a shot, dragging balls, walking round, fine aiming. */
import { S, cfg, saveCfg, emit, invalidatePlan } from './store.js';
import { canvas, syncBalls } from './scene.js';
import { updateCamera, pickPoint, pickBall, pickPocket } from './camera.js';
import { drawOverlay } from './guides.js';
import { removeBall, turnCue, gearStep } from './session.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAP_SLOP = 6; // pixels a pointer may wander and still count as a tap
let ptr = null;

const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const inPlay = (p) => !!p && Math.abs(p.x) <= S.T.hl - S.T.R && Math.abs(p.y) <= S.T.hw - S.T.R;

function setFreeAim(x, y) {
  const T = S.T, p = pickPoint(x, y, T.R); if (!p) return;
  S.sel.free = { x: clamp(p.x, -T.hl - 0.1, T.hl + 0.1), y: clamp(p.y, -T.hw - 0.1, T.hw + 0.1) };
  S.sel.chain = []; S.sel.pocket = null; S.shot.aimOff = 0; invalidatePlan();
}
function dragBall(b, x, y) {
  const T = S.T, p = pickPoint(x, y, T.R); if (!p) return;
  const D = 2 * T.R + 0.0006, fit = (v, h) => clamp(v, -h + T.R, h - T.R);
  let nx = fit(p.x, T.hl), ny = fit(p.y, T.hw);
  for (let it = 0; it < 4; it++) S.balls.forEach((o) => { // slide round balls in the way
    if (!o.on || o === b) return; let dx = nx - o.x, dy = ny - o.y; const d = Math.hypot(dx, dy);
    if (d < D) { if (d < 1e-6) { dx = 1; dy = 0; } else { dx /= d; dy /= d; } nx = o.x + dx * D; ny = o.y + dy * D; }
  });
  nx = fit(nx, T.hl); ny = fit(ny, T.hw);
  if (S.balls.some((o) => o.on && o !== b && Math.hypot(nx - o.x, ny - o.y) < 2 * T.R)) return;
  b.x = nx; b.y = ny; syncBalls(); invalidatePlan();
}
/** A marker the player places and removes by tapping: the position target or the guess. */
function toggleMarker(key, x, y) {
  const p = pickPoint(x, y, 0), cur = S[key];
  if (cur && p && Math.hypot(p.x - cur.x, p.y - cur.y) < 0.07) S[key] = null;
  else if (inPlay(p)) S[key] = { x: p.x, y: p.y };
}
function tap(x, y, touch) {
  if (S.phase !== 'plan') return;
  const sel = S.sel;
  if (S.tool === 'pot') {
    const pb = pickBall(x, y, touch ? 32 : 18, false), pp = pickPocket(x, y, touch ? 40 : 26);
    if (pb && (!pp || pb.d <= pp.d)) {
      const id = pb.ball.id;
      if (S.comboOn && sel.chain.length && !sel.chain.includes(id) && sel.chain.length < 3) { sel.chain.push(id); S.comboOn = false; }
      else sel.chain = [id];
      sel.free = null; S.shot.aimOff = 0;
    } else if (pp) { sel.pocket = pp.pocket; sel.free = null; S.shot.aimOff = 0; }
  } else if (S.tool === 'pos') toggleMarker('cbTarget', x, y);
  else if (S.tool === 'guess') toggleMarker('guess', x, y);
  else if (S.tool === 'free') setFreeAim(x, y);
  S.overlay = null; drawOverlay(); emit('ui'); invalidatePlan();
}

function onDown(e) {
  if (ptr) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
  const [x, y] = local(e); ptr = { id: e.pointerId, x0: x, y0: y, x, y, moved: false, drag: null, touch: e.pointerType !== 'mouse' };
  if (S.phase === 'plan' && S.tool === 'move') { const pb = pickBall(x, y, ptr.touch ? 34 : 20, true); if (pb) ptr.drag = pb.ball; }
  e.preventDefault();
}
function onMove(e) {
  if (!ptr || e.pointerId !== ptr.id) return;
  const [x, y] = local(e), dx = x - ptr.x, dy = y - ptr.y, planning = S.phase === 'plan';
  if (Math.hypot(x - ptr.x0, y - ptr.y0) > TAP_SLOP) ptr.moved = true;
  if (ptr.drag) { if (ptr.moved) dragBall(ptr.drag, x, y); }
  else if (S.view === 'walk' && ptr.moved) { S.walkA -= dx * 0.006; S.walkH = clamp(S.walkH + dy * 0.004, 0.22, 1.05); updateCamera(); }
  else if (planning && S.tool === 'free' && S.view === 'top' && ptr.moved) setFreeAim(x, y);
  else if (S.view === 'sight' && ptr.moved && S.tool !== 'move') turnCue(-dx * gearStep() / 12); // swing the cue, as on the aim wheel
  else if (S.view === 'mine' && ptr.moved && S.tool !== 'move') { // move your head: sideways, up and down
    const e = cfg.eye; e.side = clamp(e.side + dx * 0.0012, -0.3, 0.3); e.h = clamp(e.h - dy * 0.002, 0.06, 0.85);
    ptr.eye = true; updateCamera();
  }
  ptr.x = x; ptr.y = y;
}
function onEnd(e) {
  if (!ptr || e.pointerId !== ptr.id) return;
  const p = ptr; ptr = null;
  if (p.eye) { S.eyeMoved = true; saveCfg(); emit('ui'); return; }
  if (p.drag) { if (p.moved && pickPocket(p.x, p.y, 22)) removeBall(p.drag.id); }
  else if (!p.moved && e.type === 'pointerup') tap(p.x, p.y, p.touch);
}

export function initInput() {
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onEnd); canvas.addEventListener('pointercancel', onEnd);
  canvas.addEventListener('wheel', (e) => { // in "my view" the mouse wheel moves the head back and forward along the cue
    if (S.view !== 'mine') return;
    cfg.eye.back = clamp(cfg.eye.back + e.deltaY * 0.0006, 0.35, 1.5); S.eyeMoved = true; saveCfg(); updateCamera(); e.preventDefault();
  }, { passive: false });
}
