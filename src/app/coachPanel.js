/* The Coach tab: breakdown of the last shot, error test, shot ranking, spin comparison, target search. */
import { S, cfg, on, emit, invalidatePlan } from './store.js';
import { DEG } from '../core/constants.js';
import { CUE_SQUIRT, SKILLS } from '../core/presets.js';
import { addTrials, newTrialStats } from '../core/evaluate.js';
import { mulberry32 } from '../core/rng.js';
import { rankShots } from '../core/alternatives.js';
import { trialShot, findStunTip, searchPosition } from '../core/variants.js';
import { firstCueHit } from '../core/shotfacts.js';
import { debrief } from '../coach/debrief.js';
import { adviceHtml } from '../coach/advice.js';
import { adviseSteps } from '../core/advice.js';
import { cm, pct, d0, d2, speedName, tipText, shotLabel } from '../coach/words.js';
import { t, num, ordinal, upperFirst } from '../i18n/index.js';
import { pathOf, drawOverlay } from './guides.js';
import { retry } from './session.js';

const $ = (s) => document.querySelector(s);
const ERROR_TRIALS = 120, SEED = 20261109;
const skillId = () => (SKILLS[cfg.skill] ? cfg.skill : 'beginner');
const skill = () => SKILLS[skillId()];
const skillOf = () => t('skill.' + skillId() + '.of');
const squirt = () => CUE_SQUIRT[cfg.cue] || 0;
const muted = (key, params) => '<p class="muted">' + t(key, params) + '</p>';
/** Ball set of the shot being discussed: it decides how balls are named. */
const setNow = () => (S.phase !== 'plan' && S.last ? S.last.game : S.game).ballSet;
/** The compare and search tools re-aim an object-ball pot; they do not handle cue-ball pots. */
/** In a scored drill the coach waits until the ball has stopped, as a real coach would. */
const scoredPlanning = () => !!(S.game && S.game.progressive && S.phase === 'plan');
const cueShot = () => (S.phase === 'plan' ? !!(S.plan && S.plan.carom) : !!(S.last && S.last.potCue));
let suggestions = [], ranked = [];

/** Replay the shot with small errors, a few at a time so the page stays responsive. */
function runErrorTest(L) {
  const token = S.mcToken, rnd = mulberry32(SEED), stats = newTrialStats();
  const goal = { ball: L.target, pocket: L.pocket, cbTarget: L.cbTarget };
  (function chunk() {
    if (token !== S.mcToken) return;
    addTrials(stats, Math.min(12, ERROR_TRIALS - stats.n), S.T, L.pre, L.plan.shot, goal, skill(), rnd);
    if (stats.n < ERROR_TRIALS) { setTimeout(chunk, 0); return; }
    const el = $('#mcOut'); if (!el) return;
    el.className = '';
    el.textContent = t(L.potCue ? 'mc.resultCue' : L.cbTarget ? 'mc.resultTarget' : 'mc.result', { n: stats.n, skill: skillOf(), pot: pct(stats.pot / stats.n),
      scr: pct(stats.scratch / stats.n), near: pct(stats.near / stats.n) }) + ' ' + t('mc.dots');
    if (S.phase === 'debrief') { S.overlay = { dots: stats.ends }; drawOverlay(); }
    if (!L.potCue && !L.game.progressive) setTimeout(() => { if (token === S.mcToken && $('#rankOut')) $('#rankOut').textContent = choiceSentence(L); }, 30);
  })();
}

/** Was this the right ball? Compare the chosen pot with every other plain pot that was on. */
function choiceSentence(L) {
  const list = rankShots(S.T, L.pre, { legal: L.game.legalFirst(L.stateBefore, L.pre), squirt: squirt(), skill: skill(), trials: 30 });
  if (!list.length) return '';
  const first = list[0], best = t('choice.shot', { label: shotLabel(first.ball, first.pocket, L.game.ballSet), pct: pct(first.pot) });
  const many = t('count.ofOpenShots', { count: list.length });
  if (L.chain.length > 1) return t('choice.combo', { best });
  const i = list.findIndex((s) => s.ball === L.target && s.pocket === L.pocket);
  if (i === 0) return t('choice.best', { many });
  if (i > 0) return t('choice.rank', { ord: ordinal(i + 1), many, pct: pct(list[i].pot), best });
  return t('choice.none', { many, best });
}

function showDebrief(L, announce) {
  const d = debrief(L);
  $('#debrief').innerHTML = d.html; $('#coachExtra').innerHTML = '';
  if (announce) emit('hint', { text: d.head + '.', tone: d.tone });
  if (L.target != null) runErrorTest(L);
  if (!L.advice && !L.adviceRunning) startAdvice(L);
}

