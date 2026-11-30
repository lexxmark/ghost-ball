import { msg } from '../core/message.js';
import { rackRows, baseFouls, ballMsg, inningsMsg, headSpot, footSpot } from './common.js';

const lowest = (balls) => { for (let id = 1; id <= 9; id++) if (balls[id] && balls[id].on) return id; return null; };

/** 9-ball for one player: lowest ball first, anything that drops counts, the 9 wins. */
export const nineBall = {
  id: '9', nameKey: 'game.9.name', rules: true, memo: 'memo.9', family: 'pool', ballSet: 'pool',
  opening: (T) => ({ cue: headSpot(T), aim: footSpot(T), speed: 8.5 }),
  rack: (T) => rackRows(T, [[1], [2, 3], [4, 9, 5], [6, 7], [8]]),
  newState: () => ({ breakShot: true, innings: 1, over: null }),
  legalFirst(state, balls) { const lo = lowest(balls); return lo === null ? null : [lo]; },
  status(state, balls) {
    if (state.over) return [msg('status.won', { innings: inningsMsg(state.innings) })];
    const lo = lowest(balls), inning = msg('status.inning', { n: state.innings });
    if (state.breakShot) return [msg('status.9.break'), inning];
    return lo === null ? [inning] : [msg('status.9.hit', { ball: ballMsg(lo) }), inning];
  },
  judge(state, before, r, T) {
    const s = { ...state }, lo = lowest(before), fouls = baseFouls(r), notes = [];
    if (r.hit && lo !== null && r.firstBall !== lo) fouls.push(msg('foul.9.lowest', { ball: ballMsg(lo) }));
    let respot = [], over = null;
    if (r.potted.includes(9)) {
      if (fouls.length) { respot = [[9, ...footSpot(T)]]; notes.push(msg('note.9.respot')); }
      else over = 'won';
    }
    const keeps = !fouls.length && r.potted.length > 0;
    if (over === 'won') notes.push(msg('note.9.won', { innings: inningsMsg(state.innings) }));
    else if (!keeps) { s.innings = state.innings + 1; notes.push(msg('note.inningEnds')); }
    s.breakShot = false; s.over = over;
    return { state: s, fouls, notes, ballInHand: fouls.length > 0 && !over, respot, over, turnEnds: !keeps };
  }
};
