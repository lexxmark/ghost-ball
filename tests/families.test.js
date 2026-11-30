import test from 'node:test';
import assert from 'node:assert/strict';
import { tableFromConfig, FAMILIES } from '../src/core/presets.js';
import { simulate } from '../src/core/simulate.js';
import { solveAim, solveCarom } from '../src/core/aim.js';
import { emptyBalls, placeBalls, encodePosition, decodePosition } from '../src/core/position.js';
import { BALL_SETS, SNOOKER } from '../src/core/ballsets.js';
import { snooker } from '../src/games/snooker.js';
import { pyramid } from '../src/games/pyramid.js';
import { DEG } from '../src/core/constants.js';

const report = (o) => ({ hit: true, firstBall: 1, potted: [], scratch: false, railAfterHit: true, called: null, calledMade: false, ...o });
const racked = (game, T) => placeBalls(T, emptyBalls(BALL_SETS[game.ballSet].count), game.rack(T), true);

test('each family builds a table with its own ball and tighter pockets than pool', () => {
  const pool = tableFromConfig({}, 'pool'), sn = tableFromConfig({}, 'snooker'), py = tableFromConfig({}, 'pyramid');
  assert.ok(Math.abs(sn.L - 3.569) < 1e-9 && Math.abs(sn.R - 0.02625) < 1e-9 && Math.abs(py.R - 0.034) < 1e-9 && Math.abs(pool.L - 1.9812) < 1e-9);
  assert.ok(py.mc - 2 * py.R < 0.006, 'a pyramid corner pocket is only millimetres wider than the ball');
  assert.ok(sn.mc - 2 * sn.R < pool.mc - 2 * pool.R);
  assert.ok(sn.segs.length > pool.segs.length, 'snooker jaws are rounded');
  assert.equal(tableFromConfig({ sizes: { snooker: '6' } }, 'snooker').L, FAMILIES.snooker.sizes[6]);
  for (const T of [pool, sn, py]) T.rails.forEach((r) => assert.ok(r.outline.length >= 4));
});
test('a ball rolled straight at any pocket drops, on every table', () => {
  for (const fam of ['pool', 'snooker', 'pyramid']) {
    const T = tableFromConfig({}, fam);
    T.pockets.forEach((p, i) => {
      const from = { id: 0, x: p.tx - p.ox * 0.5, y: p.ty - p.oy * 0.5 };
      const r = simulate(T, [from], { cueId: 0, phi: Math.atan2(p.oy, p.ox), speed: 1.5, a: 0, b: 0.4, elev: 0, squirt: 0 }, {});
      assert.ok(r.pocketed.some((q) => q.id === 0 && q.pocket === i), `${fam} pocket ${i}`);
    });
  }
});
test('tight pockets give narrower aim windows than pool for the same shot', () => {
  const win = (fam) => { const T = tableFromConfig({}, fam), p = T.pockets[3];
    const balls = placeBalls(T, emptyBalls(), [[0, p.tx - 1.2, p.ty - 0.9], [1, p.tx - 0.6, p.ty - 0.5]], true);
    return solveAim(T, balls, 0, [1], 3, { speed: 1.8, a: 0, b: 0.2, elev: 0.03, squirt: 0 }).margin; };
  const pool = win('pool'), py = win('pyramid');
  assert.ok(pool > 0 && py > 0 && py < pool * 0.6, `pool ${(pool / DEG).toFixed(2)} pyramid ${(py / DEG).toFixed(2)}`);
});
test('snooker: racks 21 object balls on their spots and scores red, colour, red', () => {
  const T = tableFromConfig({}, 'snooker'), balls = racked(snooker, T);
  assert.equal(balls.filter((b) => b.on).length, 21);
  assert.deepEqual([balls[19].x, balls[19].y], [0, 0]); assert.ok(balls[16].y < 0 && balls[17].y > 0, 'yellow right, green left, seen from baulk');
  let st = snooker.newState();
  assert.equal(snooker.legalFirst(st, balls).length, 15);
  let v = snooker.judge(st, balls, report({ firstBall: 3, potted: [3] }), T);
  assert.equal(v.state.score, 1); assert.equal(v.state.on, 'colour'); assert.equal(v.fouls.length, 0);
  balls[3].on = false;
  v = snooker.judge(v.state, balls, report({ firstBall: 21, potted: [21], called: { ball: 21, pocket: 3 }, calledMade: true }), T);
  assert.equal(v.state.score, 8); assert.equal(v.state.on, 'red'); assert.equal(v.respot[0][0], 21, 'the black goes back on its spot');
  assert.deepEqual(v.respot[0].slice(1), T.marks.spots[21]);
});
test('snooker: fouls cost at least four, the ball value if higher, and end the visit', () => {
  const T = tableFromConfig({}, 'snooker'), balls = racked(snooker, T), st = snooker.newState();
  let v = snooker.judge(st, balls, report({ firstBall: 21 }), T);
  assert.equal(v.state.given, 7); assert.equal(v.state.visits, 2); assert.equal(v.fouls.length, 1);
  v = snooker.judge(st, balls, report({ firstBall: 2, scratch: true }), T);
  assert.equal(v.state.given, 4); assert.ok(v.ballInHand); assert.equal(v.respot[0][0], 0, 'cue ball goes to the D');
  v = snooker.judge({ ...st, on: 'colour' }, balls, report({ firstBall: 19, potted: [19, 5], called: { ball: 19, pocket: 1 } }), T);
  assert.equal(v.state.given, 5, 'potting a red while on blue costs the blue'); assert.equal(v.state.score, 0);
});
test('snooker: the clearance runs yellow to black and ends the frame', () => {
  const T = tableFromConfig({}, 'snooker'), balls = racked(snooker, T);
  for (let id = 1; id <= 15; id++) balls[id].on = false;
  let st = { ...snooker.newState(), on: SNOOKER.YELLOW, score: 60 };
  for (let id = 16; id <= 21; id++) {
    assert.deepEqual(snooker.legalFirst(st, balls), [id]);
    const v = snooker.judge(st, balls, report({ firstBall: id, potted: [id] }), T);
    assert.equal(v.respot.length, 0); st = v.state; balls[id].on = false;
    assert.equal(v.over, id === 21 ? 'won' : null);
  }
  assert.equal(st.score, 60 + 27);
});
test('pyramid: object balls and cue-ball pots both score; fouls give a ball back; eight wins', () => {
  const T = tableFromConfig({}, 'pyramid'), balls = racked(pyramid, T); balls[0].on = true;
  let v = pyramid.judge(pyramid.newState(), balls, report({ firstBall: 4, potted: [4, 9] }), T);
  assert.equal(v.state.score, 2); assert.equal(v.turnEnds, false);
  v = pyramid.judge({ ...v.state }, balls, report({ firstBall: 6, scratch: true }), T);
  assert.equal(v.state.score, 3); assert.deepEqual(v.remove, [6]); assert.ok(v.ballInHand); assert.equal(v.fouls.length, 0);
  balls[4].on = false;
  const foul = pyramid.judge({ breakShot: false, score: 3, visits: 2, over: null }, balls, report({ hit: false, firstBall: null, scratch: true }), T);
  assert.equal(foul.state.score, 2); assert.equal(foul.respot[0][0], 4); assert.equal(foul.fouls.length, 1); assert.equal(foul.state.visits, 3);
  const win = pyramid.judge({ breakShot: false, score: 7, visits: 5, over: null }, balls, report({ firstBall: 2, potted: [2] }), T);
  assert.equal(win.over, 'won');
});
test('the cue-ball pot solver finds an aim that sends the cue ball in off another ball', () => {
  for (const fam of ['pool', 'pyramid']) {
    const T = tableFromConfig({}, fam), p = T.pockets[3];
    const ob = [p.tx - 0.16, p.ty - 0.34], cue = [ob[0] - 0.45, ob[1] - 0.22];
    const balls = placeBalls(T, emptyBalls(), [[0, cue[0], cue[1]], [1, ob[0], ob[1]]], true);
    const sp = { speed: 2.0, a: 0, b: 0.4, elev: 0.03, squirt: 0 }, s = solveCarom(T, balls, 0, 1, 3, sp);
    assert.ok(s.window, fam + ': has a window');
    const r = simulate(T, balls, { cueId: 0, phi: s.phi, ...sp }, {});
    assert.ok(r.firstHit === 1 && r.pocketed.some((q) => q.id === 0 && q.pocket === 3), fam + ': cue ball drops');
  }
});
test('position codes carry snooker ball ids', () => {
  const T = tableFromConfig({}, 'snooker'), b = placeBalls(T, emptyBalls(22), [[0, -1, 0.2], [21, 1.4, 0], [16, -1.0, -0.29]], true);
  const back = decodePosition(T, encodePosition(T, b));
  assert.deepEqual(back.map((e) => e[0]).sort((x, y) => x - y), [0, 16, 21]);
});
