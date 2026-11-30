/* Panel controls, hints and read-outs. All DOM wiring for the page outside the table canvas.
 * Every word shown comes from src/i18n; changing the language repaints everything through applyLanguage(). */
import { S, cfg, saveCfg, on, emit, invalidatePlan, requestRender } from './store.js';
import { DEG } from '../core/constants.js';
import { SPEEDS, V_MIN, V_MAX, MAX_ELEVATION, FAMILIES, sizeFor, CUE_SQUIRT, SKILLS } from '../core/presets.js';
import { CLOTH_FRICTION } from '../core/table.js';
import { rollDistance, wrap } from '../core/aim.js';
import { DRILLS } from '../core/setups.js';
import { PROGRESSIVE, LEVELS, ATTEMPTS } from '../core/progressive.js';
import { ALL_GAMES, GAME_MODES, isProgressiveMode, tableStatus } from '../games/index.js';
import { d0, d1, d2, hitName, marginName, tipText, ballName, ballShort } from '../coach/words.js';
import { t, tData, say, num, upperFirst, setLanguage, getLanguage, LANGUAGES } from '../i18n/index.js';
import { CLOTHS, ballLook, ballSwatch, isDark } from './theme.js';
import { buildTable } from './scene.js';
import { updateCamera, SIGHT_EYE } from './camera.js';
import { updateGuides, drawOverlay } from './guides.js';
import * as session from './session.js';
import { compareSpins, suggestPosition, showRanking } from './coachPanel.js';

const $ = (s) => document.querySelector(s), $$ = (s) => document.querySelectorAll(s);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TIP_PAD = 12 / 264; // margin round the ball in the tip canvas, as a share of its width

/** Each settings menu: [selector, cfg key, what a change affects, option ids, i18n key prefix]. */
const MENUS = [
  ['#sGame', 'game', 'setup', GAME_MODES, 'opt.game.'],
  ['#sDrill', 'drill', 'setup', null, null],
  ['#sSize', 'size', 'table', null, null], // options depend on the game's table family: see fillSizeMenu
  ['#sPockets', 'pockets', 'table', Object.keys(FAMILIES.pool.mouths), 'opt.pockets.'],
  ['#sFast', 'fast', 'table', Object.keys(CLOTH_FRICTION), 'opt.fast.'],
  ['#sCloth', 'cloth', 'look', Object.keys(CLOTHS), 'cloth.'],
  ['#sCue', 'cue', 'plan', Object.keys(CUE_SQUIRT), 'opt.cue.'],
  ['#sSkill', 'skill', 'plan', Object.keys(SKILLS), 'opt.skill.'],
  ['#sAssist', 'assist', 'plan', ['full', 'aim', 'predict', 'none'], 'opt.assist.'],
  ['#sComp', 'comp', 'plan', ['1', '0'], 'opt.comp.']
];
const option = (value, label) => '<option value="' + value + '">' + label + '</option>';
const family = () => (S.game ? S.game.family : 'pool');
const ballSet = () => (S.game ? S.game.ballSet : 'pool');
/** Settings are flat in cfg, except the table size, which is kept per family. */
const progressiveMode = () => isProgressiveMode(cfg.game);
const getSetting = (key) => (key === 'size' ? sizeFor(cfg, family()) : key === 'drill' && progressiveMode() ? cfg.pdrill : cfg[key]);
function setSetting(key, value) {
  if (key === 'size') cfg.sizes[family()] = value;
  else if (key === 'drill') cfg[progressiveMode() ? 'pdrill' : 'drill'] = +value;
  else cfg[key] = value;
}
/** The drill menu lists the fixed drills, or the progressive ones by category. */
function fillDrillMenu() {
  $('#sDrill').innerHTML = progressiveMode() ? PROGRESSIVE.map((d, i) => option(i, t('pd.menu', { cat: t('pcat.' + d.cat), name: t('pd.' + d.id + '.name') }))).join('')
    : DRILLS.map((d, i) => option(i, t('drill.' + d.id + '.name'))).join('');
}
function fillSizeMenu() { $('#sSize').innerHTML = Object.keys(FAMILIES[family()].sizes).map((n) => option(n, t('opt.size', { n }))).join(''); }

