/* Colours for the table, balls and guide lines. Page colours live in styles.css. Cloth names: i18n 'cloth.<id>'. */
export const CLOTHS = {
  green: { cloth: 0x1f7a4d, cushion: 0x196a42, wood: 0x5b3722 },
  blue: { cloth: 0x2a73b8, cushion: 0x2364a2, wood: 0x33363b },
  burgundy: { cloth: 0x7d2434, cushion: 0x6b1d2b, wood: 0x2a2220 },
  grey: { cloth: 0x5f6b73, cushion: 0x525d64, wood: 0x1f2124 },
  camel: { cloth: 0xa98455, cushion: 0x957347, wood: 0x3a2a1e }
};
/** Index 0 is the cue ball, 1 to 8 the solids; stripes reuse 1 to 7. */
export const BALL_COL = ['#f5f2e8', '#f1c11c', '#1f55b8', '#d22d28', '#5d2c8a', '#e9761f', '#1d7d48', '#7c212d', '#151515'];
const SNOOKER_COL = { red: '#b3131b', 16: '#e6c619', 17: '#17703f', 18: '#6b3f1d', 19: '#1c4fae', 20: '#e58aa5', 21: '#141414' };
const SPIN_SPOTS = '#c4202b';
/**
 * How a ball is painted: { base, stripe?, number?, bareNumber?, spots? }. The cue ball carries spots, like a
 * practice ball, so its spin can be seen. Ball ids are described in core/ballsets.js.
 */
export function ballLook(set, id) {
  if (set === 'snooker') return id === 0 ? { base: BALL_COL[0], spots: SPIN_SPOTS } : { base: id <= 15 ? SNOOKER_COL.red : SNOOKER_COL[id] };
  if (set === 'pyramid') return id === 0 ? { base: '#d9a514', spots: '#7a1f1f' } : { base: '#f3ead6', number: id, bareNumber: true };
  if (id === 0) return { base: BALL_COL[0], spots: SPIN_SPOTS };
  const stripe = id > 8, col = BALL_COL[stripe ? id - 8 : id];
  return stripe ? { base: BALL_COL[0], stripe: col, number: id } : { base: col, number: id };
}
/** CSS background that suggests the ball, for small buttons. */
export const ballSwatch = (look) => (look.stripe ? 'linear-gradient(' + look.base + ' 22%,' + look.stripe + ' 22% 78%,' + look.base + ' 78%)' : look.base);
/** True when white text reads better than black on this ball. */
export function isDark(look) {
  const h = look.base.replace('#', ''), r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 120;
}
export const GUIDE = { aim: 0xffffff, ob: 0xffd166, target: 0xff6fae, guess: 0x8fd3ff, bad: 0xff5a4d };
