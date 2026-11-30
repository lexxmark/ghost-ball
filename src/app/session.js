/* The practice session: setting up positions, playing a shot, judging it by the game's rules, and moving on. */
import { S, cfg, saveCfg, emit, invalidatePlan, load, store } from './store.js';
import { tableFromConfig, sizeFor } from '../core/presets.js';
import { BALL_SETS } from '../core/ballsets.js';
import { emptyBalls, cloneBalls, placeBalls, encodePosition, decodePosition } from '../core/position.js';
import { DRILLS, scatter } from '../core/setups.js';
import { shotFacts } from '../core/shotfacts.js';
import { getGame, practiceGame, headSpot } from '../games/index.js';
import { PROGRESSIVE, startRun, recordAttempt, attemptMade } from '../core/progressive.js';
import { wrap } from '../core/aim.js';
import { gfx, buildTable, buildBalls, syncBalls } from './scene.js';
import { updateCamera } from './camera.js';
import { updateGuides, drawOverlay } from './guides.js';
import { computePlan } from './planner.js';
import { t } from '../i18n/index.js';

const GUESS_KEY = 'ghostball.guesses', SAVED_KEY = 'ghostball.positions', PROG_KEY = 'ghostball.progressive';

/** Degrees the cue turns per tick of the aim wheel: coarse, fine, very fine. Pyramid pockets need the last one. */
export const AIM_GEARS = [1, 0.1, 0.01];
export const gearStep = () => AIM_GEARS[S.aimGear] || 0.1;
/**
 * Turn the cue by `deg` degrees (left is positive), on top of the solved or free aim.
 * With nothing declared yet it starts a free aim towards the middle of the table, so the wheel always does something.
 */
export function turnCue(deg) {
  const c = S.balls[0]; if (S.phase !== 'plan' || !c.on) return;
  if (!S.sel.chain.length && !S.sel.free) {
    S.sel.free = Math.hypot(c.x, c.y) > 0.05 ? { x: 0, y: 0 } : { x: c.x + 0.5, y: c.y }; S.tool = 'free'; emit('ui');
  }
  let a = S.shot.aimOff + deg; while (a > 180) a -= 360; while (a <= -180) a += 360;
  S.shot.aimOff = Math.round(a * 1e6) / 1e6; invalidatePlan(); // kept exact: rounding each small drag step would add up
}

/** Force the table to be rebuilt on the next set-up (after a change of size, pockets or cloth speed). */
export function rebuildTable() { S.tableKey = ''; }

/** Make sure the table and the ball meshes match the game: its family of table and its set of balls. */
function ensureEquipment(game) {
  const fam = game.family, key = [fam, sizeFor(cfg, fam), cfg.pockets, cfg.fast].join('|');
  if (key !== S.tableKey) { S.T = tableFromConfig(cfg, fam); S.tableKey = key; S.ballKey = ''; buildTable(); }
  S.balls = emptyBalls(BALL_SETS[game.ballSet].count);
  const ballKey = game.ballSet + '|' + S.T.R;
  if (ballKey !== S.ballKey) { S.ballKey = ballKey; buildBalls(game.ballSet); updateCamera(); }
}
function clearDeclaration() {
  S.sel.chain = []; S.sel.pocket = null; S.sel.free = null; S.cbTarget = null; S.guess = null; S.shot.aimOff = 0;
}
function cancelCoachWork() { S.mcToken++; S.overlay = null; drawOverlay(); }

/**
 * Start the chosen practice mode from scratch.
 * @param {Array<[number, number, number]>} [entries] a custom layout on the current kind of table, played without rules
 */
export function setupPosition(entries) {
  const chosen = getGame(cfg.game), game = entries ? practiceGame(S.game ? S.game.family : chosen.family) : chosen;
  S.game = game; S.gameState = game.newState(); ensureEquipment(game);
  S.prog = null; S.ballInHand = false; S.cleared = false;
  if (!entries && game.progressive) { S.run = startRun(progressHistory().next); setupAttempt(); return; }
  const T = S.T, rack = entries ? null : game.rack(T);
  clearDeclaration(); S.last = null; S.phase = 'plan';
  if (!game.cuePotCounts) S.sel.potCue = false;
  if (entries) {
    placeBalls(T, S.balls, entries.filter((e) => e[0] < S.balls.length));
    if (!S.balls[0].on) placeBalls(T, S.balls, [[0, ...headSpot(T)]]);
  } else if (rack) {
    const open = game.opening(T);
    placeBalls(T, S.balls, rack, true); placeBalls(T, S.balls, [[0, open.cue[0], open.cue[1]]], true);
    S.tool = 'free'; S.sel.free = { x: open.aim[0], y: open.aim[1] }; Object.assign(S.shot, { speed: open.speed, a: 0, b: 0 });
  } else if (cfg.game === 'scatter') {
    placeBalls(T, S.balls, scatter(T));
  } else {
    const s = (DRILLS[cfg.drill] || DRILLS[0]).make(T);
    placeBalls(T, S.balls, Object.keys(s.balls).map((id) => [+id, s.balls[id][0], s.balls[id][1]]), true);
    S.sel.chain = s.chain.slice(); S.sel.pocket = s.pocket; S.cbTarget = s.target ? { x: s.target[0], y: s.target[1] } : null;
  }
  if (!rack) { if (S.tool === 'free') S.tool = 'pot'; if (S.shot.speed > 6) S.shot.speed = 2.2; }
  cancelCoachWork(); syncBalls(); emit('ui'); invalidatePlan();
}

