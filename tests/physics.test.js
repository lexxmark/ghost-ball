import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTable } from '../src/core/table.js';
import { simulate } from '../src/core/simulate.js';
import { solveAim } from '../src/core/aim.js';
import { DEG } from '../src/core/constants.js';

const T = makeTable();
const sim = (balls, shot, o) => simulate(T, balls, { cueId: 0, a: 0, b: 0, elev: 0, squirt: 0, ...shot }, { events: true, frames: true, ...o });

function deflection(cutDeg, b, speed) {
  const cut = cutDeg * DEG, ob = { id: 1, x: 0.2, y: 0 };
  const g = { x: ob.x - 2 * T.R * Math.cos(cut), y: ob.y - 2 * T.R * Math.sin(cut) };
  const r = sim([{ id: 0, x: g.x - 0.5, y: g.y }, ob], { phi: 0, speed, b });
  const e = r.events.find((x) => x.type === 'bb');
  const next = r.events.find((x) => x.t > e.t + 1e-6 && (x.ball === 0 || x.a === 0 || x.b === 0));
  const k1 = Math.floor(Math.min(next ? next.t : r.t, e.t + 0.8) / r.fdt) - 1, k0 = k1 - 3;
  return Math.abs(Math.atan2(r.frames[k1][1] - r.frames[k0][1], r.frames[k1][0] - r.frames[k0][0])) / DEG;
}

test('a rolling cue ball leaves about 30 degrees off line', () => {
  for (const c of [20, 30, 40]) { const d = deflection(c, 0.4, 1.5); assert.ok(d > 27 && d < 36, `cut ${c}: ${d.toFixed(1)}`); }
});
test('a stunned cue ball leaves along the tangent line', () => {
  for (const c of [20, 30, 40]) { const d = deflection(c, -0.15, 3); assert.ok(Math.abs(d - (90 - c)) < 4, `cut ${c}: ${d.toFixed(1)}`); }
});
test('a rolling ball keeps about two thirds of its speed off a cushion', () => {
  const r = sim([{ id: 0, x: 0.4, y: 0 }], { phi: Math.PI / 2, speed: 1.5, b: 0.4 });
  const e = r.events.find((x) => x.type === 'rail'), k = Math.floor(e.t / r.fdt), f = r.frames;
  const ratio = -((f[k + 42][1] - f[k + 40][1]) / (f[k - 1][1] - f[k - 3][1]));
  assert.ok(ratio > 0.55 && ratio < 0.75, ratio.toFixed(2));
});
test('side spin: rebound, throw and swerve go the right way', () => {
  let r = sim([{ id: 0, x: 0.4, y: 0 }], { phi: Math.PI / 2, speed: 2, a: 0.4, b: 0.2 });
  assert.ok(r.final[0].x > 0.6, 'right side rebounds to the right');
  r = sim([{ id: 0, x: -0.5, y: 0 }, { id: 1, x: 0, y: 0 }], { phi: 0, speed: 1.5, a: 0.4 });
  const hit = r.events.find((x) => x.type === 'bb');
  assert.ok(Math.atan2(hit.bvy, hit.bvx) > 0.5 * DEG, 'right side throws the object ball left');
  r = sim([{ id: 0, x: -0.8, y: 0 }], { phi: 0, speed: 2, a: 0.4, elev: 10 * DEG });
  assert.ok(r.frames[60][1] < -0.01, 'raised cue with right side swerves right');
});
test('the simulation is deterministic', () => {
  const balls = [{ id: 0, x: -0.5, y: 0.1 }, { id: 1, x: 0.2, y: 0.12 }, { id: 2, x: 0.5, y: -0.2 }];
  const a = sim(balls, { phi: 0.03, speed: 3, a: 0.2, b: -0.1 }), b = sim(balls, { phi: 0.03, speed: 3, a: 0.2, b: -0.1 });
  assert.deepEqual(a.final.map((q) => [q.x, q.y, q.on]), b.final.map((q) => [q.x, q.y, q.on]));
});
test('the solver finds an aim that pots, with and without spin', () => {
  const p = T.pockets[3], ob = { id: 1, x: 0.5, y: 0.2 }, dx = p.tx - ob.x, dy = p.ty - ob.y, d = Math.hypot(dx, dy);
  const balls = [{ id: 0, x: ob.x - dx / d * 0.6, y: ob.y - dy / d * 0.6 }, ob];
  for (const tip of [{ a: 0, b: -0.25 }, { a: 0.3, b: 0.3 }, { a: -0.3, b: -0.4 }]) {
    const sp = { speed: 2.2, elev: 2 * DEG, squirt: 2.5, ...tip }, s = solveAim(T, balls, 0, [1], 3, sp);
    assert.ok(s.window, 'has a window');
    const r = simulate(T, balls, { cueId: 0, phi: s.phi, ...sp }, {});
    assert.ok(r.pocketed.some((q) => q.id === 1 && q.pocket === 3), `pots with tip ${JSON.stringify(tip)}`);
  }
});
