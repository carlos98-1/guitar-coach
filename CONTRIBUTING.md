# Contributing to Guitar Coach

Thanks for wanting to help! Fixing a bug, adding a chord shape, improving a text or telling us what
was hard to understand: it all counts. Open an [issue](../../issues/new/choose) for bugs and ideas.

## Run the app on your computer

Nothing to install or build: it's HTML, CSS and JavaScript.

```bash
git clone https://github.com/carlos98-1/guitar-coach.git
cd guitar-coach
python serve.py        # open http://localhost:8790
```

The microphone works on `localhost`. If you change a file and don't see it, reload with
**Cmd+Shift+R** / **Ctrl+Shift+R** (the app keeps a copy to work offline).

## How it's organized

| Where | What's there |
| --- | --- |
| `js/views/` | one screen per file: `songs.js` (songs and stage mode), `tuner.js`, `chords.js`, `game.js`, `ear.js`, `home.js` |
| `js/chords.js` | the 4 chord books, shapes (`frets` from the low E to the high E, `-1` = muted) and diagrams |
| `js/audio.js`, `js/listen.js` | microphone, tuner (YIN) and chord recognition (voicing + harmonics) |
| `js/sheet.js`, `js/cleanup.js` | reading, tidying and drawing chord sheets |
| `js/store.js` | what's saved in the browser, stars, achievements, streak, and `mergeState` for sync |
| `js/sync.js` | sync through a secret GitHub Gist |
| `js/tabs.js`, `js/config.js` | talking to the search server (address set in ⚙️ Settings) |
| `bridge/worker.js`, `serve.py` | the search server: Ultimate Guitar and YouTube |
| `css/app.css` | all the styles |
| `sw.js` | the offline copy: if you add a `.js` file, add it to `SHELL` |

## Texts

- **Every text the user sees goes through `t('key')`** from `js/i18n.js` (`tn` for plurals, `num`
  and `date` for numbers and dates), with the text in `js/lang/en.js`.
- Run `node test/i18n.test.mjs` before sending: it checks every key used in the code exists.
- `js/cleanup.js` also understands chord sheets written with Spanish chord names (`Do`, `Rem`), so a
  few of its rules mention Spanish on purpose.

## Sending a change

1. Fork, create a branch and make your change.
2. **Test it at iPhone size** (Safari's Responsive Design Mode, or Chrome's device toolbar) and at desktop size.
3. Check the console shows no errors.
4. Open the pull request saying what you changed and why, with a screenshot if it's visible.

## House rules

- **No copyrighted lyrics or chord sheets** in the repository, not even in examples or tests. Use made-up songs.
- **No accounts:** each person's data lives in their browser. Gist sync is optional.
- **Simple, friendly texts.** The person using the app is learning guitar, not programming.
- Buttons with their name, not just icons, and at least 44 px so they're easy to tap.

## Versions

Three numbers, **MAJOR.MINOR.PATCH**, shown in the ⚙️ settings.

- A fix bumps the last number (1.0.0 → 1.0.1); something new, the middle one (1.0.1 → 1.1.0).
- Change `VERSION` in `js/version.js` **and** in `sw.js` (`node test/version.test.mjs` checks they match):
  that's how installed apps pick up the new version.
- Write what's new in `CHANGELOG.md` and in the `version.news.*` keys of `js/lang/en.js`.
- Each published version gets a GitHub release (`v1.0.1`).

## Pictures

To retake the README pictures with made-up demo songs: `python serve.py 8790`, then
`node docs/capture.cjs && node docs/montage.cjs` (needs Playwright).

By contributing you agree that your work is published under the project's [MIT license](LICENSE).
