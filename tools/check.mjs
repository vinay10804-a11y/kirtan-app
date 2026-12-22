// Checks that fixes made for the owner are still in place, so a later edit can't
// quietly undo one (it has happened). publish.sh runs this before deploying.
//
//   node tools/check.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const html = read('site/index.html'), css = read('site/styles.css'), app = read('site/app.js'), sw = read('site/sw.js');

const checks = [
  // Opening with no signal (22 Oct): no index.html in the cache, page fallback with a timeout.
  ['App opens offline: sw.js never caches index.html', !/SHELL = \[[^\]]*'index\.html'/.test(sw)],
  ['App opens offline: pages fall back to the cached ./ after a timeout', sw.includes('async function openPage') && sw.includes('unredirected')],
  // Fonts are stored with the app, not loaded from Google.
  ['Font is self-hosted: no Google Fonts link in index.html', !html.includes('fonts.googleapis.com')],
  ['Font is self-hosted: @font-face rules in styles.css', /@font-face \{ font-family: 'EB Garamond'/.test(css)],
  ['Font is self-hosted: font files are pre-cached', sw.includes('fonts/eb-garamond-latin.woff2')],
  // A page only ever runs with its own styling and code.
  ['Versioned assets: index.html loads styles.css?v= and app.js?v=', /styles\.css\?v=/.test(html) && /app\.js\?v=/.test(html)],
  ['Versioned assets: sw.js caches and serves them', sw.includes('styles.css?v=${VERSION}') && sw.includes("searchParams.has('v')")],
  // Cover pictures offline (22 Oct).
  ['Covers offline: saved and played kirtans keep their cover (keepArt)', (app.match(/keepArt\(/g) || []).length >= 4 && app.includes("ART_CACHE = 'kirtan-art'")],
  ['Covers offline: a missing picture falls back to the initials tile', app.includes('data-fallback')],
  // Audio and features.
  ['Audio is served from stream/ (levelled AAC) and media/', sw.includes('stream|media|audio')],
  ['Saved offline copies no longer in the catalog are cleaned up', app.includes('only takes up space')],
  ['Lyrics open inside the app', app.includes('kksongs.org page shown') || app.includes("dialog.classList.toggle('web'")],
  ['Guided Japa plays in the in-app YouTube player', app.includes('function openVideo') && html.includes('id="video-dialog"')],
  ['The site is called Sacinandana Swami (27 Oct): menu, top bar, title, manifest, share previews', html.includes('<title>Sacinandana Swami</title>') && html.includes('<a class="brand" href="#/"><b>Sacinandana Swami</b></a>') && app.includes('<b>Sacinandana Swami</b></a>') && read('site/manifest.webmanifest').includes('"name": "Sacinandana Swami"') && read('worker/share.js').includes("const site = 'Sacinandana Swami';") && app.includes("'Lectures' : 'Sacinandana Swami',") && !html.includes('Central') && !app.includes('<b>Central</b>')],
  ['Install button near the top of Home, titled "How to install this website as an app" (26 Oct)', app.includes('install-cta') && app.includes('<b>How to install this website as an app</b>')],
  ['Install steps for Android too: Chrome and Samsung Internet (23 Nov)', app.includes('<h3>Android</h3>') && app.includes('<h4>Samsung Internet</h4>')],
  ['Home intro (27 Oct): welcome, kirtans by Sacinandana Swami and Gour Krishna; be inspired to chant japa and hear lectures; listen here or save offline, each on its own line', app.includes('Welcome. Immerse yourself in kirtans by Sacinandana&nbsp;Swami and Gour&nbsp;Krishna.<br>Be inspired to chant japa and hear lectures by Sacinandana&nbsp;Swami.<br>Listen here, or save recordings to play without internet.')],
  ['Lectures with a transcript show the Transcript button in playlists, Favourites, History, Saved and Search too, and the player picks up a newly made one (27 Oct)', app.includes('<span class="track-tx">${extrasHTML(t)}</span>') && app.includes('data-action="transcript" data-id="${t.id}" aria-label="Transcript of') && css.includes('.track.has-tx { flex-wrap: wrap; }') && app.includes("if (isLecture(t)) {\n    $('#player-tx').hidden = !t.tx;")],
  ['Menus and sheets close with a swipe down or a tap above them, as on iPhone (27 Oct)', app.includes('function swipeToClose') && app.includes("querySelectorAll('dialog.menu:not(.name-menu), dialog.sheet').forEach(swipeToClose)") && css.includes('dialog.sheet::before') && css.includes('opacity: var(--pull, 1)')],
  ['YouTube links: no Video button for Kartik Inspirations or Above the Clouds (audio only); the links come from the owner\'s shared sheet once it has been read (30 Oct)',
    read('tools/youtube-links.mjs').includes('const AUDIO_ONLY = /^(Kartik Inspirations?|Above the Clouds)') && read('tools/youtube-links.mjs').includes('async function makeSheet') && read('tools/youtube-links.mjs').includes("if (sheetDecides && p.x.kind === 'lectures') continue;")],
  ['Lectures and kirtans with the same talk on YouTube have a Video button (rows, player, ⋯) opening the in-app player; links survive rebuilds and the transcript job (30 Oct)',
    app.includes('function extrasHTML') && app.includes('function watchVideo') && html.includes('id="player-video"') && html.includes('id="i-video"') && app.includes('yt: l.yt') && read('tools/build.mjs').includes("tools/youtube-links.json") && read('tools/lectures.mjs').includes("tools/youtube-links.json") && read('tools/transcribe.mjs').includes('async function checkpoint(listFile)')],
  ['iPhone: after another app takes the sound, the recording carries on by itself when the sound comes back or the app is reopened within 30 minutes; never after the person\'s own pause (31 Oct)',
    app.includes('function watchAudioSession') && app.includes("session.state === 'interrupted'") && app.includes('function carryOn') && app.includes("if (!document.hidden && interruption.at) carryOn();") && app.includes('const RESUME_WITHIN = 30 * 60e3;') && app.includes('if (!audio.paused) return; // started playing while we asked')],
  ['iPhone: a paused recording in the background is not reloaded after a dropped connection; Play reloads it from the same moment; no update reload right after a short break (27 Oct)',
    app.includes('if (document.hidden && audio.paused) {') && app.includes('recovery.stale = true') && app.includes('function resume()') && app.includes('play: () => resume()') && app.includes('Date.now() - pausedAt < 10 * 60e3')],
  ['"Show in Lectures / Kirtans" in the player and ⋯ menus: back to where it was found, scrolled to and lit up (27 Oct)',
    app.includes('function showInSection') && app.includes('S.foundAt = from ?') && html.includes('id="player-find"') && app.includes("case 'show-in-section'") && app.includes("case 'show-playlist'") && app.includes('function closePlayerFirst') && css.includes('@keyframes found')],
  ['Playlists for kirtans and lectures (27 Oct): counts by kind, Add sheet with Kirtans/Lectures tabs, drag to reorder, Undo, hidden lectures kept in place, pause on the playing playlist, "Playing from playlist"',
    app.includes('function countOf') && app.includes('function openAddSheet') && app.includes('data-tab="lectures"') === false && html.includes('data-tab="lectures"') && app.includes('function setPlaylistOrder') && app.includes('(function dragToReorder()') && app.includes("toast(`Removed from ${p.name}`, undo &&") && app.includes('<small>Playing from playlist</small>') && css.includes('.is-playing .pl-play.here .pl-i-pause') && css.includes('.toast.show.has-undo')],
  ['Playlists, ⋯ menu and queue', app.includes('function playlistView') && app.includes('function openTrackMenu') && app.includes('function openQueue')],
  ['Playlists: Add sheet, Edit playlist, multi-select picker', app.includes('function openAddSheet') && app.includes("case 'pl-edit'") && app.includes('function renderPicker')],
  ['Playlist name box stays clear of the iPhone keyboard', css.includes('dialog.menu.name-menu')],
  ['Swipe down anywhere on the player closes it', app.includes("player.addEventListener('touchmove'")],
  ['Braj Sounds section picture on Home is Maharaja at sunrise (9 Dec)', app.includes("'Braj Sounds': 'art/sections/braj-sounds-2.jpg'") && sw.includes("'art/sections/braj-sounds-2.jpg'")],
  ['Japa Inspirations and Living Name play in the app: hosted, in set order, SoundCloud artwork, new ones fetched on publish (9 Dec)',
    app.includes('const own = new Map(audioTracks.filter(t => t.sc).map(t => [t.sc, t]));') && app.includes('!hosted.has(v.id)')
    && read('tools/build.mjs').includes("t.rel?.match(/\\[(\\d{5,})\\]/)") && read('tools/fetch-japa.sh').includes('-x --embed-thumbnail')
    && read('publish.sh').includes('tools/fetch-japa.sh "$SRC" --soundcloud')
    && JSON.parse(read('site/catalog.json')).tracks.filter(t => t.sc && t.cover).length >= 55],
  ['Braj Sounds show no artist names on screen, in share previews or download names (9 Dec)', app.includes("const shownArtist = t => (t.type === 'Braj Sounds' ? '' : t.artist);") && app.includes('if (opts.by && shownArtist(t))') && read('worker/share.js').includes("t.type !== 'Braj Sounds' ? t.artist : ''")],
  ['Braj Sounds covers are the owner\'s pictures of Maharaja (9 Dec)', (() => { const c = JSON.parse(read('site/catalog.json')).tracks; return c.find(t => t.id === '3b4ac94c6511bcd8')?.thumbFile === 'Adjusted/Braj Sounds - Vrindavan Sounds.jpg' && c.find(t => t.id === '01fef4e563851ec3')?.thumbFile === 'Adjusted/Braj Sounds - The Sounds of Govardhan.jpg'; })()],
  ['Faint grey text is readable in light mode, #747874 not #8f938f (audit, 23 Nov)', css.includes('--ink-3: #747874;')],
  ['Security headers: no framing by other sites, nosniff, referrer policy (audit, 23 Nov)', read('site/_headers').includes("frame-ancestors 'self'") && read('site/_headers').includes('nosniff')],
  ['Kirtans with a YouTube video get a small video button, links from "Kirtans – YouTube links.xlsx" (23 Nov)', app.includes('class="icon-btn vid" data-action="watch"') && css.includes('.track .vid {') && read('publish.sh').includes('node tools/kirtan-videos.mjs') && read('tools/youtube-links.mjs').includes("kirtansFrom === 'sheet'")],
  ['Swipe a kirtan or lecture right for Favourites, left for Add to playlist (23 Nov)', app.includes('function swipeRows') && app.includes('openPlaylistPicker(id), 160') && css.includes('.swipe-act.to-fav') && css.includes('.lect-row { touch-action: pan-y; }')],
  ['Kirtans list.xlsx: build reads and rewrites the sheet (edits, thumbnails, hidden)', read('tools/build.mjs').includes('applySheet(tracks)') && read('tools/build.mjs').includes('writeSheet(tracks)')],
  ['Kirtans hidden in the sheet stay out of the app', app.includes('.filter(t => !t.hidden)')],
  ['Accounts: server answers /api/* (worker/api.js) with the D1 database', read('worker/index.js').includes("startsWith('/api/')") && read('wrangler.jsonc').includes('"binding": "DB"')],
  ['Accounts: passwords become a key on the device; only the key is sent', app.includes('function passwordKey') && app.includes('iterations: 600000')],
  ['Accounts: sign-in card in Library, and favourites/playlists sync', app.includes('function accountCard') && app.includes('async function syncNow')],
  ['Accounts: sync replies merge with newer local changes (no lost edits)', app.includes('applyLibrary(mergeLibrary(library, localLibrary()))')],
  ['Accounts: the service worker never caches /api/', sw.includes("url.pathname.startsWith('/api/')) return")],
  ['Home page section pictures (Sacinandana Swami, Gour Krishna, the three Japa collections)', app.includes('const SECTION_ART = {') && sw.includes('art/sections/sacinandana-swami.jpg')],
  ['App icon fills the Mac tile: the maskable icon is the edge-to-edge wave', read('site/manifest.webmanifest').includes('icons/maskable-full-512.png')],
  ['Lectures: its own section in the app (menu, Home card), behind a password; the list is only served after it, never from site/', read('worker/lectures.js').includes('LECTURES_PASSWORD') && read('worker/index.js').includes("'/api/lectures'") && app.includes('function lecturesView') && app.includes("const LECT_LIST = '/api/lectures'") && html.includes('data-nav="lectures"')],
  ['Lectures look like Apple Podcasts (show header, Continue listening, Year/Language menus, episode rows, load on scroll) and search forgives spellings', app.includes('function lectureRow') && app.includes('function lectCard') && app.includes('function watchLectureList') && app.includes('function lectNorm') && app.includes('const LECT_ALSO') && css.includes('.lect-show') && app.includes('when-paused')],
  // Lectures audit (25 Oct 2026).
  ['Lecture list kept on the device and fetched again only when it changes (ETag, 304)', app.includes('const LECT_CACHE') && app.includes("'If-None-Match'") && read('worker/lectures.js').includes('onlyIf: request.headers')],
  ['Lecture dates without a day or month read properly (no "Invalid Date"), and no time zone shifts a day', app.includes('function lectDate') && /const ymd = .*\\d\{4\}/.test(app)],
  ['Lecture lengths measured for the whole list (tools/lecture-lengths.json), shown on every row', read('tools/lecture-parse.mjs').includes('export async function lengthOf') && read('tools/lectures.mjs').includes('lengthOf(l.url)') && app.includes('l.dur ||')],
  ['Lecture places named from the library\'s help page (tools/lecture-places.json kept as the last good copy)', read('tools/lectures.mjs').includes('async function placeNames') && read('tools/lectures.mjs').includes("help.html") && Object.keys(JSON.parse(read('tools/lecture-places.json'))).length > 100],
  ['Lecture search: book names in lectNorm spelling ("srimad"), numbers match whole numbers, keys made in idle time', app.includes('also.map(lectNorm)') && app.includes('const lectHit') && app.includes('function lectKeys')],
  ['Lecture player: back 15 / forward 30, own speed, no Share; lock screen skips for lectures only', html.includes('data-action="back15"') && css.includes('.player.lecture') && app.includes('LECT_SPEEDS') && app.includes("$('#player-share').hidden")],
  ['Search page shows Lectures even when no kirtan matches', !app.includes("if (!hits.length && !vids.length) return")],
  ['Lecture transcripts: follow-along sheet (tap a line to play, search), only with the password, never in site/ or git', html.includes('id="transcript-dialog"') && app.includes('function followTranscript') && read('worker/lectures.js').includes('lectures/transcripts/') && read('.gitignore').includes('build/') && !fs.existsSync(path.join(ROOT, 'site/transcripts'))
    && read('tools/transcribe.mjs').includes("'../Lecture transcripts.nosync'") && read('tools/transcribe.mjs').includes("'--condition-on-previous-text', 'False'") && read('tools/transcribe.mjs').includes('if (r.timedOut) throw')
    && read('tools/transcribe.mjs').includes('async function refresh(waiting, tried)') && read('tools/transcribe.mjs').includes("'caffeinate', ['-s', '-w'")],
  ['Disciple meetings: a second tab in Lectures with its own password (DM_LOGIN secret), list from the library\'s public index, recordings through the Worker with the login',
    read('worker/lectures.js').includes('async function meetings') && read('worker/lectures.js').includes('env.DM_LOGIN') && read('worker/index.js').includes("'/dm-audio/'")
    && sw.includes('dm-audio') && app.includes('function lectTab') && app.includes("const DM_LIST = '/api/lectures/dm'") && read('tools/lectures.mjs').includes('async function discipleMeetings')
    && read('tools/lectures.mjs').includes('start_url_file.html') && read('tools/transcribe.mjs').includes("'lectures/dm-catalog.json'")],
  ['Braj Sounds: a Japa tab of recordings by others (credited, stereo), with Save offline and Download file; the four Japa tabs fit any phone with their full names',
    app.includes("'Braj Sounds'") && app.includes('function downloadFile') && app.includes('FILE_DOWNLOADS.has(t.type)') && !app.includes("'Guided Japa': 'Guided'")
    && read('tools/classify.mjs').includes('/^braj sounds$/i') && read('worker/index.js').includes("searchParams.get('file')") && /\.tabs a \{ font-size: min\(14px, 3\.5vw\); \}/.test(css)],
  // Phone polish (owner, 7 Nov 2026: "quality-of-life issues" seen using the app on his phone).
  ['Phone polish: tapped buttons don\'t stay highlighted (hover only with a mouse); small text buttons have finger-sized tap areas; the page behind a menu stays still; long presses don\'t select words; Lectures menus don\'t zoom an iPhone',
    !/^[^@\s][^\n]*:hover[^\n]*\{/m.test(css) && css.includes('.text-btn::after, .player-find::after') && css.includes('body:has(dialog[open]) { overflow: hidden; }')
    && css.includes('-webkit-touch-callout: none') && /\.lect-pick select \{[^}]*font: 500 16px/.test(css)],
  ['Phone polish: each bottom-menu part remembers its page and place (Back and ‹ links too), tapping it again goes to the top; a playlist opens at the top; the chosen chip never moves the page',
    app.includes('const navAt = {}') && app.includes('scrollAt[location.hash]') && app.includes("history.scrollRestoration = 'manual'") && app.includes("parts[1] === 'playlists' && parts[2]")
    && app.includes('only the row moves, never the page') && !app.includes("scrollIntoView({ block: 'nearest', inline: 'center' })")],
  ['Phone polish: scrolling a list puts the keyboard away; the status bar is dark with the player; a recording that won\'t load is tried 4 more times, then says so (not every 1.5 s forever)',
    app.includes("field?.matches?.('input[type=\"search\"]')") && app.includes("playerOpen ? '#13272a'") && app.includes('if (!retry) recovery.tries = 0;') && app.includes('retry: true })')],
  // Run-through on the owner's own iPhone (8 Nov 2026, through iPhone Mirroring).
  ['Phone run-through: the player blends into the dark status bar; the restored player shows its saved place, not 0:00 / 0:00; a stray selected word clears on the next page; pictures show a soft square while loading; a menu opened by touch doesn\'t ring its first item',
    css.includes('linear-gradient(180deg, #13272a 0, rgba(19, 39, 42, 0) 72px)') && app.includes('const cur = saved > 10 && saved < dur - 10 ? saved : 0;') && app.includes('getSelection()?.removeAllRanges()')
    && css.includes('.track-thumb > img { background: var(--surface-2); }') && css.includes('dialog :focus-visible { outline: none; }')],
  ['iPhone, Play in Control Centre after a pause there (tested on the owner\'s iPhone, 8 Nov 2026): Web Audio, never a second playing <audio> (that took over Control Centre), keeps the app awake for up to 20 minutes; a copy closed from the app switcher lets go once a newer copy opens; no swapped <audio> (unreliable)',
    app.includes('const keepAwake = (() => {') && app.includes('.createOscillator()') && app.includes('pause: () => { audio.pause(); keepAwake.start(); }')
    && app.includes('timer = setTimeout(stop, 20 * 60e3);') && !app.includes('audio/wav') && !app.includes('new Audio(')
    && app.includes("c.put('/__open-copy__', new Response(me))") && app.includes('if (!keepAwake.closedCopy()) fn(e);')
    && !app.includes('freshAudio') && !app.includes('pb-debug') && !read('worker/index.js').includes('pb-debug')],
  ['iPhone, Play in Control Centre after a pause in the app and then leaving it (tested on the owner\'s iPhone, 12 Nov 2026): the player is a <video> drawn to a 1-pixel canvas so it is never marked hidden; the tone starts at an in-app pause, under "auto" while on screen and made afresh under "playback" on leaving; no test logging left in',
    app.includes('const keepPlayerVisible = (() => {') && app.includes("document.createElement('video')") && app.includes('ctx.drawImage(audio, 0, 0, 1, 1, 0, 0, 1, 1)')
    && app.includes('    audio.pause();\n    keepAwake.start(); // so Play in Control Centre') && app.includes('const leave = () => {') && app.includes("setType('auto')")
    && !app.includes('ccdbg') && !app.includes('DBG(') && !read('worker/index.js').includes('ccdbg')],
  ['Playlists: a chosen cover (the recording\'s id, so it syncs), and holding a row lifts it for dragging (owner, 13 Nov 2026)',
    app.includes('function openCoverPicker(') && app.includes('function playlistCover(list, p)') && app.includes('[p.name, p.ids, p.cover ?? null]')
    && app.includes("e.target.closest('ul[data-pl] > li')") && app.includes("if (drag) e.preventDefault();")],
  ['New lectures without the Mac (owner, 16 Nov 2026): Cloudflare checks the library every 6 hours into R2 lectures/recent.json, served at /api/lectures/recent and merged into the list by the app; one parser shared with tools/lectures.mjs',
    read('wrangler.jsonc').includes('"crons"') && read('worker/index.js').includes('checkRecentLectures(env)') && read('worker/lectures.js').includes("'lectures/recent.json'")
    && app.includes("const LECT_RECENT = '/api/lectures/recent'") && app.includes('function mergeRecent()')
    && read('tools/lectures.mjs').includes("from './lecture-parse.mjs'") && read('worker/recent-lectures.js').includes("from '../tools/lecture-parse.mjs'")],
  ['Debrief on GitHub (22 Dec): README points to DEBRIEF.md, neither holds an email address, and the backup includes the two YouTube-link sheets',
    read('README.md').includes('](DEBRIEF.md)') && !/[\w.-]+@[\w-]+\.\w/.test(read('README.md') + read('DEBRIEF.md'))
    && read('tools/originals.sh').includes('COPIES="Google Drive sheets"')],
  // Audit, 22 Dec 2026.
  ['The lecture check survives New Year: no folder yet for the new year counts as empty, last year stays from February', read('worker/recent-lectures.js').includes('mayBeMissing && res.status === 404') && read('worker/recent-lectures.js').includes('if (!years.includes(year - 1))')],
  ['Shared links are protected like other pages, and open on a slow connection', read('worker/share.js').includes("frame-ancestors 'self'") && read('site/sw.js').includes('<base href="/">')],
  ['Playlist covers sync; the newest positions are kept; big libraries sync', read('site/library.js').includes('{ cover: v.cover }') && read('site/library.js').includes('newest(lib?.positions') && app.includes('p.cover && { cover: p.cover }') && app.includes('sent.length < 50000')],
  ['Kirtan search forgives spellings (Sachinandana, Gour Krsna) and never finds fewer than the plain search', app.includes('function kirtanMatch') && app.includes('all(plain, norm(text)) || all(loose, kirtanNorm(text))')],
  ['Wrong Lectures passwords are limited', read('worker/lectures.js').split('tooManyGuesses(env, from)').length === 3],
  ['Nothing private in the public files: no email address, Google Drive id or library user name', !/[\w.-]+@(?!example\.)[a-z][\w-]*\.(?:de|com|net|org|co)\b|Drive id [\w-]{20}|docs\.google\.com\/\S*\/d\//i.test(['CLAUDE.md', 'NOTES.md', 'NEW-LAPTOP.md', 'DEBRIEF.md', 'README.md', 'PLAN-control-centre.md', 'worker/lectures.js'].map(read).join('\n').replaceAll('noreply@anthropic.com', ''))],
  ['Another laptop (16 Nov 2026): NEW-LAPTOP.md, and publish backs up the originals to the private repo without ever stopping a publish; the personal PDF stays out',
    read('NEW-LAPTOP.md').includes('sns-kirtan-originals') && read('publish.sh').includes('tools/originals.sh save ||')
    && read('tools/originals.sh').includes('*.pdf') && read('tools/originals.sh').includes('ls-files -z --deleted')],
  ['Lectures\' Transcript and Video chips keep to one line on phones (labels in spans, hidden under 480px)',
    app.includes("${icon('transcript')}<span>Transcript</span>") && read('site/styles.css').includes('.lect-foot .lect-tx > span { display: none; }')],
  ['Save offline for lectures: through the Worker (/lecture-audio/, password and Sacinandana Swami files only), kept across restarts, transcript kept too, in Library > Saved',
    read('worker/lectures.js').includes("url.pathname.startsWith('/lecture-audio/')") && read('worker/lectures.js').includes('_SSNS') && sw.includes('lecture-audio')
    && app.includes('savedLectures.add(path)') && app.includes('function keepTranscript') && app.includes('lecturesSaved')],
  ['Queue shows at most 100 upcoming; saved queue keeps the stretch around what plays', app.includes('upcoming.slice(0, 100)') && app.includes('Math.max(0, S.qi - 100)')],
  ['Light / dark appearance', app.includes('function setTheme') && html.includes("localStorage.getItem('kk.theme')")],
  ['Laptop-only light/dark switch hidden on phones', /\.theme-toggle\.side \{ display: none; \}/.test(css)],
  // Platform audit (22 Oct): smooth playback, as on SoundCloud and Spotify.
  ['Quick skips: only the latest kirtan tapped starts playing (loadSeq)', app.includes('let loadSeq = 0') && app.includes('if (seq !== loadSeq) return')],
  ['Dropped connection: playback picks up where it stopped', app.includes('const recovery = {') && app.includes('function resumeAfterDrop')],
  ['Offline: next/previous skip kirtans that are not saved', app.includes('function stepIndex') && app.includes('const playable =')],
  ['When a kirtan ends: Play next / Loop / Play once / Loop list (24 Oct)', app.includes('const REPEAT = {') && app.includes("once: { short: 'Play once'") && app.includes("S.repeat === 'once' || !next()") && html.includes('id="repeat-dialog"')],
  ['Next always works: a kirtan plays on through its whole page, and the queue carries on with the artist\'s next kirtans (keepListening)', app.includes('playList: keyPrefix') && app.includes('function keepListening') && app.includes('keepListening();')],
  ['Next starts quickly: the next kirtan\'s start is fetched ahead, unsaved audio streams without the service worker, no play-button flicker', app.includes('function prefetchNext') && sw.includes("url.searchParams.has('offline')) event.respondWith") && app.includes('if (S.switching) return;')],
  ['Kirtans list: kirtans with no picture, or whose picture was deleted in the sheet, get one from Thumbnails/SNS or GK (max 3 uses)', read('tools/sheet.mjs').includes('function allocatePictures') && read('tools/sheet.mjs').includes('MAX_USES = 3')],
  ['Kirtans list: a picture named after a place ("berlin", "london track") goes to that place\'s kirtans first; "Gour krishna…", "gk track", "any track" are general (20 Nov)', read('tools/sheet.mjs').includes('const placeOf') && read('tools/sheet.mjs').includes('placeOf(f) === place') && read('tools/sheet.mjs').includes('gour ?krishna|any')],
  ['The home-screen app reloads itself when a new version is out (checkForUpdate), and a slow start still refreshes the saved page', app.includes('async function checkForUpdate') && sw.includes("url.searchParams.has('fresh')") && sw.includes('event.waitUntil(network.catch')],
  ['Lock screen shows next/previous kirtan, not 15/30-second skips (24 Oct)', app.includes('nexttrack: () => next()') && !app.includes('seekforward:') && !app.includes('seekbackward:')],
  ['Lock-screen buttons are set again on every "playing" (iPhones ignore them set earlier)', /addEventListener\('playing'[\s\S]{0,400}setMediaHandlers\(\)/.test(app)],
  ['Recordings loop and the jump back to the start counts as the end, so the next one starts on a locked iPhone', app.includes('audio.loop = true; // see recordingEnded') && app.includes('function recordingEnded') && app.includes("addEventListener('seeking'")],
  ['Spotify-style player: dark, blurred cover behind, shuffle/prev/play/next/repeat, queue with pictures and tiles (24 Oct)',
    html.includes('id="player-bg"') && html.includes('id="shuffle-btn"') && html.includes('class="queue-tiles"') && app.includes('function setShuffle') && css.includes('.player, #queue-dialog')],
  ['Spotify-style playlists: rows with covers (four-picture mosaic), big cover and round play button, ⋯ menu, pictures beside kirtans (24 Oct)',
    app.includes('function playlistCover') && app.includes('function openPlaylistMenu') && app.includes('class="pl-row"') && app.includes('thumb: true') && css.includes('.pl-mosaic')],
  ['Play, pause and skip icons are solid (fill set on the symbols, not only in CSS)', html.includes('class="fill" fill="currentColor" stroke="none"')],
  ['The playing kirtan is highlighted in every list (24 Oct)', css.includes('.track.playing { background: var(--teal-soft)') && app.includes('<span class="eq">')],
  ['Loading spinner while a kirtan buffers', app.includes('function setBuffering') && css.includes('.is-buffering')],
  ['Queue survives closing the app', app.includes('function saveQueue') && app.includes("store.get('queue'")],
  ['Phone back button closes the player instead of leaving the app', app.includes('history.pushState({ player: true }') && app.includes("addEventListener('popstate'")],
  ['Shared links (/k/<id>) show a preview with title and picture', read('worker/index.js').includes('sharePage(') && read('worker/share.js').includes('og:image') && app.includes('/k/${')],
  ['Recent searches and storage used on the Saved tab', app.includes('function rememberSearch') && app.includes('function showStorage')],
  ['Continue listening across devices (positions sync with the account)', read('site/library.js').includes('positions:') && app.includes('S.posAt')],
  ['Every kirtan levelled to the same loudness', read('tools/build.mjs').includes('TARGET_LUFS') && read('tools/build.mjs').includes('function levelling')],
  // The Cloudflare key that never runs out (owner, 10 Nov 2026) lives in .env; the repo is public.
  ['Cloudflare key in .env never goes to GitHub', read('.gitignore').split('\n').includes('.env')],
];

const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) console.log(`${ok ? '✓' : '✗'} ${name}`);
if (failed.length) {
  console.error(`\n${failed.length} check(s) failed: a fix has been undone. Restore it before publishing.`);
  process.exit(1);
}
