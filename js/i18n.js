// App texts. Everything the user sees comes from t('key') and lives in js/lang/en.js
// (test/i18n.test.mjs checks that every key used in the code exists).
//
//   t('songs.title')                    → "Songs"
//   t('songs.played', { n: 3 })         → replaces {n} in the text
//   tn('songs.times', 3)                → uses 'songs.times.one' or 'songs.times.other' depending on n
//   num(1.5, 1)                         → "1.5"
//   date(Date.now(), { month: 'long' }) → a date in English
import en from './lang/en.js';

export const lang = 'en';
const dict = en;
if (typeof document !== 'undefined') document.documentElement.lang = lang;

const fill = (s, vars) => vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;

export function t(key, vars) {
  const s = dict[key];
  if (s === undefined) { console.warn('i18n: missing key', key); return key; }
  return fill(s, vars);
}
// plural: 'key.one' when n is 1, 'key.other' otherwise; {n} holds the number
export const tn = (key, n, vars) => t(`${key}.${n === 1 ? 'one' : 'other'}`, { n: num(n), ...vars });

export const num = (x, digits) => Number(x).toLocaleString(lang, digits == null ? undefined : { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const date = (d, opts) => new Date(d).toLocaleDateString(lang, opts);

// Fixed texts in the HTML: data-i18n (text), data-i18n-title, data-i18n-aria (aria-label)
export function translateDom(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(n => { n.textContent = t(n.dataset.i18n); });
  root.querySelectorAll('[data-i18n-title]').forEach(n => { n.title = t(n.dataset.i18nTitle); });
  root.querySelectorAll('[data-i18n-aria]').forEach(n => { n.setAttribute('aria-label', t(n.dataset.i18nAria)); });
}