const status = () => tableStatus(S.game, S.gameState, S.balls);
/** What the main end button does and says: a new rack for a game, the drill again, or a new open table. */
function endAction(st) {
  if (st === 'over') return 'end.newRack';
  return cfg.game === 'drill' ? 'end.again' : cfg.game === 'scatter' ? 'end.newOpen' : S.game.rules ? 'end.newRack' : 'end.again';
}
/** The card over the table when there is nothing left to play, and the after-shot button that leads to it. */
function updateEndCard(st) {
  const done = st !== 'play', card = $('#endcard'), drill = cfg.game === 'drill' && !S.game.rules && !S.game.progressive;
  $('#btnKeep').textContent = t(done ? endAction(st) : 'ui.playOn');
  card.hidden = !(done && S.phase === 'plan');
  if (card.hidden) return;
  if (st === 'over') { $('#endTitle').textContent = t(S.game.nameKey); $('#endText').textContent = say(S.game.status(S.gameState, S.balls)); }
  else { $('#endTitle').textContent = t('end.empty'); $('#endText').textContent = t(S.cleared ? 'end.emptyText' : drill ? 'end.emptyDrill' : cfg.game === 'scatter' ? 'end.emptyOpen' : 'end.emptyText'); }
  $('#btnEndMain').textContent = t(endAction(st)); $('#btnEndNext').hidden = !drill;
}

export function showTab(name) {
  $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false'));
  ['shot', 'coach', 'setup'].forEach((n) => { $('#tab-' + n).hidden = n !== name; });
}
function setHint(h) { const el = $('#hint'); el.textContent = (h && h.text) || ''; el.className = 'hint' + (h && h.tone ? ' ' + h.tone : ''); }

function hintKey() {
  return actionHint() || (S.view === 'mine' && !S.eyeMoved ? 'hint.myView' : null);
}
function actionHint() {
  const sel = S.sel;
  if (status() !== 'play') return null; // the end card says what to do
  if (S.view === 'pocket' && (sel.pocket == null || !sel.chain.length)) return 'hint.pocketView';
  if (!S.balls[0].on) return 'hint.cueOff';
  if (S.gameState.over) return 'hint.rackOver';
  switch (S.tool) {
    case 'pot': return !sel.chain.length ? 'hint.tapBall' : sel.pocket == null ? 'hint.tapPocket' : S.comboOn ? 'hint.tapCombo' : cfg.assist === 'predict' && !S.guess ? 'hint.guessFirst' : null;
    case 'free': return sel.free ? null : 'hint.tapFree';
    case 'pos': return S.cbTarget ? 'hint.moveTarget' : 'hint.setTarget';
    case 'guess': return S.guess ? 'hint.moveGuess' : 'hint.setGuess';
    case 'move': return S.ballInHand ? 'hint.ballInHand' : 'hint.dragAny';
    default: return null;
  }
}
export function updateHint() {
  if (S.phase !== 'plan') return;
  const key = hintKey(); setHint({ text: key ? t(key) : '' });
}

