/* The three.js scene: table, balls, cue. Reads S, never changes game state. */
import { THREE } from './three.js';
import { S, cfg, emit, requestRender } from './store.js';
import { CLOTHS, BALL_COL, ballLook } from './theme.js';

export const canvas = document.querySelector('#gl');
export const stage = document.querySelector('#stage');
/** Graphics objects, filled in by initScene(). */
export const gfx = { renderer: null, scene: null, persp: null, ortho: null, camera: null,
  table: null, guides: null, overlay: null, balls: null, cue: null, floorMat: null, ballMesh: [], shadowMesh: [] };

/** @returns {boolean} false when WebGL or three.js is unavailable */
export function initScene() {
  if (!THREE) return false;
  try { gfx.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) { return false; }
  gfx.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  gfx.scene = new THREE.Scene();
  gfx.persp = new THREE.PerspectiveCamera(45, 1, 0.03, 40); gfx.persp.up.set(0, 0, 1);
  gfx.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 14);
  gfx.camera = gfx.ortho;
  gfx.scene.add(new THREE.AmbientLight(0xffffff, 0.62));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55); sun.position.set(0.3, -0.5, 3); gfx.scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.22); fill.position.set(-2, 2, 2); gfx.scene.add(fill);
  ['table', 'guides', 'overlay', 'balls'].forEach((k) => { gfx[k] = new THREE.Group(); gfx.scene.add(gfx[k]); });
  gfx.floorMat = new THREE.MeshLambertMaterial({ color: 0x222222 }); gfx.floorMat.keep = true;
  gfx.cue = buildCue(); gfx.scene.add(gfx.cue);
  return true;
}

function cssColor(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try { return new THREE.Color(v || '#20262c'); } catch (e) { return new THREE.Color('#20262c'); }
}
export function applyTheme() {
  gfx.scene.background = cssColor('--stage'); gfx.floorMat.color.copy(cssColor('--floor'));
  emit('theme'); requestRender();
}

/** Remove and dispose everything in a group. Materials marked `keep` are shared and survive. */
export function clearGroup(g) {
  while (g.children.length) {
    const m = g.children[g.children.length - 1]; g.remove(m);
    if (m.children && m.children.length) clearGroup(m);
    if (m.geometry) m.geometry.dispose();
    if (m.material && !m.material.keep) m.material.dispose();
  }
}
export function addMesh(group, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); group.add(m); return m;
}

/** Outline of the hole in the wooden frame: cushion backs joined by an arc round each pocket. */
function frameHole(T) {
  const pts = [], cb = T.cb, hl = T.hl, hw = T.hw;
  T.pockets.forEach((p) => {
    const rh = p.r + 0.004; let en, ex;
    if (p.kind === 'corner') {
      const lx = p.sx * (hl + cb), ly = p.sy * (hw + cb);
      const pa = [lx, p.y - p.sy * Math.sqrt(Math.max(0, rh * rh - (lx - p.x) * (lx - p.x)))];
      const pb = [p.x - p.sx * Math.sqrt(Math.max(0, rh * rh - (ly - p.y) * (ly - p.y))), ly];
      if (p.sx * p.sy > 0) { en = pa; ex = pb; } else { en = pb; ex = pa; }
    } else {
      const ly = p.sy * (hw + cb), dx = Math.sqrt(Math.max(0, rh * rh - (ly - p.y) * (ly - p.y)));
      en = [p.sy * dx, ly]; ex = [-p.sy * dx, ly];
    }
    const a1 = Math.atan2(en[1] - p.y, en[0] - p.x); let a2 = Math.atan2(ex[1] - p.y, ex[0] - p.x);
    if (a2 <= a1) a2 += 2 * Math.PI;
    for (let i = 0; i <= 18; i++) { const a = a1 + (a2 - a1) * i / 18; pts.push(new THREE.Vector2(p.x + rh * Math.cos(a), p.y + rh * Math.sin(a))); }
  });
  return pts;
}

