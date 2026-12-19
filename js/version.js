// App version (MAJOR.MINOR.PATCH). When publishing:
//  - a fix bumps the last number (1.0.0 → 1.0.1); something new, the middle one (1.0.1 → 1.1.0);
//  - also change VERSION in sw.js (test/version.test.mjs checks they match), add what's new to
//    CHANGELOG.md and to the version.news.* keys (js/app.js shows them when you tap the version).
export const VERSION = '1.0.0';
