# Sacinandana Swami kirtan platform

A web app for kirtans by Sacinandana Swami and Gour Krishna, guided japa, and Sacinandana Swami's lectures.
It works on phones and laptops, and recordings can be saved to play offline.

**Live site:** https://kirtans.kirtan-app.workers.dev

<p>
<img src="docs/screenshots/home.jpg" width="200" alt="Home page">
<img src="docs/screenshots/kirtans.jpg" width="200" alt="Kirtans list">
<img src="docs/screenshots/player.jpg" width="200" alt="Player">
</p>

## Start here

| I want to… | Read |
|---|---|
| Understand the platform, or explain it to someone | [DEBRIEF.md](DEBRIEF.md) |
| See the stack, and where the audio is stored | [STACK.md](STACK.md) |
| Set it up on another laptop | [NEW-LAPTOP.md](NEW-LAPTOP.md) |
| See what's left to do | [NOTES.md](NOTES.md) |
| Change the code, and know why things are as they are | [CLAUDE.md](CLAUDE.md) |

## Adding things

Put files in the folders beside this project, then run `./publish.sh` (or ask Claude to publish).

- **Kirtans:** in `Kirtans/Sacinandana Swami` or `Kirtans/Gour Krishna`, named
  `<Artist> | <Title> | <Place> | <dd-mm-yyyy>`. Only new files are processed. Don't rename or move one that's
  already published, or it's treated as new.
- **Titles, places, years, pictures:** in `Kirtans list.xlsx`. Save it and close Excel before publishing.
- **Kirtan videos:** paste the link into the Google Sheet "Kirtans – YouTube links".
- **Guided japa:** add the YouTube link to `tools/guided-japa.txt`.
- **Japa Inspirations and Living Name:** nothing to do. New ones on SoundCloud are fetched when you publish.
- **Lectures:** nothing to do. New ones appear within about 6 hours of reaching the Saranagati Library.

`./publish.sh --no-fetch` is quicker, and skips looking for new japa recordings. Published recordings stay online
even when the originals are deleted; `./publish.sh --forget-missing` removes every recording that isn't in the folder.

## How kirtans are sorted

- "Sacinandana" in the path → **Sacinandana Swami**. "Gour", "Gaur" or "Radhanath" → **Gour Krishna**. Anything else
  is skipped, and publishing lists what it skipped.
- A `Bhajans` folder, or a known song's name → **Bhajans**. Everything else → **Mahamantra**.
- A year or date in the name → **Year**. A holy place or temple in the name → **Place**.
- `Kirtans/Japa/<collection>/` → the **Japa** section.

The rules are in `tools/classify.mjs`.

## What isn't in this repository

This repository is public. The pictures and spreadsheets (`sns-kirtan-originals`) and the lecture transcripts
(`lecture-transcripts`) are in private ones. Passwords, keys, people's accounts and the audio aren't on GitHub at
all; [DEBRIEF.md](DEBRIEF.md#where-everything-is-kept) says where each is kept.
