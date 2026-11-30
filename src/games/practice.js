import { baseFouls } from './common.js';

/** No rules beyond the fouls every pool game shares. Used for drills and the open table. */
export const practice = {
  id: 'practice', nameKey: null, rules: false, memo: 'memo.common', family: 'pool', ballSet: 'pool',
  rack: () => null,
  newState: () => ({}),
  legalFirst: () => null,
  status: () => [],
  judge(state, before, report) {
    return { state, fouls: baseFouls(report), notes: [], ballInHand: false, respot: [], over: null, turnEnds: false };
  }
};
