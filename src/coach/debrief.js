/* The written breakdown of a played shot. Takes facts, returns HTML in the current language.
 * No DOM access, so it can be tested in Node. Every sentence is an i18n key; nothing is assembled from fragments. */
import { DEG } from '../core/constants.js';
import { t, say, num } from '../i18n/index.js';
import { d0, d1, d2, cm, hitName, marginName, ballName } from './words.js';
import { adviceHtml } from './advice.js';

const para = (s) => '<p>' + s + '</p>';
const list = (items) => '<ul><li>' + items.join('</li><li>') + '</li></ul>';

function missText(L) {
  const m = L.facts.miss;
  if (m.kind === 'no-contact') return t('miss.noContact');
  if (m.kind === 'wrong-ball') return t('miss.wrongBall', { ball: ballName(m.ball, L.game.ballSet) });
  if (m.kind === 'carom') return t('miss.carom');
  if (m.kind === 'other-pocket') return t('miss.otherPocket');
  if (m.kind === 'combination') return t('miss.combo');
  const parts = [t('miss.offLine', { deg: d1(m.err), wide: cm(m.wide) })];
  if (m.tooFull !== null) parts.push(t(m.tooFull ? 'miss.tooFull' : 'miss.tooThin'));
  if (!L.comp) parts.push(t('miss.noComp'));
  else if (Math.abs(L.aimOff) > 5e-4) parts.push(t('miss.aimOff', { deg: num(Math.abs(L.aimOff), 1) }));
  else if (!L.plan.solve.window) parts.push(t('miss.noWindow'));
  return parts.join(' ');
}

function cueBallText(L) {
  const f = L.facts, sh = L.plan.shot;
  const state = f.roll > 0.85 ? 'roll' : f.roll > 0.2 ? 'part' : f.roll >= -0.2 ? 'stun' : 'draw';
  const arrive = [t('cue.travel', { d: cm(f.travel), state: t('arr.' + state) })];
  if (sh.b < -0.05 && f.roll > 0.2) arrive.push(t('cue.drawWore'));
  else if (sh.b < -0.05 && f.roll >= -0.2) arrive.push(t('cue.lowStun'));
  else if (sh.b > -0.05 && sh.b < 0.3 && f.roll > 0.85) arrive.push(t('cue.pickedRoll'));

  const leave = [t('cue.contact', { deg: d0(f.cut), hit: hitName(f.cut) })], angles = { deg: f.deflect === null ? 0 : d0(f.deflect), tang: 90 - d0(f.cut) };
  if (f.cut < 3 * DEG) leave.push(t(f.roll > 0.2 ? 'straight.follow' : f.roll < -0.2 ? 'straight.draw' : 'straight.stun'));
  else if (f.deflect === null) leave.push(t('cue.stopped'));
  else if (state === 'roll') { const full = 1 - Math.sin(f.cut); leave.push(t(full > 0.22 && full < 0.78 ? 'rule30.in' : 'rule30.out', angles)); }
  else leave.push(t('leave.' + state, angles));

  const extra = [];
  if (Math.abs(f.throwAngle) > 0.3 * DEG) {
    const parts = [t('throw.base', { deg: d1(f.throwAngle) }), t(Math.abs(f.side) > 0.15 ? 'throw.side' : 'throw.cut')];
    if (L.comp && L.target != null) parts.push(t('throw.allowed'));
    extra.push(parts.join(' '));
  }
  if (Math.abs(sh.a) > 0.05 && sh.squirt > 0) extra.push(t('squirt', { deg: num(sh.squirt * Math.abs(sh.a) / 0.5, 1) }) + (sh.elev > 4 * DEG ? ' ' + t('swerve') : ''));
  if (f.cueRails > 0 && Math.abs(sh.a) > 0.1) extra.push(t('rails', { count: f.cueRails }));
  return para(arrive.join(' ')) + para(leave.join(' ')) + (extra.length ? list(extra) : '');
}

