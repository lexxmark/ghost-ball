/* Small helpers that turn numbers into the words a player would use, in the current language. */
import { DEG } from '../core/constants.js';
import { SPEEDS } from '../core/presets.js';
import { ballMsg, ballShortMsg } from '../core/ballsets.js';
import { t, num, say } from '../i18n/index.js';

/** Whole degrees. */
export const d0 = (r) => Math.round(r / DEG);
/** Degrees to one decimal, sign dropped. */
export const d1 = (r) => num(Math.abs(r) / DEG, 1);
/** Degrees to two decimals. */
export const d2 = (r) => num(r / DEG, 2);
export const cm = (m) => (m < 0.005 ? t('unit.underCm') : t('unit.cm', { n: Math.round(m * 100) }));
export const pct = (x) => t('unit.pct', { n: Math.round(100 * x) });
/** `set` is the game's ball set (core/ballsets.js): it decides whether id 5 is "the 5-ball" or "a red". */
export const ballName = (id, set = 'pool') => say(ballMsg(set, id));
export const ballShort = (id, set = 'pool') => say(ballShortMsg(set, id));
export const shotLabel = (ball, pocket, set = 'pool') => t('shot.label', { ball: ballShort(ball, set), pocket: t('pocket.' + pocket) });

export function hitName(cut) {
  const f = 1 - Math.sin(cut);
  return t('hit.' + (cut < 3 * DEG ? 'straight' : f > 0.87 ? 'nearFull' : f > 0.62 ? 'threeQuarter' : f > 0.38 ? 'half' : f > 0.18 ? 'quarter' : 'thin'));
}
export function marginName(m) {
  const d = m / DEG;
  return t('margin.' + (d >= 1 ? 'wide' : d >= 0.5 ? 'comfortable' : d >= 0.25 ? 'moderate' : d >= 0.12 ? 'tight' : 'veryTight'));
}
export function speedName(v) {
  let best = SPEEDS[0];
  SPEEDS.forEach((s) => { if (Math.abs(Math.log(v / s[1])) < Math.abs(Math.log(v / best[1]))) best = s; });
  return t('speed.' + best[0]);
}
/** Tip offset as a share of the way to the miscue limit. */
export function tipText(a, b) {
  const parts = [], pa = Math.round(Math.abs(a) / 0.5 * 20) * 5, pb = Math.round(Math.abs(b) / 0.5 * 20) * 5;
  if (pb >= 5) parts.push(t(b > 0 ? 'tip.high' : 'tip.low', { p: pb }));
  if (pa >= 5) parts.push(t(a > 0 ? 'tip.right' : 'tip.left', { p: pa }));
  return parts.length ? parts.join(', ') : t('tip.centre');
}
