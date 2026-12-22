# Notes: what's next for the kirtan app

A running list for Vinoda Govinda. Ask "what's on the list?" and Claude reads this file.
Tick items off (or delete them) as they're done.

## Changes still to make

- **For you to do: check who can open your Google Sheets.** In Google Drive, right-click each YouTube-links sheet ›
  Share, and keep it to yourself and your helper (General access: Restricted).
- **Audit: done (22 Dec).** Every recording, picture, YouTube video (334) and lyrics page works, and every page
  looks right on a phone and a laptop. Fixed:
  - New lectures would have stopped appearing on 1 January, until the library made its 2027 folder.
  - Search now forgives spellings for kirtans too: "Sachinandana" found nothing before, and now finds all 119.
  - A shared kirtan link could open as a blank page on a slow connection.
  - A picture chosen for a playlist now shows on your other devices, and very large libraries sync properly.
  - Wrong Lectures passwords are limited to 30 tries in 15 minutes.
  - The lecture transcripts, stopped since 9 December, are running again.
- **New (22 Dec): a debrief for explaining the platform to someone.** DEBRIEF.md, on the front page of the
  GitHub repository: a one-minute version to say out loud, then how it works, where everything is kept,
  costs, and what's still open. It's public, so it holds no passwords. The two YouTube-link sheets in
  your Google Drive are now copied to the private GitHub backup each time you publish.
- **Added (22 Dec): Kirtan at Haridev** (Sacinandana Swami, Govardhan, 6 November 2026, 59 min), from the
  Forest Fire Kirtans SoundCloud, with its picture of the Deity.
- **Added (22 Dec): 9 more lecture videos** from your YouTube sheet for the talks, each checked by comparing the
  words in the video with the talk's transcript. Two rows in the sheet were corrected on the way: Swiss Bhakti
  Retreat 3 (21 July 2026) had the next talk's video, and Retreat 4 (23 July) had none. 50 rows are still
  marked "Check".
- **Done (9 Dec): Japa Inspirations and Living Name now play inside the app.** All 55 (30 talks,
  25 meditations) are downloaded from SoundCloud into Kirtans/Japa and hosted with the kirtans,
  in the same order and with the same pictures. They play in the app's player (lock screen,
  queue, favourites, playlists) and each has ⬇ Save offline. When Maharaja adds a new one to
  either SoundCloud set, the next publish downloads it by itself.
- **Done (9 Dec): the Braj Sounds picture on Home** is now Maharaja walking at sunrise.
- **Done (9 Dec): new Braj Sounds pictures.** Vrindavan Sounds shows Maharaja walking at sunrise, and
  The Sounds of Govardhan shows him sitting under the tree (your two photos in Thumbnails; the square
  versions are in Thumbnails/Adjusted). The Braj Sounds picture on Home and the Japa page is unchanged.
  The two names (Bhaktin Birute, Pran Krishna das Babaji) no longer show on the tracks, in the player
  or on the lock screen: they read "Braj Sounds" alone.
