<div align="center">

<img src="icon.svg" width="96" alt="Guitar Coach logo">

# Guitar Coach

**Learn guitar with an app that listens to you play.**

A tuner, chords that check themselves off when the microphone hears them, your songs with the
lyrics synced to the video, games, and a streak that keeps you playing every day.
Made for acoustic and electric beginners.

**[▶ Open the app](https://carlos98-1.github.io/guitar-coach/)** · no accounts · free · works on iPhone and Mac (and anywhere else with a modern browser)

<img src="docs/phones.png" alt="The app on four phones: the Today screen with the streak, a song in stage mode, the chord books and the tuner" width="820">

</div>

> Guitar Coach is built on **[Ukulele Coach](https://github.com/Meleangel28/ukulele-coach)** by Meleangel28 (MIT).
> The songs, games, streak and lyrics sync come from there; the 6-string chords, tuner, chord
> recognition, GitHub sync and Ultimate Guitar search are new.

---

## How it works

1. **Tune.** Play a string and the needle tells you whether to tune up or down. Standard, Drop D,
   half step down, Open G and DADGAD.
2. **Learn chords.** Four books, from open chords to barre chords. Play one and the microphone marks it.
3. **Add a song.** Paste a YouTube link: the app fills in the title, the artist and the tempo, and
   looks for the chord sheet on Ultimate Guitar (with your own search server, see below). Or paste the chords yourself.
4. **Play.** The lyrics move along with the video, each chord sits above its word, and the
   microphone counts the chords you play.
5. **Come back tomorrow.** *Today* builds your practice: which chord to review, which one to learn
   next, which song to play.

## What's inside

### 🎸 45 chords in 4 books that check themselves off

<img src="docs/mac-chords.png" alt="Chord books on a Mac: diagrams with muted strings, and the mastered, learning and getting rusty states" width="820">

| Book | Chords |
| --- | --- |
| 1 · Open chords | Em Am C G D E A Dm Fmaj7 Cadd9 |
| 2 · Sevenths & sus | E7 A7 D7 G7 C7 B7 Am7 Em7 Dm7 Cmaj7 Asus2 Asus4 Dsus2 Dsus4 Esus4 |
| 3 · Power chords | E5 A5 D5 G5 F5 C5 B5 F#5 |
| 4 · Barre chords | F Fm Bm B Bb F#m F# Gm Cm C#m Ab Bm7 |

Diagrams show the six strings, which ones to mute (×) and where the barre goes. You play, the
microphone recognises the chord and marks it **learning**, **mastered** (heard on 3 different days)
or **getting rusty** (you haven't played it in a while). Any other chord in a song (slash chords,
9ths, dim…) gets a playable shape worked out for it.

**How it hears a guitar:** the app knows the exact voicing of each shape (which string plays which
note), so it compares what the microphone hears with the notes *and their harmonics* that shape
makes. It tells apart chords that share notes (C and Cadd9, G and Em), rejects a single plucked
string, and has three strictness levels (*Strict*, *Normal*, *Easy*). Power chords get their own
rules, since two notes are easy to confuse with one.

### 🎶 Your songs, with the lyrics in time with the video

<img src="docs/mac-song.png" alt="A song page on a Mac: lyrics with chords above them, chord diagrams and the chord counter" width="820">

- **Chords above the lyrics** and the current line highlighted while the video plays.
  Tap a word and the video jumps there.
- **Synced lyrics** from [LRCLIB](https://lrclib.net), automatically. If they run early or late,
  one tap on the line being sung lines them up.
- **Follow my voice**: no video? Sing, and the lyrics follow you.
- **Stage mode**: full screen, big lyrics, and the *Now* and *Next* chords.
- **Strum patterns** with arrows on the beat, and the song's **tempo** (from Deezer).
- **Print it** for a clean black-and-white page.
- Up to **5 ⭐** per song, from "you played it" to "mastered".

### ✨ Chord sheets, tidied and checked

Chord sheets from the internet come as they come. When you bring one in, the app tidies it
(sections like `[Chorus]`, `A#` → `Bb`, capo noted), fixes the lyrics against LRCLIB, warns you
if it's incomplete, and lets you swap it for another version. All on your device, no AI.

### ⏱️ Games and 🔥 a daily habit

- **Time trial**: play the chord on screen before the clock runs out. Groups by key, power chords and barre chords.
- **Train your ear**: the app plays a chord, you guess which.
- **Daily challenge**: the same chords for everyone, one run counts.
- A **day streak**, a weekly goal that earns **streak shields**, a practice plan for today,
  and **37 achievements**.

<div align="center">
<img src="docs/phones-light.png" alt="Light mode: song list, a song page, the games and the tuner" width="820">

*Light, dark or automatic, to match your device.*
</div>

## Install it on your iPhone and Mac

**iPhone:** open **<https://carlos98-1.github.io/guitar-coach/>** in **Safari**, tap
**Share → Add to Home Screen**. It opens full screen like an app and works offline.

**Mac:** open the same address in **Safari** and choose **File → Add to Dock** (macOS Sonoma or
later). Chrome and Edge work too (*Install app* in the address bar).

The first time you use the tuner or chords, allow the microphone.

## Sync your progress between devices (GitHub Gist)

No accounts and no server of ours: your progress is kept in a **secret Gist on your own GitHub account**.

1. On one device, open **Songs → Set up sync** and tap **Create a GitHub token**. GitHub opens with
   the **gist** permission already ticked: set *Expiration* to *No expiration*, click
   **Generate token** and copy it.
2. Paste it in the app and tap **Connect**. The app creates a secret Gist called
   `guitar-coach-progress.json` (or finds the one it made before).
3. On your other device, open **Songs → Set up sync** and paste the same token, or tap
   **Add another device** on the first one and paste that code instead.

From then on, the app syncs when it opens, when you come back to it and a few seconds after each
change. Both devices' progress is **merged**: songs, chord progress, records, streak days and
achievements from each side are kept, and a song you delete stays deleted.

The token only stays on your devices (it's never written to the Gist or to backups). It can only
read and write Gists. To stop, tap **Stop syncing on this device**, or delete the token on GitHub.

## Chord sheet search (your own search server)

A web page can't read YouTube search results or Ultimate Guitar directly, so the app talks to a
small **search server** that you run yourself. It's free on Cloudflare Workers and takes about 10 minutes:

```bash
cd bridge
npx wrangler login      # sign in to a free Cloudflare account
npx wrangler deploy     # prints https://guitar-coach-bridge.<you>.workers.dev
```

Then in the app: **⚙️ Settings → Search server**, paste that address, done. Each device needs it once.

| Route | What it does |
| --- | --- |
| `/api/tabsearch` | searches Ultimate Guitar and keeps the *Chords* results, best rated first |
| `/api/tab` | fetches one Ultimate Guitar chord sheet (with its capo) |
| `/api/ytsearch` | searches for videos on YouTube |
| `/api/ytinfo` | title and channel of a video (YouTube oEmbed) |

The server only answers the addresses in `ALLOWED` in [`bridge/worker.js`](bridge/worker.js)
(`carlos98-1.github.io` and `localhost`) and limits each person to 60 requests a minute. On your
computer, `python serve.py` is a search server too (it serves the app on <http://localhost:8790>).

Without a search server everything else still works: paste the YouTube link and the chord sheet
yourself, and the lyrics sync and tempo are found on their own.

> ⚠️ **About Ultimate Guitar and YouTube.** This project isn't affiliated with them. Reading their
> pages automatically **goes against Ultimate Guitar's terms of use**, and they can change or block
> it at any time. It's meant for your own personal practice: **you decide whether to run it, at your
> own risk.** Don't publish or share copyrighted chord sheets or lyrics.

## Privacy

- Your data lives in your browser (`localStorage`). There are no accounts.
- If you turn on sync, a copy of your progress goes to a secret Gist on your GitHub account, and nowhere else.
  Secret Gists aren't listed publicly, but anyone with the Gist's link can open it.
- *Songs → Backup* downloads a file with everything.
- Microphone sound is analysed on your device. *Follow my voice* uses your browser's speech
  recognition, which may send audio to Apple or Google; the Whisper fallback runs on your device
  (it downloads the model the first time, about 80–100 MB).

## Run it yourself

It's static files with no build step. See **[SELF-HOSTING.md](SELF-HOSTING.md)** for your own copy on
GitHub Pages, your own search server, or running it only on your computer.

## Built with

HTML, CSS and JavaScript, no build step. Chords are recognised with the Web Audio API; the tuner
uses the YIN pitch detector.

## Thanks 💛

- **[Ukulele Coach](https://github.com/Meleangel28/ukulele-coach)** by Meleangel28, which this app grew from.
- **[LRCLIB](https://lrclib.net)**: free synced lyrics made by its community.
- **[Whisper](https://github.com/openai/whisper)** in the [onnx-community](https://huggingface.co/onnx-community)
  versions, **[Transformers.js](https://github.com/huggingface/transformers.js)** and
  **[ONNX Runtime Web](https://github.com/microsoft/onnxruntime)**: speech recognition in the browser.
- **[jsDelivr](https://www.jsdelivr.com)**, **[Google Fonts](https://fonts.google.com)**,
  **[Wrangler](https://github.com/cloudflare/workers-sdk)**, the **Deezer** and **YouTube oEmbed** APIs,
  and the **[Ultimate Guitar](https://www.ultimate-guitar.com)** community.

## Contributing

Ideas and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [roadmap](ROADMAP.md).

## License

[MIT](LICENSE). Original work © Meleangel28, guitar version © carlos98-1.