export function buildTable() {
  const T = S.T, g = gfx.table; clearGroup(g);
  const st = CLOTHS[cfg.cloth] || CLOTHS.green, hl = T.hl, hw = T.hw, cb = T.cb, ow = 0.11, ox = hl + cb + ow, oy = hw + cb + ow;
  const clothM = new THREE.MeshLambertMaterial({ color: st.cloth });
  const cushM = new THREE.MeshLambertMaterial({ color: st.cushion });
  const woodM = new THREE.MeshLambertMaterial({ color: st.wood });
  const bodyM = new THREE.MeshLambertMaterial({ color: new THREE.Color(st.wood).multiplyScalar(0.7) });
  const darkM = new THREE.MeshBasicMaterial({ color: 0x050607 });
  const markM = new THREE.MeshBasicMaterial({ color: 0xe9e2cf });
  const spotM = new THREE.MeshBasicMaterial({ color: new THREE.Color(st.cloth).multiplyScalar(0.72) });
  addMesh(g, new THREE.PlaneGeometry(2 * ox - 0.02, 2 * oy - 0.02), darkM, 0, 0, -0.003);
  addMesh(g, new THREE.PlaneGeometry(2 * (hl + cb), 2 * (hw + cb)), clothM, 0, 0, 0);
  T.pockets.forEach((p) => addMesh(g, new THREE.CircleGeometry(p.r + 0.003, 40), darkM, p.x, p.y, 0.0008));
  // Spots and lines on the cloth: pool spots, the snooker baulk line and D, the pyramid baulk line.
  const marks = T.marks, lineM = new THREE.MeshBasicMaterial({ color: 0xf2efe2, transparent: true, opacity: 0.5, depthWrite: false });
  Object.keys(marks.spots).forEach((k) => addMesh(g, new THREE.CircleGeometry(0.006, 16), spotM, marks.spots[k][0], marks.spots[k][1], 0.0006));
  if (marks.baulkX != null) addMesh(g, new THREE.PlaneGeometry(0.003, 2 * hw), lineM, marks.baulkX, 0, 0.0005);
  if (marks.dRadius) addMesh(g, new THREE.RingGeometry(marks.dRadius - 0.0015, marks.dRadius + 0.0015, 48, 1, Math.PI / 2, Math.PI), lineM, marks.baulkX, 0, 0.0005);
  T.rails.forEach((r) => {
    const s = new THREE.Shape(); r.outline.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
    addMesh(g, new THREE.ExtrudeGeometry(s, { depth: 0.037, bevelEnabled: false }), cushM);
  });
  const sh = new THREE.Shape(), rr = 0.05;
  sh.moveTo(-ox + rr, -oy); sh.lineTo(ox - rr, -oy); sh.quadraticCurveTo(ox, -oy, ox, -oy + rr);
  sh.lineTo(ox, oy - rr); sh.quadraticCurveTo(ox, oy, ox - rr, oy);
  sh.lineTo(-ox + rr, oy); sh.quadraticCurveTo(-ox, oy, -ox, oy - rr);
  sh.lineTo(-ox, -oy + rr); sh.quadraticCurveTo(-ox, -oy, -ox + rr, -oy);
  sh.holes.push(new THREE.Path(frameHole(T)));
  addMesh(g, new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false, curveSegments: 6 }), woodM, 0, 0, -0.03);
  const dg = new THREE.CircleGeometry(0.0065, 14), dy = hw + cb + ow / 2, dx = hl + cb + ow / 2;
  if (marks.diamonds) {
    [1, 2, 3, 5, 6, 7].forEach((k) => [-1, 1].forEach((s) => addMesh(g, dg, markM, -hl + T.L * k / 8, s * dy, 0.0405)));
    [1, 2, 3].forEach((k) => [-1, 1].forEach((s) => addMesh(g, dg, markM, s * dx, -hw + T.W * k / 4, 0.0405)));
  }
  const slim = T.family === 'snooker' ? 0.8 : 1; gfx.cue.scale.set(slim, 1, slim); // a snooker cue has a finer tip
  addMesh(g, new THREE.BoxGeometry(2 * ox - 0.03, 2 * oy - 0.03, 0.2), bodyM, 0, 0, -0.13);
  const lg = new THREE.BoxGeometry(0.13, 0.13, 0.56);
  [-1, 1].forEach((sx) => [-1, 1].forEach((sy) => addMesh(g, lg, bodyM, sx * (ox - 0.22), sy * (oy - 0.16), -0.51)));
  addMesh(g, new THREE.PlaneGeometry(18, 18), gfx.floorMat, 0, 0, -0.79);
  requestRender();
}

