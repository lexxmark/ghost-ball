import test from 'node:test';
import assert from 'node:assert/strict';
import { tableFromConfig } from '../src/core/presets.js';
import { simulate } from '../src/core/simulate.js';
import { emptyBalls, placeBalls } from '../src/core/position.js';
import { solveAim } from '../src/core/aim.js';
import { PROGRESSIVE, attemptMade, startRun, recordAttempt, LEVELS, ATTEMPTS } from '../src/core/progressive.js';

const FAMILIES = ['pool', 'snooker', 'pyramid'], TEST_LEVELS = [1, 4, 7, 10];
const layout = (T, setup) => placeBalls(T, emptyBalls(), Object.keys(setup.balls).map((id) => [+id, ...setup.balls[id]]), true);
const inside = (T, p) => Math.abs(p[0]) <= T.hl - T.R + 1e-9 && Math.abs(p[1]) <= T.hw - T.R + 1e-9;

/** Search for a stroke that meets the drill: for each tip height, bisect the speed on the drill's main line. */
function findSolution(T, drill, setup) {
  const balls = layout(T, setup), tryShot = (v, b) => {
    if (drill.kind === 'lag') return simulate(T, balls, { cueId: 0, phi: Math.atan2(setup.aim[1] - setup.balls[0][1], setup.aim[0] - setup.balls[0][0]), speed: v, a: 0, b, elev: 0.03, squirt: 0 }, {});
    // aim at the middle of the pot window, as a careful player would: pyramid windows are only hundredths of a degree
    const sp = { speed: v, a: 0, b, elev: 0.03, squirt: 0 }, aim = solveAim(T, balls, 0, [1], 3, sp);
    return simulate(T, balls, { cueId: 0, phi: aim.window ? aim.phi : aim.phiComp, ...sp }, {});
  };
  const along = (sim) => { const c = sim.final[0]; return (c.x - setup.target[0]) * setup.axis[0] + (c.y - setup.target[1]) * setup.axis[1]; };
  for (const b of [0.2, 0.4, 0, -0.2, -0.35, -0.5, 0.5, -0.1]) {
    if (!setup.target) { for (const v of [1.8, 3, 1.2, 4.5]) if (attemptMade(drill, setup, tryShot(v, b))) return { v, b }; continue; }
    const grid = [0.5, 0.8, 1.2, 1.7, 2.3, 3, 4, 5.2, 6.5, 8.5];
    let prev = null;
    for (const v of grid) {
      const sim = tryShot(v, b); if (attemptMade(drill, setup, sim)) return { v, b };
      const f = sim.final[0].on ? along(sim) : null;
      if (prev && f !== null && prev.f !== null && Math.sign(f) !== Math.sign(prev.f)) {
        let lo = prev.v, hi = v, flo = prev.f;
        for (let k = 0; k < 22; k++) {
          const m = (lo + hi) / 2, s = tryShot(m, b); if (attemptMade(drill, setup, s)) return { v: m, b };
          const fm = s.final[0].on ? along(s) : null; if (fm === null) break;
          if (Math.sign(fm) === Math.sign(flo)) { lo = m; flo = fm; } else hi = m;
        }
      }
      prev = { v, f };
    }
  }
  return null;
}

for (const fam of FAMILIES) {
  test(`every progressive drill can be made at every level on the ${fam} table`, () => {
    const T = tableFromConfig({}, fam);
    for (const drill of PROGRESSIVE) for (const lv of TEST_LEVELS) {
      const setup = drill.make(T, lv), where = `${fam} ${drill.id} level ${lv}`;
      Object.values(setup.balls).forEach((p) => assert.ok(inside(T, p), where + ': ball on the table'));
      if (setup.target) assert.ok(inside(T, setup.target), where + ': target on the table');
      const ids = Object.keys(setup.balls);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const a = setup.balls[ids[i]], b = setup.balls[ids[j]]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 2 * T.R, where + ': balls apart');
      }
      assert.ok(findSolution(T, drill, setup), where + ': no stroke meets the drill');
    }
  });
}
test('drills get harder with the level', () => {
  const T = tableFromConfig({}, 'pool'), get = (id, lv) => PROGRESSIVE.find((d) => d.id === id).make(T, lv);
  assert.ok(get('cut', 10).params.cut > get('cut', 1).params.cut);
  assert.ok(get('long', 10).params.d > get('long', 1).params.d && get('stop', 10).params.d > get('stop', 1).params.d);
  assert.ok(get('draw', 10).params.back > get('draw', 1).params.back && get('follow', 10).params.fwd > get('follow', 1).params.fwd);
  assert.ok(get('lag', 10).radius < get('lag', 1).radius);
});
test('a run moves up on a make, down on a miss, scores the levels made and ends after ten attempts', () => {
  let r = startRun(3);
  r = recordAttempt(r, true); assert.deepEqual([r.level, r.score, r.attempt], [4, 3, 2]);
  r = recordAttempt(r, false); assert.deepEqual([r.level, r.score], [3, 3]);
  for (let i = 0; i < 20; i++) r = recordAttempt(r, true);
  assert.ok(r.done); assert.equal(r.log.length, ATTEMPTS); assert.equal(r.level, Math.min(LEVELS, 3 + 9));
  assert.equal(recordAttempt(startRun(1), false).level, 1, 'never below level 1');
  assert.equal(recordAttempt(startRun(LEVELS), true).level, LEVELS, 'never above the top level');
  assert.equal(startRun(0).level, 1); assert.equal(startRun(99).level, LEVELS);
});
