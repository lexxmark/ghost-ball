/* Languages. Pure: no DOM, works in Node.
 *
 * A catalogue (en.js, ru.js) maps keys to one of:
 *   'text with {placeholders}'
 *   { one, few, many, other }   plural forms, chosen by the numeric `count` parameter
 *   arrays / objects            structured content (rule memos), read with tData()
 * To add a language: copy en.js, translate the values, register it below. tests/i18n.test.js checks that
 * every catalogue has the same keys, placeholders and plural forms the language needs.
 */
import en from './en.js';
import ru from './ru.js';

const CATALOGUES = { en, ru };
/** Shown in the language menu, each in its own language. */
export const LANGUAGES = [{ id: 'en', name: 'English' }, { id: 'ru', name: 'Русский' }];

let lang = 'en', cardinal = new Intl.PluralRules('en'), ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' });

export function setLanguage(id) {
  lang = CATALOGUES[id] ? id : 'en';
  cardinal = new Intl.PluralRules(lang); ordinalRules = new Intl.PluralRules(lang, { type: 'ordinal' });
  return lang;
}
export const getLanguage = () => lang;
/** The saved choice if valid, else the first browser language we have, else English. */
export function detectLanguage(saved, preferred = []) {
  if (CATALOGUES[saved]) return saved;
  for (const p of preferred) { const id = String(p || '').toLowerCase().split('-')[0]; if (CATALOGUES[id]) return id; }
  return 'en';
}

const missing = (key) => '⟦' + key + '⟧';
function lookup(key) { const m = CATALOGUES[lang][key]; return m === undefined ? CATALOGUES.en[key] : m; }
function fill(text, params) {
  return params ? text.replace(/\{(\w+)\}/g, (all, name) => (name in params ? String(params[name]) : all)) : text;
}
function pick(forms, rules, n) { const f = forms[rules.select(n)]; return f === undefined ? forms.other : f; }

/** Translate a key. A missing key shows as ⟦key⟧ so it is easy to spot. */
export function t(key, params) {
  let m = lookup(key);
  if (m && typeof m === 'object' && !Array.isArray(m)) m = pick(m, cardinal, params && typeof params.count === 'number' ? params.count : 0);
  return typeof m === 'string' ? fill(m, params) : missing(key);
}
/** Structured content (arrays, objects) stored under a key. */
export function tData(key) { const m = lookup(key); return m === undefined ? null : m; }
/** "2nd", "3rd" in English; "2-й" in Russian. */
export function ordinal(n) { const forms = lookup('ordinal'); return forms ? fill(pick(forms, ordinalRules, n), { n }) : String(n); }
/** A number with the language's decimal mark. */
export function num(value, digits = 0) {
  return new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(value);
}
export function upperFirst(s) { return s ? s.charAt(0).toLocaleUpperCase(lang) + s.slice(1) : s; }

/** Turn a message from core/message.js (or a list of them) into words. Nested messages are translated first. */
export function say(m) {
  if (m == null) return '';
  if (typeof m !== 'object') return String(m);
  if (Array.isArray(m)) return m.map(say).filter(Boolean).join(' ');
  const p = {};
  if (m.params) Object.keys(m.params).forEach((k) => { const v = m.params[k]; p[k] = v && typeof v === 'object' ? say(v) : v; });
  return t(m.key, p);
}
export const catalogues = CATALOGUES; // for tests
