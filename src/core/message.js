/**
 * A translatable message produced by a pure layer (core, games): a catalogue key plus values.
 * Values may be numbers, strings or other messages. The app turns it into words with i18n `say()`.
 * @param {string} key @param {Object<string, *>} [params]
 */
export const msg = (key, params) => ({ key, params });
