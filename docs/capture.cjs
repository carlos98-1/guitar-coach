// README pictures from made-up demo songs (never real data).
// Serve the app first: python serve.py 8790, then: node docs/capture.cjs && node docs/montage.cjs
const { chromium, devices } = require('playwright');
const OUT = __dirname + '/raw-';
const DAY = 86400000;
const SONGS = [
  ['Campfire Road', 'The Demo Band', `[Verse 1]\nG              Em\nDown the campfire road we go\nC                 D\nSinging songs that we all know\nG              Em\nStars are out and the night is slow\nC         D          G\nPlay it one more time\n\n[Chorus]\nC        G\nStrum it loud\nD            Em\nUnder the open sky\nC        G          D\nStrum it loud and let it fly`],
  ['Rainy Tuesday', 'Sample Strings', `[Verse]\nAm          F\nRain on the window pane\nC              G\nTuesday is here again\nAm            F\nCoffee and a quiet tune\nC              E\nSun will be back soon\n\n[Chorus]\nF         G         Am\nLet it pour, let it pour\nF           G         C\nI've got my guitar for sure`],
  ['First Light', 'Practice Club', `[Intro]\nE5  A5  D5\n\n[Verse]\nE            A\nWake up early, grab the pick\nD              E\nEvery chord is a brand new trick\nE            A\nOne more change and then one more\nB7                E\nThat's what practice is for`],
];
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  for (const [label, opts] of [['iphone', devices['iPhone 13']], ['mac', { viewport: { width: 1440, height: 900 } }]]) {
    for (const scheme of ['dark', 'light']) {
      if (label === 'mac' && scheme === 'light') continue;
      let ctx = await b.newContext({ ...opts, colorScheme: scheme, permissions: ['microphone'] });
      await ctx.addInitScript(() => localStorage.setItem('gc-bienvenida', '1'));
      await ctx.route(/lrclib\.net|youtube\.com|deezer|jsdelivr/, r => r.abort());
      let p = await ctx.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      for (const [title, artist, sheet] of SONGS) {
        await p.goto('http://localhost:8790/#/editar/nueva'); await p.waitForTimeout(600);
        await p.fill('#title', title); await p.fill('#artists', artist); await p.fill('#sheet', sheet);
        await p.click('#save'); await p.waitForTimeout(900);
      }
      let st = await p.evaluate(() => JSON.parse(localStorage.getItem('gc-state-v1')));
      const now = Date.now(), ymd = d => new Date(d).toLocaleDateString('sv');
      st.days = []; for (let i = 1; i <= 12; i++) st.days.push(ymd(now - i * DAY));
      const rec = (good, ago, det, ms) => ({ good, hard: 1, streakGood: good, interval: good >= 3 ? 7 : 1, last: now - ago * DAY, first: now - 20 * DAY, bestMs: ms, detected: det, lastDetected: now - ago * DAY, reviewDay: ymd(now - ago * DAY) });
      st.chords = { Em: rec(5, 1, 42, 900), G: rec(4, 2, 35, 1300), C: rec(4, 1, 30, 1500), D: rec(3, 3, 22, 1700), Am: rec(5, 2, 38, 1100), E: rec(3, 12, 18, 1400), A: rec(2, 1, 9, 2100), E5: rec(3, 1, 25, 700), A5: rec(2, 1, 12, 800), F: rec(1, 1, 4, 3400) };
      const order = ['Campfire Road', 'Rainy Tuesday', 'First Light'], stat = ['en-proceso', 'puliendo', 'aprendida'];
      st.songs.forEach(s => { const i = order.indexOf(s.title); s.status = stat[i]; s.playCount = 3 + i * 2; s.lastPlayed = now - (i + 1) * DAY; s.ytNone = true; });
      st.freezes = 1;
      await ctx.close();
      ctx = await b.newContext({ ...opts, colorScheme: scheme, permissions: ['microphone'] });
      await ctx.route(/lrclib\.net|youtube\.com|deezer|jsdelivr/, r => r.abort());
      await ctx.addInitScript(json => { if (!sessionStorage.getItem('demo')) { sessionStorage.setItem('demo', '1'); localStorage.setItem('gc-bienvenida', '1'); localStorage.setItem('gc-state-v1', json); } }, JSON.stringify(st));
      p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
      // let the app hand out the achievements once, so no pop-ups cover the pictures
      for (const r of ['inicio', 'acordes', 'juego']) { await p.goto('http://localhost:8790/#/' + r); await p.waitForTimeout(1500); }
      await p.waitForTimeout(3000);
      const earned = await p.evaluate(() => localStorage.getItem('gc-state-v1'));
      await ctx.close();
      ctx = await b.newContext({ ...opts, colorScheme: scheme, permissions: ['microphone'] });
      await ctx.route(/lrclib\.net|youtube\.com|deezer|jsdelivr/, r => r.abort());
      await ctx.addInitScript(json => { if (!sessionStorage.getItem('demo')) { sessionStorage.setItem('demo', '1'); localStorage.setItem('gc-bienvenida', '1'); localStorage.setItem('gc-state-v1', json); } }, earned);
      p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
      const shots = label === 'iphone'
        ? [['inicio', 'home'], ['canciones/' , 'songs'], ['acordes', 'chords'], ['afinador', 'tuner'], ['juego', 'game']]
        : [['inicio', 'home'], ['acordes', 'chords']];
      for (const [r, name] of shots) {
        await p.goto('http://localhost:8790/#/' + r.replace(/\/$/, '')); await p.waitForTimeout(1300);
        await p.screenshot({ path: `${OUT}${label}-${scheme}-${name}.png` });
      }
      // one song page
      await p.goto('http://localhost:8790/#/canciones'); await p.waitForTimeout(800);
      await p.click('text=Campfire Road'); await p.waitForTimeout(1500);
      await p.screenshot({ path: `${OUT}${label}-${scheme}-song.png` });
      await p.click('#stageBtn'); await p.waitForTimeout(7000);
      await p.screenshot({ path: `${OUT}${label}-${scheme}-stage.png` });
      console.log(label, scheme, errs.length ? errs.join(' | ') : 'no errors');
      await ctx.close();
    }
  }
  await b.close();
})();