/** Work out what to change (core/advice.js), a slice at a time so the page stays responsive. */
function startAdvice(L) {
  const token = S.mcToken, gen = adviseSteps(S.T, { pre: L.pre, shot: L.plan.shot, chain: L.chain, pocket: L.pocket, target: L.target,
    cbTarget: L.cbTarget, solve: L.plan.solve, facts: L.facts, potCue: L.potCue, userElev: L.userElev });
  L.adviceRunning = true;
  (function chunk() {
    if (token !== S.mcToken) { L.adviceRunning = false; return; }
    const start = performance.now(); let step;
    do { step = gen.next(); } while (!step.done && performance.now() - start < 25);
    if (!step.done) { setTimeout(chunk, 0); return; }
    L.advice = step.value; L.adviceRunning = false;
    const el = $('#advice'); if (el && S.last === L) el.innerHTML = adviceHtml(L.advice, L);
  })();
}

/** "Try this": put the balls back and set up the advised stroke, exactly as it was tested. */
function tryAdvice() {
  const L = S.last, A = L && L.advice; if (!A || (A.kind !== 'aim' && A.kind !== 'stroke')) return;
  const base = L.plan.shot.phi - L.aimOff * DEG, toDeg = (r) => { let d = r / DEG; while (d > 180) d -= 360; while (d <= -180) d += 360; return d; };
  retry();
  if (A.kind === 'aim') S.shot.aimOff = toDeg(A.phi - base);
  else {
    Object.assign(S.shot, { speed: A.to.v, a: A.to.a, b: A.to.b });
    // With the solved aim on, the planner re-aims for the new stroke itself; otherwise turn the cue to the tested line.
    S.shot.aimOff = L.pocket != null && !L.plan.manual && L.comp ? 0 : toDeg(A.to.phi - base);
  }
  emit('ui'); emit('tab', 'shot'); invalidatePlan();
}

/** The shot the coach should reason about: the one being planned, or the one just played. */
function shotContext() {
  if (S.phase === 'plan') {
    const p = S.plan; if (!p || p.mode !== 'pot') return null;
    return { balls: S.balls, chain: S.sel.chain.slice(), pocket: S.sel.pocket, target: S.cbTarget, base: p.shot };
  }
  const L = S.last; if (!L || L.target == null) return null;
  return { balls: L.pre, chain: L.chain, pocket: L.pocket, target: L.cbTarget, base: L.plan.shot };
}

export function compareSpins() {
  const ctx = shotContext(), box = $('#coachExtra'), T = S.T;
  if (scoredPlanning()) { box.innerHTML = muted('prog.noHelp'); return; }
  if (cueShot()) { box.innerHTML = muted('coach.cueOnly'); return; }
  if (!ctx) { box.innerHTML = muted('compare.choose'); return; }
  const v = ctx.base.speed, a = ctx.base.a, stun = findStunTip(T, ctx.balls, ctx.chain, ctx.pocket, v);
  const vars = [['spin.follow', 0.4, 0xffe066, '#ffe066'], [stun.reachable ? 'spin.stun' : 'spin.lowest', stun.b, 0xffffff, '#ffffff'], ['spin.draw', -0.5, 0x9ad1ff, '#9ad1ff']];
  if (stun.reachable && stun.b < -0.44) vars.pop(); // stun already needs the lowest hit: draw would be the same shot
  const paths = [], ob = ctx.balls[ctx.chain[0]]; let html = '<h3>' + t('compare.title') + '</h3>';
  vars.forEach(([nameKey, b, color, css]) => {
    const tr = trialShot(T, ctx.balls, ctx.chain, ctx.pocket, { speed: v, a, b, squirt: squirt(), elevMin: S.shot.elev * DEG }, true), hit = firstCueHit(tr.sim);
    if (hit) paths.push({ pts: [[hit.ax, hit.ay]].concat(pathOf(tr.sim, 0, hit.t + 1e-6, tr.sim.t)), color, end: tr.scratch ? null : [tr.end.x, tr.end.y] });
    const d = cm(Math.hypot(tr.end.x - ob.x, tr.end.y - ob.y));
    let txt = tr.scratch ? t('compare.scratch') : ctx.target ? t('compare.stopTarget', { d, dt: cm(Math.hypot(tr.end.x - ctx.target.x, tr.end.y - ctx.target.y)) }) : t('compare.stop', { d });
    if (!tr.made) txt = t('compare.miss', { text: txt });
    html += '<div class="opt"><span><i class="sw" style="background:' + css + ';outline:1px solid var(--line)"></i>' + t('compare.label', { name: t(nameKey), tip: tipText(a, b) }) + '</span><span>' + txt + '</span></div>';
  });
  if (!stun.reachable) html += muted('compare.noStun');
  box.innerHTML = html + muted('compare.footer', { v: num(v, 1) }); S.overlay = { paths }; drawOverlay();
}

