import { msg } from '../core/message.js';
import { ballMsg, SNOOKER } from '../core/ballsets.js';
import { visitsMsg } from './common.js';

const { isRed, value, COLOURS, YELLOW, BLACK } = SNOOKER;
const name = (id) => ballMsg('snooker', id);
const onTable = (balls, test) => balls.filter((b) => b.on && b.id !== 0 && test(b.id)).map((b) => b.id);

/** state.on is 'red', 'colour' (any colour, after a red) or the id of the colour due in the final clearance. */
function legalFirst(state, balls) {
  if (state.on === 'red') return onTable(balls, isRed);
  if (state.on === 'colour') return onTable(balls, (id) => !isRed(id));
  return state.on == null ? null : [state.on];
}

/** Snooker for one player: reds and colours, then the colours in order. Tracks score, break and visits.
 *  Not applied: free ball, the miss rule, touching ball, and the "highest free spot" rule for respotting. */
export const snooker = {
  id: 'snooker', nameKey: 'game.snooker.name', rules: true, memo: 'memo.snooker', family: 'snooker', ballSet: 'snooker',
  rack(T) {
    const m = T.marks.spots, out = [], dx = Math.sqrt(3) * T.R * 1.002, dy = 2 * T.R * 1.002, apex = m[20][0] + 2 * T.R + 0.003; let id = 1;
    for (let r = 0; r < 5; r++) for (let k = 0; k <= r; k++) out.push([id++, apex + r * dx, (k - r / 2) * dy]);
    COLOURS.forEach((c) => out.push([c, m[c][0], m[c][1]]));
    return out;
  },
  opening(T) { const m = T.marks; return { cue: [m.baulkX - 0.002, m.dRadius * 0.55], aim: [m.spots[20][0] + 2 * T.R + 4 * Math.sqrt(3) * T.R, 4.2 * T.R], speed: 3.5 }; },
  newState: () => ({ on: 'red', score: 0, run: 0, best: 0, given: 0, visits: 1, over: null }),
  legalFirst,
  status(state) {
    if (state.over) return [msg('sn.status.done', { score: state.score, visits: visitsMsg(state.visits), best: state.best })];
    const on = state.on === 'red' ? msg('sn.status.red') : state.on === 'colour' ? msg('sn.status.colour') : msg('sn.status.clear', { ball: name(state.on) });
    return [on, msg('sn.status.score', { score: state.score, run: state.run, best: state.best, n: state.visits })];
  },
  judge(state, before, r, T) {
    const s = { ...state }, fouls = [], notes = [], respot = [], legal = legalFirst(state, before), clearing = typeof state.on === 'number';
    // After a red the player nominates a colour: the ball they selected, or failing that the first ball hit.
    const nominated = state.on === 'colour' ? (r.called && !isRed(r.called.ball) && r.called.ball !== 0 ? r.called.ball : r.firstBall) : null;
    const onValue = state.on === 'red' ? 1 : clearing ? value(state.on) : nominated != null && !isRed(nominated) ? value(nominated) : 7;
    let penalty = 0;
    const foul = (m, points) => { fouls.push(m); penalty = Math.max(penalty, points, 4); };
    if (!r.hit) foul(msg('foul.noHit'), onValue);
    else if (!legal.includes(r.firstBall) || (nominated != null && r.firstBall !== nominated)) foul(msg('sn.foul.wrongFirst', { ball: name(r.firstBall) }), Math.max(onValue, value(r.firstBall)));
    if (r.scratch) foul(msg('sn.foul.inOff'), onValue);
    const wrong = r.potted.filter((id) => (state.on === 'red' ? !isRed(id) : clearing ? id !== state.on : id !== nominated));
    if (wrong.length) { const worst = wrong.reduce((a, b) => (value(b) > value(a) ? b : a)); foul(msg('sn.foul.wrongPot', { ball: name(worst) }), Math.max(onValue, value(worst))); }

    const points = fouls.length ? 0 : r.potted.reduce((sum, id) => sum + value(id), 0);
    r.potted.forEach((id) => { if (!isRed(id) && (!clearing || fouls.length || id !== state.on)) respot.push([id, ...T.marks.spots[id]]); });
    if (respot.length) notes.push(msg('sn.note.respot'));
    const redsLeft = onTable(before, isRed).length - r.potted.filter(isRed).length;
    let over = null;
    if (points > 0) {
      s.score = state.score + points; s.run = state.run + points; s.best = Math.max(state.best, s.run);
      if (state.on === 'red') s.on = 'colour';
      else if (state.on === 'colour') s.on = redsLeft > 0 ? 'red' : YELLOW;
      else if (state.on === BLACK) { s.on = null; over = 'won'; }
      else s.on = state.on + 1;
      notes.push(over ? msg('sn.note.done', { score: s.score }) : msg('sn.note.break', { run: s.run }));
    } else {
      s.run = 0; s.visits = state.visits + 1; s.given = state.given + penalty;
      s.on = clearing ? state.on : redsLeft > 0 ? 'red' : YELLOW;
      if (penalty) notes.push(msg('sn.note.penalty', { count: penalty }));
      notes.push(msg('note.visitEnds'));
    }
    if (r.scratch && !over) { respot.push([0, T.marks.baulkX - T.marks.dRadius * 0.4, 0]); notes.push(msg('sn.note.inHand')); }
    s.over = over;
    return { state: s, fouls, notes, ballInHand: r.scratch && !over, respot, over, turnEnds: points === 0 };
  }
};