const li = (k, v, warn) => '<li' + (warn ? ' class="warn"' : '') + '><span>' + t(k) + '</span><span>' + v + '</span></li>';
/** Facts about the planned shot, under the stroke controls. */
export function updatePlanInfo() {
  // In a scored drill only what the player can see at the table is listed: no cut angle, window or throw.
  const plan = S.plan, T = S.T, sel = S.sel, st = S.shot, scored = !!S.game.progressive; let h = '';
  if (plan && plan.mode === 'pot') {
    const s = plan.solve, g = s.geo, lastB = S.balls[sel.chain[sel.chain.length - 1]], p = T.pockets[sel.pocket];
    h += li('plan.shot', plan.carom ? t('plan.shotCue', { ball: ballName(sel.chain[0], ballSet()), pocket: t('pocket.' + sel.pocket) }) :
      t('plan.shotValue', { balls: sel.chain.map((id) => ballShort(id, ballSet())).join(t('plan.chainJoin')), pocket: t('pocket.' + sel.pocket) }));
    if (!scored) h += li('plan.cut', t('plan.cutValue', { deg: d0(g.cuts[0].angle), hit: hitName(g.cuts[0].angle) }));
    h += li('plan.distances', t('plan.distValue', { a: num(g.cuts[0].dist, 2), b: num(Math.hypot(p.tx - lastB.x, p.ty - lastB.y), 2) }));
    if (!g.possible) h += li('plan.aim', t('plan.cannotCut'), true);
    else if (scored) { /* the window is shown after the shot */ } else if (s.window) h += li('plan.window', t('plan.windowValue', { deg: num(s.margin / DEG, s.margin < 0.1 * DEG ? 3 : 2), name: marginName(s.margin), mm: Math.max(1, Math.round(Math.tan(s.margin) * g.cuts[0].dist * 1000)) }));
    else h += li('plan.window', t('plan.noWindow'), true);
    if (g.possible && s.refined && !scored) {
      const shift = wrap(s.phiComp - g.phi);
      if (Math.abs(shift) > 0.05 * DEG) h += li('plan.throw', t((cfg.comp === '1' ? 'plan.shifted.' : 'plan.needed.') + (shift > 0 ? 'left' : 'right'), { deg: d1(shift) }));
    }
    if (g.blockedBy !== null) h += li('plan.path', t('plan.blocked', { ball: ballName(g.blockedBy, ballSet()) }), true);
  }
  if (plan && plan.illegal) h += li('plan.rules', plan.legal.length === 1 || ballSet() === 'snooker' ? t('plan.illegalOne', { ball: ballName(plan.legal[0], ballSet()) }) : t('plan.illegalMany', { list: plan.legal.join(', ') }), true);
  const need = plan && plan.me ? Math.min(MAX_ELEVATION, plan.me.angle) : 0, raised = need > st.elev * DEG + 3 * DEG;
  if (raised) h += li('plan.cue', t(plan.me.why === 'ball' ? 'plan.raisedBall' : 'plan.raisedRail', { deg: d0(need) }) + (need > 25 * DEG ? '. ' + t('plan.raisedHint') : ''), true);
  if (plan && plan.me && plan.me.reach > 1.25) h += li('plan.reach', t('plan.reachValue', { m: num(plan.me.reach, 2) }));
  if (plan && plan.sim && cfg.assist === 'full' && !scored && !S.game.cuePotCounts && plan.sim.pocketed.some((q) => q.id === 0)) h += li('plan.warning', t('plan.scratch'), true);
  $('#planInfo').innerHTML = h;
  $('#elevRead').textContent = t(raised ? 'elev.set' : st.elev === 0 ? 'elev.level' : 'elev.plain', { deg: st.elev, need: d0(need) });
  const off = num(Math.abs(st.aimOff), S.aimGear === 2 ? 3 : 2);
  if (plan && plan.manual) $('#aimRead').textContent = t(Math.abs(st.aimOff) < 5e-4 ? 'aim.atBall' : st.aimOff > 0 ? 'aim.fromBall.left' : 'aim.fromBall.right', { deg: off });
  else $('#aimRead').textContent = Math.abs(st.aimOff) < 5e-4 ? t(plan && plan.mode === 'pot' ? 'aim.solved' : 'aim.none') : t(st.aimOff > 0 ? 'aim.left' : 'aim.right', { deg: num(Math.abs(st.aimOff), S.aimGear === 2 ? 3 : 2) });
  // the ticks slide with the cue: one tick is one step of the current gear
  $('#aimWheel').style.backgroundPositionX = (((-st.aimOff / session.gearStep()) * 12) % 12) + 'px';
}

function drawTip() {
  const c = $('#tip'), g = c.getContext('2d'), W = c.width, cx = W / 2, Rp = W / 2 * (1 - TIP_PAD);
  g.clearRect(0, 0, W, W);
  const gr = g.createRadialGradient(cx - Rp * 0.3, cx - Rp * 0.35, Rp * 0.1, cx, cx, Rp); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#d6d1c2');
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cx, Rp, 0, 7); g.fill();
  g.strokeStyle = 'rgba(20,30,40,.4)'; g.lineWidth = 2; g.stroke();
  g.strokeStyle = 'rgba(20,30,40,.16)'; g.beginPath(); g.moveTo(cx - Rp, cx); g.lineTo(cx + Rp, cx); g.moveTo(cx, cx - Rp); g.lineTo(cx, cx + Rp); g.stroke();
  g.setLineDash([7, 7]); g.strokeStyle = 'rgba(160,40,35,.7)'; g.beginPath(); g.arc(cx, cx, Rp * 0.5, 0, 7); g.stroke(); g.setLineDash([]); // miscue limit
  g.fillStyle = '#1b5c9e'; g.beginPath(); g.arc(cx + S.shot.a * Rp, cx - S.shot.b * Rp, Rp * 0.12, 0, 7); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
}
const speedToSlider = (v) => 1000 * Math.log(v / V_MIN) / Math.log(V_MAX / V_MIN);
const sliderToSpeed = (s) => V_MIN * Math.pow(V_MAX / V_MIN, s / 1000);
/** Speeds are kept to 0.01 m/s: a lag needs that, since distance grows with the square of speed. */
const roundSpeed = (v) => clamp(Math.round(v * 100) / 100, V_MIN, V_MAX);

