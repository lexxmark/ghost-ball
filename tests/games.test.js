import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTable } from '../src/core/table.js';
import { emptyBalls, placeBalls, encodePosition, decodePosition } from '../src/core/position.js';
import { DRILLS } from '../src/core/setups.js';
import { solveAim } from '../src/core/aim.js';
import { rankShots } from '../src/core/alternatives.js';
import { SKILLS } from '../src/core/presets.js';
import { eightBall } from '../src/games/eightball.js';
import { nineBall } from '../src/games/nineball.js';
import { getGame } from '../src/games/index.js';

const T = makeTable();
const J = (game, state, before, rep) => game.judge(state, before, rep, T);
const table = (ids) => { const b = emptyBalls(); ids.forEach((id, i) => { b[id].on = true; b[id].x = -0.8 + i * 0.1; }); return b; };
const report = (o) => ({ hit: true, firstBall: 1, potted: [], scratch: false, railAfterHit: true, called: null, calledMade: false, ...o });

test('racks have the right balls and do not overlap', () => {
  for (const g of [eightBall, nineBall]) {
    const rack = g.rack(T); assert.equal(rack.length, g === eightBall ? 15 : 9);
    for (let i = 0; i < rack.length; i++) for (let j = i + 1; j < rack.length; j++) assert.ok(Math.hypot(rack[i][1] - rack[j][1], rack[i][2] - rack[j][2]) >= 2 * T.R);
  }
});
test('8-ball: open table, group claimed by a called pot', () => {
  let s = { ...eightBall.newState(), breakShot: false };
  const balls = table([0, 1, 2, 8, 9, 10]);
  assert.deepEqual(eightBall.legalFirst(s, balls), [1, 2, 9, 10]);
  const v = J(eightBall, s, balls, report({ firstBall: 9, potted: [9], called: { ball: 9, pocket: 3 }, calledMade: true }));
  assert.equal(v.state.group, 'stripes'); assert.equal(v.fouls.length, 0); assert.equal(v.turnEnds, false);
});
test('8-ball: wrong group first is a foul with ball in hand', () => {
  const s = { breakShot: false, group: 'solids', innings: 2, over: null }, balls = table([0, 1, 8, 9]);
  const v = J(eightBall, s, balls, report({ firstBall: 9 }));
  assert.equal(v.fouls.length, 1); assert.ok(v.ballInHand); assert.equal(v.state.innings, 3);
});
test('8-ball: the 8 wins only when called after the group is cleared', () => {
  const s = { breakShot: false, group: 'solids', innings: 4, over: null };
  const win = J(eightBall, s, table([0, 8, 9]), report({ firstBall: 8, potted: [8], called: { ball: 8, pocket: 0 }, calledMade: true }));
  assert.equal(win.over, 'won');
  const early = J(eightBall, s, table([0, 1, 8, 9]), report({ firstBall: 1, potted: [8], called: { ball: 1, pocket: 0 }, calledMade: false }));
  assert.equal(early.over, 'lost');
  const onBreak = J(eightBall, eightBall.newState(), table([0, 1, 8, 9]), report({ potted: [8] }));
  assert.equal(onBreak.over, null); assert.equal(onBreak.respot[0][0], 8);
});
test('9-ball: lowest ball first, the 9 wins, a fouled 9 is respotted', () => {
  const s = { breakShot: false, innings: 1, over: null }, balls = table([0, 3, 5, 9]);
  assert.deepEqual(nineBall.legalFirst(s, balls), [3]);
  assert.equal(J(nineBall, s, balls, report({ firstBall: 3, potted: [9] })).over, 'won');
  const foul = J(nineBall, s, balls, report({ firstBall: 5, potted: [9] }));
  assert.equal(foul.over, null); assert.equal(foul.respot[0][0], 9); assert.ok(foul.ballInHand);
  assert.equal(J(nineBall, s, balls, report({ firstBall: 3 })).state.innings, 2);
});
test('practice modes share the practice game', () => {
  assert.equal(getGame('drill').id, 'practice'); assert.equal(getGame('8').id, '8'); assert.equal(getGame('9').id, '9');
});
test('position codes round-trip and scale to another table', () => {
  const b = placeBalls(T, emptyBalls(), [[0, -0.5, 0.1], [3, 0.25, -0.2], [15, 0.7, 0.3]]);
  const code = encodePosition(T, b); assert.match(code, /^[0-9a-z]+$/);
  const back = decodePosition(T, code); assert.equal(back.length, 3);
  back.forEach(([id, x, y]) => { assert.ok(Math.abs(x - b[id].x) < 0.001 && Math.abs(y - b[id].y) < 0.001); });
  const big = makeTable({ length: 2.54 }), scaled = decodePosition(big, code);
  assert.ok(Math.abs(scaled[1][1] - 0.25 * 2.54 / T.L) < 0.002);
  assert.equal(decodePosition(T, 'nonsense'), null);
});
test('every drill sets up inside the table and has an aim window', () => {
  for (const size of [1.9812, 2.54]) {
    const tb = makeTable({ length: size });
    DRILLS.forEach((d) => {
      const s = d.make(tb), balls = emptyBalls();
      Object.keys(s.balls).forEach((id) => { const b = balls[id]; b.x = s.balls[id][0]; b.y = s.balls[id][1]; b.on = true;
        assert.ok(Math.abs(b.x) <= tb.hl - tb.R + 1e-9 && Math.abs(b.y) <= tb.hw - tb.R + 1e-9, d.name + ' in bounds'); });
      const solve = solveAim(tb, balls, 0, s.chain, s.pocket, { speed: 2.2, a: 0, b: 0, elev: 0.03, squirt: 2.5 });
      assert.ok(solve.window, d.name + ' has a window');
    });
  }
});
test('shot ranking prefers the easy ball and respects the legal list', () => {
  const p = T.pockets[3];
  const balls = placeBalls(T, emptyBalls(), [[0, 0.3, 0.1], [1, p.tx - 0.25, p.ty - 0.2], [2, -0.8, -0.1]]);
  const all = rankShots(T, balls, { skill: SKILLS.beginner, trials: 30 });
  assert.ok(all.length >= 2); assert.equal(all[0].ball, 1); assert.equal(all[0].pocket, 3);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].pot >= all[i].pot);
  assert.ok(rankShots(T, balls, { skill: SKILLS.beginner, trials: 10, legal: [2] }).every((s) => s.ball === 2));
});

import { tableStatus, practiceGame } from '../src/games/index.js';
test('the table knows when there is nothing left to play', () => {
  const balls = emptyBalls(); balls[0].on = true;
  assert.equal(tableStatus(eightBall, eightBall.newState(), balls), 'empty', 'only the cue ball');
  balls[5].on = true;
  assert.equal(tableStatus(eightBall, eightBall.newState(), balls), 'play');
  assert.equal(tableStatus(nineBall, { ...nineBall.newState(), over: 'won' }, balls), 'over', 'a won rack is over even with balls left');
  assert.equal(tableStatus(eightBall, { ...eightBall.newState(), over: 'lost' }, balls), 'over');
  balls[5].on = false;
  assert.equal(tableStatus(practiceGame('pool', true), {}, balls), 'play', 'a progressive drill always lays out its next attempt');
});
