const { chromium } = require('playwright');
const D = __dirname + '/';
const sets = {
  'phones.png': ['iphone-dark-home', 'iphone-dark-stage', 'iphone-dark-chords', 'iphone-dark-tuner'],
  'phones-light.png': ['iphone-light-songs', 'iphone-light-song', 'iphone-light-game', 'iphone-light-tuner'],
};
(async () => {
  const b = await chromium.launch();
  for (const [out, list] of Object.entries(sets)) {
    const p = await b.newPage({ viewport: { width: 1640, height: 860 }, deviceScaleFactor: 1 });
    await p.setContent(`<body style="margin:0;background:transparent;display:flex;gap:28px;padding:20px;justify-content:center">${list.map(n => `<img src="data:image/png;base64,${require("fs").readFileSync(D + "raw-" + n + ".png").toString("base64")}" style="width:380px;border-radius:44px;box-shadow:0 8px 30px rgba(0,0,0,.35)">`).join('')}</body>`);
    await p.waitForTimeout(500);
    await p.screenshot({ path: D + out, omitBackground: true });
  }
  await b.close();
  const fs = require('fs');
  fs.renameSync(D + 'raw-mac-dark-song.png', D + 'mac-song.png');
  fs.renameSync(D + 'raw-mac-dark-chords.png', D + 'mac-chords.png');
  for (const f of fs.readdirSync(D)) if (f.startsWith('raw-')) fs.unlinkSync(D + f);
})();
