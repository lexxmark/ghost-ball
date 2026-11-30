/* Shared pieces for game rule modules. Pure, no DOM, no wording: text is returned as messages
 * (core/message.js) whose keys live in src/i18n.
 *
 * A game module is an object:
 *   id, nameKey       identity; nameKey is an i18n key or null
 *   family, ballSet   which table (core/presets.js FAMILIES) and which balls (core/ballsets.js)
 *   opening(T)        optional { cue: [x, y], aim: [x, y], speed } for the first shot of a rack
 *   cuePotCounts      true when the cue ball may be potted off another ball (pyramid)
 *   rules             true when the game restricts shots and can end
 *   memo              i18n key of { title, points[] } shown in the rules dialog
 *   rack(T)           [id, x, y] entries for the opening position, or null
 *   newState()        fresh game state (plain data, safe to copy with spread)
 *   legalFirst(state, balls)   ids the cue ball may hit first, or null for any
 *   status(state, balls)       messages describing where the player stands
 *   judge(state, before, report, T) -> Verdict, without mutating state
 *
 * report (what happened): { hit, firstBall, potted[], scratch, railAfterHit, called: {ball, pocket} | null, calledMade }
 * Verdict: { state, fouls: Message[], notes: Message[], ballInHand, respot: [id, x, y][], remove?: id[],
 *            over: null | 'won' | 'lost', turnEnds }
 */
import { msg } from '../core/message.js';
import { ballMsg as setBallMsg } from '../core/ballsets.js';

/** Pool ball names. */
export const ballMsg = (id) => setBallMsg('pool', id);

/** Positions for rows of balls behind the foot spot: rows[0] is the apex. */
export function rackRows(T, rows) {
  const out = [], dx = Math.sqrt(3) * T.R * 1.002, dy = 2 * T.R * 1.002;
  rows.forEach((row, r) => row.forEach((id, k) => out.push([id, T.L / 4 + r * dx, (k - (row.length - 1) / 2) * dy])));
  return out;
}
export const headSpot = (T) => [-T.L / 4, 0];
export const footSpot = (T) => [T.L / 4, 0];
export const visitsMsg = (n) => msg('count.visits', { count: n });
export const inningsMsg = (n) => msg('count.innings', { count: n });

/** Fouls common to every pool game. */
export function baseFouls(report) {
  const fouls = [];
  if (report.scratch) fouls.push(msg('foul.scratch'));
  if (!report.hit) fouls.push(msg('foul.noHit'));
  else if (!report.railAfterHit) fouls.push(msg('foul.noRail'));
  return fouls;
}