export function suggestPosition() {
  const ctx = shotContext(), box = $('#coachExtra');
  if (scoredPlanning()) { box.innerHTML = muted('prog.noHelp'); return; }
  if (cueShot()) { box.innerHTML = muted('coach.cueOnly'); return; }
  if (!ctx) { box.innerHTML = muted('suggest.choose'); return; }
  if (!ctx.target) { box.innerHTML = muted('suggest.needTarget'); return; }
  box.innerHTML = muted('suggest.working');
  setTimeout(() => {
    suggestions = searchPosition(S.T, ctx.balls, ctx.chain, ctx.pocket, ctx.target, { squirt: squirt(), elevMin: S.shot.elev * DEG });
    if (!suggestions.length) { box.innerHTML = '<p>' + t('suggest.none') + '</p>'; return; }
    box.innerHTML = '<h3>' + t('suggest.title') + '</h3>' + suggestions.map((s, i) =>
      '<div class="opt"><span>' + t('suggest.row', { speed: speedName(s.v), v: num(s.v, 1), tip: tipText(s.a, s.b) }) + '<br><span class="muted">' + t('suggest.stops', { d: cm(s.d) }) +
      '</span></span><button class="btn small" data-use="' + i + '">' + t('suggest.use') + '</button></div>').join('') + muted('suggest.footer');
  }, 30);
}

export function showRanking() {
  const box = $('#coachExtra'), T = S.T, L = S.last, planning = S.phase === 'plan' || !L;
  const balls = planning ? S.balls : L.pre, legal = planning ? S.game.legalFirst(S.gameState, S.balls) : L.game.legalFirst(L.stateBefore, L.pre);
  const mine = planning ? (S.sel.chain.length === 1 ? { ball: S.sel.chain[0], pocket: S.sel.pocket } : null) : (L.chain.length === 1 ? { ball: L.target, pocket: L.pocket } : null);
  if (scoredPlanning()) { box.innerHTML = muted('prog.noHelp'); return; }
  const set = setNow();
  box.innerHTML = muted('rank.working');
  setTimeout(() => {
    ranked = rankShots(T, balls, { legal, squirt: squirt(), skill: skill(), trials: 40 }).slice(0, 6);
    if (!ranked.length) { box.innerHTML = '<p>' + t('rank.none') + '</p>'; return; }
    box.innerHTML = '<h3>' + t('rank.title') + '</h3>' + ranked.map((s, i) => {
      const detail = t(s.scratch > 0.15 ? 'rank.detailScratch' : 'rank.detail', { deg: d0(s.cut), w: d2(s.margin), pct: pct(s.scratch) });
      return '<div class="opt' + (mine && mine.ball === s.ball && mine.pocket === s.pocket ? ' mine' : '') + '"><span><span class="rank">' +
        upperFirst(t('rank.row', { label: shotLabel(s.ball, s.pocket, set), pct: pct(s.pot) })) + '</span><span class="muted">' + detail +
        '</span></span><button class="btn small" data-pick="' + i + '">' + t('rank.pick') + '</button></div>';
    }).join('') + muted('rank.footer', { skill: skillOf() });
  }, 30);
}

export function initCoach() {
  $('#debrief').innerHTML = muted('coach.empty');
  on('shot-finished', (L) => { showDebrief(L, true); emit('tab', 'coach'); });
  on('language', () => { // rewrite whatever the coach is showing in the new language
    $('#coachExtra').innerHTML = '';
    const L = S.last;
    if (L && L.facts) showDebrief(L, S.phase === 'debrief'); else $('#debrief').innerHTML = muted('coach.empty');
  });
  $('#debrief').addEventListener('click', (e) => { if (e.target.closest('button[data-try]')) tryAdvice(); });
  $('#coachExtra').addEventListener('click', (e) => {
    const use = e.target.closest('button[data-use]'), pick = e.target.closest('button[data-pick]');
    if (use) {
      const s = suggestions[+use.dataset.use]; if (!s) return;
      if (S.phase !== 'plan') retry();
      Object.assign(S.shot, { speed: s.v, a: s.a, b: s.b, aimOff: 0 });
    } else if (pick) {
      const s = ranked[+pick.dataset.pick]; if (!s) return;
      if (S.phase !== 'plan') retry();
      S.sel.chain = [s.ball]; S.sel.pocket = s.pocket; S.sel.free = null; S.sel.potCue = false; S.tool = 'pot'; S.shot.aimOff = 0;
    } else return;
    emit('ui'); emit('tab', 'shot'); invalidatePlan();
  });
}