function updateControls() {
  const st = S.shot, runs = rollDistance(S.T, st.speed) / S.T.L;
  $('#speed').value = Math.round(speedToSlider(st.speed)); $('#elev').value = st.elev;
  $('#speedRead').textContent = t('speed.read', { v: num(st.speed, 2), n: num(runs, runs < 10 ? 1 : 0) });
  $$('#speedChips button').forEach((b) => b.setAttribute('aria-pressed', Math.abs(+b.dataset.v - st.speed) < 0.05 ? 'true' : 'false'));
  $('#tipRead').textContent = upperFirst(tipText(st.a, st.b));
  $('#combo').checked = S.comboOn;
  drawTip();
}
function updateCard() {
  if (S.game && S.game.progressive && S.prog) {
    const { drill, setup } = S.prog, p = setup.params, run = S.run, best = session.bestScore(session.progressHistory());
    const goal = t('pd.' + drill.id + '.goal', { level: run.level, pocket: t('pocket.' + setup.pocket),
      d: num(p.d || 0, 2), cut: p.cut, back: num(p.back || 0, 2), fwd: num(p.fwd || 0, 2), r: num(p.r || 0, 1) });
    const status = t('prog.status', { level: run.level, levels: LEVELS, n: Math.min(run.attempt, ATTEMPTS), total: ATTEMPTS, score: run.score });
    $('#card').hidden = false; $('#cardTitle').textContent = t('pd.' + drill.id + '.name');
    $('#cardText').textContent = [goal, status, best ? t('prog.best', { best }) : '', t('prog.ownAim')].filter(Boolean).join(' ');
    return;
  }
  const game = S.game, drill = cfg.game === 'drill' && game && !game.rules ? DRILLS[cfg.drill] || DRILLS[0] : null, rules = game && game.rules;
  $('#card').hidden = !drill && !rules;
  if (rules) { $('#cardTitle').textContent = t(game.nameKey); $('#cardText').textContent = say(game.status(S.gameState, S.balls)) + (S.ballInHand ? ' ' + t('card.ballInHand') : ''); }
  else if (drill) { $('#cardTitle').textContent = t('drill.' + drill.id + '.name'); $('#cardText').textContent = t('drill.' + drill.id + '.goal'); }
}
function updateTray() {
  let h = '';
  S.balls.forEach((b) => {
    if (b.on) return; const look = ballLook(ballSet(), b.id);
    h += '<button data-ball="' + b.id + '" aria-label="' + t('tray.putBack', { ball: ballName(b.id, ballSet()) }) + '" style="background:' + ballSwatch(look) +
      ';color:' + (isDark(look) && !look.stripe ? '#fff' : '#111') + '">' + (look.number == null ? '' : look.number) + '</button>';
  });
  $('#tray').innerHTML = h || '<span class="muted">' + t('tray.all') + '</span>'; $('#trayNote').hidden = !h;
}
/** Older saves carry a fixed name; newer ones are named in the current language. */
const savedName = (p) => p.name || t('saved.name', { n: p.n, balls: t('count.balls', { count: p.count }) });
function updateSaved() {
  const list = session.listSaved(), el = $('#sSaved'), keep = el.selectedIndex;
  el.innerHTML = list.length ? list.map((p, i) => option(i, savedName(p))).join('') : option('', t('saved.none'));
  el.disabled = !list.length; $('#btnLoad').disabled = $('#btnDelete').disabled = !list.length;
  if (list.length) el.selectedIndex = clamp(keep, 0, list.length - 1);
}

