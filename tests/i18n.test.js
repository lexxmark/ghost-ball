import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogues, LANGUAGES, setLanguage, t, say, ordinal, num, detectLanguage } from '../src/i18n/index.js';
import { msg } from '../src/core/message.js';
import { makeTable } from '../src/core/table.js';
import { emptyBalls, placeBalls } from '../src/core/position.js';
import { solveAim } from '../src/core/aim.js';
import { simulate } from '../src/core/simulate.js';
import { shotFacts } from '../src/core/shotfacts.js';
import { ALL_GAMES } from '../src/games/index.js';
import { eightBall } from '../src/games/eightball.js';
import { nineBall } from '../src/games/nineball.js';
import { DRILLS } from '../src/core/setups.js';
import { debrief } from '../src/coach/debrief.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const en = catalogues.en, ids = Object.keys(catalogues);
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const isPlural = (v) => v && typeof v === 'object' && !Array.isArray(v) && typeof v.other === 'string';
const shape = (v) => (Array.isArray(v) ? '[' + v.map(shape).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => k + ':' + shape(v[k])).join(',') + '}' : 's');
const MISSING = '⟦';
const J = (game, state, before, rep) => game.judge(state, before, rep, makeTable());
function files(dir) { return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; }); }

test('every language in the menu has a catalogue with exactly the English keys', () => {
  assert.deepEqual(LANGUAGES.map((l) => l.id).sort(), ids.slice().sort());
  for (const id of ids) assert.deepEqual(Object.keys(catalogues[id]).sort(), Object.keys(en).sort(), id);
});
test('translations keep the placeholders and the structure of the English text', () => {
  for (const id of ids) for (const key of Object.keys(en)) {
    const a = en[key], b = catalogues[id][key];
    if (typeof a === 'string') { assert.equal(typeof b, 'string', `${id} ${key}`); assert.equal(holes(b), holes(a), `${id} ${key}`); }
    else if (isPlural(a)) {
      assert.ok(isPlural(b), `${id} ${key} must have plural forms`);
      const want = new Intl.PluralRules(id, { type: key === 'ordinal' ? 'ordinal' : 'cardinal' }).resolvedOptions().pluralCategories;
      for (const cat of want) assert.equal(typeof b[cat], 'string', `${id} ${key} lacks the "${cat}" form`);
      for (const form of Object.values(b)) assert.equal(holes(form), holes(a.other), `${id} ${key}`);
    } else assert.equal(shape(b), shape(a), `${id} ${key}`);
  }
});
test('plural forms, ordinals and numbers follow the language', () => {
  setLanguage('ru');
  assert.deepEqual([1, 3, 5, 21, 112].map((count) => t('count.balls', { count })), ['1 шар', '3 шара', '5 шаров', '21 шар', '112 шаров']);
  assert.equal(ordinal(2), '2-й'); assert.equal(num(2.25, 1).replace('.', ','), num(2.25, 1));
  setLanguage('en');
  assert.deepEqual([1, 2, 3, 4, 11, 22].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '22nd']);
  assert.equal(t('no.such.key'), '⟦no.such.key⟧');
  assert.equal(say(msg('note.won', { innings: msg('count.innings', { count: 2 }) })), 'Rack won in 2 innings.');
});
test('the saved language wins, then the browser language, then English', () => {
  assert.equal(detectLanguage('ru', ['en-US']), 'ru'); assert.equal(detectLanguage('', ['ru-RU', 'en']), 'ru');
  assert.equal(detectLanguage('xx', ['de-DE']), 'en'); assert.equal(detectLanguage(undefined), 'en');
});
test('every key used in the page and the code exists', () => {
  const html = readFileSync(join(SRC, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n(?:-title|-aria)?="([^"]+)"/g)) assert.ok(m[1] in en, 'index.html: ' + m[1]);
  for (const file of files(SRC).filter((f) => f.endsWith('.js') && !f.includes('i18n'))) {
    const code = readFileSync(file, 'utf8');
    for (const m of code.matchAll(/\b(?:t|msg|tData|muted|li|note)\(\s*'([a-z0-9][\w.]*)'/gi)) {
      const key = m[1];
      if (key.endsWith('.')) assert.ok(Object.keys(en).some((k) => k.startsWith(key)), `${file}: no key starts with ${key}`);
      else assert.ok(key in en, `${file}: ${key}`);
    }
  }
  for (const g of ALL_GAMES) { assert.ok(g.memo in en, g.id + ' memo'); if (g.nameKey) assert.ok(g.nameKey in en); }
  for (const d of DRILLS) for (const part of ['name', 'goal']) assert.ok(`drill.${d.id}.${part}` in en, d.id);
});
test('rules speak every language: verdicts and status lines have words for all their messages', () => {
  const balls = emptyBalls(); [0, 1, 2, 8, 9, 10].forEach((id, i) => { balls[id].on = true; balls[id].x = i * 0.1; });
  const r = (o) => ({ hit: true, firstBall: 1, potted: [], scratch: false, railAfterHit: true, called: null, calledMade: false, ...o });
  const cases = [
    J(eightBall, eightBall.newState(), balls, r({ potted: [8], scratch: true })),
    J(eightBall, { breakShot: false, group: null, innings: 1, over: null }, balls, r({ firstBall: 8, railAfterHit: false })),
    J(eightBall, { breakShot: false, group: null, innings: 1, over: null }, balls, r({ firstBall: 9, potted: [9], called: { ball: 9, pocket: 3 }, calledMade: true })),
    J(eightBall, { breakShot: false, group: 'solids', innings: 2, over: null }, balls, r({ firstBall: 9, potted: [8] })),
    J(eightBall, { breakShot: false, group: 'solids', innings: 2, over: null }, balls, r({ hit: false, firstBall: null })),
    J(nineBall, nineBall.newState(), balls, r({ firstBall: 2, potted: [9] })),
    J(nineBall, { breakShot: false, innings: 3, over: null }, balls, r({ firstBall: 1, potted: [9] }))
  ];
  const states = [[eightBall, eightBall.newState()], [eightBall, { breakShot: false, group: null, innings: 1, over: null }],
    [eightBall, { breakShot: false, group: 'stripes', innings: 2, over: null }], [eightBall, { breakShot: false, group: 'solids', innings: 2, over: 'won' }],
    [nineBall, nineBall.newState()], [nineBall, { breakShot: false, innings: 2, over: null }]];
  for (const id of ids) {
    setLanguage(id);
    for (const v of cases) for (const m of v.fouls.concat(v.notes)) { const s = say(m); assert.ok(s && !s.includes(MISSING) && !/\{\w+\}/.test(s), `${id}: ${JSON.stringify(m)} -> ${s}`); }
    for (const [g, st] of states) { const s = say(g.status(st, balls)); assert.ok(s && !s.includes(MISSING) && !/\{\w+\}/.test(s), `${id}: ${s}`); }
  }
  setLanguage('en');
});
test('the shot breakdown is written in the chosen language with nothing missing', () => {
  const T = makeTable(), p = T.pockets[3];
  const balls = placeBalls(T, emptyBalls(), [[0, -0.1, -0.15], [1, 0.42, 0.15], [2, -0.5, 0.2]], true);
  const sp = { speed: 1.6, a: 0.3, b: -0.2, elev: 0.1, squirt: 2.5 }, solve = solveAim(T, balls, 0, [1], 3, sp);
  for (const [aimOff, target] of [[0, 1], [1.5, 1], [0, null]]) {
    const shot = { cueId: 0, phi: solve.phi + aimOff * Math.PI / 180, ...sp }, sim = simulate(T, balls, shot, { events: true, frames: true });
    const facts = shotFacts(T, sim, { pre: balls, chain: target ? [1] : [], pocket: target ? 3 : null, target, solve });
    const L = { game: nineBall, facts, plan: { shot, solve }, target, chain: target ? [1] : [], pocket: target ? 3 : null, cbTarget: { x: p.tx - 0.4, y: 0 }, comp: true, aimOff,
      guessStats: { d: 0.31, n: 4, avg: 0.2 }, verdict: J(nineBall, { breakShot: false, innings: 1, over: null }, balls, { hit: facts.hit, firstBall: facts.firstBall, potted: facts.potted, scratch: facts.scratch, railAfterHit: facts.railAfterHit, called: null, calledMade: facts.made }) };
    for (const id of ids) {
      setLanguage(id); const d = debrief(L);
      assert.ok(d.head && !d.html.includes(MISSING) && !/\{\w+\}/.test(d.html), `${id}: ${d.html}`);
      assert.equal(/[а-яё]/i.test(d.html.replace(/<[^>]+>/g, '')), id === 'ru', `${id} text is in the right alphabet`);
    }
  }
  setLanguage('en');
});
