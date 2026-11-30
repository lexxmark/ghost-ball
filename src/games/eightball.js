import { msg } from '../core/message.js';
import { rackRows, baseFouls, ballMsg, inningsMsg, headSpot, footSpot } from './common.js';

const groupOf = (id) => (id === 8 ? 'eight' : id < 8 ? 'solids' : 'stripes');
const groupMsg = (group) => msg('group.' + group);
const left = (balls, group) => balls.filter((b) => b.on && b.id !== 0 && groupOf(b.id) === group).map((b) => b.id);

function legalFirst(state, balls) {
  if (state.breakShot) return null;
  if (!state.group) return balls.filter((b) => b.on && b.id !== 0 && b.id !== 8).map((b) => b.id);
  const mine = left(balls, state.group);
  return mine.length ? mine : [8];
}

/** 8-ball for one player: call ball and pocket, clear a group, then the 8. Innings count the visits you needed. */
export const eightBall = {
  id: '8', nameKey: 'game.8.name', rules: true, memo: 'memo.8', family: 'pool', ballSet: 'pool',
  opening: (T) => ({ cue: headSpot(T), aim: footSpot(T), speed: 8.5 }),
  rack: (T) => rackRows(T, [[1], [9, 2], [10, 8, 3], [11, 4, 12, 5], [6, 13, 14, 7, 15]]),
  newState: () => ({ breakShot: true, group: null, innings: 1, over: null }),
  legalFirst,
  status(state, balls) {
    if (state.over) return [state.over === 'won' ? msg('status.won', { innings: inningsMsg(state.innings) }) : msg('status.lost')];
    if (state.breakShot) return [msg('status.8.break')];
    const inning = msg('status.inning', { n: state.innings });
    if (!state.group) return [msg('status.8.open'), inning];
    const n = left(balls, state.group).length;
    return [n ? msg('status.8.group', { group: groupMsg(state.group), count: n }) : msg('status.8.onEight'), inning];
  },
  judge(state, before, r, T) {
    const s = { ...state }, legal = legalFirst(state, before), fouls = baseFouls(r), notes = [];
    const onEight = !!legal && legal.length === 1 && legal[0] === 8;
    if (r.hit && legal && !legal.includes(r.firstBall)) {
      fouls.push(onEight ? msg('foul.8.eightFirst') :
        state.group ? msg('foul.8.wrongGroup', { group: groupMsg(state.group), ball: ballMsg(r.firstBall) }) : msg('foul.8.openEight'));
    }
    let respot = [], over = null;
    if (r.potted.includes(8)) {
      if (state.breakShot) { respot = [[8, ...footSpot(T)]]; notes.push(msg('note.8.breakEight')); }
      else if (onEight && !fouls.length && r.calledMade && r.called.ball === 8) over = 'won';
      else over = 'lost';
    }
    if (!state.breakShot && !state.group && !fouls.length && r.calledMade && r.called.ball !== 8) {
      s.group = groupOf(r.called.ball); notes.push(msg('note.8.group', { group: groupMsg(s.group) }));
    }
    const keeps = !fouls.length && (state.breakShot ? r.potted.length > 0 : r.calledMade);
    if (over === 'won') notes.push(msg('note.won', { innings: inningsMsg(state.innings) }));
    else if (over === 'lost') notes.push(msg(onEight ? 'note.8.lostFoul' : 'note.8.lostEarly'));
    else if (!keeps) { s.innings = state.innings + 1; notes.push(msg(state.breakShot ? 'note.breakDry' : 'note.inningEnds')); }
    s.breakShot = false; s.over = over;
    return { state: s, fouls, notes, ballInHand: fouls.length > 0 && !over, respot, over, turnEnds: !keeps };
  }
};