/* Progressive drills */
export const currentDrill = () => PROGRESSIVE[cfg.pdrill] || PROGRESSIVE[0];
const progKey = () => S.game.family + ':' + currentDrill().id;
/** This drill's record on this kind of table: the level the next run starts at, and past runs. */
export function progressHistory() { return load(PROG_KEY, {})[progKey()] || { next: 1, runs: [] }; }
export const bestScore = (h) => h.runs.reduce((m, r) => Math.max(m, r.score), 0);
function saveRun(run) {
  const all = load(PROG_KEY, {}), key = progKey(), h = all[key] || { next: 1, runs: [] };
  h.next = run.level; h.runs = h.runs.concat([{ date: new Date().toISOString().slice(0, 10), score: run.score, made: run.made }]).slice(-30);
  all[key] = h; store(PROG_KEY, all);
}
/** Lay out the current attempt of the run at its level. */
function setupAttempt() {
  const T = S.T, drill = currentDrill(), setup = drill.make(T, S.run.level);
  S.balls = emptyBalls(BALL_SETS[S.game.ballSet].count); clearDeclaration(); S.last = null; S.phase = 'plan'; S.repeat = false;
  placeBalls(T, S.balls, Object.keys(setup.balls).map((id) => [+id, ...setup.balls[id]]), true);
  if (setup.ball != null) { S.sel.chain = [setup.ball]; S.sel.pocket = setup.pocket; S.tool = 'pot'; }
  else { S.sel.free = { x: setup.aim[0], y: setup.aim[1] }; S.tool = 'free'; }
  S.cbTarget = setup.target ? { x: setup.target[0], y: setup.target[1], r: setup.radius } : null;
  S.prog = { drill, setup };
  cancelCoachWork(); syncBalls(); emit('ui'); invalidatePlan();
}
/** Judge an attempt against the drill and move the run on, unless it was a practice repeat. */
function scoreAttempt(L) {
  const { drill, setup } = S.prog, made = attemptMade(drill, setup, L.sim), s = L.plan.solve;
  const p = { made, repeat: S.repeat, before: S.run, after: S.run, best: 0, drill,
    aimErr: s && s.window && L.plan.mode === 'pot' ? wrap(L.plan.shot.phi - s.phi) : null, window: s && s.window ? s.margin : null };
  if (!S.repeat) { S.run = p.after = recordAttempt(S.run, made); if (S.run.done) saveRun(S.run); }
  p.best = bestScore(progressHistory());
  return p;
}

/** Move on to the next fixed drill and lay it out. */
export function nextDrill() { cfg.drill = (cfg.drill + 1) % DRILLS.length; saveCfg(); setupPosition(); }

export function shoot() {
  if (S.phase !== 'plan') return;
  const plan = computePlan(); S.planDirty = false;
  if (plan.phi == null) { emit('hint', { text: t('hint.chooseAim') }); return; }
  cancelCoachWork();
  const pot = plan.mode === 'pot', potCue = !!plan.carom;
  S.last = { plan, sim: plan.sim, pre: cloneBalls(S.balls), chain: S.sel.chain.slice(), pocket: pot ? S.sel.pocket : null,
    target: pot ? (potCue ? 0 : S.sel.chain[S.sel.chain.length - 1]) : null, potCue,
    cbTarget: S.cbTarget && { ...S.cbTarget }, guess: S.guess && { ...S.guess },
    comp: cfg.comp === '1', aimOff: S.shot.aimOff, userElev: S.shot.elev * Math.PI / 180, advice: null, game: S.game, stateBefore: { ...S.gameState }, handBefore: S.ballInHand,
    facts: null, verdict: null, guessStats: null };
  S.phase = 'anim'; S.play = { t: 0, rate: 1, first: true };
  gfx.cue.visible = false; updateGuides(); emit('ui');
}

function recordGuess(L) {
  const d = Math.hypot(L.facts.cueEnd.x - L.guess.x, L.facts.cueEnd.y - L.guess.y);
  const hist = load(GUESS_KEY, []).concat([d]).slice(-30); store(GUESS_KEY, hist);
  L.guessStats = { d, n: hist.length, avg: hist.reduce((a, b) => a + b, 0) / hist.length };
}

