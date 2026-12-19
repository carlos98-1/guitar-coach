# Changelog

Every published version, newest first. Format: **MAJOR.MINOR.PATCH**
(see [CONTRIBUTING.md](CONTRIBUTING.md#versions)).

## 1.0.0 · December 19, 2026

First version of Guitar Coach, built on [Ukulele Coach](https://github.com/Meleangel28/ukulele-coach) 1.3.2 (MIT).

- **Six strings.** Tuner for standard, Drop D, half step down, Open G and DADGAD, with guided mode
  from the 6th string to the 1st. Chord diagrams with muted strings (×) and barres.
- **45 chords in 4 books**: open chords, sevenths & sus, power chords and barre chords. Any other chord
  in a song gets a playable shape worked out for it (slash chords included).
- **Chord recognition made for guitar**: it compares what the microphone hears with the notes and
  harmonics of each shape's exact voicing, rejects single strings, and has special rules for power chords.
- **Sync like Habla**: paste a GitHub token with the *gist* permission and your progress is kept in a
  secret Gist and merged between your Mac and iPhone. No other server involved.
- **Ultimate Guitar search** through your own search server (Cloudflare Worker or `serve.py`), set in
  ⚙️ Settings → Search server.
- English only, new navy and amber look, new icon, games and packs for guitar keys, power chords and barre chords.