function headline(L) {
  if (L.prog) return [t(L.prog.made ? 'prog.head.made' : 'prog.head.missed'), L.prog.made ? 'good' : 'bad'];
  // In pyramid the cue ball may legally drop after contact; everywhere else losing it is a scratch.
  const f = L.facts, over = L.verdict.over, counts = !!L.game.cuePotCounts && f.hit, lost = f.scratch && !counts, n = f.potted.length + (f.scratch && counts ? 1 : 0);
  if (over === 'won') return [t('head.won'), 'good'];
  if (over === 'lost') return [t('head.lost'), 'bad'];
  if (L.target != null) return f.made && !lost ? [t('head.potted'), 'good'] : f.made ? [t('head.pottedScratch'), 'bad'] : [t('head.missed'), 'bad'];
  const key = n ? (lost ? 'head.pottedNScratch' : 'head.pottedN') : (lost ? 'head.playedScratch' : 'head.played');
  return [t(key, { count: n }), lost ? 'bad' : ''];
}

/**
 * @param {object} L played shot: { game, facts, verdict, plan: {shot, solve}, target, chain, pocket, cbTarget, comp, aimOff, guessStats }
 * @returns {{head: string, tone: string, html: string}}
 */
/** The progressive drill result: level change, points, where the aim was, and the run summary when it ends. */
function progText(L) {
  const p = L.prog, lv = p.after.level, was = p.before.level, out = [];
  if (p.repeat) return para(t('prog.repeat'));
  if (p.made) out.push(t('prog.points', { count: was }), t(lv > was ? 'prog.up' : 'prog.top', { level: lv }));
  else out.push(t(lv < was ? 'prog.down' : 'prog.bottom', { level: lv }));
  if (p.aimErr !== null) {
    const e = Math.abs(p.aimErr), fmt = (r) => num(r / DEG, r < 0.1 * DEG ? 3 : 2), w = fmt(p.window);
    out.push(e <= p.window ? t('prog.aimIn', { deg: fmt(e), w }) : t(p.aimErr > 0 ? 'prog.aimLeft' : 'prog.aimRight', { deg: fmt(e), w }));
  }
  let html = para(out.join(' '));
  if (p.after.done) html += para('<strong>' + t('prog.done', { made: p.after.made, total: p.after.log.length, score: p.after.score, best: p.best, level: lv }) + '</strong>');
  return html;
}

export function debrief(L) {
  const f = L.facts, v = L.verdict, [head, tone] = headline(L), out = ['<h2 class="verdict ' + tone + '">' + head + '</h2>'];
  if (L.prog) out.push(progText(L));
  if (v.notes.length) out.push(para(v.notes.map(say).join(' ')));
  if (f.miss) out.push(para(missText(L)));
  if (L.cbTarget && !f.scratch) {
    const d = Math.hypot(f.cueEnd.x - L.cbTarget.x, f.cueEnd.y - L.cbTarget.y), r = L.cbTarget.r || 0.1;
    out.push(para(d <= r ? t('pos.on', { d: cm(d) }) : d <= 2.5 * r ? t('pos.close', { d: cm(d) }) : t('pos.far', { d: cm(d) })));
  }
  if (L.guessStats) {
    const g = L.guessStats;
    out.push('<h3>' + t('guess.title') + '</h3>' + para(t('guess.result', { d: cm(g.d) }) + (g.n > 1 ? ' ' + t('guess.avg', { count: g.n, avg: cm(g.avg) }) : '')));
  }
  // The coach's advice: filled in by the app once the search in core/advice.js has finished.
  out.push('<div class="advice" id="advice">' + adviceHtml(L.advice || null, L) + '</div>');
  if (v.fouls.length) out.push('<h3>' + t('fouls.title') + '</h3>' + list(v.fouls.map(say)) + (v.ballInHand ? para(t('fouls.hand')) : ''));
  // Everything else, for when the player wants the mechanics in full.
  const more = [];
  if (f.hit) more.push('<h3>' + t('cue.title') + '</h3>' + cueBallText(L));
  if (L.target != null) {
    const s = L.plan.solve;
    more.push('<h3>' + t('forgive.title') + '</h3>' + para(s.window ? t('forgive.window', { deg: d2(s.margin), name: marginName(s.margin) }) : t('forgive.none')) +
      '<p id="mcOut" class="muted">' + t('mc.working') + '</p><p id="rankOut"></p>');
  }
  if (more.length) out.push('<details class="more"><summary>' + t('adv.details') + '</summary>' + more.join('') + '</details>');
  return { head, tone, html: out.join('') };
}