/** Called when the animation reaches the end. The first time, the shot is judged and the table updated. */
export function finishPlayback() {
  const L = S.last, T = S.T; S.phase = 'debrief';
  if (S.play.first) {
    L.sim.final.forEach((f, i) => { const b = S.balls[i]; b.x = f.x; b.y = f.y; b.on = f.on; if (f.q) b.q = f.q.slice(); });
    const f = L.facts = shotFacts(T, L.sim, { pre: L.pre, chain: L.chain, pocket: L.pocket, target: L.target, solve: L.plan.solve });
    const v = L.verdict = L.game.judge(L.stateBefore, L.pre, { hit: f.hit, firstBall: f.firstBall, potted: f.potted, scratch: f.scratch,
      railAfterHit: f.railAfterHit, called: L.target != null ? { ball: L.target, pocket: L.pocket } : null, calledMade: f.made }, T);
    S.gameState = v.state; S.ballInHand = v.ballInHand;
    (v.remove || []).forEach((id) => { S.balls[id].on = false; });
    v.respot.forEach((entry) => placeBalls(T, S.balls, [entry])); // nudged to the nearest free place if the spot is taken
    if (L.guess && !f.scratch) recordGuess(L);
    if (L.game.progressive && S.prog) L.prog = scoreAttempt(L);
    S.play.first = false;
    syncBalls(); updateGuides(); emit('shot-finished', L); emit('ui');
  } else { syncBalls(); updateGuides(); emit('ui'); }
}

export function replay(rate) {
  if (!S.last || S.phase === 'plan') return;
  S.phase = 'anim'; S.play = { t: 0, rate, first: false }; updateGuides(); emit('ui');
}
/** Put everything back as it was before the last shot, game state included. */
export function retry() {
  const L = S.last; if (!L) return;
  if (S.game.progressive) S.repeat = true; // the attempt is already scored: replaying it is practice
  S.balls = cloneBalls(L.pre); S.gameState = { ...L.stateBefore }; S.ballInHand = L.handBefore;
  S.sel.chain = L.chain.slice(); if (L.pocket != null) S.sel.pocket = L.pocket;
  S.guess = L.guess && { ...L.guess };
  S.phase = 'plan'; cancelCoachWork(); syncBalls(); emit('ui'); emit('tab', 'shot'); invalidatePlan();
}
/** Accept the result and plan the next shot from where the balls lie. */
export function playOn() {
  if (S.game.progressive && S.prog) { if (S.run.done) S.run = startRun(progressHistory().next); setupAttempt(); emit('tab', 'shot'); return; }
  const T = S.T; S.phase = 'plan'; cancelCoachWork(); S.shot.aimOff = 0;
  if (!S.balls[0].on) placeBalls(T, S.balls, [[0, ...headSpot(T)]]);
  S.sel.chain = S.sel.chain.filter((id) => S.balls[id].on);
  if (!S.sel.chain.length) S.sel.pocket = null;
  S.sel.free = null; S.cbTarget = null; S.guess = null;
  if (S.tool === 'free') S.tool = 'pot';
  if (S.ballInHand) S.tool = 'move';
  syncBalls(); emit('ui'); emit('tab', 'shot'); invalidatePlan();
}

export function putBack(id) {
  if (S.phase !== 'plan') return;
  const spot = id === 0 ? headSpot(S.T) : [0, 0];
  placeBalls(S.T, S.balls, [[id, spot[0], spot[1]]]); S.tool = 'move'; S.cleared = false; syncBalls(); emit('ui'); invalidatePlan();
}
export function removeBall(id) {
  if (id === 0) return;
  S.balls[id].on = false; syncBalls(); emit('ui'); invalidatePlan();
}
export function clearTable() {
  if (S.phase !== 'plan') playOn();
  S.balls.forEach((b) => { if (b.id) b.on = false; }); S.cleared = true;
  placeBalls(S.T, S.balls, [[0, ...headSpot(S.T)]], true);
  clearDeclaration(); syncBalls(); emit('ui'); invalidatePlan();
}

/* Saved positions */
const layoutNow = () => (S.phase === 'plan' || !S.last ? S.balls : S.last.pre);
export function currentCode() { return encodePosition(S.T, layoutNow()); }
export function listSaved() { return load(SAVED_KEY, []); }
export function saveCurrent() {
  const list = listSaved(), n = layoutNow().filter((b) => b.on && b.id).length;
  list.push({ n: list.length + 1, count: n, code: currentCode() }); // named when shown, so it follows the language
  store(SAVED_KEY, list.slice(-30));
}
export function deleteSaved(i) { const list = listSaved(); list.splice(i, 1); store(SAVED_KEY, list); }
/** @returns {boolean} false when the code is not a valid position */
export function loadCode(code) {
  const entries = decodePosition(S.T, code); if (!entries) return false;
  setupPosition(entries); return true;
}
