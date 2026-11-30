/* Which balls a game is played with, and what they are called. Pure: names are messages, colours live in app/theme.js.
 * Id 0 is always the cue ball. Pool: 1 to 15. Snooker: 1 to 15 reds, then 16 yellow, 17 green, 18 brown, 19 blue,
 * 20 pink, 21 black. Pyramid: 1 to 15 white numbered balls. */
import { msg } from './message.js';

export const BALL_SETS = { pool: { count: 16 }, snooker: { count: 22 }, pyramid: { count: 16 } };
export const SNOOKER = {
  COLOURS: [16, 17, 18, 19, 20, 21], YELLOW: 16, BLACK: 21,
  isRed: (id) => id >= 1 && id <= 15,
  /** Points for potting it. */
  value: (id) => (id >= 16 ? id - 14 : id >= 1 ? 1 : 0)
};
/** "the cue ball", "the 3-ball", "a red", "the blue". */
export function ballMsg(set, id) {
  if (id === 0) return msg('ball.cue');
  if (set === 'snooker') return msg(SNOOKER.isRed(id) ? 'sn.ball.red' : 'sn.ball.' + id);
  return msg('ball.n', { n: id });
}
/** Short form for labels: "3-ball", "red", "blue". */
export function ballShortMsg(set, id) {
  if (id === 0) return msg('ball.cueShort');
  if (set === 'snooker') return msg(SNOOKER.isRed(id) ? 'sn.short.red' : 'sn.short.' + id);
  return msg('ball.short', { n: id });
}
