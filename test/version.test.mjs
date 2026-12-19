// The app's version and the service worker's must be the same: node test/version.test.mjs
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([\d.]+)'/)[1];
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8').match(/VERSION = '([\d.]+)'/)[1];
if (app !== sw) { console.log(`✗ js/version.js says ${app} and sw.js says ${sw}`); process.exit(1); }
console.log(`✓ version ${app} in the app and the service worker`);
