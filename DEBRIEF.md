# Debrief: the Sacinandana Swami kirtan platform

**Live site:** https://kirtans.kirtan-app.workers.dev

This page is for explaining the platform to someone new. The first two sections are enough for a short
conversation; the rest is there for questions. Figures were checked on 22 December 2026.

## In one minute

It's a website that works like an app, for listening to kirtans by Sacinandana Swami and Gour Krishna,
chanting japa, and hearing Sacinandana Swami's lectures. Think of a small Spotify made for one purpose:
free to use, no adverts of its own, and recordings can be saved to play without internet.

People open a link and add it to their home screen, so there's no App Store. It has 164 kirtans (about
123 hours), 57 japa recordings, 7 guided japa videos and, behind a password, more than 6,900 lectures.

It was set up by Vinoda Govinda in October 2026 and built with Claude, an AI assistant, which also makes
the changes when asked in plain English. Hosting costs nothing at its present size.

| Home | Kirtans | Player | Lectures (locked) |
|---|---|---|---|
| ![Home page](docs/screenshots/home.jpg) | ![Kirtans list](docs/screenshots/kirtans.jpg) | ![Player](docs/screenshots/player.jpg) | ![Lectures password page](docs/screenshots/lectures.jpg) |

## What's on it

| Section | What's there | Where it plays from |
|---|---|---|
| **Kirtans** | 164: Sacinandana Swami 64, Gour Krishna 100. Mahamantra kirtans and bhajans, browsed by year, place or length. 64 have a button to watch the video, and 16 of the 22 bhajans open a lyrics page. | Our own storage (Cloudflare) |
| **Guided Japa** | 7 long sessions on video | YouTube, inside the app |
| **Japa Inspirations** | 30 short talks | Our own storage |
| **Living Name Meditations** | 25 meditations from the book *The Living Name* | Our own storage |
| **Braj Sounds** | 2 recordings from Vrindavan and Govardhan, to chant with | Our own storage |
| **Lectures** (password) | More than 6,900, from 1985 to today, with search. About 4,400 English ones have a transcript that follows along; 263 have a video. | The Saranagati Library's website |
| **Disciple meetings** (separate password) | Private recordings for disciples | The Saranagati Library's private area |

**What listeners can do:** save recordings offline, make playlists and favourites, queue and shuffle, set
a sleep timer, change the speed, control it from the lock screen, share a link with a picture, and
choose light or dark. An account is optional. It keeps favourites, playlists and the place you'd reached
the same on every device.

## How it works

```mermaid
flowchart LR
  subgraph Mac["Vinoda Govinda's Mac"]
    files["New recordings, pictures<br>and the kirtan list"]
    ai["Lecture transcripts<br>(made by AI on the Mac)"]
  end
  subgraph CF["Cloudflare (always on)"]
    site["The website"]
    audio["Audio storage"]
    acc["Accounts"]
  end
  lib["Saranagati Library<br>(lectures)"]
  yt["YouTube<br>(videos)"]
  phone["Listener's phone<br>or laptop"]
  files -- "publish" --> site
  files -- "publish" --> audio
  ai --> audio
  site --> phone
  audio --> phone
  acc <--> phone
  lib -- "checked every 6 hours" --> site
  yt --> phone
```

- **Cloudflare** runs the website, stores the audio and keeps the accounts. It's always on, so the site
  works whether or not the Mac does.
- **The Mac** is only needed to add things, and to make lecture transcripts.
- **The lectures aren't copied.** They play from the Saranagati Library, and Cloudflare looks there for new
  ones every 6 hours.

## Running it

**To add a kirtan:** give Claude the link (SoundCloud or YouTube) or put the file in the `Kirtans` folder,
and ask Claude to publish. Titles, places, years and pictures are edited in the spreadsheet
`Kirtans list.xlsx`.

| By itself | When someone publishes | By hand |
|---|---|---|
| New lectures appear | New Japa Inspirations and Living Name recordings are fetched from SoundCloud | Transcripts: after the Mac restarts, double-click **Resume transcripts** |
| The site stays online | Pictures and spreadsheets are backed up to GitHub | YouTube links: pasted into two Google Sheets, then published |

**If someone forgets their password:** the site can't send email, so they ask Vinoda Govinda, and Claude
makes a temporary password for them.

## Where everything is kept

