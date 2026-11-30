/* Equipment and difficulty choices. Data only; display names are i18n keys ('opt.pockets.<id>', 'opt.cue.<id>',
 * 'opt.skill.<id>', 'speed.<id>', 'opt.size' with the length in feet). */
import { makeTable, CLOTH_FRICTION } from './table.js';

/**
 * One entry per kind of table. sizes: feet -> playing length in metres. mouths: corner pocket opening for each
 * difficulty; the side pocket is sideExtra wider. spec: everything else makeTable needs to differ from pool.
 */
export const FAMILIES = {
  pool: { sizes: { 7: 1.9812, 8: 2.2352, 9: 2.54 }, size: '7', mouths: { generous: 0.127, standard: 0.1143, tight: 0.1016 }, sideExtra: 0.0127, spec: {} },
  snooker: { sizes: { 12: 3.569, 10: 2.972, 6: 1.829 }, size: '12', mouths: { generous: 0.093, standard: 0.088, tight: 0.083 }, sideExtra: 0.017,
    frictionScale: 0.85, // napped cloth runs faster
    spec: { ballRadius: 0.02625, cornerFacing: 135, sideFacing: 90, cornerJawRadius: 0.085, sideJawRadius: 0.045,
      cornerHole: 0.05, sideHole: 0.052, cornerShelf: 0.022, sideShelf: 0.004, cushionDepth: 0.05 } },
  pyramid: { sizes: { 12: 3.55, 10: 2.94, 9: 2.54 }, size: '12', mouths: { generous: 0.076, standard: 0.0725, tight: 0.071 }, sideExtra: 0.010,
    spec: { ballRadius: 0.034, cornerFacing: 135, sideFacing: 95, cornerJawRadius: 0.012, sideJawRadius: 0.01,
      cornerHole: 0.048, sideHole: 0.05, cornerShelf: 0.03, sideShelf: 0.012, cushionDepth: 0.055 } }
};
/** Degrees of cue-ball deflection at maximum side spin. */
export const CUE_SQUIRT = { standard: 2.5, low: 1.6, none: 0 };
/** Standard deviations of execution error: aim in degrees, speed as a fraction, tip in ball radii. */
export const SKILLS = {
  beginner: { aim: 0.4, speed: 0.12, tip: 0.10 },
  improver: { aim: 0.2, speed: 0.08, tip: 0.06 },
  strong: { aim: 0.1, speed: 0.05, tip: 0.03 }
};
/** Named stroke speeds: [id, metres per second]. */
export const SPEEDS = [['touch', 0.7], ['soft', 1.3], ['medium', 2.2], ['firm', 3.5], ['power', 5.5], ['break', 8.5]];
export const V_MIN = 0.4, V_MAX = 9;
export const MAX_ELEVATION = 50 * Math.PI / 180;

/** Lines and spots on the cloth. Snooker distances are those of a 12 ft table, scaled for smaller ones. */
function marks(family, T) {
  if (family === 'snooker') {
    const k = T.L / 3.569, bx = -T.hl + 0.737 * k, d = 0.292 * k;
    return { baulkX: bx, dRadius: d, diamonds: false, spots: { 16: [bx, -d], 17: [bx, d], 18: [bx, 0], 19: [0, 0], 20: [T.hl / 2, 0], 21: [T.hl - 0.324 * k, 0] } };
  }
  const spots = { head: [-T.L / 4, 0], centre: [0, 0], foot: [T.L / 4, 0] };
  return family === 'pyramid' ? { baulkX: -T.L / 4, dRadius: 0, diamonds: false, spots } : { baulkX: null, dRadius: 0, diamonds: true, spots };
}
export const sizeFor = (c, family) => { const f = FAMILIES[family]; return (c.sizes && f.sizes[c.sizes[family]] ? c.sizes[family] : f.size); };

/** @param {{sizes?:object,pockets?:string,fast?:string}} c player settings @param {string} [family] */
export function tableFromConfig(c, family = 'pool') {
  const fam = FAMILIES[family] ? family : 'pool', f = FAMILIES[fam], mouth = f.mouths[c.pockets] || f.mouths.standard;
  const T = makeTable({ ...f.spec, length: f.sizes[sizeFor(c, fam)], cornerMouth: mouth, sideMouth: mouth + f.sideExtra,
    rollingFriction: (CLOTH_FRICTION[c.fast] || CLOTH_FRICTION.standard) * (f.frictionScale || 1) });
  T.family = fam; T.marks = marks(fam, T);
  return T;
}