/** Paint a ball's skin from its look (theme.js ballLook): wraps round the sphere, numbers on two sides. */
function ballTexture(look) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const disc = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  g.fillStyle = look.base; g.fillRect(0, 0, 256, 128);
  if (look.stripe) { g.fillStyle = look.stripe; g.fillRect(0, 32, 256, 64); }
  if (look.spots) { // so spin is visible
    g.fillStyle = look.spots; [0, 64, 128, 192, 256].forEach((x) => disc(x, 64, 9));
    g.fillRect(0, 0, 256, 8); g.fillRect(0, 120, 256, 8);
  }
  if (look.number != null) [64, 192].forEach((x) => {
    if (!look.bareNumber) { g.fillStyle = BALL_COL[0]; disc(x, 64, 16); }
    g.fillStyle = '#111'; g.font = 'bold ' + (look.bareNumber ? 26 : 21) + 'px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(look.number), x, 65.5);
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
/** One mesh per ball in S.balls, painted for the given ball set. */
export function buildBalls(set = 'pool') {
  const R = S.T.R; clearGroup(gfx.balls); gfx.ballMesh.length = 0; gfx.shadowMesh.length = 0;
  const geo = new THREE.SphereGeometry(R, 36, 24), sg = new THREE.CircleGeometry(R * 1.08, 24);
  const sm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
  for (let i = 0; i < S.balls.length; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: ballTexture(ballLook(set, i)), shininess: 110, specular: 0x555555 }));
    gfx.balls.add(m); gfx.ballMesh.push(m);
    const s = new THREE.Mesh(sg, sm); s.renderOrder = 2; gfx.balls.add(s); gfx.shadowMesh.push(s);
  }
}
export function showBall(i, x, y, z, q, vis) {
  const m = gfx.ballMesh[i], s = gfx.shadowMesh[i], R = S.T.R; m.visible = vis; s.visible = vis && z > -R * 0.5;
  if (!vis) return;
  m.position.set(x, y, R + z); m.quaternion.set(q[0], q[1], q[2], q[3]);
  s.position.set(x + 0.004, y - 0.004, 0.0022);
}
/** Draw the balls where S.balls says they are. */
export function syncBalls() { S.balls.forEach((b, i) => showBall(i, b.x, b.y, 0, b.q, b.on)); requestRender(); }

/** Draw one moment of a recorded shot. */
export function showFrame(sim, t) {
  const f = sim.frames, n = f.length; let i, j, u;
  if (t >= sim.t || n < 2) { i = j = n - 1; u = 0; }
  else {
    const k = t / sim.fdt; i = Math.min(n - 2, Math.floor(k)); j = i + 1;
    u = j === n - 1 ? Math.min(1, Math.max(0, (t - i * sim.fdt) / Math.max(1e-6, sim.t - i * sim.fdt))) : k - i;
  }
  const A = f[i], B = f[j], q = [0, 0, 0, 1];
  for (let b = 0; b < gfx.ballMesh.length; b++) {
    const k = b * 7, za = A[k + 2];
    if (za !== za) { showBall(b, 0, 0, 0, q, false); continue; }
    const zb = B[k + 2], ok = zb === zb;
    const x = ok ? A[k] + (B[k] - A[k]) * u : A[k], y = ok ? A[k + 1] + (B[k + 1] - A[k + 1]) * u : A[k + 1], z = ok ? za + (zb - za) * u : za;
    const sgn = A[k + 3] * B[k + 3] + A[k + 4] * B[k + 4] + A[k + 5] * B[k + 5] + A[k + 6] * B[k + 6] < 0 ? -1 : 1;
    let l = 0; for (let c = 0; c < 4; c++) { q[c] = A[k + 3 + c] + (sgn * B[k + 3 + c] - A[k + 3 + c]) * u; l += q[c] * q[c]; }
    l = Math.sqrt(l) || 1; for (let c = 0; c < 4; c++) q[c] /= l;
    showBall(b, x, y, z, q, true);
  }
  requestRender();
}

function buildCue() {
  const cue = new THREE.Group();
  // [length, radius at the tip end, radius at the butt end, colour]: tip, ferrule, shaft, butt
  const parts = [[0.012, 0.0062, 0.0062, 0x2b5f9e], [0.022, 0.0063, 0.0066, 0xf2efe6], [0.72, 0.0066, 0.0108, 0xd8b37a], [0.70, 0.0108, 0.0148, 0x2c1d19]];
  let y = 0;
  parts.forEach((p) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(p[1], p[2], p[0], 14), new THREE.MeshPhongMaterial({ color: p[3], shininess: 60 }));
    m.position.y = -(y + p[0] / 2); y += p[0]; cue.add(m);
  });
  return cue;
}
/** Lay the cue along the planned shot, tip just behind the contact point. */
export function placeCue() {
  const c = S.balls[0], plan = S.plan, cue = gfx.cue;
  if (S.phase !== 'plan' || !plan || plan.phi == null || !c.on) { cue.visible = false; return; }
  const a = S.shot.a, b = S.shot.b, el = plan.shot.elev, ph = plan.shot.phi, ce = Math.cos(el), se = Math.sin(el), fx = Math.cos(ph), fy = Math.sin(ph);
  const cx = ce * fx, cy = ce * fy, cz = -se, R = S.T.R, k = Math.sqrt(Math.max(0, 1 - a * a - b * b)), gap = 0.035;
  const px = c.x + R * (a * fy + b * se * fx - k * cx), py = c.y + R * (-a * fx + b * se * fy - k * cy), pz = R + R * (b * ce - k * cz);
  cue.position.set(px - cx * gap, py - cy * gap, pz - cz * gap);
  cue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(cx, cy, cz));
  cue.visible = true;
}