| What | Where | Who can see it |
|---|---|---|
| The website's code, kirtan catalogue, cover pictures and notes | GitHub: `kirtan-app` (this one) | Anyone |
| Original pictures, the kirtan spreadsheet and copies of the two YouTube-link sheets | GitHub: `sns-kirtan-originals` | Private |
| Lecture transcripts | GitHub: `lecture-transcripts` | Private |
| The audio the site plays (5.8 GB) | Cloudflare | Anyone, through the site |
| Accounts, favourites and playlists | Cloudflare | Private |

**Not on GitHub, on purpose:**
- **Passwords and keys.** The Lectures password and the Cloudflare key are never put on GitHub. Keep them in a
  password manager.
- **Audio.** The original recordings (over 8 GB) are too big for GitHub. They're on the Mac and synced to
  iCloud, and smaller copies are on Cloudflare.
- **People's accounts.** These are personal details, so they stay in Cloudflare's database.

**Accounts needed to look after it:** Cloudflare (hosting), GitHub (code and backups), Google Drive (the two
YouTube-link sheets), and Claude (to make changes). To hand the platform over, someone needs access to
all four. Setting up another laptop takes about 20 minutes: see [NEW-LAPTOP.md](NEW-LAPTOP.md).

## What it costs

Hosting is free. Cloudflare gives 10 GB of storage at no charge and the site uses 5.8 GB, which leaves room
for roughly 95 more hours of kirtan. Beyond that there would be a small monthly charge. Claude, used to make
changes, needs its own subscription.

## Decisions already made, and why

- **Two kirtan singers only:** Sacinandana Swami and Gour Krishna.
- **A website, not an App Store app:** no fees or approval, and it's updated straight away. The price is a few
  iPhone limits, below.
- **Lectures are behind a password**, because the library's material is copyright of SacinandanaSwami.com.
- **No commercial albums** (such as those on Spotify), because the site is public.
- **Lyrics open the KKSongs page** rather than being copied into the app.
- **Calm and simple:** cream and teal, large text, easy to find your way around.

## What's still open

1. **Permission.** Ask SacinandanaSwami.com before opening the lectures to everyone. Many kirtans come from other
   people's SoundCloud and YouTube uploads, so their agreement is worth having before the site is
   promoted widely.
2. **An iPhone limit.** If you pause inside the app, wait more than a few seconds and then leave it, Play on the
   lock screen may not start until you open the app again.
   Details: [PLAN-control-centre.md](PLAN-control-centre.md).
3. **Video links to check.** 13 kirtans and 50 lectures have a possible video that nobody has confirmed yet.
4. **Small gaps.** 6 kirtans have no place, 10 have no year, and 6 bhajans have no lyrics page.

The full running list is in [NOTES.md](NOTES.md).

## Questions people ask

- **Does it stop if the Mac is off?** No. Only publishing and new transcripts wait for the Mac.
- **Can anyone change it?** No. The code can be read by anyone, but only Vinoda Govinda's accounts can publish.
- **Is anyone tracked?** The site has no visitor-tracking scripts. Videos come from YouTube, which has its
  own rules and may show adverts. An account stores an email address and
  what the person saved. The site never receives their actual password.
- **Are the transcripts reliable?** They're made automatically, so expect mistakes, especially in Sanskrit words
  and names.
- **What if Cloudflare closed?** The code, catalogue and pictures are on GitHub, and the originals are on the Mac and in
  iCloud, so it could be rebuilt somewhere else.

## For a developer

[STACK.md](STACK.md) has the stack and where the audio is stored on one page.

- **The app** (`site/`): plain HTML, CSS and JavaScript with no framework, installable and offline-capable through
  `sw.js`. `app.js` draws every page.
- **The server** (`worker/`): one Cloudflare Worker. It streams audio from an R2 bucket, runs accounts on a D1 database
  (`migrations/`), guards the lectures, makes share previews, and checks for new lectures on a timer.
- **The tools** (`tools/`): Node scripts. `build.mjs` compresses recordings, levels their loudness and writes
  `site/catalog.json`; `classify.mjs` holds the filing rules; `sheet.mjs` reads and writes the spreadsheet;
  `transcribe.mjs` makes the transcripts.
- **To publish:** `./publish.sh` builds, checks, uploads, deploys and backs up. It stops if `tools/check.mjs` finds
  that an earlier fix has been lost.
- **To try it locally:** `npm install`, then `npx wrangler dev --local`.
- **Read first:** [CLAUDE.md](CLAUDE.md). It records every decision, the reason for it, and what was tried and dropped.
