/* The coach's advice after a shot, in words: what to change, why it works, one thing to remember.
 * Takes the advice from core/advice.js and the played shot; returns HTML. No DOM access. */
import { DEG } from '../core/constants.js';
import { t, num } from '../i18n/index.js';
import { cm, tipText } from './words.js';

const para = (s) => '<p>' + s + '</p>';
const deg = (r) => num(Math.abs(r) / DEG, Math.abs(r) < 0.1 * DEG ? 3 : 2);
const moved = (x, y) => Math.abs(x - y) > 0.005;

/** One sentence naming the change, from the played stroke to the advised one. */
function changeText(A) {
  const f = A.from, to = A.to, pct = Math.max(1, Math.round(Math.abs(to.v / f.v - 1) * 100));
  const speeds = { v: num(to.v, 2), v0: num(f.v, 2), pct }, tips = { tip: tipText(to.a, to.b), tip0: tipText(f.a, f.b) };
  if (A.change === 'speed') return t(to.v < f.v ? 'adv.chg.less' : 'adv.chg.more', speeds);
  if (A.change === 'tip') return t(to.b < f.b ? 'adv.chg.lower' : 'adv.chg.higher', tips);
  if (A.change === 'side') return t(moved(to.v, f.v) ? 'adv.chg.sideSpeed' : 'adv.chg.side', { ...speeds, ...tips });
  return t(A.change === 'closest' ? 'adv.chg.closest' : 'adv.chg.both', { ...speeds, ...tips });
}
function outcomeText(A) {
  const to = A.to;
  if (A.change === 'closest') return t('adv.out.closest', { d: cm(to.d) });
  if (A.goal === 'ring') return t('adv.out.ring', { d: cm(to.d) });
  if (A.goal === 'noScratch') return t('adv.out.noScratch');
  return t('adv.out.window', { w: deg(to.window) });
}
/** The mechanics behind the change, chosen for this shot. */
function whyKey(A, L) {
  const f = A.from, to = A.to, roll = L.facts.roll;
  if (A.change === 'closest') return 'adv.why.closest';
  if (A.goal === 'pot') return A.change === 'side' ? 'adv.why.side' : A.change === 'speed' ? (to.v < f.v ? 'adv.why.potSlower' : 'adv.why.potFaster') : 'adv.why.potTip';
  if (A.goal === 'noScratch' && A.change === 'speed') return 'adv.why.scratch';
  if (A.change === 'speed') return 'adv.why.speed';
  if (A.change === 'side') return 'adv.why.sideRail';
  if (to.b < f.b) return f.b < -0.05 && roll > 0.2 ? 'adv.why.fade' : 'adv.why.lower';
  return 'adv.why.higher';
}
const TIP_FOR = { speed: 'tip.speedFirst', tip: 'tip.leastSpin', side: 'tip.leastSpin', both: 'tip.speedFirst', closest: 'tip.cuePath' };

/**
 * @param {object|null} A advice from core/advice.js, or null while it is being worked out
 * @param {object} L the played shot (facts, miss, plan)
 * @returns HTML for the advice box; the "Try this" button carries data-try.
 */
export function adviceHtml(A, L) {
  const head = '<h3>' + t('adv.title') + '</h3>';
  if (!A) return head + '<p class="muted">' + t('adv.working') + '</p>';
  const tryBtn = '<button class="btn small" data-try="1">' + t('adv.try') + '</button>';
  const block = (doText, why, tip) => head + para('<strong>' + t('adv.next') + '</strong> ' + doText) + para('<strong>' + t('adv.whyLabel') + '</strong> ' + why) +
    (tip ? '<p class="muted">' + t(tip) + '</p>' : '') + tryBtn;
  if (A.kind === 'good') return head + para(t(A.ring ? 'adv.good.ring' : 'adv.good')) + (A.ring || L.target == null ? '' : '<p class="muted">' + t('adv.next.target') + '</p>');
  if (A.kind === 'none') return head + para(t(A.reason === 'cuePot' ? 'coach.cueOnly' : 'adv.none'));
  if (A.kind === 'aim') {
    const doText = t(A.thinner ? 'adv.aim.thinner' : 'adv.aim.fuller', { mm: A.contactMm }) + ' ' + t(A.err > 0 ? 'adv.aim.turnRight' : 'adv.aim.turnLeft', { deg: deg(A.err) });
    const m = L.facts.miss, why = m && m.kind === 'off-line' ? t('adv.why.aim', { w: deg(A.window), wide: cm(m.wide) }) : t('adv.why.aimShort', { w: deg(A.window) });
    return block(doText, why, 'tip.ghost');
  }
  return block(changeText(A) + ' ' + outcomeText(A), t(whyKey(A, L)), TIP_FOR[A.change]);
}
