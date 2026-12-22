# The stack, and where the audio lives

Two technical questions about the [Sacinandana Swami kirtan platform](https://kirtans.kirtan-app.workers.dev),
answered on 22 December 2026. For the full picture, see the [debrief](DEBRIEF.md).

## 1. What is the stack?

| Part | What it uses |
|---|---|
| App | Plain HTML, CSS and JavaScript with no framework. It's a PWA (a website you can install like an app), with a service worker for offline use |
| Server | One Cloudflare Worker, in JavaScript |
| Audio storage | Cloudflare R2 (file storage, like Amazon S3) |
| Database | Cloudflare D1 (SQLite), for accounts, favourites, playlists and listening positions |
| Kirtan list | A JSON file, built from the recordings and a spreadsheet |
| Scheduled job | A Cloudflare cron that checks for new lectures every 6 hours |
| Build tools | Node.js scripts, with ffmpeg for compressing audio and yt-dlp for downloads |
| Lecture transcripts | Whisper, run on a Mac |
| Code | GitHub, published with Cloudflare's Wrangler tool |

## 2. Is the audio stored in a database, or hotlinked?

The kirtans are neither: they're hosted as files. The lectures are hotlinked.

| Audio | Where it plays from |
|---|---|
| Kirtans, Japa Inspirations, Living Name Meditations and Braj Sounds (221 recordings, 5.5 GB) | **Hosted.** Files in the platform's own R2 storage, streamed by the Worker |
| Lectures (about 6,900) | **Hotlinked.** They play straight from the Saranagati Library's website. Saving one offline passes it through the Worker, which doesn't keep a copy |
| Disciple meetings | **On the library's website too**, passed through the Worker because they need a login |
| Guided Japa and videos | **Embedded** from YouTube |

No audio is kept in the database, which is normal: it holds only account data, and the kirtan list points to each file.

If the Saranagati Library went down or moved its files, the lectures would stop playing. The kirtans would carry on.
