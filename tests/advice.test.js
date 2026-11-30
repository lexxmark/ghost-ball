import test from 'node:test';
import assert from 'node:assert/strict';
import { tableFromConfig } from '../src/core/presets.js';
import { simulate } from '../src/core/simulate.js';
import { solveAim } from '../src/core/aim.js';
import { shotFacts } from '../src/core/shotfacts.js';
import { emptyBalls, placeBalls } from '../src/core/position.js';
import { lineUp } from '../src/core/setups.js';
import { adviseSteps, drain, replayWith } from '../src/core/advice.js';
import { adviceHtml } from '../src/coach/advice.js';
import { catalogues, setLanguage } from '../src/i18n/index.js';
import { DEG } from '../src/core/constants.js';

const T = tableFromConfig({}, 'pool');
/** Play a shot and build what the coach sees. */
function played(entries, sp, { chain = [1], pocket = 3, cbTarget = null, phi = null, aimOff = 0 } = {}) {
  const pre = placeBalls(T, emptyBalls(), entries, true), solve = pocket != null ? solveAim(T, pre, 0, chain, pocket, sp) : null;
  const shot = { cueId: 0, phi: (phi ?? solve.phi) + aimOff * DEG, ...sp };
  const sim = simulate(T, pre, shot, { events: true, frames: true }), target = pocket != null ? chain[chain.length - 1] : null;
  const facts = shotFacts(T, sim, { pre, chain, pocket, target, solve });
  return { pre, shot, chain, pocket, target, cbTarget, solve, facts, potCue: false };
}
const ok = (ctx, A) => { const r = replayWith(T, ctx, A.to); return r.made && !r.scratch && (!ctx.cbTarget || r.d <= ctx.cbTarget.r); };
const allText = [];
const words = (A, ctx) => { for (const id of Object.keys(catalogues)) { setLanguage(id); allText.push(adviceHtml(A, { facts: ctx.facts, target: ctx.target })); } setLanguage('en'); };

test('a missed pot gets the aim correction, and the corrected line pots', () => {
  const ob = [0.45, 0.2], u = lineUp(T, 3, ob, 0.6, 25), sp = { speed: 2.2, a: 0, b: 0.2, elev: 0.03, squirt: 2.5 };
  for (const off of [0.8, -0.8]) {
    const ctx = played([[0, ...u.cb], [1, ...ob]], sp, { aimOff: off }); assert.ok(!ctx.facts.made);
    const A = drain(adviseSteps(T, ctx));
    assert.equal(A.kind, 'aim'); assert.equal(Math.sign(A.err), Math.sign(off)); assert.ok(A.contactMm >= 1);
    const sim = simulate(T, ctx.pre, { ...ctx.shot, phi: A.phi }, {});
    assert.ok(sim.pocketed.some((p) => p.id === 1 && p.pocket === 3));
    words(A, ctx);
  }
  // fuller or thinner follows which side of the needed line the cue was
  const ctxA = played([[0, ...u.cb], [1, ...ob]], sp, { aimOff: 0.8 }), ctxB = played([[0, ...u.cb], [1, ...ob]], sp, { aimOff: -0.8 });
  assert.notEqual(drain(adviseSteps(T, ctxA)).thinner, drain(adviseSteps(T, ctxB)).thinner);
});
test('missing the position ring gets the smallest stroke change that reaches it', () => {
  const ob = [0.3, 0.15], u = lineUp(T, 3, ob, 0.35, 0), back = 0.4;
  const cbTarget = { x: u.g[0] - u.d[0] * back, y: u.g[1] - u.d[1] * back, r: 0.08 };
  const ctx = played([[0, ...u.cb], [1, ...ob]], { speed: 1.3, a: 0, b: -0.1, elev: 0.03, squirt: 2.5 }, { cbTarget });
  assert.ok(ctx.facts.made);
  const A = drain(adviseSteps(T, ctx));
  assert.equal(A.kind, 'stroke'); assert.equal(A.goal, 'ring'); assert.notEqual(A.change, 'closest'); assert.ok(ok(ctx, A));
  words(A, ctx);
});
test('a lag played at the wrong pace is fixed by speed alone', () => {
  const cbTarget = { x: -T.hl + 0.16, y: 0, r: 0.06 };
  const ctx = played([[0, -T.L / 4, 0]], { speed: 2.0, a: 0, b: 0, elev: 0.03, squirt: 0 }, { pocket: null, chain: [], phi: 0, cbTarget });
  const A = drain(adviseSteps(T, ctx));
  // 2.0 m/s goes down, back and up the table again; the fix is a softer stroke that comes back once
  assert.equal(A.change, 'speed'); assert.ok(A.to.v !== 2.0); assert.ok(ok(ctx, A));
  words(A, ctx);
});
test('a pot that scratches gets a change that keeps the cue ball out', () => {
  const p = T.pockets[3], n = Math.hypot(p.tx, p.ty), ob = [p.tx - p.tx / n * 0.15, p.ty - p.ty / n * 0.15], u = lineUp(T, 3, ob, 0.3, 0);
  const ctx = played([[0, ...u.cb], [1, ...ob]], { speed: 7, a: 0, b: 0.45, elev: 0.03, squirt: 2.5 });
  assert.ok(ctx.facts.made && ctx.facts.scratch, 'set-up should follow in');
  const A = drain(adviseSteps(T, ctx));
  assert.equal(A.goal, 'noScratch'); assert.ok(ok(ctx, A));
  words(A, ctx);
});
test('a clean pot gets nothing to change', () => {
  const ob = [0.45, 0.2], u = lineUp(T, 3, ob, 0.6, 15);
  const ctx = played([[0, ...u.cb], [1, ...ob]], { speed: 2.2, a: 0, b: 0.2, elev: 0.03, squirt: 2.5 });
  const A = drain(adviseSteps(T, ctx)); assert.equal(A.kind, 'good'); words(A, ctx);
});
test('the advice reads without gaps in every language', () => {
  assert.ok(allText.length >= 10);
  for (const h of allText) assert.ok(!h.includes('⟦') && !/\{\w+\}/.test(h), h);
});