/** Repaint every control from state. Cheap enough to call after any change. */
export function refreshUI() {
  $$('#views button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === S.view ? 'true' : 'false'));
  $$('#tools button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === S.tool ? 'true' : 'false'));
  const st = status(), playable = S.phase === 'plan' && st === 'play';
  $('#tools').hidden = !playable; $('#after').hidden = S.phase !== 'debrief'; $('#btnShoot').hidden = !playable;
  $('#aimbar').hidden = !playable;
  updateEndCard(st); $('#eyeReset').hidden = S.view !== 'mine';
  $('#aimGear').textContent = t('aim.gear', { step: num(session.gearStep(), S.aimGear) }); // 1, 0.1, 0.01
  fillSizeMenu(); fillDrillMenu();
  MENUS.forEach(([sel, key]) => { const el = $(sel); el.value = String(getSetting(key)); if (el.selectedIndex < 0) el.selectedIndex = 0; });
  $('#sLang').value = getLanguage(); $('#sDrill').disabled = cfg.game !== 'drill' && !progressiveMode();
  $('#potCueRow').hidden = !(S.game && S.game.cuePotCounts); $('#potCue').checked = S.sel.potCue;
  updateCard(); updateTray(); updateSaved(); updateControls(); updateHint(); requestRender();
}

/* Language */
function applyStaticText() {
  document.documentElement.lang = getLanguage(); document.title = t('app.title');
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  $$('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
}
function fillMenus() {
  MENUS.forEach(([sel, , , ids, prefix]) => { if (ids) $(sel).innerHTML = ids.map((id) => option(id, t(prefix + id))).join(''); });
  fillSizeMenu();
  fillDrillMenu();
  $('#sLang').innerHTML = LANGUAGES.map((l) => option(l.id, l.name)).join('');
  $('#speedChips').innerHTML = SPEEDS.map(([id, v]) => '<button data-v="' + v + '" aria-pressed="false">' + t('speed.' + id) + '</button>').join('');
}
function renderMemos() {
  const section = (m) => '<h3>' + m.title + '</h3><ul><li>' + m.points.join('</li><li>') + '</li></ul>';
  $('#gameMemos').innerHTML = ALL_GAMES.map((g) => section(tData(g.memo))).join('') + section(tData('memo.progressive'));
  $('#physicsMemo').innerHTML = tData('memo.physics').map(section).join('');
}
/** Repaint the whole page in the current language. */
function applyLanguage() {
  applyStaticText(); fillMenus(); renderMemos(); refreshUI(); updatePlanInfo(); emit('language');
}

function setView(v) { S.view = v; updateCamera(); updateGuides(); drawOverlay(); refreshUI(); }
function setTool(tool) { S.tool = tool; if (tool !== 'pot') S.comboOn = false; refreshUI(); }
function setGear(i) { S.aimGear = clamp(i, 0, session.AIM_GEARS.length - 1); refreshUI(); updatePlanInfo(); }
/** The aim wheel: drag sideways to turn the cue. Twelve pixels are one step of the current gear. */
function initAimWheel() {
  const wheel = $('#aimWheel'); let lastX = null;
  wheel.addEventListener('pointerdown', (e) => { lastX = e.clientX; try { wheel.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ } e.preventDefault(); });
  wheel.addEventListener('pointermove', (e) => { if (lastX === null) return; session.turnCue(-(e.clientX - lastX) * session.gearStep() / 12); lastX = e.clientX; });
  const end = () => { lastX = null; }; wheel.addEventListener('pointerup', end); wheel.addEventListener('pointercancel', end);
  click('#aimGear', () => setGear((S.aimGear + 1) % session.AIM_GEARS.length));
  click('#aimL', () => session.turnCue(session.gearStep())); click('#aimR', () => session.turnCue(-session.gearStep()));
  click('#aim0', () => { S.shot.aimOff = 0; invalidatePlan(); });
  // Keyboard: left and right turn the cue by one step, up and down change the step.
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input, select, textarea, dialog')) return;
    if (e.key === 'ArrowLeft') session.turnCue(session.gearStep()); else if (e.key === 'ArrowRight') session.turnCue(-session.gearStep());
    else if (e.key === 'ArrowUp') setGear(S.aimGear - 1); else if (e.key === 'ArrowDown') setGear(S.aimGear + 1); else return;
    e.preventDefault();
  });
}
function click(sel, fn) { $(sel).addEventListener('click', fn); }

export function initControls() {
  on('ui', refreshUI); on('tab', showTab); on('hint', setHint); on('theme', drawTip);
  applyStaticText(); fillMenus(); renderMemos();
  $('#sLang').addEventListener('change', (e) => { cfg.lang = setLanguage(e.target.value); saveCfg(); applyLanguage(); });
  $('#views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
  $('#tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTool(b.dataset.tool); });
  $('.tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showTab(b.dataset.tab); });

  // Tip position
  const tip = $('#tip'); let down = false;
  const tipSet = (e) => {
    const r = tip.getBoundingClientRect(), Rp = r.width / 2 * (1 - TIP_PAD);
    let a = (e.clientX - (r.left + r.width / 2)) / Rp, b = -(e.clientY - (r.top + r.height / 2)) / Rp; const m = Math.hypot(a, b);
    if (m > 0.5) { a *= 0.5 / m; b *= 0.5 / m; }
    if (Math.abs(a) < 0.04) a = 0; if (Math.abs(b) < 0.04) b = 0;
    S.shot.a = Math.round(a * 100) / 100; S.shot.b = Math.round(b * 100) / 100; updateControls(); invalidatePlan();
  };
  tip.addEventListener('pointerdown', (e) => { down = true; try { tip.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ } tipSet(e); e.preventDefault(); });
  tip.addEventListener('pointermove', (e) => { if (down) tipSet(e); });
  tip.addEventListener('pointerup', () => { down = false; }); tip.addEventListener('pointercancel', () => { down = false; });
  click('#tipCenter', () => { S.shot.a = 0; S.shot.b = 0; updateControls(); invalidatePlan(); });

  // Speed, elevation, aim
  $('#speedChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.shot.speed = +b.dataset.v; updateControls(); invalidatePlan(); });
  $('#speed').addEventListener('input', (e) => { S.shot.speed = roundSpeed(sliderToSpeed(+e.target.value)); updateControls(); invalidatePlan(); });
  click('#spdDown', () => { S.shot.speed = roundSpeed(Math.min(S.shot.speed - 0.01, S.shot.speed * 0.99)); updateControls(); invalidatePlan(); });
  click('#spdUp', () => { S.shot.speed = roundSpeed(Math.max(S.shot.speed + 0.01, S.shot.speed * 1.01)); updateControls(); invalidatePlan(); });
  $('#elev').addEventListener('input', (e) => { S.shot.elev = +e.target.value; updateControls(); invalidatePlan(); });
  initAimWheel();
  click('#eyeReset', () => { Object.assign(cfg.eye, SIGHT_EYE); saveCfg(); updateCamera(); });
  $('#combo').addEventListener('change', (e) => { S.comboOn = e.target.checked; if (S.comboOn) S.tool = 'pot'; refreshUI(); });
  $('#potCue').addEventListener('change', (e) => { S.sel.potCue = e.target.checked; if (e.target.checked) { S.sel.chain = S.sel.chain.slice(0, 1); S.tool = 'pot'; } S.shot.aimOff = 0; refreshUI(); invalidatePlan(); });

  // Shot flow and coach
  click('#btnShoot', session.shoot); click('#btnReplay', () => session.replay(1)); click('#btnSlow', () => session.replay(0.2));
  click('#btnRetry', session.retry);
  // Play on continues from where the balls lie; when nothing is left to play it starts again instead.
  click('#btnKeep', () => { if (status() === 'play') session.playOn(); else { session.setupPosition(); showTab('shot'); } });
  click('#btnEndMain', () => { session.setupPosition(); showTab('shot'); });
  click('#btnEndNext', () => { session.nextDrill(); showTab('shot'); });
  click('#btnCompare', compareSpins); click('#btnSuggest', suggestPosition); click('#btnRank', showRanking);

  // Table tab
  MENUS.forEach(([sel, key, effect]) => $(sel).addEventListener('change', (e) => {
    setSetting(key, e.target.value); saveCfg();
    if (effect === 'table') { session.rebuildTable(); session.setupPosition(); updateCamera(); }
    else if (effect === 'setup') { session.setupPosition(); if (cfg.game === 'drill' || progressiveMode()) showTab('shot'); }
    else if (effect === 'look') buildTable();
    else if (S.phase === 'plan') { invalidatePlan(); updateHint(); }
  }));
  click('#btnReset', () => session.setupPosition()); click('#btnClear', session.clearTable);
  $('#tray').addEventListener('click', (e) => { const b = e.target.closest('button[data-ball]'); if (b) session.putBack(+b.dataset.ball); });

  // Saved positions and codes
  const note = (key) => { $('#posNote').textContent = t(key); };
  click('#btnSave', () => { session.saveCurrent(); updateSaved(); $('#sSaved').selectedIndex = $('#sSaved').options.length - 1; note('saved.done'); });
  click('#btnLoad', () => { const p = session.listSaved()[+$('#sSaved').value]; if (p && session.loadCode(p.code)) showTab('shot'); });
  click('#btnDelete', () => { session.deleteSaved(+$('#sSaved').value); updateSaved(); });
  click('#btnCode', () => { const f = $('#posCode'); f.value = session.currentCode(); f.focus(); f.select(); note('saved.copy'); });
  click('#btnCodeLoad', () => { if (session.loadCode($('#posCode').value)) showTab('shot'); else note('saved.bad'); });

  // Rules dialog
  const dlg = $('#rules');
  click('#btnRules', () => { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); });
  click('#rulesClose', () => { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && dlg.close) dlg.close(); });
}
