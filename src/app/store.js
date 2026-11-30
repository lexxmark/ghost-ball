/* Shared app state, saved settings, and a tiny event bus.
 * Modules read and write S directly; anything that must react to a change listens on the bus:
 *   'ui'             controls should repaint            'tab' (name)     show a panel tab
 *   'hint' ({text, tone})  message over the table       'shot-finished' (L)  a shot has just been judged
 *   'theme'          page colours changed               'language'       the language changed
 */
export function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
}
export function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable: settings last for this visit only */ }
}

const CFG_KEY = 'ghostball.cfg';
/** Player settings. Values are strings because they come from <select> elements. */
export const cfg = Object.assign({ size: '7', cloth: 'green', fast: 'standard', pockets: 'standard', cue: 'standard',
  skill: 'beginner', assist: 'full', comp: '1', game: 'drill', drill: 0, lang: '' }, load(CFG_KEY, {}));
cfg.drill = +cfg.drill || 0;
cfg.pdrill = +cfg.pdrill || 0; // progressive drill, index into core/progressive.js PROGRESSIVE
/** Table size in feet for each family of table (core/presets.js FAMILIES). */
/** The player's own sighting position (the "My view" viewpoint): eye height above the cue, sideways offset
 *  (right +) and distance behind the tip, in metres. Saved, so it is the same every shot and every game. */
cfg.eye = Object.assign({ h: 0.12, side: 0, back: 0.72 }, cfg.eye || {});
cfg.sizes = Object.assign({ pool: String(cfg.size || '7'), snooker: '12', pyramid: '12' }, cfg.sizes || {});
export function saveCfg() { store(CFG_KEY, cfg); }

export const S = {
  T: null,                 // table from core/table.js
  balls: [],               // 16 entries indexed by id; id 0 is the cue ball
  sel: { chain: [], pocket: null, free: null, potCue: false },   // declared shot: balls in contact order, pocket index, or a free aim
                           // point; potCue = the cue ball itself is to drop, off chain[0] (pyramid)
  cbTarget: null,          // where the player wants the cue ball to stop
  guess: null,             // where the player predicts it will stop
  shot: { speed: 2.2, a: 0, b: 0, elev: 0, aimOff: 0 },   // elev and aimOff in degrees
  view: 'top', tool: 'pot',
  phase: 'plan',           // 'plan' -> 'anim' -> 'debrief'
  plan: null,              // result of planner.computePlan()
  last: null,              // the shot being played or reviewed
  comboOn: false,
  game: null, gameState: null, ballInHand: false,
  run: null,               // progressive drill run (core/progressive.js startRun)
  prog: null,              // progressive drill on the table now: { drill, setup }
  cleared: false,          // the player emptied the table with Clear the table (not a finished drill)
  repeat: false,           // this attempt is a practice repeat after Try again: not scored
  play: { t: 0, rate: 1, first: true },
  overlay: null,           // coach drawings: { paths, dots }
  mcToken: 0,              // bump to cancel background coach work
  planDirty: true, dirty: true,
  tableKey: '', ballKey: '',   // what the current table and ball meshes were built for
  aimGear: 1,              // index into session.AIM_GEARS: how far one tick of the aim wheel turns the cue
  eyeMoved: false,         // the player has adjusted "My view" this session (hides the how-to hint)
  worldPerPx: 0.005, walkA: -Math.PI / 2, walkH: 0.87
};

const handlers = new Map();
export function on(evt, fn) { if (!handlers.has(evt)) handlers.set(evt, []); handlers.get(evt).push(fn); }
export function emit(evt, payload) { (handlers.get(evt) || []).forEach((fn) => fn(payload)); }
/** The declared shot changed: re-solve and redraw on the next frame. */
export function invalidatePlan() { S.planDirty = true; }
export function requestRender() { S.dirty = true; }
