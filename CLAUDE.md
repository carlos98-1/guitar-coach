# Guitar Coach: rules for working on this project

## Keep the docs up to date

After every change, before publishing:

- Check `README.md`, `SELF-HOSTING.md`, `CONTRIBUTING.md` and `CHANGELOG.md`: they must describe what
  the app does today. Everything is in English.
- If something visible in the pictures changed, retake them: serve the app (`python serve.py 8790`),
  then `node docs/capture.cjs && node docs/montage.cjs`. Look at the images before publishing. They use
  made-up demo songs only, never the owner's real data or copyrighted lyrics.

## Versions

Each release bumps the version (MAJOR.MINOR.PATCH) in `js/version.js` and `sw.js`
(`node test/version.test.mjs`), with an entry in `CHANGELOG.md`, the `version.news.*` keys in
`js/lang/en.js`, and a GitHub release (`gh release create vX.Y.Z`).

## Checks

- `node test/i18n.test.mjs`: every text key used in the code exists in `js/lang/en.js`.
- `node test/version.test.mjs`: the two version numbers match.
- Test at iPhone size and at Mac size; the console must show no errors.

## Credit

Guitar Coach is built on Ukulele Coach by Meleangel28 (MIT). Keep the credit in `README.md` and `LICENSE`.
