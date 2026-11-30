import { msg } from '../core/message.js';
import { ballMsg } from '../core/ballsets.js';
import { rackRows, visitsMsg } from './common.js';

const TARGET = 8; // balls needed to win

/** Dynamic (Nevsky) pyramid for one player. Any object ball potted counts; so does the cue ball when it drops
 *  after hitting an object ball, and then one object ball comes off the table. A foul gives one ball back.
 *  Simplification: after a cue-ball pot the trainer removes the ball that was played off; in a match you choose. */
export const pyramid = {
  id: 'pyramid', nameKey: 'game.pyramid.name', rules: true, memo: 'memo.pyramid', family: 'pyramid', ballSet: 'pyramid', cuePotCounts: true,
  rack: (T) => rackRows(T, [[1], [2, 3], [4, 5, 6], [7, 8, 9, 10], [11, 12, 13, 14, 15]]),
  opening: (T) => ({ cue: [-T.L / 4, 0], aim: [T.L / 4, 0], speed: 7 }),
  newState: () => ({ breakShot: true, score: 0, visits: 1, over: null }),
  legalFirst: () => null,
  status(state) {
    if (state.over) return [msg('py.status.done', { visits: visitsMsg(state.visits) })];
    const score = msg('py.status.score', { score: state.score, target: TARGET, n: state.visits });
    return state.breakShot ? [msg('py.status.break'), score] : [score];
  },
  judge(state, before, r, T) {
    const s = { ...state }, fouls = [], notes = [], respot = [], remove = [], far = [T.hl - T.R - 0.002, 0];
    if (!r.hit) fouls.push(msg(r.scratch ? 'py.foul.direct' : 'foul.noHit'));
    else if (!r.railAfterHit) fouls.push(msg('foul.noRail'));
    let gained = 0;
    if (fouls.length) {
      r.potted.forEach((id) => respot.push([id, far[0], far[1]]));
      if (r.potted.length) notes.push(msg('py.note.fouledPots'));
      const owed = before.find((b) => !b.on && b.id !== 0);
      if (state.score > 0 && owed) { s.score = state.score - 1; respot.push([owed.id, far[0], far[1]]); notes.push(msg('py.note.penalty')); }
      else notes.push(msg('py.note.penaltyNone'));
    } else {
      gained = r.potted.length;
      if (r.scratch) { // the cue ball dropped after contact: it scores by taking an object ball off the table
        const left = before.filter((b) => b.on && b.id !== 0 && !r.potted.includes(b.id)).map((b) => b.id);
        const off = left.includes(r.firstBall) ? r.firstBall : left[0];
        if (off != null) { remove.push(off); gained++; notes.push(msg('py.note.cuePot', { ball: ballMsg('pyramid', off) })); }
      }
      if (gained) { s.score = state.score + gained; notes.push(msg('py.note.scored', { count: gained })); }
    }
    let over = null;
    if (s.score >= TARGET) { over = 'won'; notes.push(msg('py.note.won', { visits: visitsMsg(state.visits) })); }
    else if (!gained) { s.visits = state.visits + 1; notes.push(msg('note.visitEnds')); }
    s.breakShot = false; s.over = over;
    return { state: s, fouls, notes, ballInHand: r.scratch && !over, respot, remove, over, turnEnds: gained === 0 };
  }
};
