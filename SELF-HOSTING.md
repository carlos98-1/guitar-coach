# Run Guitar Coach yourself

It's plain HTML, CSS and JavaScript: no build step, no database, no paid services.

| | What you get | Time |
| --- | --- | --- |
| [1. Your copy on GitHub Pages](#1-your-copy-on-github-pages) | the whole app at `https://<you>.github.io/guitar-coach/` | 5 min |
| [2. Your own search server](#2-your-own-search-server-on-cloudflare-free) | + Ultimate Guitar and YouTube search | 10 min |
| [3. Only on your computer](#3-only-on-your-computer) | everything, with no hosting at all | 2 min |

Sync between devices doesn't need any of this: it goes straight from the app to a secret Gist on
your GitHub account (see the [README](README.md#sync-your-progress-between-devices-github-gist)).

## 1. Your copy on GitHub Pages

1. Fork [the repository](https://github.com/carlos98-1/guitar-coach) (or push this folder to a repository of yours).
2. **Settings → Pages → Build and deployment**: *Deploy from a branch*, branch `main`, folder `/ (root)`. Save.
3. After a minute or two it's live at `https://<your-user>.github.io/guitar-coach/`.

Installed apps pick up new versions on their own (the version number in `sw.js` changes with each release).
Any static host works the same way (Cloudflare Pages, Netlify, your own server).

## 2. Your own search server on Cloudflare (free)

The search server ([`bridge/`](bridge)) looks up chord sheets on Ultimate Guitar and videos on YouTube
for the app. It runs on Cloudflare's free plan (100,000 requests a day). You need
[Node.js](https://nodejs.org) and a free [Cloudflare account](https://dash.cloudflare.com/sign-up).

1. If your app lives somewhere other than `carlos98-1.github.io`, add your address to `ALLOWED` in
   [`bridge/worker.js`](bridge/worker.js), for example `/^https:\/\/your-user\.github\.io$/`.
2. Publish it:

   ```bash
   cd bridge
   npx wrangler login     # opens the browser to sign in to Cloudflare
   npx wrangler deploy    # prints https://guitar-coach-bridge.<your-subdomain>.workers.dev
   ```

3. In the app, open **⚙️ Settings → Search server**, paste that address and save. Do it once on each device.
   (Or set `BRIDGE` in [`js/config.js`](js/config.js) to make it the default for everyone using your copy.)

**What protects it:** it only answers the addresses in `ALLOWED` and limits each person to 60 requests
a minute (`[[ratelimits]]` in `wrangler.toml`). On the free plan Cloudflare never bills you: if the
daily limit is reached, it pauses until 00:00 UTC and the app keeps working without search.

## 3. Only on your computer

```bash
git clone https://github.com/carlos98-1/guitar-coach.git
cd guitar-coach
python serve.py        # open http://localhost:8790
```

`serve.py` (Python 3, nothing to install) serves the app and is a search server too: in
⚙️ Settings → Search server, use `http://localhost:8790`. The microphone works on `localhost`;
from another device on your network it needs `https`.

## About Ultimate Guitar and YouTube

The search server reads Ultimate Guitar and YouTube pages. This project isn't affiliated with them,
and reading Ultimate Guitar automatically goes against its terms of use. If you run one,
**you decide whether to use it, at your own risk**, for your own practice only.
