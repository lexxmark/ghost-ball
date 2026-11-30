/* Registry of games. To add one: write a module with the shape described in common.js, add it here, make sure
 * its family exists in core/presets.js and its ball set in core/ballsets.js and app/theme.js, and add its texts to
 * every catalogue in src/i18n. */
import { practice } from './practice.js';
import { eightBall } from './eightball.js';
import { nineBall } from './nineball.js';
import { snooker } from './snooker.js';
import { pyramid } from './pyramid.js';

const BY_MODE = { 8: eightBall, 9: nineBall, snooker, pyramid };
/** Menu order. 'drill' and 'scatter' are pool practice without rules. */
export const GAME_MODES = ['drill', 'prog-pool', 'scatter', '8', '9', 'snooker', 'prog-snooker', 'pyramid', 'prog-pyramid'];
/** Progressive drill modes and the table each one uses. */
const PROGRESSIVE_MODES = { 'prog-pool': 'pool', 'prog-snooker': 'snooker', 'prog-pyramid': 'pyramid' };
export const isProgressiveMode = (mode) => mode in PROGRESSIVE_MODES;
export function getGame(mode) { return PROGRESSIVE_MODES[mode] ? practiceGame(PROGRESSIVE_MODES[mode], true) : BY_MODE[mode] || practice; }
/** Rule-free play on a given kind of table (saved positions). */
export function practiceGame(family, progressive = false) { return { ...practice, family, ballSet: family, progressive }; }
/**
 * Is there anything left to play? 'over' when the game has ended (rack won or lost), 'empty' when no object ball is
 * left on the table, otherwise 'play'. A progressive drill always lays out its next attempt, and its lag drill uses the
 * cue ball alone, so it is always 'play'.
 */
export function tableStatus(game, state, balls) {
  if (!game || game.progressive) return 'play';
  if (state && state.over) return 'over';
  return balls.some((b) => b.on && b.id !== 0) ? 'play' : 'empty';
}
export const ALL_GAMES = [practice, eightBall, nineBall, snooker, pyramid];
export { headSpot, footSpot } from './common.js';