- **Audit: done (23 Nov).** Checked that every kirtan plays and has its picture, every Japa video and
  SoundCloud track, every YouTube link (318) and lyrics page still works, every page on a phone in
  light and dark, and that the lecture job and storage are fine (5.6 GB of the free 10 GB). All good.
  Two improvements: the light grey text (places, lengths, counts, the bottom menu's labels) is a little
  darker so it's easier to read in daylight, and other websites can no longer show the site inside
  theirs (a safety measure now that people sign in).
- **New (23 Nov): watch a kirtan's video.** Kirtans that are on YouTube as a video now have a small
  video button on their row (and "Watch video" in ⋯ and in the player): it pauses the kirtan and
  plays the video in the app. The links are in a new sheet, **"Kirtans – YouTube links"** in your
  Google Drive (a shortcut is in the platform folder), like the talks' one. Claude found
  64 kirtans' videos for certain; 13 more are marked "Check" (open the video, and clear "Check"
  if it's the same kirtan, or delete the link); they stay off the app until then. Add a link to any
  other kirtan the same way, then ask Claude to publish. Also new: **Android steps** in "How to
  install this website as an app" (Chrome and Samsung Internet).
- **New (23 Nov): swipe a kirtan, like Spotify.** On your phone, swipe any kirtan or lecture in a
  list to the right to add it to your Favourites (swipe again to take it out; the message has Undo),
  or to the left to add it to a playlist. Also new: **Kirtan Mela Day 5 (with Gour Krishna)**,
  Rishikesh 2026, under Sacinandana Swami, with a picture taken from the video (saved in
  Thumbnails/SNS as "Kirtan Mela Rishikesh 2026"). Rishikesh is a new place.
- **Done (20 Nov): your new pictures are in.** 45 new ones (26 of Gour Krishna, 19 of Sacinandana
  Swami) went into Thumbnails/GK and SNS; the other 57 you sent were already there. Every Gour
  Krishna kirtan now has a picture (39 had none): pictures named after a place (berlin, london
  track, radhadesh, ...) are on that place's kirtans, and "london mellows" is on London Mellows
  Day 1 and 2. The new Sacinandana Swami photos wait for his next new kirtans, as all of his
  already have one. Your new "Untitled design.png" of Maharaja was saved as "Untitled design -
  13.png", because a different picture already had that name.
- **Fixed (16 Nov): new lectures now appear even when the Mac is off.** The Mac restarted on
  11 Nov and its lecture job didn't start again, so Kartik katha 13–16 and the offering for
  Srila Prabhupada's disappearance day were missing. They're online now, and Cloudflare itself
  checks the library every 6 hours from now on. Transcripts still come from the Mac: after a
  restart, double-click "Resume transcripts.command" in the Lecture transcripts folder.
- **New (13 Nov): playlists are easier to arrange.** In any playlist you make, press and hold a
  recording for a moment, then drag it to a new place (no need for Edit). And in the playlist's
  ... menu there is now **Choose cover**: pick any of its recordings' pictures as the playlist's
  cover, or go back to Automatic.
- **Mostly fixed (12 Nov): Play in Control Centre after pausing inside the app.** If you pause in the
  app and leave it straight away, Play in Control Centre or on the lock screen now works, even
  minutes later. Still not working: pause, stay in the app for more than a few seconds, then leave.
  Then Play only starts once you open the app. Next steps are in PLAN-control-centre.md
  ("Result, 12 Nov"). Start a session there and say "Read PLAN-control-centre.md and carry on".

- **Cloudflare sign-in: done for good** (10 Nov). On 9 Nov the Mac's Cloudflare sign-in ran out, so for
  two days new lectures were found and transcribed but didn't reach the app. The Mac now uses a key that
  never runs out (you made it in Cloudflare and pasted it into `kirtan-app/.env`; it never goes to
  GitHub). If you ever delete that key in Cloudflare, ask Claude to set up a new one.

- **YouTube videos for talks: a helper fills in the sheet** (30 Oct). "Sacinandana Swami talks –
  YouTube links" in your Google Drive lists every English talk; paste a talk's YouTube link next to
  it (Kartik Inspirations and Above the Clouds are left out, as they're audio only). Share it with
  your helper from Google Drive's Share button. 263 talks have a Video button in the app so far.

- **Places for 6 kirtans and years for 10.** They show none until we know them (list under "What I need
  from you").
- **Thumbnails and details: use "Kirtans list.xlsx"** in the SNS Kirtan Platform folder (built
  22 Oct). Put a picture in the Thumbnails folder named after the kirtan's number (e.g. `12.jpg`),
  or type its file name in the Thumbnail column. Places, titles, types and years can be typed in
  too. Save, close Excel, and ask Claude to publish. The sheet's "How to use" tab explains it.
- **Lyrics inside the app.** Done for 14 bhajans: the lyrics card opens that song's kksongs.org
  page in a panel inside the app (it needs internet, and looks like the KKSongs site). To show the
  words in the app's own style and offline instead, add `verses` to the song in `site/lyrics.json`,
  using only text we have permission to use (e.g. your own songbook).
- **Six bhajans have no lyrics page yet** and still use a web search: He Govinda, He Gopal (kksongs has three
  different songs with this name), Gauranga Karuna Koro, Radharaman Kaho, Sakhi He (Smita Krsna), Radha
  Govinda Radhe, and Radhe Govinda (Mantra Lounge).
- **Guided Japa plays from YouTube** (chosen 19 Oct 2026). It stops when the phone locks, can't be saved
  offline, and YouTube may show ads. The rest of the Japa section plays in the app itself.
- **Manu Tune removed** (25 Oct, at your request): off the website and the Excel list; the recording is
  in the Trash ("Removed kirtans (25 Oct 2026)") if you want it back.
- **Check three kirtan types.** KKS Tune, Adhivas and Meditation on Krsna's Arrival are
  filed as Mahamantra. Move any that are bhajans (Radhe Govinda · Mantra Lounge moved to Bhajans,
  24 Oct).
- **Platform audit: done** (22 Oct). Compared with SoundCloud and Spotify and fixed: quick skips
  playing the wrong kirtan, playback stopping for good when the signal drops, offline next/previous
  stopping at unsaved kirtans, no loading indicator, the queue being lost on closing the app, the
  phone's back button leaving the app, favourites listed oldest first, and very different volumes
  between kirtans (all now levelled to the same loudness). Added: Repeat all / Repeat one, link
  previews when sharing (title, leader and picture in WhatsApp/Messages), recent searches,
  space used by saved kirtans, and continue-listening on every device for signed-in people.
- **Kirtans saved offline before 22 Oct** need saving again (the levelled versions are new files;
  the app clears the old copies by itself).
- **Spotify-style ideas not built yet** (say which you'd like): drag to reorder playlists (today it's
  Move up/down in the ⋯ menu); suggestions based on what you listen to most; a sleep-timer fade-out.
- **Accounts: done** (22 Oct). People can sign in under Library to keep favourites and playlists on all
  their devices. If someone forgets their password, ask Claude to "reset the password for <their
  email>": you'll get a temporary password to pass on, and they change it in the app.
- **Spotify playlist not included.** The site is public and those albums are commercial releases.
  Consider making the site login-only (Cloudflare Access) before adding them.
- **Smaller audio: done.** All kirtans are AAC 96 kbps. Cloudflare holds 5.8 GB of the free 10 GB (22 Dec).
- **The original recordings** (over 8 GB) are on your Mac and synced to iCloud, not on GitHub (too big) or
  Cloudflare. The app doesn't need them; they matter only if you want full quality again.

- **46 kirtans added from your "Kirtans for app" Google Sheet** (23 Oct): 24 Sacinandana Swami
  (incl. Kirtan Mela Mayapur 2012, 2013 and 2015 from ISKCON Desire Tree) and 22 Gour Krishna (incl. the
  "Jay Krishna" recordings and two bhajans). Saved in the Kirtans folder and added to Kirtans list.xlsx
  (numbers 110–155). One was left out because it's already in the app: "Bhakti retreat night kirtan,
  26.07.25" is the same recording as "1am Kirtan" (Switzerland, 2025); rename that one in the sheet if
  you prefer. Guesses made from the SoundCloud pages (correct them in the sheet if wrong): Holy Name
  Immersion May 2025 = New Vrindaban (its artwork says "The Holy Name Experience, New Vrindaban");
  "SPH" = Srila Prabhupada's House, Vrindavan; Brunel 24h = London; "Jay Krsna Mellows 2015" = Radhadesh
  Mellows; Lila Kirtan = Pandava Sena Mentorship Trip, Feb 2024; Leicester 2014 = Leicester Kirtan Fest.
- **9 more kirtans added** (24 Oct, from the "Kirtans for app" sheet, YouTube): Kirtan Rasa Dubai 2022
  and 2025 and London Mellows 2026, for Sacinandana Swami (5) and Gour Krishna (4). In the Kirtans
  folder and Kirtans list.xlsx (numbers 156–164).
- **Covers:** every kirtan has a picture. To swap one you don't like, delete it in the Picture column of
  Kirtans list.xlsx (or type another file name in its Thumbnail cell), save, close Excel and publish.

- **Lectures (25 Oct):** its own section in the app (menu → Lectures, and a card on Home), locked with the
  password in "Lectures password.txt" (in the SNS Kirtan Platform folder). 6,913 of Sacinandana Swami's
  lectures from the Saranagati Library, playing straight from there in the app's player. Decide whether to
  keep it; if it goes public, ask SacinandanaSwami.com first (their site says the content is copyright).

## Your SNS Kirtan Platform folder

It's in Desktop › KC. "READ ME - what's in this folder.txt" at the top explains each folder. Last tidied on
9 Dec. Keep the folder names as they are; the app finds things by them.

## What I need from you

1. **Where these 6 were recorded:** Sacinandana Swami: Holy Name Retreat · Govinda Kund; Kirtan Mela Germany 5
   (2011). Gour Krishna: Damodarastakam · Radhika Das' Sanga at OmNom; Jaya Radha Madhava; Narashimadev
   Prayers; Smita Krsna · Sakhi He Bhajan.
   **And the year of these 10,** all Gour Krishna: Hare Krishna Kirtan (with Arjun Raja); Birmingham 24 Hour
   Kirtan · Night Shift; Brunel 24 Hour Kirtan; Jaya Radha Madhava; Kirtan at Audarya's House Programme;
   Kirtan at Radhadesh; Narashimadev Prayers; New Vrindavan; Saturday Kirtan; Sunday Kirtan.
   You can type them straight into Kirtans list.xlsx.
2. **Track images**, whenever they're ready.
3. **The six bhajans without a lyrics page:** which "He Govinda, He Gopal" it is, and a page for
   the others if you know one.
4. **Bhajan or Mahamantra?** for the three kirtans listed above.
5. **Lyrics text you're happy to have in the app** (for example from your own songbook), if you
   want the words shown inside the app rather than linked.
6. **One-time on your iPhone:** delete the old home-screen shortcut, then in Safari open the site,
   tap Share → Add to Home Screen, so the new icon is picked up.
7. **Place names for these codes**, if you know them: BG, MV, NYNK, RC, SCR, SF, TB, ZA, ZH.
