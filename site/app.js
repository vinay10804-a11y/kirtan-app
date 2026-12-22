// Sacinandana Swami (the site's name since 27 Oct 2026, owner; before that "Sacinandana Swami Central"
// and "Sacinandana Swami and Gour Krishna Kirtans"): a small offline-capable audio app.
// No framework: hash routes render HTML strings into #view, and one delegated
// click handler drives everything through data-action attributes.

import { mergeLibrary } from './library.js';

const AUDIO_CACHE = 'kirtan-audio';
// Cover pictures of saved and recently played kirtans, so they show offline too.
const ART_CACHE = 'kirtan-art';
const ARTIST_ORDER = ['Sacinandana Swami', 'Gour Krishna'];
const TYPE_ORDER = ['Mahamantra', 'Bhajans'];
const JAPA_ORDER = ['Guided Japa', 'Japa Inspirations', 'Living Name Meditations', 'Braj Sounds'];
const JAPA_TABS = { 'Japa Inspirations': 'Inspirations', 'Living Name Meditations': 'Living Name' };
const JAPA_ABOUT = {
  'Guided Japa': 'Full sessions in which Sacinandana Swami guides you through chanting your rounds. Tap a session to watch it here.',
  'Japa Inspirations': 'Short talks and reflections from Sacinandana Swami to bring fresh attention to your chanting. Save any of them to play offline.',
  'Living Name Meditations': 'Guided meditations from The Living Name, Sacinandana Swami’s book on chanting with attention and feeling. Save any of them to play offline.',
  'Braj Sounds': 'Recorded in Vrindavan and at Govardhan, to chant your rounds with. Save one to play offline, or choose Download file in its ⋯ menu.',
};
// What one item of a japa collection is called ("25 meditations").
const JAPA_UNIT = { 'Living Name Meditations': 'meditation', 'Japa Inspirations': 'talk', 'Braj Sounds': 'recording' };
// Collections whose recordings can also be downloaded as a file (owner, 5 Nov 2026), not just saved offline.
const FILE_DOWNLOADS = new Set(['Braj Sounds']);
// Short labels for the plain tiles shown when a recording has no cover art.
const INITIALS = { 'Sacinandana Swami': 'SS', 'Gour Krishna': 'GK' };
const SPEEDS = [1, 1.25, 1.5, 0.75];
// Lectures have their own speed (often faster, as in Apple Podcasts), so kirtans keep theirs.
const LECT_SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];
const isLecture = t => t?.section === 'lecture';
const LENGTHS = [
  { label: 'Under 20 min', max: 20 * 60 },
  { label: '20–45 min', max: 45 * 60 },
  { label: '45–90 min', max: 90 * 60 },
  { label: 'Over 90 min', max: Infinity },
];

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const view = $('#view');
// The player. On iPhones and iPads it is a <video> (playing sound only), kept "visible through a canvas":
// see keepPlayerVisible below.
const onIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const audio = (() => {
  const el = $('#audio');
  if (!onIOS) return el;
  const video = document.createElement('video');
  video.id = el.id;
  video.preload = el.preload;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.hidden = true;
  el.replaceWith(video);
  return video;
})();
// Every lasting listener on the player, so a closed copy of the app can drop them (see keepAwake).
const audioListeners = [];
const recordListeners = el => {
  el.addEventListener = (type, fn, opts) => {
    if (!opts?.once) audioListeners.push([type, fn, opts]);
    EventTarget.prototype.addEventListener.call(el, type, fn, opts);
  };
};
recordListeners(audio);

// Play in Control Centre after pausing in the app and then leaving it (owner, 8 and 11 Nov 2026). WebKit
// marks a player that isn't playing when the app goes to the background as interrupted ("Suspending
// silent playback", MediaElementSession::visibilityChanged): it then holds back any Play until the app
// is on screen again, and stops counting the app as one that plays sound, so the iPhone freezes it and
// gives Control Centre to another app. A player only counts as hidden while it isn't drawn to a canvas
// (HTMLMediaElement::elementIsHidden, HTMLVideoElement::paintCurrentFrameInContext), and only a <video>
// can be drawn. So on iPhones the player is a <video>, drawn once to a 1-pixel canvas each time a
// recording has loaded: it is never marked, and a pause in the app is like a pause in Control Centre.
const keepPlayerVisible = (() => {
  if (!onIOS) return () => {};
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d');
  return () => {
    if (audio.readyState < 2) return;
    try { ctx.drawImage(audio, 0, 0, 1, 1, 0, 0, 1, 1); } catch {}
  };
})();
for (const type of ['loadeddata', 'canplay', 'playing', 'pause']) audio.addEventListener(type, keepPlayerVisible);
document.addEventListener('visibilitychange', keepPlayerVisible);

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(`kk.${key}`);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem(`kk.${key}`, JSON.stringify(value)); } catch {}
  },
};

const S = {
  tracks: [],
  byId: new Map(),
  bySrc: new Map(),
  photos: [],
  videos: [],
  lyrics: [],
  favs: new Set(store.get('favs', [])),
  theme: store.get('theme', 'auto'), // 'auto' follows the device; or 'light' / 'dark'
  playlists: store.get('playlists', []), // [{ id, name, ids: [track ids], created, at }]
  // For merging with an account: when each favourite last changed, and deleted playlists.
  favAt: store.get('favAt', {}),
  posAt: store.get('posAt', {}), // when each listening position last changed, for merging
  lastAt: store.get('lastAt', 0),
  plDeleted: store.get('plDeleted', {}),
  user: store.get('user', null), // { email, name } when signed in
  played: new Set(store.get('played', [])),
  positions: store.get('positions', {}),
  history: store.get('history', []),
  stats: store.get('stats', { seconds: 0, since: Date.now() }),
  speed: store.get('speed', 1),
  lectSpeed: store.get('lectSpeed', 1),
  // What happens when a kirtan ends: 'off' (play the next one), 'one' (loop it),
  // 'once' (stop) or 'all' (play on, and start the list again at the end).
  repeat: store.get('repeat', store.get('loop', false) ? 'one' : 'off'),
  // Shuffle: the rest of the queue plays in a random order; `order` is the list's own
  // order, to go back to when shuffle is turned off.
  shuffle: store.get('shuffle', false),
  order: null,
  // Lectures (password-protected section): 'unknown' until asked, then 'locked', 'loading', 'ready' or 'error'.
  lectState: 'unknown',
  lectures: [],
  lecturesOld: null, // the same, oldest first (lecturesOld())
  lect: { lang: store.get('lectLang', 'English'), year: 'All', q: '', shown: 60, sort: store.get('lectSort', 'new'), dm: false },
  lectAway: { q: '', year: 'All', lang: 'All' }, // the other tab's search and menus (lectTab())
  // Disciple meetings (a part of Lectures with its own password): the same states as lectState,
  // and 'off' when the server hasn't been given the library's login for them.
  dmState: 'unknown',
  dm: [],
  dmOld: null,
  lectDur: store.get('lectDur', {}), // lecture lengths, learnt the first time each is played
  lectBytes: store.get('lectBytes', {}), // sizes of lectures saved on this device
  saved: new Set(),
  downloads: new Map(), // id → { progress, ctrl }
  dlQueue: [],
  lists: {},
  queue: [],
  from: null, // the list the queue was started from (an S.lists key, e.g. pl:<id>)
  foundAt: null, // the page it was started on, with the Lectures filters: { hash, lect }
  qi: -1,
  current: null,
  sleep: null,
  blobUrl: null,
  query: '',
  installEvent: null,
};

/* ---------------- helpers ---------------- */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const slug = s => norm(s).replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const icon = (name, cls = '') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
const byDate = (a, b) => (a.date || '').localeCompare(b.date || '') || byTitle(a, b);
const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
const isOnline = () => navigator.onLine !== false;
const ytThumb = (id, size = 'hqdefault') => `https://i.ytimg.com/vi/${id}/${size}.jpg`;
const ytLink = id => `https://www.youtube.com/watch?v=${id}`;
// Japa entries are YouTube videos unless marked as SoundCloud tracks.
const isSC = v => v.source === 'soundcloud';
const vidLink = v => (isSC(v) ? v.url : ytLink(v.id));
const vidThumb = (v, size) => (isSC(v) ? v.thumb : ytThumb(v.id, size));
const vidSite = v => (isSC(v) ? 'SoundCloud' : 'YouTube');
function embedSrc(v) {
  if (!isSC(v)) return `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&playsinline=1&rel=0`;
  const q = new URLSearchParams({ url: v.url, auto_play: 'true', visual: 'false', color: '#3a8487',
    show_comments: 'false', show_reposts: 'false', show_teaser: 'false', show_user: 'false' });
  return `https://w.soundcloud.com/player/?${q}`;
}

function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h && m === 60) return `${h + 1} h`;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  return `${Math.max(1, m)} min`;
}
function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function fmtHours(sec) {
  const h = sec / 3600;
  return h < 1 ? fmtDur(sec) : `${h < 10 ? h.toFixed(1) : Math.round(h)} hours`;
}
function fmtDate(d) {
  // "2026-10-09" is that day wherever you are (as a UTC midnight it was the 8th in America).
  const ymd = typeof d === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return (ymd ? new Date(ymd[1], ymd[2] - 1, ymd[3]) : new Date(d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
// A lecture's date: "Dec 2010" when the library gives no day, the year alone when no month.
function lectDate(t) {
  const [y, m, d] = (t.date || '').split('-').map(Number);
  if (!m) return String(t.year || y || '');
  return d ? fmtDate(t.date) : new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
function fmtWhen(ts) {
  const day = 86400000;
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  if (ts >= startOfToday) return 'Today';
  if (ts >= startOfToday - day) return 'Yesterday';
  return fmtDate(ts);
}
function fmtMB(bytes) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}
function plural(n, word, many = `${word}s`) {
  return `${n.toLocaleString()} ${n === 1 ? word : many}`; // "4,379 lectures"
}

// Cover art embedded in the file, else a photo tagged with the artist, else none.
function artFor(t) {
  if (!t) return null;
  return t.cover || personPhoto(t.artist);
}
function personPhoto(name) {
  return S.photos.find(p => p.person === name)?.thumb || null;
}
function tile(label) {
  return `<span class="tile" aria-hidden="true">${esc(label)}</span>`;
}
function initialsFor(name) {
  return INITIALS[name] || name.split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).join('').slice(0, 2);
}
// A picture that can't load (e.g. offline and never stored) becomes the plain
// initials tile instead of a broken image; see the 'error' listener below.
// Lists pass lazy, so a page of pictures loads as you scroll; the player loads at once.
function artHTML(t, lazy = false) {
  const label = t.section === 'japa' ? 'Japa' : initialsFor(t.artist);
  const src = artFor(t);
  return src ? `<img src="${esc(src)}" alt=""${lazy ? ' loading="lazy" decoding="async"' : ''} data-fallback="${esc(label)}">` : tile(label);
}
// The Home page's section pictures (owner's choice, 24 Oct 2026; square crops in art/sections).
const SECTION_ART = {
  'Sacinandana Swami': 'art/sections/sacinandana-swami.jpg',
  'Gour Krishna': 'art/sections/gour-krishna-2.jpg',
  'Guided Japa': 'art/sections/guided-japa.jpg',
  'Japa Inspirations': 'art/sections/japa-inspirations.jpg',
  'Living Name Meditations': 'art/sections/living-name-meditations.jpg',
  'Braj Sounds': 'art/sections/braj-sounds-2.jpg', // Maharaja at sunrise (owner, 9 Dec 2026); was Bhaktin Birute's Kusum Sarovar
  Lectures: 'art/sections/sacinandana-swami.jpg',
};
function collectionArt(name) {
  const src = SECTION_ART[name] || personPhoto(name);
  return src ? `<img src="${esc(src)}" alt="" data-fallback="${esc(initialsFor(name))}">` : tile(initialsFor(name));
}
document.addEventListener('error', e => {
  if (e.target.matches?.('img[data-fallback]')) e.target.outerHTML = tile(e.target.dataset.fallback);
  else if (e.target.matches?.('img[data-bg]')) e.target.remove();
}, true);

// Keeps a kirtan's cover picture on the device (no-op offline or if already kept).
async function keepArt(t) {
  const src = t && artFor(t);
  if (!src || !('caches' in window) || !isOnline()) return;
  try {
    const cache = await caches.open(ART_CACHE);
    if (!(await cache.match(src))) await cache.add(src);
  } catch {}
}
// Braj Sounds are other people's recordings, but the owner doesn't want their names shown (9 Dec 2026):
// the name stays in the data (`artist`, from the file name) and only the screen leaves it out.
const shownArtist = t => (t.type === 'Braj Sounds' ? '' : t.artist);
function collectionName(t) {
  return t.section === 'japa' ? [t.type, shownArtist(t)].filter(Boolean).join(' · ') : t.artist;
}

// In-page confirmation, since native browser dialogs are clunky and blocked in some views.
function ask(text, yes) {
  const dlg = $('#confirm-dialog');
  $('#confirm-text').textContent = text;
  $('#confirm-yes').textContent = yes;
  dlg.returnValue = '';
  dlg.showModal();
  return dialogAnswer(dlg, value => value === 'yes');
}

// Resolves with a dialog's answer as soon as a button is tapped (its form's
// submit), or when it's dismissed (Esc / back). Doesn't wait for the "close"
// event, which browsers can hold back while a page isn't being drawn.
function dialogAnswer(dlg, read) {
  const form = dlg.querySelector('form');
  return new Promise(resolve => {
    const done = value => {
      form.removeEventListener('submit', onSubmit);
      dlg.removeEventListener('close', onClose);
      resolve(read(value));
    };
    const onSubmit = e => done(e.submitter?.value ?? '');
    const onClose = () => done(dlg.returnValue);
    form.addEventListener('submit', onSubmit);
    dlg.addEventListener('close', onClose);
  });
}

let toastTimer;
// With `undo`, the message carries an Undo button and stays a little longer.
function toast(msg, undo) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('has-undo', !!undo);
  if (undo) {
    const b = document.createElement('button');
    b.className = 'toast-undo';
    b.textContent = 'Undo';
    b.addEventListener('click', () => {
      el.classList.remove('show');
      undo();
    });
    el.append(b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 2600);
}

/* ---------------- data ---------------- */

async function loadJSON(url, fallback) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch {
    return fallback;
  }
}

async function loadData() {
  const [catalog, photos, videos, lyrics] = await Promise.all([
    loadJSON('catalog.json', { tracks: [] }),
    loadJSON('photos.json', []),
    loadJSON('videos.json', []),
    loadJSON('lyrics.json', []),
  ]);
  // Kirtans set to "Show in app: No" in the owner's sheet stay out of the app.
  S.tracks = (catalog.tracks || []).filter(t => !t.hidden);
  S.photos = photos;
  S.videos = videos;
  S.lyrics = lyrics.map(l => ({ ...l, re: new RegExp(l.match, 'i') }));
  for (const t of S.tracks) {
    S.byId.set(t.id, t);
    S.bySrc.set(new URL(t.src, location.href).pathname, t);
  }
  if ('caches' in window) {
    try {
      const cache = await caches.open(AUDIO_CACHE);
      for (const req of await cache.keys()) {
        const path = new URL(req.url).pathname;
        const t = S.bySrc.get(path);
        if (t) S.saved.add(t.id);
        // Saved lectures are matched up when the lecture list arrives (useLectures, useDm).
        else if (path.startsWith('/lecture-audio/') || path.startsWith('/dm-audio/')) savedLectures.add(path);
        // A copy no longer in the catalog (e.g. replaced by a smaller format) only takes up space.
        else if (S.tracks.length) await cache.delete(req);
      }
    } catch {}
    // Kirtans saved before covers were kept with them get their covers now.
    for (const id of S.saved) keepArt(S.byId.get(id));
  }
}

const kirtans = () => S.tracks.filter(t => t.section !== 'japa');
const japa = () => S.tracks.filter(t => t.section === 'japa');

function orderBy(values, preferred) {
  return [...new Set(values)].sort((a, b) => {
    const ia = preferred.indexOf(a), ib = preferred.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
}
const artists = () => orderBy(kirtans().map(t => t.artist), ARTIST_ORDER);
const japaCollections = () => orderBy([...S.videos.map(v => v.collection), ...japa().map(t => t.type)], JAPA_ORDER);

// How a kirtan list can be browsed: each mode groups tracks and orders the groups.
const MODES = {
  year: {
    label: 'Year',
    key: t => (t.year ? String(t.year) : 'Undated'),
    order: (a, b) => (a === 'Undated') - (b === 'Undated') || b.localeCompare(a),
    within: (a, b) => (a.place || '').localeCompare(b.place || '') || byTitle(a, b),
    opts: { place: true },
  },
  place: {
    label: 'Place',
    key: t => t.place || 'Other',
    order: (a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b),
    within: (a, b) => (b.year || 0) - (a.year || 0) || byTitle(a, b),
    opts: { year: true },
  },
  length: {
    label: 'Length',
    key: t => LENGTHS.find(l => (t.duration || 0) < l.max).label,
    order: (a, b) => LENGTHS.findIndex(l => l.label === a) - LENGTHS.findIndex(l => l.label === b),
    within: (a, b) => (a.duration || 0) - (b.duration || 0),
    opts: { year: true, place: true },
  },
};
const JAPA_MODE = { ...MODES.year, within: byDate, opts: { date: true } };

/* ---------------- rendering pieces ---------------- */

function dlButton(t) {
  if (t.external && !t.dl) return '';
  const d = S.downloads.get(t.id);
  if (S.saved.has(t.id)) {
    return `<button class="icon-btn dl saved" data-action="download" data-id="${t.id}" aria-label="Saved offline. Tap to remove.">${icon('check')}</button>`;
  }
  if (d) {
    const c = 2 * Math.PI * 9;
    return `<button class="icon-btn dl" data-action="download" data-id="${t.id}" aria-label="Saving, ${Math.round(d.progress * 100)}%. Tap to cancel.">
      <svg class="ring" viewBox="0 0 22 22"><circle class="bg" cx="11" cy="11" r="9"/><circle class="fg" cx="11" cy="11" r="9" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - d.progress)}"/></svg></button>`;
  }
  return `<button class="icon-btn dl" data-action="download" data-id="${t.id}" aria-label="Save offline">${icon('download')}</button>`;
}

function trackMeta(t, opts = {}) {
  const parts = [];
  if (t.section === 'lecture') {
    const pos = S.positions[t.id];
    return [lectDate(t), !t.title.startsWith(t.ref) && esc(t.ref), esc(t.place), t.with && `with ${esc(t.with)}`, t.into ? `${t.language} → ${t.into}` : t.language !== 'English' && t.language,
      opts.when && fmtWhen(opts.when),
      pos ? `<span class="left">${t.duration ? `${fmtDur(t.duration - pos)} left` : `${fmtClock(pos)} listened`}</span>` : t.duration && fmtDur(t.duration),
      !pos && S.played.has(t.id) && `<span class="played">${icon('tick')}Played</span>`].filter(Boolean).join(' · ');
  }
  if (opts.source) parts.push(esc(t.section === 'japa' ? t.type : t.artist));
  if (opts.by && shownArtist(t)) parts.push(esc(shownArtist(t)));
  if (opts.year && t.year) parts.push(t.year);
  if (opts.place && (t.place || t.album)) parts.push(esc(t.place || t.album));
  if (opts.date && t.date) parts.push(fmtDate(t.date));
  if (opts.when) parts.push(fmtWhen(opts.when));
  const pos = S.positions[t.id];
  parts.push(pos && t.duration ? `<span class="left">${fmtDur(t.duration - pos)} left</span>` : t.duration ? fmtDur(t.duration) : '');
  if (!pos && S.played.has(t.id)) parts.push(`<span class="played">${icon('tick')}Played</span>`);
  return parts.join(' · ');
}

function trackRow(t, i, listKey, opts = {}) {
  const current = S.current === t.id;
  const off = !isOnline() && !S.saved.has(t.id);
  const eq = '<span class="eq"><i></i><i></i><i></i></span>';
  // Every kirtan shows its picture, like Spotify (owner, 24 Oct 2026: covers for all);
  // a list can ask for numbers instead with thumb: false.
  const thumb = opts.thumb ?? true;
  const lead = thumb ? `<span class="track-thumb">${artHTML(t, true)}${current ? eq : ''}</span>`
    : `<span class="track-num">${current ? eq : i + 1}</span>`;
  // A lecture with a transcript or a video gets the Lectures page's Transcript / Video buttons on
  // a line of their own under the title, in playlists, Favourites, History, Saved and Search too
  // (a friend, 27 Oct 2026).
  const tx = t.tx || (t.yt && isLecture(t)) ? `<span class="track-tx">${extrasHTML(t)}</span>` : '';
  // A kirtan that's also on YouTube has a small video button beside Save offline instead (owner,
  // 23 Nov 2026: "an option to watch in a small icon"); the links come from his kirtan videos sheet.
  const vid = t.yt && !isLecture(t) ? `<button class="icon-btn vid" data-action="watch" data-id="${t.id}" aria-label="Watch ${esc(t.title)} on YouTube">${icon('video')}</button>` : '';
  return `<li class="track${current ? ' playing' : ''}${off ? ' off' : ''}${thumb ? ' has-thumb' : ''}${tx ? ' has-tx' : ''}"${current ? ' aria-current="true"' : ''} data-id="${t.id}" data-i="${i}" data-list="${listKey}" data-opts='${JSON.stringify(opts)}'>
    <button class="track-main" data-action="play" data-id="${t.id}" data-list="${opts.playList || listKey}">
      ${lead}
      <span class="track-text"><span class="track-title">${esc(t.title)}</span><span class="track-meta">${trackMeta(t, opts)}</span></span>
    </button>
    ${vid}${dlButton(t)}
    <button class="icon-btn more" data-action="track-menu" data-id="${t.id}" aria-label="More options">${icon('more')}</button>
    ${tx}
  </li>`;
}

// The Transcript and Video buttons a recording has (Video: the same talk or kirtan on
// Sacinandana Swami's YouTube channel, matched by tools/lecture-videos.mjs).
function extrasHTML(t) {
  return `${t.tx ? `<button class="lect-tx" data-action="transcript" data-id="${t.id}" aria-label="Transcript of ${esc(t.title)}">${icon('transcript')}<span>Transcript</span></button>` : ''}${
    t.yt ? `<button class="lect-tx" data-action="watch" data-id="${t.id}" aria-label="Watch ${esc(t.title)} on YouTube">${icon('video')}<span>Video</span></button>` : ''}`;
}

function trackList(tracks, listKey, opts) {
  S.lists[listKey] = tracks.map(t => t.id);
  return `<ul class="tracks"${opts.pl ? ` data-pl="${opts.pl}"` : ''}>${tracks.map((t, i) => trackRow(t, i, listKey, opts)).join('')}</ul>`;
}

function saveListButton(listKey) {
  const ids = S.lists[listKey] || [];
  if (!('caches' in window) || !ids.length) return '';
  const left = ids.filter(id => !S.saved.has(id)).length;
  if (!left) return `<span class="text-btn done">Saved offline</span>`;
  return `<button class="text-btn" data-action="save-list" data-list="${listKey}">Save ${left === ids.length ? 'all' : left} offline</button>`;
}

// Groups tracks by a browse mode, each group with its own "Save all offline".
function groupedList(tracks, keyPrefix, mode) {
  const groups = new Map();
  for (const t of tracks) {
    const k = mode.key(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const ordered = [];
  const html = [...groups.keys()].sort(mode.order).map(k => {
    const list = groups.get(k).sort(mode.within);
    ordered.push(...list);
    const key = `${keyPrefix}:${slug(k)}`;
    // A kirtan plays on into the next year's (or place's) kirtans, not just its own group.
    const body = trackList(list, key, { ...mode.opts, playList: keyPrefix });
    return `<section class="group">
      <div class="group-head"><h3>${esc(k)}<small>${list.length}</small></h3>${saveListButton(key)}</div>
      ${body}
    </section>`;
  }).join('');
  S.lists[keyPrefix] = ordered.map(t => t.id);
  return html;
}

function playActions(listKey) {
  if (!S.lists[listKey]?.length) return '';
  return `<div class="actions">
    <button class="btn" data-action="play-list" data-list="${listKey}">${icon('play')}Play</button>
    <button class="btn ghost" data-action="shuffle" data-list="${listKey}">${icon('shuffle')}Shuffle</button>
  </div>`;
}

function topbar() {
  return `<header class="topbar"><a class="topbar-title" href="#/"><b>Sacinandana Swami</b></a>
    <button class="icon-btn theme-toggle" data-action="theme-toggle" aria-label="Switch between light and dark">${icon('moon', 'show-light')}${icon('sun', 'show-dark')}</button></header>`;
}

/* ---------------- light and dark ---------------- */

const isDark = () => S.theme === 'dark' || (S.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
function applyTheme() {
  const root = document.documentElement;
  if (S.theme === 'light' || S.theme === 'dark') root.dataset.theme = S.theme;
  else delete root.dataset.theme;
  root.classList.toggle('is-dark', isDark());
  // The phone's status bar matches the app, and is dark while the (always dark) player is open.
  const playerOpen = document.getElementById('player')?.hidden === false;
  for (const m of $$('meta[name="theme-color"]')) m.content = playerOpen ? '#13272a' : isDark() ? '#0e2427' : '#eeecd9';
}
function setTheme(theme) {
  S.theme = theme;
  store.set('theme', theme);
  applyTheme();
  for (const b of $$('[data-action="theme"]')) b.setAttribute('aria-current', b.dataset.theme === theme);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
applyTheme();

function appearance() {
  const opt = (key, label) => `<button class="chip" data-action="theme" data-theme="${key}" aria-current="${S.theme === key}">${label}</button>`;
  return `<section class="appearance"><h3>Appearance</h3>
    <div class="chips">${opt('auto', 'Automatic')}${opt('light', 'Light')}${opt('dark', 'Dark')}</div>
    <p class="note">Automatic follows your phone or computer.</p></section>`;
}

function tabs(items, active) {
  return `<nav class="tabs">${items.map(it => `<a href="${it.href}" aria-current="${it.key === active}">${esc(it.label)}</a>`).join('')}</nav>`;
}

function chip(href, label, active) {
  return `<a class="chip" href="${href}" aria-current="${active}">${esc(label)}</a>`;
}

function entryLink(href, art, title, sub) {
  return `<a href="${href}">${art}<span class="entry-name">${esc(title)}</span><small>${esc(sub)}</small>${icon('right')}</a>`;
}

/* ---------------- views ---------------- */

function homeView() {
  const last = S.byId.get(store.get('last'));
  const lastPos = last && S.positions[last.id];
  const names = artists();
  const allJapa = japa();
  const recent = S.tracks.filter(t => t.added).sort((a, b) => b.added - a.added).slice(0, 5);

  const kirtanLinks = names.map(a => {
    const n = kirtans().filter(t => t.artist === a).length;
    return entryLink(`#/kirtans/${slug(a)}`, collectionArt(a), a, plural(n, 'kirtan'));
  }).join('');
  const japaLinks = japaCollections().map(c => {
    const vids = S.videos.filter(v => v.collection === c).length;
    const n = vids || allJapa.filter(t => t.type === c).length;
    const art = SECTION_ART[c] ? collectionArt(c) : `<span class="tile" aria-hidden="true">${icon(vids ? 'play' : 'beads')}</span>`;
    const sc = S.videos.some(v => v.collection === c && isSC(v));
    return entryLink(`#/japa/${slug(c)}`, art, c, plural(n, JAPA_UNIT[c] || (sc ? 'recording' : vids ? 'video' : 'session')));
  }).join('');

  return `${topbar()}
    <div class="hero"><img src="art/card-1.webp" alt="The Hare Kṛṣṇa mahāmantra written into a wave"></div>
    <p class="intro">Welcome. Immerse yourself in kirtans by Sacinandana&nbsp;Swami and Gour&nbsp;Krishna.<br>Be inspired to chant japa and hear lectures by Sacinandana&nbsp;Swami.<br>Listen here, or save recordings to play without internet.</p>
    <button class="install-cta" data-action="show-install">
      <span class="install-cta-icon">${icon('download')}</span>
      <span class="install-cta-text">${isInstalled()
        ? '<b>How to install this website as an app</b><small>On another phone or laptop: steps for iPhone, Android and laptop</small>'
        : '<b>How to install this website as an app</b><small>On your iPhone, Android or laptop: it opens from its own icon and works offline</small>'}</span>
      ${icon('right')}
    </button>
    ${last && lastPos ? `<section class="section"><h2>Continue listening</h2><div class="rows">
      <button class="row" data-action="resume" data-id="${last.id}">
        ${artHTML(last)}<span class="row-text"><span class="row-title">${esc(last.title)}</span>
        <span class="row-sub">${esc(collectionName(last))} · ${fmtDur(last.duration - lastPos)} left</span>
        ${last.duration ? `<i class="row-bar"><b style="width:${Math.min(100, Math.round((lastPos / last.duration) * 100))}%"></b></i>` : ''}</span>${icon('play')}
      </button></div></section>` : ''}
    <section class="section entries">
      <div class="entry">
        <a class="entry-head" href="#/kirtans"><h2>Kirtans</h2>${icon('right')}</a>
        <p>Mahamantra kirtans and bhajans led by Sacinandana Swami and Gour Krishna. Browse by year, place or length, and save any kirtan to play offline.</p>
        <div class="entry-links">${kirtanLinks || '<p class="muted">Kirtans appear here once they’re published.</p>'}</div>
      </div>
      <div class="entry">
        <a class="entry-head" href="#/japa"><h2>Japa</h2>${icon('right')}</a>
        <p>Chant your rounds with Sacinandana Swami. Guided japa sessions play here from YouTube. Japa Inspirations, Living Name meditations and Braj Sounds (recorded in the holy places) play here, and you can save them to listen offline.</p>
        <div class="entry-links">${japaLinks || '<p class="muted">Japa sessions appear here once they’re published.</p>'}</div>
      </div>
      <div class="entry">
        <a class="entry-head" href="#/lectures"><h2>Lectures</h2>${icon('right')}</a>
        <p>Sacinandana Swami's lectures from the Saranagati Library, 1985 to today. Private for now: it needs a password.</p>
        <div class="entry-links">${entryLink('#/lectures', collectionArt('Lectures'), 'All lectures', S.lectState === 'ready' ? `${S.lectures.length.toLocaleString()} lectures` : 'Password needed')}</div>
      </div>
    </section>
    ${recent.length ? `<section class="section"><h2>Recently added</h2>${trackList(recent, 'recent', { source: true, year: true })}</section>` : ''}
    ${installSection()}
    <details class="howto">
      <summary>How to use this site</summary>
      <ul>
        <li><b>Install it as an app:</b> <button class="text-btn" data-action="show-install">see the steps for iPhone, Android and laptop</button>.</li>
        <li><b>Play:</b> tap any kirtan. It keeps playing while you browse and when your phone is locked.</li>
        <li><b>Swipe a kirtan</b> on your phone: to the right to add it to your Favourites, to the left to add it to a playlist.</li>
        <li><b>Offline:</b> tap ${icon('download')} next to a kirtan, or <b>Save all offline</b> on a year or place. Saved kirtans play without internet.</li>
        <li><b>Chanting japa:</b> open the player, tap <b>Play next</b> and choose <b>Loop this kirtan</b>, so one kirtan plays again and again while you chant your rounds. <b>Play once</b> stops when the kirtan ends.</li>
        <li><b>Sleep timer</b> in the player stops playback after 15 minutes to an hour.</li>
        <li><b>Find something:</b> use Search for a title, place or year, such as “Vrindavan” or “2019”.</li>
      </ul>
    </details>`;
}

function kirtansView(artistSlug, typeSlug, modeKey, valueSlug) {
  const names = artists();
  if (!names.length) return `<h1 class="page-title">Kirtans</h1>${emptyCatalog()}`;
  const artist = names.find(a => slug(a) === artistSlug) || names.find(a => slug(a) === store.get('artist')) || names[0];
  store.set('artist', slug(artist));

  const ts = kirtans().filter(t => t.artist === artist);
  const types = orderBy(ts.map(t => t.type), TYPE_ORDER);
  const type = types.find(x => slug(x) === typeSlug) || types[0];
  const inType = ts.filter(t => t.type === type);

  const modes = Object.keys(MODES).filter(k => k !== 'place' || new Set(inType.map(t => t.place).filter(Boolean)).size >= 2);
  const mode = modes.includes(modeKey) ? modeKey : 'year';
  const m = MODES[mode];
  const values = [...new Set(inType.map(m.key))].sort(m.order);
  const value = values.find(v => slug(v) === valueSlug);
  const list = value ? inType.filter(t => m.key(t) === value) : inType;

  const base = `#/kirtans/${slug(artist)}/${slug(type)}`;
  const key = `k:${slug(artist)}:${slug(type)}:${mode}:${value ? slug(value) : 'all'}`;
  const groups = groupedList(list, key, m);

  return `<h1 class="page-title">Kirtans</h1>
    ${names.length > 1 ? `<nav class="switch" aria-label="Artist">${names.map(a => `<a href="#/kirtans/${slug(a)}" aria-current="${a === artist}">${esc(a)}</a>`).join('')}</nav>` : ''}
    ${tabs(types.map(x => ({ key: x, label: `${x} · ${ts.filter(t => t.type === x).length}`, href: `#/kirtans/${slug(artist)}/${slug(x)}` })), type)}
    <div class="filters">
      <div class="modes" role="group" aria-label="Browse by"><span>Browse by</span>${modes.map(k => `<a href="${base}/${k}" aria-current="${k === mode}">${MODES[k].label}</a>`).join('')}</div>
      <div class="chips">${chip(`${base}/${mode}`, 'All', !value)}${values.map(v => chip(`${base}/${mode}/${slug(v)}`, v, v === value)).join('')}</div>
    </div>
    <div class="list-head"><p class="page-sub">${plural(list.length, type === 'Bhajans' ? 'bhajan' : 'kirtan')} · ${fmtHours(sum(list, t => t.duration))}</p>${playActions(key)}</div>
    ${groups}`;
}

function emptyCatalog() {
  return `<div class="empty">No recordings yet. Run <code>./publish.sh</code> on your Mac to add everything from your Kirtans folder.</div>`;
}

function japaView(colSlug) {
  const audioTracks = japa();
  const header = `<h1 class="page-title">Japa</h1><p class="page-sub">Chant your rounds with Sacinandana Swami</p>`;
  const cols = japaCollections();
  if (!cols.length) {
    return `${header}<div class="empty">The guided japa sessions, Japa Inspirations and Living Name meditations download when you run <code>./publish.sh</code> on your Mac.</div>`;
  }
  const col = cols.find(c => slug(c) === colSlug) || cols[0];
  const tabBar = tabs(cols.map(c => ({ key: c, label: JAPA_TABS[c] || c, href: `#/japa/${slug(c)}` })), col);
  const about = JAPA_ABOUT[col] ? `<p class="about">${esc(JAPA_ABOUT[col])}</p>` : '';
  const key = `japa:${slug(col)}`;
  const videos = S.videos.filter(v => v.collection === col);

  if (videos.some(isSC)) {
    // Japa Inspirations and Living Name (owner, 9 Dec 2026: "within the app, with an option to download
    // the audio to save offline … keep the exact same thumbnails"): hosted here like the kirtans (`sc` is
    // the SoundCloud id) and played in the app's own player, in the order of the SoundCloud set, each
    // with its SoundCloud artwork as its cover. One that isn't published here yet (new on SoundCloud
    // since the last publish) still opens SoundCloud's player under its title.
    const list = videos.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const own = new Map(audioTracks.filter(t => t.sc).map(t => [t.sc, t]));
    S.lists[key] = list.map(v => own.get(v.id)?.id).filter(Boolean);
    let i = 0;
    const rows = list.map(v => (own.has(v.id) ? trackRow(own.get(v.id), i++, key) : scRow(v))).join('');
    return `${header}${tabBar}${about}
      <div class="list-head"><p class="page-sub">${plural(list.length, JAPA_UNIT[col] || 'recording')} · ${fmtHours(sum(list, v => v.duration))}</p>${playActions(key)}</div>
      <ul class="tracks${i < list.length ? ' sc-list' : ''}">${rows}</ul>`;
  }

  if (videos.length) {
    // Offline audio copies, matched to their video by YouTube id.
    const byYt = new Map(audioTracks.filter(t => t.yt).map(t => [t.yt, t]));
    const groups = new Map();
    for (const v of videos) {
      const y = v.date ? v.date.slice(0, 4) : 'Undated';
      if (!groups.has(y)) groups.set(y, []);
      groups.get(y).push(v);
    }
    const ordered = [];
    const html = [...groups.keys()].sort(MODES.year.order).map(y => {
      const list = groups.get(y).sort(byDate);
      ordered.push(...list);
      return `<section class="group">
        <div class="group-head"><h3>${y}<small>${list.length}</small></h3></div>
        <div class="videos">${list.map(v => videoCard(v, byYt.get(v.id), key)).join('')}</div>
      </section>`;
    }).join('');
    S.lists[key] = ordered.map(v => byYt.get(v.id)?.id).filter(Boolean);
    return `${header}${tabBar}${about}
      <div class="list-head"><p class="page-sub">${plural(videos.length, 'video')} · ${fmtHours(sum(videos, v => v.duration))}</p>${playActions(key)}</div>
      ${html}`;
  }

  const list = audioTracks.filter(t => t.type === col);
  // Undated recordings (Braj Sounds) are one short list, each with who recorded it;
  // a list that short needs no Play and Shuffle buttons.
  const body = list.some(t => t.year) ? groupedList(list, key, JAPA_MODE) : trackList(list, key, { by: true });
  return `${header}${tabBar}${about}
    <div class="list-head"><p class="page-sub">${plural(list.length, JAPA_UNIT[col] || 'session')} · ${fmtHours(sum(list, t => t.duration))}</p>${list.length > 3 ? playActions(key) : ''}</div>
    ${body}`;
}

function videoCard(v, track, listKey) {
  const meta = [v.date && fmtDate(v.date), v.duration && fmtDur(v.duration)].filter(Boolean);
  if (track && S.played.has(track.id)) meta.push(`<span class="played">${icon('tick')}Played</span>`);
  // Tapping the picture (with its play button) or the title opens the video in
  // the app's YouTube player. Nothing else to choose.
  return `<article class="video">
    <button class="thumb" data-action="video" data-vid="${esc(v.id)}" aria-label="Play ${esc(v.title)}">
      <img src="${ytThumb(v.id)}" alt="" loading="lazy" onerror="this.remove()">
      ${v.duration ? `<span class="thumb-dur">${fmtClock(v.duration)}</span>` : ''}
      <span class="thumb-play">${icon('play')}</span>
    </button>
    <button class="video-title" data-action="video" data-vid="${esc(v.id)}">${esc(v.title)}</button>
    <span class="video-meta">${meta.join(' · ')}</span>
  </article>`;
}

// A SoundCloud track (a Living Name meditation or a Japa Inspiration) not yet hosted here: tapping
// it opens SoundCloud's player under the title. Its artwork, when it has one, is the thumbnail.
function scRow(v) {
  const thumb = v.thumb ? `<img class="sc-thumb" src="${esc(v.thumb.replace('-t300x300.', '-large.'))}" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<li class="sc-item">
    <button class="track sc-track embed-btn" data-action="embed" data-vid="${esc(v.id)}">
      ${thumb}<span class="track-text"><span class="track-title">${esc(v.title)}</span><span class="track-meta">${fmtDur(v.duration)}</span></span>
      <span class="sc-play" aria-hidden="true"><span class="when-closed">${icon('play')}</span><span class="when-open">${icon('x')}</span></span>
    </button>
    <div class="embed-slot sc-slot" data-embed="${esc(v.id)}"></div>
  </li>`;
}

function videoRow(v) {
  const meta = [v.collection, v.date && fmtDate(v.date), v.duration && fmtDur(v.duration)].filter(Boolean).join(' · ');
  const inner = `<span class="vrow-thumb"><img src="${esc(vidThumb(v, 'mqdefault'))}" alt="" loading="lazy" onerror="this.remove()">${icon('play')}</span>
    <span class="vrow-text"><span class="track-title">${esc(v.title)}</span><span class="track-meta">${esc(meta)} · ${vidSite(v)}</span></span>`;
  // YouTube videos open in the app's player; SoundCloud tracks open their Japa tab.
  return isSC(v)
    ? `<a class="vrow" href="#/japa/${slug(v.collection)}">${inner}</a>`
    : `<button class="vrow" data-action="video" data-vid="${esc(v.id)}">${inner}</button>`;
}

/* ---------------- the YouTube player for Guided Japa ---------------- */

// YouTube chooses the picture quality from the player's size on screen and the
// connection; it no longer lets sites force one. So the player is as large as
// the screen allows, asks for HD (vq, which YouTube may honour), and allows full
// screen, where YouTube switches to its best quality.
function openVideo(vid) {
  const v = S.videos.find(x => x.id === vid && !isSC(x));
  if (!v) return;
  showVideo(v.id, v.title, [v.collection, v.date && fmtDate(v.date), v.duration && fmtDur(v.duration)], 'Guided Japa');
}
// A lecture's or kirtan's video (owner, 30 Oct 2026: "watch instead of just listening"):
// the audio pauses and the video opens in the same player, with Open in YouTube.
function watchVideo(id) {
  const t = S.byId.get(id);
  if (!t?.yt) return;
  showVideo(t.yt, t.title, [collectionName(t), isLecture(t) ? lectDate(t) : t.year], isLecture(t) ? 'Lecture video' : 'Kirtan video');
}
function showVideo(ytId, title, meta, label) {
  if (!isOnline()) return toast('Connect to the internet to watch');
  audio.pause();
  closeEmbed();
  const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1', vq: 'hd1080' });
  $('#video-frame').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?${q}" title="${esc(title)}"
    allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  $('.video-head-label').textContent = label;
  $('#video-title').textContent = title;
  $('#video-meta').textContent = meta.filter(Boolean).join(' · ');
  $('#video-yt').href = ytLink(ytId);
  $('#video-dialog').showModal();
}
// Closing the player stops the video.
$('#video-dialog').addEventListener('close', () => { $('#video-frame').innerHTML = ''; });

/* ---------------- YouTube and SoundCloud players in the page ---------------- */

// One embedded player at a time; starting another, or the app's own player, closes it.
let openEmbed = null;
function closeEmbed() {
  if (!openEmbed) return;
  openEmbed.slot.innerHTML = openEmbed.html;
  openEmbed.slot.classList.remove('playing');
  openEmbed.btn?.classList.remove('open');
  openEmbed = null;
}
function playEmbed(vid) {
  const v = S.videos.find(x => x.id === vid);
  const slot = view.querySelector(`.embed-slot[data-embed="${CSS.escape(vid)}"]`);
  if (!v || !slot) return;
  if (openEmbed?.slot === slot) return closeEmbed();
  closeEmbed();
  if (!isOnline()) return toast(`Connect to the internet to play from ${vidSite(v)}`);
  audio.pause();
  const btn = view.querySelector(`.embed-btn[data-vid="${CSS.escape(vid)}"]`);
  openEmbed = { slot, btn, html: slot.innerHTML };
  slot.classList.add('playing');
  btn?.classList.add('open');
  slot.innerHTML = `<iframe src="${esc(embedSrc(v))}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="eager"></iframe>`;
}

function searchView() {
  return `<h1 class="page-title">Search</h1>
    <div class="search">${icon('search')}<input id="q" type="search" placeholder="Title, place, year or japa" value="${esc(S.query)}" autocomplete="off" enterkeyhint="search" aria-label="Search"></div>
    <div id="results">${searchResults()}</div>`;
}

function searchSuggestions() {
  const count = new Map();
  for (const t of kirtans()) if (t.place) count.set(t.place, (count.get(t.place) || 0) + 1);
  const places = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p);
  const years = [...new Set(kirtans().map(t => t.year).filter(Boolean))].sort((a, b) => b - a).slice(0, 4).map(String);
  const extra = S.tracks.some(t => t.type === 'Bhajans') ? ['Bhajans'] : [];
  return [...places, ...years, ...extra, ...(japaCollections().length ? ['Guided Japa'] : [])];
}

// Searches you've made, newest first, so you can repeat one with a tap.
function rememberSearch(q) {
  q = q.trim();
  if (q.length < 2) return;
  const recent = store.get('searches', []).filter(x => norm(x) !== norm(q));
  store.set('searches', [q, ...recent].slice(0, 8));
}

function searchResults() {
  if (!S.query.trim()) {
    const sugg = searchSuggestions();
    if (!S.tracks.length && !S.videos.length) return emptyCatalog();
    const recent = store.get('searches', []);
    const chips = list => `<div class="chips wrap">${list.map(s => `<button class="chip" data-action="suggest" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
    return (recent.length ? `<div class="suggest"><h2>Recent searches <button class="text-btn" data-action="clear-searches">Clear</button></h2>${chips(recent)}</div>` : '')
      + (sugg.length ? `<div class="suggest"><h2>Try</h2>${chips(sugg)}</div>` : '');
  }
  const match = kirtanMatch(S.query);
  const hits = S.tracks.filter(t => match(`${t.title} ${t.album || ''} ${t.place || ''} ${t.artist} ${t.type} ${t.year || ''} ${t.type === 'Mahamantra' ? 'hare krishna kirtan' : ''}`)).slice(0, 150);
  // SoundCloud tracks hosted here are found as Japa audio, not twice.
  const hosted = new Set(S.tracks.filter(t => t.sc).map(t => t.sc));
  const vids = S.videos.filter(v => !hosted.has(v.id) && match(`${v.title} ${v.collection} ${(v.date || '').slice(0, 4)} japa`));
  const k = hits.filter(t => t.section !== 'japa');
  const j = hits.filter(t => t.section === 'japa');
  // Lectures, with the Lectures page's forgiving search; "See all" opens it there.
  const lw = lectWords(S.query);
  lectKeys(true);
  const lAll = S.lectures.filter(t => lectHit(t, lw));
  const l = lAll.slice(0, 20);
  if (!hits.length && !vids.length && !l.length) return `<p class="empty">Nothing found for “${esc(S.query)}”. Try a shorter word, a place or a year.</p>`;
  return [
    k.length ? `<section class="group"><div class="group-head"><h3>Kirtans<small>${k.length}</small></h3></div>${trackList(k, 'search:k', { source: true, year: true, place: true })}</section>` : '',
    vids.length ? `<section class="group"><div class="group-head"><h3>Japa videos<small>${vids.length}</small></h3></div><div class="vrows">${vids.map(videoRow).join('')}</div></section>` : '',
    j.length ? `<section class="group"><div class="group-head"><h3>Japa audio<small>${j.length}</small></h3></div>${trackList(j, 'search:j', { source: true, date: true })}</section>` : '',
    l.length ? `<section class="group"><div class="group-head"><h3>Lectures<small>${lAll.length.toLocaleString()}</small></h3>${lAll.length > l.length ? `<button class="text-btn" data-action="lect-search" data-q="${esc(S.query)}">See all</button>` : ''}</div>${trackList(l, 'search:l', { thumb: false })}</section>` : '',
  ].join('');
}

function libraryView(tab = 'favourites', sub) {
  const tabItems = [
    { key: 'favourites', label: 'Favourites', href: '#/library/favourites' },
    { key: 'playlists', label: 'Playlists', href: '#/library/playlists' },
    { key: 'saved', label: 'Saved offline', href: '#/library/saved' },
    { key: 'history', label: 'History', href: '#/library/history' },
  ];
  let body = '';

  if (tab === 'favourites') {
    // Newest first, like Spotify's Liked Songs.
    const list = [...S.favs].sort((a, b) => (S.favAt[b] || 0) - (S.favAt[a] || 0)).map(id => S.byId.get(id)).filter(Boolean);
    body = list.length ? `<div class="group">${trackList(list, 'favs', { source: true, year: true, thumb: true })}</div>`
      : `<p class="empty">Tap <b>Favourite</b> in the player to keep a kirtan here.</p>`;
  }

  if (tab === 'playlists' && sub) return playlistView(sub);
  if (tab === 'playlists') {
    // Like Spotify's library: a row per playlist with its cover, name and size.
    const rows = S.playlists.map(p => {
      const list = playlistTracks(p);
      return `<a class="pl-row" href="#/library/playlists/${p.id}"><span class="pl-thumb">${playlistCover(list, p)}</span>
        <span class="pl-text"><span class="pl-name">${esc(p.name)}</span>
        <span class="pl-sub">Playlist · ${sizeOf(list)}</span></span></a>`;
    }).join('');
    body = `<div class="pl-rows"><button class="pl-row" data-action="pl-new"><span class="pl-thumb new">${icon('plus')}</span>
        <span class="pl-text"><span class="pl-name">New playlist</span></span></button>${rows}</div>
      ${rows ? '' : `<p class="empty">Make your own playlists, for japa, for the morning, for travelling. Tap <b>New playlist</b>, or tap ${icon('more')} next to any ${S.lectState === 'ready' ? 'kirtan or lecture' : 'kirtan'} and choose <b>Add to playlist</b>.</p>`}`;
  }

  if (tab === 'saved') {
    const kirtansSaved = S.tracks.filter(t => S.saved.has(t.id));
    const lecturesSaved = [...S.lectures, ...S.dm].filter(t => S.saved.has(t.id)); // in their own group below
    const list = [...kirtansSaved, ...lecturesSaved];
    const size = sum(list, t => t.size);
    body = list.length ? `<p class="page-sub" style="margin-top:16px">${plural(list.length, 'recording')} · ${fmtMB(size)} on this device
        · <button class="text-btn" data-action="remove-all">Remove all</button></p>
        <p class="note" id="storage-note"></p>
        ${kirtansSaved.length ? `<div class="group" style="margin-top:12px">${trackList(kirtansSaved, 'saved', { source: true, year: true })}</div>` : ''}
        ${lecturesSaved.length ? `<section class="group" style="margin-top:12px"><div class="group-head"><h3>Lectures<small>${lecturesSaved.length}</small></h3></div>${trackList(lecturesSaved, 'saved-lectures', { thumb: false })}</section>` : ''}`
      : `<p class="empty">Nothing saved yet. Tap ${icon('download')} next to any kirtan, or <b>Save all offline</b> on a year, to listen without internet.</p>`;
    body += installNote();
  }

  if (tab === 'history') {
    const seen = new Set();
    const recent = S.history.filter(h => S.byId.has(h.id) && !seen.has(h.id) && seen.add(h.id)).slice(0, 60);
    S.lists.history = recent.map(h => h.id);
    body = S.stats.seconds > 30
      ? `<p class="note"><b>${fmtHours(S.stats.seconds)}</b> listened since ${fmtDate(S.stats.since)} · ${plural(S.history.length, 'session')}</p>`
      : `<p class="note">Your listening time and recently played kirtans will show here.</p>`;
    if (recent.length) {
      body += `<div class="group" style="margin-top:14px"><ul class="tracks">${recent.map((h, i) => trackRow(S.byId.get(h.id), i, 'history', { source: true, when: h.at })).join('')}</ul></div>
        <p class="note"><button class="text-btn" data-action="clear-history">Clear history</button></p>`;
    }
  }

  return `<h1 class="page-title">Library</h1>${accountCard()}${tabs(tabItems, tab)}${body}${appearance()}`;
}

// One playlist: its cover, Play / Shuffle, Add (search kirtans and lectures and tick them),
// Edit (drag to reorder, remove), save offline, rename, delete. Kirtans and lectures mix freely
// (audit, 27 Oct 2026).
function playlistView(id) {
  const p = playlistById(id);
  if (!p) return `<h1 class="page-title">Playlist</h1><p class="empty">This playlist isn’t on this device. <a href="#/library/playlists">See your playlists</a></p>`;
  const list = playlistTracks(p);
  const key = `pl:${p.id}`;
  const editing = S.plEdit === p.id && list.length > 0;
  const editMeta = t => (isLecture(t) ? [lectDate(t), t.place] : [shownArtist(t), t.year]).filter(Boolean).map(esc).join(' · ');
  const rows = editing
    ? `<p class="note pl-hint">Drag ${icon('grip')} to change the order, or tap ${icon('x')} to take one out.</p>
      <ul class="tracks pl-edit" data-pl="${p.id}">${list.map(t => `<li class="track has-thumb" data-id="${t.id}">
        <span class="track-main"><span class="track-thumb">${artHTML(t, true)}</span><span class="track-text"><span class="track-title">${esc(t.title)}</span><span class="track-meta">${editMeta(t)}</span></span></span>
        <button class="icon-btn" data-action="pl-remove" data-pl="${p.id}" data-id="${t.id}" aria-label="Remove ${esc(t.title)} from this playlist">${icon('x')}</button>
        <button class="icon-btn pl-grip" data-pl="${p.id}" data-id="${t.id}" aria-label="Move ${esc(t.title)}: drag, or use the up and down arrow keys">${icon('grip')}</button>
      </li>`).join('')}</ul>`
    : trackList(list, key, { source: true, year: true, pl: p.id, thumb: true });
  if (editing) S.lists[key] = list.map(t => t.id);
  // Like a Spotify playlist: a big cover, the name, then add / more on the left and
  // shuffle / a round play button on the right (a pause button while this playlist is
  // playing). Edit, Save offline, Rename and Delete are in the ⋯ menu.
  const here = S.from === key && list.some(t => t.id === S.current);
  const right = editing ? `<button class="btn" data-action="pl-edit" data-pl="${p.id}">Done</button>`
    : list.length ? `<button class="icon-btn mode-btn${S.shuffle ? ' on' : ''}" data-action="shuffle" data-list="${key}" aria-label="Shuffle play">${icon('shuffle')}</button>
      <button class="pl-play${here ? ' here' : ''}" data-action="${here ? 'toggle' : 'play-list'}" data-list="${key}" aria-label="${here && !audio.paused ? 'Pause' : 'Play'}">${icon('play', 'pl-i-play')}${icon('pause', 'pl-i-pause')}</button>` : '';
  const what = S.lectState === 'ready' ? 'kirtans or lectures' : 'kirtans';
  return `<a class="back" href="#/library/playlists">${icon('left')}Playlists</a>
    <div class="pl-hero">
      <span class="pl-cover">${playlistCover(list, p)}</span>
      <h1 class="pl-title">${esc(p.name)}</h1>
      <p class="page-sub">Playlist · ${sizeOf(list)}</p>
    </div>
    <div class="pl-actions">
      <button class="icon-btn" data-action="pl-add" data-pl="${p.id}" aria-label="Add to this playlist">${icon('plus')}</button>
      <button class="icon-btn" data-action="pl-menu" data-pl="${p.id}" aria-label="More options for this playlist">${icon('more')}</button>
      <span class="grow"></span>${right}
    </div>
    ${list.length ? `<div class="group">${rows}</div>`
      : `<p class="empty">Nothing here yet. <button class="text-btn" data-action="pl-add" data-pl="${p.id}">Add ${what}</button>, or tap ${icon('more')} next to any ${what === 'kirtans' ? 'kirtan' : 'kirtan or lecture'} and choose <b>Add to playlist</b>.</p>`}`;
}

// A playlist's cover, as on Spotify: four of its kirtans' pictures in a square, or
// one picture; an empty playlist gets the playlist icon. The owner of a playlist can
// choose one of its recordings' pictures instead (p.cover, the recording's id).
function playlistCover(list, p) {
  const chosen = p?.cover && S.byId.get(p.cover);
  if (chosen && artFor(chosen)) return artHTML(chosen);
  const pics = [...new Set(list.map(artFor).filter(Boolean))];
  if (pics.length >= 4) return `<span class="pl-mosaic">${pics.slice(0, 4).map(src => `<img src="${esc(src)}" alt="" data-fallback="">`).join('')}</span>`;
  if (pics.length) return `<img src="${esc(pics[0])}" alt="" data-fallback="${esc(initialsFor(list[0].artist))}">`;
  return list[0] ? artHTML(list[0]) : `<span class="tile" aria-hidden="true">${icon('playlist')}</span>`;
}

// The ⋯ menu on a playlist's page.
function openPlaylistMenu(id) {
  const p = playlistById(id);
  if (!p) return;
  const list = playlistTracks(p);
  const key = `pl:${p.id}`;
  const unsaved = list.filter(t => !S.saved.has(t.id)).length;
  const item = (action, ic, label, extra = '') => `<button value="${action}" data-action="${action}" data-pl="${p.id}" ${extra}>${icon(ic)}<span>${label}</span></button>`;
  $('#track-menu').innerHTML = `<h3 class="menu-title">${esc(p.name)}<small>Playlist · ${list.length ? countOf(list) : 'Empty'}</small></h3>
    ${item('pl-add', 'plus', 'Add to this playlist')}
    ${list.length ? item('pl-edit', 'queue', 'Edit playlist') : ''}
    ${list.length ? item('pl-cover-menu', 'photo', 'Choose cover') : ''}
    ${'caches' in window && unsaved ? item('save-list', 'download', `Save ${unsaved === list.length ? 'all' : unsaved} offline`, `data-list="${key}"`) : ''}
    ${item('pl-rename', 'playlist', 'Rename')}
    ${item('pl-delete', 'trash', 'Delete playlist', 'class="danger"')}
    <button value="cancel" class="muted">Cancel</button>`;
  $('#track-dialog').showModal();
}

// Choosing a playlist's cover (owner, 13 Nov 2026): Automatic (its recordings' pictures
// in a mosaic) or any one recording's picture. The choice is stored as the recording's
// id, so it syncs with the playlist and keeps working if picture files move.
function openCoverPicker(id) {
  const p = playlistById(id);
  if (!p) return;
  const list = playlistTracks(p);
  const seen = new Set();
  const choices = list.filter(t => { const a = artFor(t); return a && !seen.has(a) && seen.add(a); });
  const tileFor = (t, chosen, label, inner) => `<button value="pl-cover" data-action="pl-cover" data-pl="${p.id}"${t ? ` data-id="${t.id}"` : ''} class="cover-choice${chosen ? ' chosen' : ''}" aria-pressed="${chosen}"><span class="pic">${inner}</span><span class="lbl">${esc(label)}</span></button>`;
  $('#track-menu').innerHTML = `<h3 class="menu-title">Choose a cover<small>${esc(p.name)}</small></h3>
    <div class="cover-grid">
      ${tileFor(null, !p.cover, 'Automatic', playlistCover(list))}
      ${choices.map(t => tileFor(t, p.cover === t.id, t.title, artHTML(t, true))).join('')}
    </div>
    <button value="cancel" class="muted">Cancel</button>`;
  $('#track-dialog').showModal();
}

const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// Home page: how to install the site as an app on an iPhone, an Android phone (owner, 23 Nov
// 2026) or a laptop, in Safari, Chrome or Samsung Internet. The "How to install this website as an app" button near the top of Home scrolls here.
// Inside the installed app it stays, for installing on another device.
function installSection() {
  const steps = list => `<ol>${list.map(x => `<li>${x}</li>`).join('')}</ol>`;
  const share = `<b>Share</b> ${icon('share')}`;
  const quick = S.installEvent
    ? `<p class="install-now"><button class="btn" data-action="install">${icon('download')}Install the app now</button></p>` : '';
  const why = isInstalled()
    ? 'You’re already using the app. To install it on another phone or computer, open this site there and follow these steps.'
    : 'Install it once and it opens from its own icon, like any app. Kirtans you save there play with no internet, even on the Underground.';
  return `<section class="section install" id="install">
    <h2>How to install this website as an app</h2>
    <p class="install-why">${why}</p>
    ${quick}
    <div class="install-grid">
      <div class="install-card">
        <h3>iPhone</h3>
        <h4>Safari</h4>
        ${steps([`Tap ${share} (the square with an arrow). If you can’t see it, tap <b>⋯</b> first.`,
          'Scroll down and tap <b>Add to Home Screen</b>.',
          'Make sure <b>Open as Web App</b> is on, then tap <b>Add</b>.'])}
        <h4>Chrome</h4>
        ${steps([`Tap ${share} at the right of the address bar.`,
          'Tap <b>Add to Home Screen</b>, then <b>Add</b>.'])}
      </div>
      <div class="install-card">
        <h3>Android</h3>
        <h4>Chrome</h4>
        ${steps(['Tap <b>⋮</b> at the top right.',
          'Tap <b>Add to Home screen</b> (or <b>Install app</b>), then <b>Install</b>.'])}
        <h4>Samsung Internet</h4>
        ${steps(['Tap <b>☰</b> at the bottom right.',
          'Tap <b>Add page to</b> → <b>Home screen</b>, then <b>Add</b>.'])}
      </div>
      <div class="install-card">
        <h3>Laptop</h3>
        <h4>Chrome (Mac or Windows)</h4>
        ${steps(['Click the install icon at the right end of the address bar (a screen with a small arrow), then <b>Install</b>.',
          'No icon? Click <b>⋮</b> at the top right, then <b>Cast, save and share</b> → <b>Install page as app</b>.'])}
        <h4>Safari (Mac)</h4>
        ${steps(['In the menu bar, click <b>File</b> → <b>Add to Dock</b>.',
          'Click <b>Add</b>. The app is now in your Dock and Applications folder.'])}
      </div>
    </div>
    <p class="install-tip">Then open the app from its new icon and save your kirtans there: things saved in the browser stay in the browser.</p>
  </section>`;
}

function installNote() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '';
  if (S.installEvent) {
    return `<p class="note">Install the app for the most reliable offline listening. <button class="text-btn" data-action="install">Install</button></p>`;
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    return `<p class="note">On iPhone, add this site to your Home Screen first so saved kirtans are kept: tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>`;
  }
  return '';
}

function notFound() {
  return `<p class="empty">This page doesn’t exist. <a href="#/">Go home</a></p>`;
}

/* ---------------- router ---------------- */

let lastViewKey = null;
let lectScroll = 0;

// Which "page" a link is on: filters and tabs inside the Kirtans page count as the same page.
// A playlist is a page of its own (it opens at the top, not as far down as the list of playlists was).
function viewKeyFor(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'library' && parts[1] === 'playlists' && parts[2]) return parts.slice(0, 3).join('/');
  return parts[0] === 'kirtans' ? parts.slice(0, 3).join('/') : parts[0] || '';
}

// Each part of the bottom menu remembers where you were in it (phone polish, 7 Nov 2026), like
// Spotify: go from Gour Krishna's bhajans to Search and back, and Kirtans opens on the same tab,
// filter and place down the page. Tapping the part you're already in scrolls back to the top.
// The phone's back button and a page's own "‹ Back" link also return to the place you left; other
// links open a page at the top. (Browsers report every link to a #address as a history step, so a
// real Back is told apart by the page number route() writes into each step it has shown.)
const navAt = {};       // part of the menu → the page last open in it
const scrollAt = {};    // page (its address) → how far down it was
let lastHash = null;
let backToPlace = false;
let pageNo = 0;
// The browser's own scroll restoring on Back would move the page before route() notes where it was.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const toPlace = () => {
  backToPlace = true;
  setTimeout(() => { backToPlace = false; }, 300); // only for the page change this makes
};
const navOf = hash => {
  const section = hash.replace(/^#\/?/, '').split('/')[0];
  return section === 'play' || !section ? 'home' : section;
};
for (const link of $$('[data-nav]')) {
  link.addEventListener('click', e => {
    if (navOf(location.hash) === link.dataset.nav && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } else toPlace();
  });
}
document.addEventListener('click', e => { if (e.target.closest?.('a.back')) toPlace(); });
window.addEventListener('popstate', e => { if (e.state?.page != null) toPlace(); });

// A chip row that can still scroll sideways fades out at its right edge, a hint that
// there is more (audit, 13 Nov 2026); the fade goes once the end is reached.
const chipFade = el => el.classList.toggle('fade-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
const chipFades = () => { for (const el of $$('.chips:not(.wrap)')) chipFade(el); };
document.addEventListener('scroll', e => { if (e.target.classList?.contains('chips')) chipFade(e.target); }, true);
window.addEventListener('resize', chipFades);

// Going somewhere new draws the page at once and fades it up (.page-enter);
// filters and tabs inside a page switch instantly, keeping your place.
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [section = '', a, b, c, d] = parts;
  openEmbed = null; // the page is re-rendered, which removes any embedded player
  let html;
  switch (section) {
    case '': html = homeView(); break;
    case 'kirtans': html = kirtansView(a, b, c, d); break;
    case 'japa': html = japaView(a); break;
    case 'search': html = searchView(); break;
    case 'library': html = libraryView(a, b); break;
    case 'lectures': html = lecturesView(); break;
    case 'play': html = homeView(); break;
    default: html = notFound();
  }
  const navKey = navOf(location.hash);
  // A shared link (#/play/…) or an unknown address isn't a place to come back to.
  if (section !== 'play' && html !== notFound()) navAt[navKey] = location.hash;
  for (const link of $$('[data-nav]')) {
    link.dataset.home ??= link.getAttribute('href');
    link.setAttribute('href', navAt[link.dataset.nav] || link.dataset.home);
    link.toggleAttribute('aria-current', false);
    if (link.dataset.nav === navKey) link.setAttribute('aria-current', 'page');
  }
  const offline = isOnline() ? '' : `<p class="offline-note">You’re offline. Saved recordings still play.</p>`;
  // Changing a filter or tab within the same list keeps your place on the page.
  const viewKey = viewKeyFor(location.hash);
  if (lastViewKey === 'lectures' && viewKey !== 'lectures') lectScroll = window.scrollY; // come back to the same place
  if (lastHash !== null && lastHash !== location.hash) scrollAt[lastHash] = window.scrollY;
  const enter = viewKey !== lastViewKey && lastViewKey !== null ? ' page-enter' : '';
  view.innerHTML = `<div class="page${enter}">${offline}${html}</div>`;

  if (viewKey !== lastViewKey) window.scrollTo(0, viewKey === 'lectures' ? lectScroll : backToPlace ? scrollAt[location.hash] || 0 : 0);
  // A word selected by a long press doesn't stay selected, with its Copy bubble, on the next page (owner's iPhone, 8 Nov 2026).
  if (viewKey !== lastViewKey && !document.activeElement?.matches?.('input, textarea')) getSelection()?.removeAllRanges();
  backToPlace = false;
  lastHash = location.hash;
  if (history.state?.page == null) history.replaceState({ ...history.state, page: ++pageNo }, '');
  if ($('#storage-note')) showStorage();
  lastViewKey = viewKey;
  // The chosen chip slides into the middle of its row; only the row moves, never the page.
  const chosen = $('.chips [aria-current="true"]');
  if (chosen) {
    const row = chosen.parentElement;
    row.scrollLeft += chosen.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chosen.offsetWidth) / 2;
  }
  chipFades();

  const lq = $('#lq');
  if (lq) {
    let typing;
    lq.addEventListener('input', () => {
      $('#lq-clear').hidden = !lq.value;
      clearTimeout(typing);
      typing = setTimeout(() => { S.lect.q = lq.value; S.lect.shown = LECT_PAGE; $('#lect-results').innerHTML = lectureResults(); watchLectureList(); }, 120);
    });
    lq.addEventListener('keydown', e => { if (e.key === 'Enter') lq.blur(); });
  }
  $('#llang')?.addEventListener('change', e => { S.lect.lang = e.target.value; if (!S.lect.dm) store.set('lectLang', S.lect.lang); S.lect.shown = LECT_PAGE; route(); });
  $('#lyear')?.addEventListener('change', e => { S.lect.year = e.target.value; S.lect.shown = LECT_PAGE; route(); });
  watchLectureList();
  const q = $('#q');
  if (q) {
    let remember;
    q.addEventListener('input', () => {
      S.query = q.value;
      $('#results').innerHTML = searchResults();
      // A search counts as made once you stop typing for a moment.
      clearTimeout(remember);
      remember = setTimeout(() => rememberSearch(q.value), 1500);
    });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { rememberSearch(q.value); q.blur(); } });
    if (matchMedia('(hover: hover)').matches) q.focus();
  }

  // Shared links (#/play/<id>) open that recording in the player, ready to play.
  if (section === 'play' && S.byId.has(a)) {
    S.queue = [a];
    S.qi = 0;
    load(a, { autoplay: false });
    openPlayer();
  }
}

// How much room is left for saving kirtans on this device (Saved offline tab).
async function showStorage() {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    const note = $('#storage-note');
    if (note && quota) note.textContent = `Room for about ${fmtMB(Math.max(0, quota - usage))} more on this device.`;
  } catch {}
}

// Re-draw the rows for one track wherever it appears, without re-rendering the page.
function refreshTrack(id) {
  const t = S.byId.get(id);
  if (!t) return;
  // Drawn again in place; a row lit up by "Show in …" stays lit.
  const redraw = (li, html) => {
    const found = li.classList.contains('found');
    li.insertAdjacentHTML('afterend', html);
    if (found) li.nextElementSibling.classList.add('found');
    li.remove();
  };
  for (const li of $$(`.track[data-id="${id}"]`)) {
    redraw(li, trackRow(t, Number(li.dataset.i), li.dataset.list, JSON.parse(li.dataset.opts || '{}')));
  }
  if (t.section === 'lecture') {
    const words = lectWords(S.lect.q);
    for (const li of $$(`.lect-row[data-id="${id}"]`)) redraw(li, lectureRow(t, words));
  }
  for (const btn of $$(`.video[data-track="${id}"] .dl`)) btn.outerHTML = dlButton(t);
  for (const btn of $$('[data-action="save-list"], .text-btn.done')) {
    const list = btn.dataset.list || btn.closest('.group')?.querySelector('.track')?.dataset.list;
    if (list) btn.outerHTML = saveListButton(list);
  }
  if (id === S.current) updatePlayerButtons();
}

/* ---------------- player ---------------- */

// The player is a step in the browser's history, so the phone's back button (or
// back gesture) closes it, as in Spotify, instead of leaving the page.
function openPlayer() {
  if (!$('#player').hidden) return;
  $('#player').hidden = false;
  document.body.style.overflow = 'hidden';
  applyTheme(); // dark status bar
  if (!history.state?.player) history.pushState({ player: true }, '');
}
window.addEventListener('popstate', () => {
  if (!$('#player').hidden) closePlayer({ fromHistory: true });
});
// Slides the player down (unless it was already swiped away, or motion is reduced).
function closePlayer({ instant = false, fromHistory = false } = {}) {
  const player = $('#player');
  if (player.hidden || player.classList.contains('closing')) return;
  if (!fromHistory && history.state?.player) history.back(); // take the player's step back out of history
  const done = () => {
    player.classList.remove('closing');
    player.hidden = true;
    player.style.transition = '';
    player.style.transform = '';
    document.body.style.overflow = '';
    applyTheme();
  };
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  player.classList.add('closing');
  setTimeout(done, 260);
}

// "Show in Lectures / Kirtans" (owner, 27 Oct 2026, for lectures especially): from the player
// or a ⋯ menu, back to where the recording was found, scrolled to it and lit up briefly,
// without touching what's playing. That's the page it was started from (the Lectures page
// with the year, language and search it had then; a kirtans year or place), when it's still
// listed there; otherwise its own place: a lecture under its year, a kirtan on its artist's
// page by year.
function homeOf(t) {
  if (isLecture(t)) return { name: 'Lectures', icon: 'book', prefix: '#/lectures', hash: '#/lectures' };
  if (t.section === 'japa') return { name: 'Japa', icon: 'beads', prefix: '#/japa', hash: `#/japa/${slug(t.type)}` };
  return { name: 'Kirtans', icon: 'music', prefix: '#/kirtans', hash: `#/kirtans/${slug(t.artist)}/${slug(t.type)}/year` };
}
async function showInSection(id) {
  const t = S.byId.get(id);
  if (!t) return;
  const home = homeOf(t);
  const found = S.foundAt?.hash.startsWith(home.prefix) && S.queue.includes(id) ? S.foundAt : null;
  let hash = home.hash;
  if (isLecture(t)) {
    // The filters it was found with, if it's among their results; else its year.
    const at = st => {
      Object.assign(S.lect, st);
      return lectMatches().list.findIndex(x => x.id === id);
    };
    lectTab(!!t.dm);
    let i = found?.lect && !!found.lect.dm === !!t.dm ? at(found.lect) : -1;
    if (i < 0) i = at({ q: '', year: String(t.year), lang: ['All', t.language].includes(S.lect.lang) ? S.lect.lang : t.language });
    if (i < 0) i = at({ q: '', year: 'All', lang: 'All' });
    S.lect.shown = Math.max(LECT_PAGE, Math.ceil((i + 1) / LECT_PAGE) * LECT_PAGE); // drawn down to it
  } else if (found && S.lists[S.from]?.includes(id)) {
    hash = found.hash;
  }
  await closePlayerFirst();
  goAndReveal(hash, id);
}
// The player takes a step in history (so Back closes it); wait for that step back before
// going anywhere, or it would undo the move.
async function closePlayerFirst() {
  if ($('#player').hidden) return;
  const back = history.state?.player ? new Promise(r => window.addEventListener('popstate', r, { once: true })) : null;
  closePlayer();
  if (back) await Promise.race([back, new Promise(r => setTimeout(r, 500))]);
}
function goAndReveal(hash, id) {
  const reveal = () => { // runs right after route() has drawn the page
    const row = $(`#view li[data-id="${CSS.escape(id)}"]`); // its row in the list (not a card above it)
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    row.classList.remove('found');
    void row.offsetWidth; // restart the glow if it's still showing
    row.classList.add('found');
    setTimeout(() => $$('#view li.found').forEach(li => li.classList.remove('found')), 2600);
  };
  if (location.hash === hash) {
    route();
    reveal();
  } else {
    window.addEventListener('hashchange', reveal, { once: true });
    location.hash = hash;
  }
}

async function sourceFor(t) {
  const saved = t.dl || t.src; // where a saved copy is kept (a lecture's is under /lecture-audio/)
  if (S.saved.has(t.id) && navigator.serviceWorker?.controller && !/iPad|iPhone|iPod/.test(navigator.userAgent)) {
    return `${saved}?offline=1`; // served from the device by sw.js, a piece at a time
  }
  if (S.saved.has(t.id) && 'caches' in window) {
    try {
      const res = await (await caches.open(AUDIO_CACHE)).match(saved);
      if (res) {
        if (S.blobUrl) URL.revokeObjectURL(S.blobUrl);
        S.blobUrl = URL.createObjectURL(await res.blob());
        return S.blobUrl;
      }
    } catch {}
  }
  return t.src;
}

// Only the latest load counts: skipping quickly through recordings (or swiping)
// must never leave an earlier one playing, or start one at another's position.
let loadSeq = 0;
async function load(id, { autoplay = true, at, retry = false } = {}) {
  const t = S.byId.get(id);
  if (!t) return;
  if (!playable(id)) {
    toast('You’re offline and this one isn’t saved');
    return;
  }
  const seq = ++loadSeq;
  interruption.at = 0;
  // Pause before changing recordings: an iPhone keeps a web app's audio (and the lock
  // screen) through a pause, so the next one can start while the phone is locked.
  // (S.switching keeps the play button from flicking to "play" meanwhile.)
  S.switching = autoplay;
  if (!audio.paused) audio.pause();
  const prev = S.current;
  S.current = id;
  S.sessionListened = 0;
  S.counted = false;
  // A retry after a dropped connection keeps counting, so a recording that won't load is tried 4 times,
  // further apart each time, then says so (it used to start again from 0 and retry every 1.5 s forever).
  if (!retry) recovery.tries = 0;
  store.set('last', id);
  S.lastAt = Date.now();
  store.set('lastAt', S.lastAt);
  keepListening();
  saveQueue();
  updateNowPlaying();
  if (prev && prev !== id) refreshTrack(prev);
  refreshTrack(id);
  // Streamed recordings switch at once (no await), which keeps the switch inside the
  // event that asked for it; that matters to iPhones when the screen is locked.
  const src = S.saved.has(id) ? await sourceFor(t) : t.src;
  if (seq !== loadSeq) return; // a newer load started meanwhile
  setBuffering(autoplay);
  lastPos = 0; // a new recording starts at 0: not a jump back from the end
  audio.src = src;
  audio.loop = true; // see recordingEnded
  audio.defaultPlaybackRate = audio.playbackRate = speedOf(t);

  const resumeAt = at ?? S.positions[id];
  audio.addEventListener('loadedmetadata', () => {
    if (seq !== loadSeq) return;
    audio.playbackRate = speedOf(t);
    // Lectures' lengths aren't in the list; learn each one when it's first played.
    if (t.section === 'lecture' && !t.duration && audio.duration > 60) {
      t.duration = S.lectDur[t.id] = Math.round(audio.duration);
      store.set('lectDur', S.lectDur);
    }
    if (resumeAt && resumeAt > 10 && resumeAt < (t.duration || audio.duration) - 10) seekTo(resumeAt);
  }, { once: true });

  if (autoplay) audio.play().catch(() => { S.switching = false; setBuffering(false); setPlayingClass(); });
  keepArt(t);
}

// Like Spotify's autoplay: when the queue runs out, the kirtans that follow this one
// on its artist's page (same type, newest first) are added, so Next always works.
function keepListening() {
  const t = S.byId.get(S.current);
  if (!t || S.repeat === 'all' || S.queue.slice(S.qi + 1).some(playable)) return;
  // Lectures carry on with the next older lectures in the same language.
  const page = t.section === 'lecture'
    ? (t.dm ? S.dm : S.lectures).filter(x => x.language === t.language)
    : S.tracks.filter(x => x.section === t.section && x.artist === t.artist && x.type === t.type && !x.hidden)
      // Japa Inspirations and Living Name go on in the order of their SoundCloud set.
      .sort((a, b) => (a.order || 0) - (b.order || 0) || (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, undefined, { numeric: true }));
  const at = page.findIndex(x => x.id === t.id);
  const queued = new Set(S.queue);
  const more = [...page.slice(at + 1), ...page.slice(0, Math.max(0, at))].map(x => x.id).filter(id => !queued.has(id)).slice(0, 30);
  S.queue.push(...more);
}

// The start of the next kirtan is fetched ahead, so Next starts at once (streamed
// kirtans only; saved ones are on the device already).
let prefetched = null;
function prefetchNext() {
  const id = S.queue[stepIndex(1)];
  const t = S.byId.get(id);
  if (!t || t.external || prefetched === id || S.saved.has(id) || !isOnline()) return;
  prefetched = id;
  fetch(t.src, { headers: { Range: 'bytes=0-393215' }, priority: 'low' }).then(r => r.arrayBuffer()).catch(() => {});
  const art = artFor(t);
  if (art) new Image().src = art;
}

// Offline, only recordings saved on this device can play.
const playable = id => S.saved.has(id) || isOnline();

// The queue and where you are in it survive closing the app, like Spotify.
function saveQueue() {
  // A long list (thousands of lectures) keeps the stretch around what's playing.
  const from = Math.max(0, S.qi - 100);
  store.set('queue', { ids: S.queue.slice(from, from + 500), qi: S.qi - from, order: S.order?.slice(0, 500) || null, from: S.from, foundAt: S.foundAt });
}

function speedOf(t = S.byId.get(S.current)) {
  return isLecture(t) ? S.lectSpeed : S.speed;
}

function shuffled(ids) {
  const a = ids.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Plays a list from one of its kirtans (or from the start), shuffled if Shuffle is on.
// `from` names the list (S.lists' key), so the player can say "Playing from playlist".
function startList(ids, id = ids[0], from = null) {
  S.from = from;
  S.foundAt = from ? { hash: location.hash, lect: location.hash.startsWith('#/lectures') ? { q: S.lect.q, lang: S.lect.lang, year: S.lect.year, sort: S.lect.sort, dm: S.lect.dm } : null } : null;
  if (S.shuffle) {
    S.order = ids.slice();
    S.queue = [id, ...shuffled(ids.filter(x => x !== id))];
    S.qi = 0;
  } else {
    S.order = null;
    S.queue = ids.slice();
    S.qi = Math.max(0, S.queue.indexOf(id));
  }
  saveQueue();
}

function setShuffle(on) {
  S.shuffle = on;
  store.set('shuffle', on);
  if (on) {
    S.order = S.queue.slice();
    S.queue = [S.queue[S.qi], ...shuffled(S.queue.filter((_, i) => i !== S.qi))].filter(Boolean);
    S.qi = 0;
  } else if (S.order?.includes(S.current)) {
    // Back to the list's order; kirtans added to the queue meanwhile stay up next.
    const added = S.queue.filter(id => !S.order.includes(id));
    S.queue = S.order;
    S.qi = S.queue.indexOf(S.current);
    S.queue.splice(S.qi + 1, 0, ...added);
  }
  if (!on) S.order = null;
  saveQueue();
  updatePlayerButtons();
  if ($('#queue-dialog').open) renderQueue();
  toast(on ? 'Shuffle on' : 'Shuffle off');
}

// A spinner on the play buttons while a recording is loading or buffering.
function setBuffering(on) {
  document.body.classList.toggle('is-buffering', !!on);
}

function playFrom(listKey, id) {
  if (S.current === id && audio.src) return togglePlay();
  startList(S.lists[listKey] || [id], id, S.lists[listKey] ? listKey : null);
  load(id);
}

function togglePlay() {
  if (!S.current) return;
  interruption.at = 0;
  if (audio.paused) resume();
  else {
    audio.pause();
    keepAwake.start(); // so Play in Control Centre works after leaving the app (see keepAwake)
  }
}
// Plays on from where it is. A recording whose connection broke while it sat paused in the
// background (see the 'error' handler) is loaded again from the same moment.
function resume() {
  if (!S.current) return;
  if (!audio.src || audio.error || recovery.stale) {
    recovery.stale = false;
    return load(S.current, { at: recovery.at || undefined });
  }
  audio.play().catch(() => {});
}

// The next (or previous) recording that can play: offline, ones that aren't saved
// are skipped. With Repeat all, the end of the list wraps to the start.
function stepIndex(dir) {
  const n = S.queue.length;
  for (let k = 1; k <= n; k++) {
    let i = S.qi + dir * k;
    if (i < 0 || i >= n) {
      if (S.repeat !== 'all' || dir < 0) return -1;
      i = (i + n) % n;
    }
    if (playable(S.queue[i])) return i;
  }
  return -1;
}

function next() {
  const i = stepIndex(1);
  if (i < 0) return false;
  S.qi = i;
  load(S.queue[i]);
  return true;
}

function prev({ restart = true } = {}) {
  const i = stepIndex(-1);
  if ((restart && audio.currentTime > 5) || i < 0) {
    seekTo(0);
    return;
  }
  S.qi = i;
  load(S.queue[i]);
}

/* ---------------- swipe between recordings ---------------- */

// Like Spotify: drag the artwork (or the mini player) left for the next recording
// and right for the previous one. Short or mostly vertical drags spring back.
function swipeable(el) {
  let start = null, dx = 0, sideways = null, swiped = false;
  const canGo = d => stepIndex(d < 0 ? 1 : -1) >= 0;
  const reset = () => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; };

  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !S.current) return;
    start = { x: e.clientX, y: e.clientY };
    dx = 0;
    sideways = null;
  });
  el.addEventListener('pointermove', e => {
    if (!start) return;
    dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (sideways === null && Math.hypot(dx, dy) > 10) sideways = Math.abs(dx) > Math.abs(dy) * 1.2;
    if (!sideways) return;
    el.style.transition = 'none';
    // Resist at the ends of the queue, so it's clear there's nothing further.
    el.style.transform = `translateX(${canGo(dx) ? dx : dx / 4}px)`;
  });
  const end = () => {
    if (!start) return;
    start = null;
    if (!sideways) return reset();
    swiped = true;
    if (Math.abs(dx) < Math.min(90, el.offsetWidth / 4) || !canGo(dx)) {
      el.style.transition = 'transform .2s ease-out';
      el.style.transform = '';
      return;
    }
    const dir = dx < 0 ? -1 : 1;
    el.style.transition = 'transform .18s ease-in, opacity .18s ease-in';
    el.style.transform = `translateX(${dir * el.offsetWidth}px)`;
    el.style.opacity = '0';
    setTimeout(() => {
      dir < 0 ? next() : prev({ restart: false });
      // The new recording slides in from the other side.
      el.style.transition = 'none';
      el.style.transform = `translateX(${-dir * 40}px)`;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.transition = 'transform .22s ease-out, opacity .22s ease-out';
        el.style.transform = '';
        el.style.opacity = '';
      }));
    }, 180);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  // A swipe on the mini player shouldn't also open the full player.
  el.addEventListener('click', e => {
    if (!swiped) return;
    swiped = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
  el.addEventListener('pointerdown', () => { swiped = false; }, true);
}
swipeable($('#player-swipe'));
swipeable($('.mini-open'));

function seekBy(sec) {
  if (!S.current) return;
  seekTo(Math.max(0, Math.min((audio.duration || 0) - 1, audio.currentTime + sec)));
}

function updateNowPlaying() {
  const t = S.byId.get(S.current);
  if (!t) return;
  $('#mini').hidden = false;
  $('#mini-art').innerHTML = artHTML(t);
  $('#mini-title').textContent = t.title;
  $('#mini-sub').textContent = collectionName(t);
  $('#player-art').innerHTML = artHTML(t);
  const art = artFor(t);
  $('#player-bg').innerHTML = art ? `<img src="${esc(art)}" alt="" data-bg>` : '';
  $('#player').classList.toggle('no-art', !art);
  $('#player-swipe').style.transform = '';
  $('#player-title').textContent = t.title;
  $('#player-sub').textContent = (isLecture(t) ? [collectionName(t), lectDate(t), t.ref, t.place]
    : [collectionName(t), t.year, t.section !== 'japa' && t.place]).filter(Boolean).join(' · ');
  $('#player').classList.toggle('lecture', isLecture(t)); // skip 15/30 and speed in place of shuffle and repeat
  // Before it plays, the player shows where it will start (the saved place, as load() uses it)
  // and how long is left, not 0:00 / 0:00 (owner's iPhone, 8 Nov 2026).
  if (!audio.src || audio.paused) {
    const dur = t.duration || 0, saved = S.positions[t.id] || 0;
    const cur = saved > 10 && saved < dur - 10 ? saved : 0;
    showPosition(cur, dur);
    $('#mini-bar').style.width = `${dur ? (cur / dur) * 100 : 0}%`;
  }
  if ($('#transcript-dialog').open) {
    if (t.id !== tx.id && t.tx) openTranscript(t.id); // the next lecture's, when it has one
    else txControls();
  }
  // "Playing from playlist / Its name", as on Spotify; otherwise what it is (Mahamantra, Lecture…).
  const pl = playingFrom();
  $('#player-context').innerHTML = pl
    ? `<button data-action="show-playlist" data-pl="${pl.id}" aria-label="Playing from the playlist ${esc(pl.name)}: show it"><small>Playing from playlist</small>${esc(pl.name)}</button>`
    : esc(t.section === 'japa' ? 'Japa' : t.type);
  const home = homeOf(t);
  $('#player-find').innerHTML = `${icon(home.icon)}<span>Show in ${home.name}</span>`;
  // A playlist's round play button shows pause while that playlist is playing.
  for (const b of $$('.pl-play')) {
    const here = b.dataset.list === S.from && (S.lists[b.dataset.list] || []).includes(S.current);
    b.classList.toggle('here', here);
    b.dataset.action = here ? 'toggle' : 'play-list';
  }

  renderLyricsCard(t);

  updatePlayerButtons();

  setMediaMetadata(t);
}

function setMediaMetadata(t) {
  if (!('mediaSession' in navigator) || !t) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: collectionName(t),
    album: isLecture(t) ? 'Lectures' : 'Sacinandana Swami',
    artwork: [{ src: new URL(artFor(t) || 'icons/icon-512.png', location.href).href, sizes: '512x512' }],
  });
}

/* ---------------- bhajan lyrics ---------------- */

// Mahamantra kirtans need no lyrics. A bhajan listed in lyrics.json gets a card
// naming the song and its author, which opens a panel over the player: the words
// from lyrics.json when it holds them, otherwise the song's kksongs.org page shown
// inside the panel. Other bhajans get a search link.
const lyricsFor = t => (t?.type === 'Bhajans' ? S.lyrics.find(l => l.re.test(t.title)) : null);

function renderLyricsCard(t) {
  const box = $('#player-lyrics');
  box.hidden = t.type !== 'Bhajans';
  if (box.hidden) return;
  const l = lyricsFor(t);
  if (!l) {
    const q = encodeURIComponent(`${t.title.split(' · ')[0]} bhajan lyrics translation`);
    box.innerHTML = `<a class="lyrics-link" href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">Find lyrics and translation</a>`;
    return;
  }
  const by = [l.author, l.language].filter(Boolean).join(' · ');
  const inner = `<span class="lyrics-text"><span class="lyrics-label">Lyrics and translation</span>
      <span class="lyrics-name">${esc(l.name)}</span><span class="lyrics-by">${esc(by)}</span></span>${icon('right')}`;
  box.innerHTML = `<button class="lyrics-card" data-action="lyrics">${inner}</button>`;
}

function openLyrics() {
  const l = lyricsFor(S.byId.get(S.current));
  if (!l) return;
  const dialog = $('#lyrics-dialog');
  $('#lyrics-name').textContent = l.name;
  $('#lyrics-by').textContent = [l.author, l.language].filter(Boolean).join(' · ');
  const web = !l.verses?.length;
  dialog.classList.toggle('web', web);
  if (web) {
    if (!isOnline()) return toast('Connect to the internet to see the lyrics');
    $('#lyrics-body').innerHTML = `<iframe src="${esc(l.link)}" title="Lyrics and translation of ${esc(l.name)}"></iframe>
      <p class="lyrics-credit">From <a href="${esc(l.link)}" target="_blank" rel="noopener">kksongs.org</a></p>`;
    dialog.showModal();
    return;
  }
  $('#lyrics-body').innerHTML = l.verses.map((v, i) => `<section class="verse">
      <span class="verse-n">${i + 1}</span>
      ${v.text ? `<p class="verse-text">${esc(v.text).replace(/\n/g, '<br>')}</p>` : ''}
      ${v.translation ? `<p class="verse-tr">${esc(v.translation)}</p>` : ''}
    </section>`).join('') + (l.link ? `<p class="lyrics-source"><a href="${esc(l.link)}" target="_blank" rel="noopener">Word-for-word meanings on kksongs.org</a></p>` : '');
  $('#lyrics-dialog').showModal();
}

function updatePlayerButtons() {
  const t = S.byId.get(S.current);
  if (!t) return;
  const isFav = S.favs.has(t.id);
  for (const fav of $$('#player-fav, #mini-fav')) {
    fav.classList.toggle('on', isFav);
    fav.setAttribute('aria-pressed', isFav);
    fav.setAttribute('aria-label', isFav ? 'Remove from Favourites' : 'Add to Favourites');
  }

  const dl = $('#player-dl');
  dl.hidden = !!t.external && !t.dl;
  $('#player-share').hidden = !!t.external; // a lecture has no share page
  $('#player-tx').hidden = !t.tx;
  $('#player-video').hidden = !t.yt;
  $('#player-speed').hidden = !isLecture(t);
  $('#player-speed span').textContent = `${speedOf(t)}×`;
  $('#player-speed').setAttribute('aria-label', `Playback speed ${speedOf(t)}×`);
  const d = S.downloads.get(t.id);
  dl.classList.toggle('on', S.saved.has(t.id));
  dl.querySelector('use').setAttribute('href', S.saved.has(t.id) ? '#i-check' : '#i-download');
  dl.querySelector('span').textContent = S.saved.has(t.id) ? 'Saved' : d ? `Saving ${Math.round(d.progress * 100)}%` : 'Save offline';

  // The repeat button in the player and the queue's tile show what happens when this ends.
  const mode = REPEAT[S.repeat] || REPEAT.off;
  for (const rep of $$('#loop-btn, #q-repeat')) {
    rep.classList.toggle('on', S.repeat !== 'off');
    rep.classList.toggle('one', S.repeat === 'one');
    rep.setAttribute('aria-label', `When this kirtan ends: ${mode.label}`);
    rep.querySelector('use').setAttribute('href', `#i-${mode.btn || mode.icon}`);
  }
  $('#q-repeat span').textContent = mode.short;

  for (const b of $$('#shuffle-btn, #q-shuffle')) {
    b.classList.toggle('on', S.shuffle);
    b.setAttribute('aria-pressed', S.shuffle);
  }
  $('#q-speed').classList.toggle('on', speedOf(t) !== 1);
  $('#q-speed span').textContent = `${speedOf(t)}× speed`;
}

// The choices for when a kirtan ends, in the order the menu lists them.
const REPEAT = {
  off: { short: 'Play next', label: 'Play the next kirtan', icon: 'next', btn: 'repeat', toast: 'The next kirtan plays when this one ends' },
  one: { short: 'Loop', label: 'Loop this kirtan', icon: 'repeat', toast: 'This kirtan will play again and again' },
  once: { short: 'Play once', label: 'Play once, then stop', icon: 'once', toast: 'Playback stops when this kirtan ends' },
  all: { short: 'Loop list', label: 'Loop the whole list', icon: 'repeat', toast: 'The list starts again at the end' },
};

function openRepeatMenu() {
  $('#repeat-menu').innerHTML = `<h3 class="menu-title">When this kirtan ends</h3>
    ${Object.entries(REPEAT).map(([value, m]) => `<button value="${value}" class="${value === S.repeat ? 'in' : ''}${value === 'one' ? ' one' : ''}" aria-pressed="${value === S.repeat}">
      ${icon(m.icon)}<span>${m.label}</span>${value === S.repeat ? icon('tick', 'tick') : ''}</button>`).join('')}
    <button value="" class="muted">Cancel</button>`;
  $('#repeat-dialog').showModal();
}

function setRepeat(value) {
  if (!REPEAT[value]) return;
  S.repeat = value;
  store.set('repeat', value);
  updatePlayerButtons();
  toast(REPEAT[value].toast);
}

function setPlayingClass() {
  const playing = !audio.paused;
  document.body.classList.toggle('is-playing', playing);
  document.body.classList.toggle('is-paused', !playing);
  for (const b of $$('[data-action="toggle"]')) b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

function markPlayed(id) {
  if (S.played.has(id)) return;
  S.played.add(id);
  store.set('played', [...S.played]);
  refreshTrack(id);
}

let lastTick = null;
let lastSave = 0;
let pausedAt = 0; // when the recording was last paused, for the update check
audio.addEventListener('play', () => { lastTick = performance.now(); setPlayingClass(); closeEmbed(); setMediaState(); });
audio.addEventListener('pause', () => {
  lastTick = null;
  savePosition();
  if (S.switching) return; // paused only to change recordings
  pausedAt = Date.now();
  setPlayingClass();
  setBuffering(false);
  setMediaState();
  if (syncDirty) syncNow();
});
audio.addEventListener('waiting', () => { if (!audio.paused) setBuffering(true); });
audio.addEventListener('playing', () => {
  S.switching = false;
  setPlayingClass();
  setBuffering(false);
  recovery.tries = 0;
  // iPhones only take the lock-screen buttons from a page that is already playing;
  // set earlier, they show 10-second skips instead of previous/next.
  setMediaMetadata(S.byId.get(S.current));
  setMediaHandlers();
  watchAudioSession();
});
audio.addEventListener('canplay', () => { if (audio.paused) setBuffering(false); });

// Another app taking the sound (a WhatsApp video, a phone call) pauses the recording. An iPhone
// then freezes a home-screen app after about 30 seconds, and from then on Play in Control Centre
// does nothing until the app is opened (owner, 31 Oct 2026; Apple's bug, WebKit 261858, with no
// known way round it for websites). So the recording carries on by itself where it can: as soon as
// the other app gives the sound back while this one is still awake (a voice note, a short clip),
// as Spotify does; otherwise the moment the app is opened again within 30 minutes (a tap on the
// recording in Control Centre opens it).
const interruption = { at: 0 };
const RESUME_WITHIN = 30 * 60e3;
function watchAudioSession() {
  const session = navigator.audioSession;
  if (!session?.addEventListener || watchAudioSession.on) return;
  watchAudioSession.on = true;
  session.addEventListener('statechange', () => {
    if (session.state === 'interrupted') {
      // Only if it was playing (the pause can come just before or just after this)
      if (!audio.paused || Date.now() - pausedAt < 3000) interruption.at = Date.now();
    } else if (interruption.at) {
      carryOn();
    }
  });
}
watchAudioSession();
function carryOn() {
  const recent = Date.now() - interruption.at < RESUME_WITHIN;
  interruption.at = 0;
  if (recent && S.current && audio.paused) resume();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && interruption.at) carryOn(); });
function setMediaState() {
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}
audio.addEventListener('timeupdate', () => {
  const t = S.byId.get(S.current);
  if (!t) return;
  const dur = audio.duration || t.duration || 0;
  const cur = audio.currentTime;
  if (!audio.seeking) {
    if (wrapped(lastPos, cur)) recordingEnded();
    lastPos = cur;
  }

  // Listening stats: count only real playback time, not seeks.
  if (lastTick !== null && !audio.paused) {
    const now = performance.now();
    const dt = (now - lastTick) / 1000;
    lastTick = now;
    if (dt > 0 && dt < 3) {
      S.stats.seconds += dt;
      S.sessionListened += dt;
      if (!S.counted && S.sessionListened >= 30) {
        S.counted = true;
        S.history.unshift({ id: t.id, at: Date.now() });
        S.history.length = Math.min(S.history.length, 300);
        store.set('history', S.history);
      }
    }
  }
  if (dur > 60 && cur / dur > 0.95) markPlayed(t.id);
  if (cur > 15 && !audio.paused) prefetchNext();
  if (Date.now() - lastSave > 5000) savePosition();
  if (cur > 0) recovery.at = cur;
  // The sleep timer is checked here too: timers can be slowed while the phone is locked.
  if (S.sleep?.until && Date.now() >= S.sleep.until) {
    setSleep('off');
    fadeOutAndPause();
  }

  const pct = dur ? (cur / dur) * 100 : 0;
  $('#mini-bar').style.width = `${pct}%`;
  if (!scrubbing) showPosition(cur, dur);
  if ('mediaSession' in navigator && dur && navigator.mediaSession.setPositionState) {
    try { navigator.mediaSession.setPositionState({ duration: dur, position: Math.min(cur, dur), playbackRate: audio.playbackRate }); } catch {}
  }
});
// The end of a recording. An iPhone closes a web app's audio when a recording plays
// to its natural end, and then the next one can't start while the phone is locked.
// So recordings always loop (audio.loop) and the jump from the end back to the start
// counts as the end; seeks we make ourselves (seekTo) are told apart from it.
let lastPos = 0, seekedAt = 0, endedAt = 0;
function seekTo(sec) {
  seekedAt = Date.now();
  lastPos = sec;
  audio.currentTime = sec;
}
function wrapped(from, to) {
  const dur = audio.duration || 0;
  return dur > 10 && from > dur - 5 && to < 1.5 && Date.now() - seekedAt > 1500;
}
audio.addEventListener('seeking', () => {
  if (wrapped(lastPos, audio.currentTime)) recordingEnded();
  lastPos = audio.currentTime;
});
function recordingEnded() {
  if (Date.now() - endedAt < 3000) return; // seen once already (seeking and timeupdate)
  endedAt = Date.now();
  markPlayed(S.current);
  delete S.positions[S.current];
  S.posAt[S.current] = Date.now();
  store.set('positions', S.positions);
  store.set('posAt', S.posAt);
  syncLater();
  refreshTrack(S.current);
  if (S.sleep?.end) {
    setSleep('off');
    audio.pause();
    return;
  }
  if (S.repeat === 'one') return; // it's already playing again
  if (S.repeat === 'once' || !next()) {
    audio.pause();
    setBuffering(false);
  }
}
audio.addEventListener('ended', recordingEnded); // in case a browser ends anyway

// When the connection drops mid-recording (a tunnel, a lift, the Underground),
// carry on from the same moment once it's back, instead of stopping for good.
const recovery = { tries: 0, at: 0, waiting: false, stale: false };
audio.addEventListener('error', () => {
  const t = S.byId.get(S.current);
  if (!t || audio.error?.code === 1 /* aborted on purpose */) return;
  S.switching = false;
  setPlayingClass();
  setBuffering(false);
  // Paused in the background (another app took the sound, say Instagram, and iOS then cut
  // the idle connection): leave it be (owner, 27 Oct 2026). Loading it again from here would
  // drop the app from the lock screen and Control Centre, so Play there did nothing. It loads
  // again from the same moment when Play is pressed, there or in the app (resume()).
  if (document.hidden && audio.paused) {
    recovery.stale = true;
    return;
  }
  if (S.saved.has(t.id) || recovery.tries >= 4) {
    toast('Couldn’t play this recording');
    return;
  }
  recovery.tries++;
  if (!isOnline()) {
    recovery.waiting = true;
    toast('Connection lost. It will carry on when you’re back online.');
    return;
  }
  setTimeout(resumeAfterDrop, 1500 * recovery.tries);
});
function resumeAfterDrop() {
  recovery.waiting = false;
  if (!S.current) return;
  load(S.current, { at: recovery.at || audio.currentTime, retry: true });
}
window.addEventListener('online', () => { if (recovery.waiting) resumeAfterDrop(); });

function savePosition() {
  lastSave = Date.now();
  store.set('stats', S.stats);
  const t = S.byId.get(S.current);
  if (!t || !audio.currentTime) return;
  const dur = audio.duration || t.duration;
  const before = S.positions[t.id];
  if (audio.currentTime > 10 && audio.currentTime < dur - 20) S.positions[t.id] = Math.floor(audio.currentTime);
  else delete S.positions[t.id];
  if (S.positions[t.id] !== before) {
    S.posAt[t.id] = Date.now();
    store.set('posAt', S.posAt);
    syncLater();
  }
  store.set('positions', S.positions);
}

// The progress bar, like Spotify's: tap anywhere on it to jump there, or press
// and drag. The bar thickens and the times follow your finger; the recording
// only moves when you let go. The touch area is much taller than the line.
let scrubbing = false;
let scrubTo = 0;
const scrub = $('#scrub');
const scrubDur = () => audio.duration || S.byId.get(S.current)?.duration || 0;
function showPosition(cur, dur) {
  const pct = dur ? Math.min(100, (cur / dur) * 100) : 0;
  scrub.style.setProperty('--pct', `${pct}%`);
  scrub.setAttribute('aria-valuemax', Math.floor(dur));
  scrub.setAttribute('aria-valuenow', Math.floor(cur));
  scrub.setAttribute('aria-valuetext', `${fmtClock(cur)} of ${fmtClock(dur)}`);
  $('#t-cur').textContent = fmtClock(cur);
  $('#t-left').textContent = `-${fmtClock(dur - cur)}`;
}
function scrubAt(e) {
  const r = scrub.getBoundingClientRect();
  scrubTo = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * scrubDur();
  showPosition(scrubTo, scrubDur());
}
scrub.addEventListener('pointerdown', e => {
  if (!S.current || !scrubDur()) return;
  scrubbing = true;
  try { scrub.setPointerCapture(e.pointerId); } catch {} // keep following the finger off the bar
  scrub.classList.add('dragging');
  scrubAt(e);
});
scrub.addEventListener('pointermove', e => { if (scrubbing) scrubAt(e); });
scrub.addEventListener('pointerup', e => {
  if (!scrubbing) return;
  scrubAt(e);
  seekTo(scrubTo);
  scrubbing = false;
  scrub.classList.remove('dragging');
});
scrub.addEventListener('pointercancel', () => {
  scrubbing = false;
  scrub.classList.remove('dragging');
  showPosition(audio.currentTime, scrubDur());
});

// Swipe down anywhere on the player to close it, like Spotify: the whole screen
// follows your finger, and a long or quick swipe closes it (same as the ↓ button).
// Sideways swipes on the artwork still change recording; the progress bar keeps
// its own drag; once the player is scrolled down, swiping scrolls it back first.
(function swipeDownToClose() {
  const player = $('#player');
  let y0 = null, x0 = 0, t0 = 0, dy = 0, mode = null;
  const reset = () => { player.style.transition = 'transform .22s var(--ease-out)'; player.style.transform = ''; };
  player.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('.scrub-bar, iframe, dialog')) return;
    y0 = e.touches[0].clientY;
    x0 = e.touches[0].clientX;
    t0 = performance.now();
    dy = 0;
    mode = null;
  }, { passive: true });
  player.addEventListener('touchmove', e => {
    if (y0 === null) return;
    const ddy = e.touches[0].clientY - y0, ddx = e.touches[0].clientX - x0;
    if (mode === null && Math.hypot(ddx, ddy) > 8) {
      mode = ddy > 0 && Math.abs(ddy) > Math.abs(ddx) * 1.2 && player.scrollTop <= 0 ? 'close' : 'other';
    }
    if (mode !== 'close') return;
    e.preventDefault(); // the player follows the finger instead of the page bouncing
    dy = Math.max(0, ddy);
    player.style.transition = 'none';
    player.style.transform = `translateY(${dy}px)`;
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    const wasClosing = mode === 'close';
    const speed = dy / Math.max(1, performance.now() - t0); // px per ms
    y0 = null;
    mode = null;
    if (!wasClosing) return;
    if (dy > 120 || (dy > 50 && speed > 0.5)) {
      // Carry on down from where the finger left it, then close.
      player.style.transition = 'transform .22s var(--ease-in)';
      player.style.transform = 'translateY(100%)';
      setTimeout(() => closePlayer({ instant: true }), 220);
    } else {
      reset();
    }
  };
  player.addEventListener('touchend', end);
  player.addEventListener('touchcancel', end);
})();

// Menus and sheets that rise from the bottom close like an iPhone's (owner, 27 Oct 2026: the
// grab handle suggests a swipe down): swipe them down, or tap the dimmed page above them.
// Either is the same as Cancel. Over a list that's scrolled down, swiping scrolls it back first.
// The name and sign-in cards are left out, so a stray tap doesn't lose what was typed.
function swipeToClose(dlg) {
  let y0 = null, x0 = 0, t0 = 0, dy = 0, mode = null, list = null;
  const settle = () => {
    dlg.style.transition = 'transform .2s var(--ease-out)';
    dlg.style.transform = '';
    dlg.style.removeProperty('--pull');
  };
  const dismiss = () => {
    dlg.style.transition = 'transform .2s var(--ease-in)';
    dlg.style.transform = 'translateY(100vh)';
    dlg.style.setProperty('--pull', 0);
    setTimeout(() => {
      dlg.close();
      dlg.style.transition = dlg.style.transform = '';
      dlg.style.removeProperty('--pull');
    }, 200);
  };
  dlg.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('input, textarea, select')) return;
    y0 = e.touches[0].clientY;
    x0 = e.touches[0].clientX;
    t0 = performance.now();
    dy = 0;
    mode = null;
    list = null; // the scrolling list under the finger, if any
    for (let el = e.target; el && el !== dlg; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { list = el; break; }
    }
  }, { passive: true });
  dlg.addEventListener('touchmove', e => {
    if (y0 === null) return;
    const ddy = e.touches[0].clientY - y0, ddx = e.touches[0].clientX - x0;
    if (mode === null && Math.hypot(ddx, ddy) > 8) {
      mode = ddy > 0 && Math.abs(ddy) > Math.abs(ddx) * 1.2 && !(list?.scrollTop > 0) ? 'close' : 'other';
    }
    if (mode !== 'close') return;
    e.preventDefault(); // the sheet follows the finger instead of the page bouncing
    dy = Math.max(0, ddy);
    dlg.style.transition = 'none';
    dlg.style.transform = `translateY(${dy}px)`;
    dlg.style.setProperty('--pull', Math.max(0, 1 - dy / dlg.offsetHeight).toFixed(3)); // dims less as it goes
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    const closing = mode === 'close';
    const speed = dy / Math.max(1, performance.now() - t0); // px per ms
    y0 = null;
    mode = null;
    if (!closing) return;
    if (dy > 90 || (dy > 40 && speed > 0.5)) dismiss();
    else settle();
  };
  dlg.addEventListener('touchend', end);
  dlg.addEventListener('touchcancel', end);
  // A tap on the dimmed page lands on the dialog itself, outside its box.
  dlg.addEventListener('click', e => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dlg.close();
  });
}
document.querySelectorAll('dialog.menu:not(.name-menu), dialog.sheet').forEach(swipeToClose);

// Lock screen and Control Centre: play/pause, previous/next kirtan and the position
// bar. The 10-second skip actions are cleared, since iPhones show them instead of
// previous/next. Set again on every 'playing' (iPhones ignore them set earlier).
function setMediaHandlers() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const handlers = {
    play: () => resume(),
    pause: () => { audio.pause(); keepAwake.start(); }, // so Play there still works later (see keepAwake)
    stop: () => { audio.pause(); keepAwake.start(); },
    previoustrack: () => prev(),
    nexttrack: () => next(),
    seekto: e => seekTo(e.seekTime),
  };
  for (const [action, fn] of Object.entries(handlers)) {
    try { ms.setActionHandler(action, e => { if (!keepAwake.closedCopy()) fn(e); }); } catch {}
  }
  // Kirtans show previous/next on the lock screen (owner, 24 Oct 2026: iPhones show skips
  // instead whenever these are set). Lectures skip back and forward, as in Apple Podcasts.
  const lecture = isLecture(S.byId.get(S.current));
  for (const [action, sec] of [['seekbackward', -15], ['seekforward', 30]]) {
    try { ms.setActionHandler(action, lecture ? e => seekBy(Math.sign(sec) * (e?.seekOffset || Math.abs(sec))) : null); } catch {}
  }
}
setMediaHandlers();
// Plays like a music app: through the silent switch, and on with the screen locked.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}

// Play in Control Centre after a pause (owner, 8 Nov 2026: "when i pause the audio outside of the app
// and play it again from control centre it doesnt work"). Logged on his iPhone: about 15 seconds after a
// pause with the app in the background, the iPhone freezes the app, and a Play pressed after that only
// arrives once the app is opened (WebKit bug 261858). A second <audio> playing silence kept it awake but
// became what Control Centre showed (owner: Pause "turns it off but plays in the background with no
// audio"), so that was taken out. This uses Web Audio instead: the iPhone counts it as playing (so the
// app stays awake), but shows a real recording in Control Centre before Web Audio, so the paused one
// stays there with its Play button. The sound is a 1 Hz tone at -80 dB: nothing to hear, but not silence
// (WebKit doesn't count silence). It starts on a pause from the lock screen, Control Centre or headphones
// while the app is in the background (that counts as a tap), or on a pause in the app (then it is made
// afresh as the app is left, see leave below), and stops when anything plays or after 20 minutes.
const keepAwake = (() => {
  let ctx = null, timer = 0, settle = 0;
  const setType = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };
  const stop = () => {
    clearTimeout(timer);
    clearTimeout(settle);
    if (!ctx) return;
    const done = ctx;
    ctx = null;
    done.close().catch(() => {});
    setType('playback'); // as the app always has it (see above)
  };
  // Makes the tone (in place of the one before, if any).
  const tone = () => {
    const old = ctx, mine = new (window.AudioContext || window.webkitAudioContext)();
    ctx = mine;
    const osc = mine.createOscillator(), level = mine.createGain();
    osc.frequency.value = 1;
    level.gain.value = 1e-4;
    osc.connect(level).connect(mine.destination);
    osc.start();
    mine.resume().catch(() => {});
    mine.onstatechange = () => {
      // Silenced. As the app is left that is expected, and can come a moment before the page hears that
      // it is hidden (seen 12 Nov: 6 ms before): leave() then puts a new tone in its place. Still
      // silenced after that: something else took the sound (another app, a call), so let go, and it is
      // never started again over another app's sound.
      if (mine !== ctx || mine.state !== 'interrupted') return;
      setTimeout(() => { if (mine === ctx && mine.state === 'interrupted') stop(); }, 2500);
    };
    old?.close().catch(() => {});
  };
  // The audio session's type decides two things for the tone (WebKit, AudioContext.cpp). "playback": it
  // survives the app going to the background and can start there (shouldOverrideBackgroundPlayback-
  // Restriction), but Control Centre's buttons go to the tone, not the recording (isNowPlayingEligible).
  // "auto": the buttons go to the recording, but a tone that is there as the app goes to the background,
  // or starts there, is silenced and the app freezes 10 seconds later (all seen on his iPhone, 11 Nov
  // 2026). So: "auto" while the app is on screen; on leaving, a new tone under "playback" (the old one
  // may be silenced already), and "auto" again once that is safely running.
  const leave = () => {
    clearTimeout(settle);
    setType('playback');
    // A new tone only starts within a few seconds of a tap (Web Audio needs one): left 45 seconds after
    // the pause, it never started and the app froze (12 Nov). Waking the pause's own tone instead was
    // tried and was worse (Control Centre then showed "Not Playing"). See PLAN-control-centre.md.
    tone();
    settle = setTimeout(() => { if (ctx && document.hidden) setType('auto'); }, 1500);
  };
  const start = () => {
    if (!onIOS || !S.current || ctx || retired) return;
    try {
      if (document.hidden) leave();
      else {
        setType('auto');
        tone();
      }
    } catch {}
    timer = setTimeout(stop, 20 * 60e3);
  };
  audio.addEventListener('play', stop);
  document.addEventListener('visibilitychange', () => {
    clearTimeout(settle);
    if (!ctx) return;
    try {
      if (document.hidden) leave();
      else setType('auto');
    } catch {}
  });

  // A copy of the app closed from the app switcher lives on while this holds it awake (seen on his
  // iPhone): nothing tells it it was closed, and Control Centre's Play then played from it, with no app
  // open. So each copy that opens on a home screen notes itself in a cache, and an older copy that finds
  // a newer one there lets go: no hold, no recording, no Control Centre. (A cache, because a closed copy
  // never hears of BroadcastChannel messages or newer localStorage: both tried.)
  const me = Math.random().toString(36).slice(2);
  const homeScreen = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const copies = () => caches.open('kk-open-copy');
  if (homeScreen && 'caches' in window) copies().then(c => c.put('/__open-copy__', new Response(me))).catch(() => {});
  let retired = false;
  const retire = () => {
    retired = true;
    stop();
    for (const [type, fn, opts] of audioListeners) audio.removeEventListener(type, fn, opts);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = null;
    for (const action of ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekto', 'seekbackward', 'seekforward']) {
      try { navigator.mediaSession.setActionHandler(action, null); } catch {}
    }
  };
  setInterval(async () => {
    if (!homeScreen || !document.hidden || retired || !('caches' in window)) return;
    try {
      const open = await (await (await copies()).match('/__open-copy__'))?.text();
      if (open && open !== me && document.hidden) retire();
    } catch {}
  }, 5000);
  // Should a retired copy be shown again after all, it starts afresh.
  document.addEventListener('visibilitychange', () => { if (retired && !document.hidden) location.reload(); });

  return { start, stop, closedCopy: () => retired };
})();

/* ---------------- updates ---------------- */

// iPhones keep a home-screen app in memory for days, so it would go on running old
// code after a new version is published. When you come back to the app with nothing
// playing, it checks the version online and reloads itself (once per new version).
const RUNNING = /app\.js\?v=(\w+)/.exec($('script[src*="app.js?v="]')?.src || '')?.[1];
async function checkForUpdate() {
  if (!RUNNING || !isOnline() || document.hidden || !audio.paused) return;
  // Back from a quick look at another app with a recording paused: carry on where you were.
  // The update waits until the app has rested a while (or is opened afresh).
  if (audio.src && Date.now() - pausedAt < 10 * 60e3) return;
  if (interruption.at && Date.now() - interruption.at < RESUME_WITHIN) return; // it's about to carry on
  try {
    const sw = await (await fetch(`sw.js?fresh=${Date.now()}`, { cache: 'no-store' })).text();
    const latest = /const VERSION = '(\w+)'/.exec(sw)?.[1];
    if (!latest || latest === RUNNING || sessionStorage.getItem('kk.updatedTo') === latest) return;
    if (!audio.paused) return; // started playing while we asked
    sessionStorage.setItem('kk.updatedTo', latest);
    await navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
    if (!audio.paused) return;
    location.reload();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });

async function shareTrack(id = S.current) {
  const t = S.byId.get(id);
  if (!t) return;
  // /k/<id> shows the kirtan's title and picture when shared in WhatsApp and the like.
  const url = `${location.origin}/k/${t.id}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: t.title, text: `${t.title} · ${collectionName(t)}`, url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied');
  } catch {
    toast('Couldn’t copy the link on this device');
  }
}

/* ---------------- favourites, playlists and the queue ---------------- */

function toggleFav(id) {
  const on = !S.favs.has(id);
  on ? S.favs.add(id) : S.favs.delete(id);
  store.set('favs', [...S.favs]);
  S.favAt[id] = Date.now();
  store.set('favAt', S.favAt);
  scheduleSync();
  if (id === S.current) updatePlayerButtons();
  toast(on ? 'Added to Favourites' : 'Removed from Favourites');
  if (location.hash.startsWith('#/library/favourites') || location.hash === '#/library') route();
}

const playlistById = id => S.playlists.find(p => p.id === id);
// A playlist's recordings that this device can show: a removed one simply drops out, and
// lectures stay hidden (but kept) until their list loads, or on a device without the password.
const playlistTracks = p => p.ids.map(x => S.byId.get(x)).filter(Boolean);
const MAX_PL = 1000; // what an account keeps of a playlist (site/library.js)
// "3 kirtans", "1 lecture", "2 kirtans, 1 lecture"
function countOf(list) {
  const l = list.filter(isLecture).length, k = list.length - l;
  return k && l ? `${plural(k, 'kirtan')}, ${plural(l, 'lecture')}` : l ? plural(l, 'lecture') : plural(k, 'kirtan');
}
// "2 kirtans, 1 lecture · 1.4 hours", or "Empty"
const sizeOf = list => (list.length ? `${countOf(list)} · ${fmtHours(sum(list, t => t.duration))}` : 'Empty');
const addSub = p => { // under the Add sheet's title
  const list = playlistTracks(p);
  $('#add-sub').textContent = list.length ? `${countOf(list)} in ${p.name}` : 'Tap + to add';
};
// Puts the recordings a playlist shows in a new order; any it can't show here keep their places.
function setPlaylistOrder(p, shown) {
  const on = new Set(shown);
  let k = 0;
  p.ids = p.ids.map(x => (on.has(x) ? shown[k++] : x));
}
// The playlist playing now, if the player was started from one and is still in it.
function playingFrom() {
  const p = S.from?.startsWith('pl:') && playlistById(S.from.slice(3));
  return p && p.ids.includes(S.current) ? p : null;
}
// Saves playlists on this device, noting which ones changed or were deleted so
// an account can merge them with other devices.
let plShape = null;
const shapeOf = p => JSON.stringify([p.name, p.ids, p.cover ?? null]);
function savePlaylists() {
  const now = Date.now();
  plShape ??= new Map();
  for (const p of S.playlists) if (plShape.get(p.id) !== shapeOf(p)) p.at = now;
  for (const id of plShape.keys()) if (!S.playlists.some(p => p.id === id)) S.plDeleted[id] = now;
  plShape = new Map(S.playlists.map(p => [p.id, shapeOf(p)]));
  store.set('playlists', S.playlists);
  store.set('plDeleted', S.plDeleted);
  scheduleSync();
}
function newPlaylist(name) {
  const p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, ids: [], created: Date.now() };
  S.playlists.push(p);
  savePlaylists();
  return p;
}
function addToPlaylist(p, id) {
  if (!p.ids.includes(id)) {
    if (p.ids.length >= MAX_PL) return toast(`A playlist can hold up to ${MAX_PL.toLocaleString()} recordings`);
    p.ids.push(id);
  }
  savePlaylists();
  toast(`Added to ${p.name}`);
  if (location.hash.startsWith('#/library/playlists')) route();
}
// Taking one out offers Undo (except from the Add to playlist menu, where it's a tap to tick again).
function removeFromPlaylist(p, id, undo = true) {
  if (!p) return;
  const at = p.ids.indexOf(id);
  p.ids = p.ids.filter(x => x !== id);
  savePlaylists();
  toast(`Removed from ${p.name}`, undo && (() => {
    const q = playlistById(p.id);
    if (!q || q.ids.includes(id)) return;
    q.ids.splice(Math.min(at, q.ids.length), 0, id);
    savePlaylists();
    if (location.hash.startsWith('#/library/playlists')) route();
  }));
  if (!playlistTracks(p).length) S.plEdit = null;
  if (location.hash.startsWith('#/library/playlists')) route();
}
// Moves a recording one place among those shown (so a hidden lecture can't swallow the move).
function movePlaylistItem(p, id, dir) {
  if (!p) return;
  const shown = playlistTracks(p).map(t => t.id);
  const i = shown.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= shown.length) return;
  [shown[i], shown[j]] = [shown[j], shown[i]];
  setPlaylistOrder(p, shown);
  savePlaylists();
  route();
}

// Edit playlist: drag a recording by its handle to a new place, as in Spotify and Apple Music.
// The row follows the finger and the others make room; near the top or bottom of the screen
// the page scrolls along. The up and down arrow keys on a handle move it one place.
(function dragToReorder() {
  let drag = null, press = null, lifted = false;
  const place = () => {
    const { rows, from, mids, h } = drag;
    const dy = drag.y - drag.y0 + (scrollY - drag.s0);
    rows[from].style.transform = `translateY(${dy}px)`;
    let to = 0;
    for (let j = 0; j < rows.length; j++) if (j !== from && mids[j] < mids[from] + dy) to++;
    drag.to = to;
    rows.forEach((r, j) => {
      if (j === from) return;
      const shift = from < to && j > from && j <= to ? -h : to < from && j >= to && j < from ? h : 0;
      r.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  const scroll = () => {
    if (!drag) return;
    const low = innerHeight - 150; // above the mini player and the tab bar
    const speed = drag.y < 90 ? (drag.y - 90) / 5 : drag.y > low ? (drag.y - low) / 5 : 0;
    if (speed) {
      scrollBy(0, speed);
      place();
    }
    requestAnimationFrame(scroll);
  };
  const lift = (li, e, hold) => {
    const rows = [...li.parentElement.children];
    drag = {
      ul: li.parentElement, li, rows, from: rows.indexOf(li), to: rows.indexOf(li), y: e.clientY, y0: e.clientY, s0: scrollY, hold,
      mids: rows.map(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }), h: li.getBoundingClientRect().height,
    };
    try { li.setPointerCapture(e.pointerId); } catch {} // so the finger can leave the row
    li.classList.add('dragging');
    drag.ul.classList.add('sorting');
    requestAnimationFrame(scroll);
  };
  document.addEventListener('pointerdown', e => {
    const grip = e.target.closest('.pl-grip');
    if (grip && e.button === 0) {
      e.preventDefault();
      lift(grip.closest('li'), e, false);
      return;
    }
    // Holding a recording in a playlist for a moment lifts it too, so the order can be
    // changed right in the playlist, without opening Edit (owner, 13 Nov 2026). A hold
    // that moves early is a scroll, and buttons and links keep working as before.
    const li = e.target.closest('ul[data-pl] > li');
    if (!li || drag || e.button > 0 || e.target.closest('button, a')) return;
    press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; lift(li, e, true); }, 350) };
  });
  document.addEventListener('pointermove', e => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(press.t); press = null; }
    if (!drag) return;
    drag.y = e.clientY;
    place();
  });
  // While a row is lifted, the finger moves the row, never the page; and the tap that
  // ends the hold doesn't also open or play what's under it.
  document.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  document.addEventListener('click', e => { if (lifted) { lifted = false; e.preventDefault(); e.stopPropagation(); } }, true);
  const drop = () => {
    if (press) { clearTimeout(press.t); press = null; }
    if (!drag) return;
    const { ul, li, rows, from, to, hold } = drag;
    drag = null;
    if (hold) {
      lifted = true;
      setTimeout(() => { lifted = false; }, 0);
    }
    ul.classList.remove('sorting');
    li.classList.remove('dragging');
    for (const r of rows) r.style.transform = '';
    const p = playlistById(ul.dataset.pl);
    if (!p || to === from) return;
    const shown = rows.map(r => r.dataset.id);
    shown.splice(to, 0, shown.splice(from, 1)[0]);
    setPlaylistOrder(p, shown);
    savePlaylists();
    li.remove();
    ul.insertBefore(li, ul.children[to] || null); // in place, so the page doesn't jump
    S.lists[`pl:${p.id}`] = playlistTracks(p).map(t => t.id);
    [...ul.children].forEach((r, j) => { if ('i' in r.dataset) r.dataset.i = j; });
  };
  document.addEventListener('pointerup', drop);
  document.addEventListener('pointercancel', drop);
  document.addEventListener('keydown', e => {
    const grip = e.target.closest?.('.pl-grip');
    if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    e.stopPropagation();
    movePlaylistItem(playlistById(grip.dataset.pl), grip.dataset.id, e.key === 'ArrowUp' ? -1 : 1);
    $(`.pl-grip[data-id="${grip.dataset.id}"]`)?.focus();
  }, true);
})();

// Like Spotify (owner, 23 Nov 2026): swipe a kirtan or lecture in any list to the right to add it
// to Favourites (or take it out), to the left to add it to a playlist. Touch only; the row slides
// over a coloured strip that firms up once the swipe is far enough, then springs back and the
// action happens. A mostly vertical drag scrolls as before, a short swipe does nothing, the screen
// edges stay with the browser's back swipe, and a row lifted to reorder a playlist isn't swiped.
(function swipeRows() {
  const ROWS = '.tracks:not(.pl-edit) > li.track[data-id]:not(.add-row), li.lect-row[data-id]';
  const EDGE = 24;
  let sw = null, swiped = false;
  const parts = li => [...li.children].filter(c => !c.classList.contains('swipe-act'));
  const slide = (li, x, ease) => {
    for (const c of parts(li)) {
      c.style.transition = ease ? 'transform .2s var(--ease-out)' : 'none';
      c.style.transform = x ? `translateX(${x}px)` : '';
    }
  };
  const begin = () => {
    const { li, id } = sw;
    const fav = S.favs.has(id);
    li.classList.add('swiping');
    li.insertAdjacentHTML('beforeend', `<span class="swipe-act" aria-hidden="true">
      <span class="swipe-fav">${icon('heart')}${fav ? 'Remove' : 'Favourite'}</span>
      <span class="swipe-pl">${icon('playlist')}Playlist</span></span>`);
    sw.act = li.lastElementChild;
    sw.act.classList.toggle('is-fav', fav);
    sw.far = Math.min(100, li.offsetWidth * 0.26);
  };
  const move = dx => {
    const { li, act, far } = sw;
    // Past the point where it counts, the row follows the finger more slowly.
    const x = Math.abs(dx) <= far ? dx : Math.sign(dx) * (far + (Math.abs(dx) - far) * 0.35);
    slide(li, x);
    act.classList.toggle('to-fav', x > 0);
    act.style.width = `${Math.abs(x)}px`;
    const armed = Math.abs(dx) >= far;
    if (armed !== sw.armed) {
      sw.armed = armed;
      act.classList.toggle('armed', armed);
      if (armed) navigator.vibrate?.(8);
    }
    sw.dx = dx;
  };
  const finish = () => {
    if (!sw) return;
    const { li, act, id, dx, armed, sideways } = sw;
    sw = null;
    if (!sideways) return;
    swiped = true;
    setTimeout(() => { swiped = false; }, 400); // only the click the swipe itself makes is ignored
    slide(li, 0, true);
    act.style.transition = 'width .2s var(--ease-out)';
    act.style.width = '0';
    setTimeout(() => { act.remove(); li.classList.remove('swiping'); for (const c of parts(li)) c.style.transition = ''; }, 220);
    if (!armed) return;
    if (dx > 0) {
      toggleFav(id);
      if (!S.favs.has(id)) toast('Removed from Favourites', () => toggleFav(id));
    } else {
      setTimeout(() => openPlaylistPicker(id), 160);
    }
  };
  document.addEventListener('pointerdown', e => {
    swiped = false;
    if (e.pointerType === 'mouse' || sw) return;
    const li = e.target.closest(ROWS);
    if (!li || li.closest('.sorting') || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    sw = { li, id: li.dataset.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, sideways: null, armed: false };
  });
  document.addEventListener('pointermove', e => {
    if (!sw || e.pointerId !== sw.pointer) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (sw.sideways === null) {
      if (Math.hypot(dx, dy) < 10) return;
      sw.sideways = Math.abs(dx) > Math.abs(dy) * 1.3 && !sw.li.classList.contains('dragging');
      if (!sw.sideways) { sw = null; return; }
      begin();
    }
    move(dx);
  });
  // While a row is being swiped, the page doesn't scroll; the tap that ends a swipe doesn't play.
  document.addEventListener('touchmove', e => { if (sw?.sideways) e.preventDefault(); }, { passive: false });
  document.addEventListener('click', e => { if (swiped) { swiped = false; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', finish);
})();

// In-page prompt for a playlist name; resolves to the trimmed name, or null.
function askName(title, value, save) {
  const dlg = $('#name-dialog');
  const input = $('#name-input');
  $('#name-title').textContent = title;
  $('#name-save').textContent = save;
  input.value = value;
  input.placeholder = 'For example: Morning japa';
  dlg.returnValue = '';
  dlg.showModal();
  input.focus();
  return dialogAnswer(dlg, value => (value === 'save' && input.value.trim() ? input.value.trim().slice(0, 60) : null));
}

// The "⋯" menu for a kirtan, like Spotify's. Inside a playlist it can also move
// the kirtan or take it out of that playlist.
function openTrackMenu(id, row) {
  const t = S.byId.get(id);
  if (!t) return;
  const pl = row ? JSON.parse(row.dataset.opts || '{}').pl : null;
  const p = pl && playlistById(pl);
  const item = (action, ic, label, extra = '') => `<button value="${action}" data-action="${action}" data-id="${t.id}" ${extra}>${icon(ic)}<span>${label}</span></button>`;
  const shown = p ? playlistTracks(p).map(x => x.id) : [];
  const i = shown.indexOf(id);
  $('#track-menu').innerHTML = `<h3 class="menu-title">${esc(t.title)}<small>${esc(collectionName(t))}</small></h3>
    ${S.current && S.current !== id ? item('play-next', 'next', 'Play next') + item('add-queue', 'queue', 'Add to queue') : ''}
    ${item('add-to-playlist', 'playlist', 'Add to playlist')}
    ${item('toggle-fav', 'heart', S.favs.has(id) ? 'Remove from Favourites' : 'Add to Favourites')}
    ${'caches' in window && (!t.external || t.dl) ? item('download', S.saved.has(id) ? 'check' : 'download', S.saved.has(id) ? 'Remove offline copy' : 'Save offline') : ''}
    ${t.section === 'japa' && FILE_DOWNLOADS.has(t.type) ? item('download-file', 'download', 'Download file') : ''}
    ${p && i > 0 ? item('pl-move', 'up', 'Move up', `data-pl="${p.id}" data-dir="-1"`) : ''}
    ${p && i >= 0 && i < shown.length - 1 ? item('pl-move', 'down', 'Move down', `data-pl="${p.id}" data-dir="1"`) : ''}
    ${p ? item('pl-remove', 'x', `Remove from ${esc(p.name)}`, `data-pl="${p.id}"`) : ''}
    ${t.tx ? item('transcript', 'transcript', 'Transcript') : ''}
    ${t.yt ? item('watch', 'video', 'Watch video') : ''}
    ${isLecture(t) ? item('mark-played', 'tick', S.played.has(id) && !S.positions[id] ? 'Mark as unplayed' : 'Mark as played') : ''}
    ${!$('#player').hidden || !location.hash.startsWith(homeOf(t).prefix) ? item('show-in-section', homeOf(t).icon, `Show in ${homeOf(t).name}`) : ''}
    ${id === S.current ? item('loop', REPEAT[S.repeat]?.icon || 'next', `When it ends: ${(REPEAT[S.repeat] || REPEAT.off).short}`) + item('speed', 'speed', `Playback speed: ${speedOf(t)}×`) : ''}
    ${t.external ? '' : item('share-track', 'share', 'Share')}
    <button value="cancel" class="muted">Cancel</button>`;
  $('#track-dialog').showModal();
}

// Choose playlists for a kirtan: each tap ticks or unticks one, the menu stays
// open so you can pick several, and Done closes it.
function openPlaylistPicker(id) {
  if (!S.byId.has(id)) return;
  renderPicker(id);
  $('#playlist-dialog').showModal();
}
function renderPicker(id) {
  const t = S.byId.get(id);
  $('#playlist-menu').innerHTML = `<h3 class="menu-title">Add to playlist<small>${esc(t.title)}</small></h3>
    <button type="button" data-action="pl-create-add" data-id="${id}">${icon('plus')}<span>New playlist</span></button>
    ${S.playlists.map(p => {
      const on = p.ids.includes(id);
      return `<button type="button" data-action="pl-toggle" data-pl="${p.id}" data-id="${id}" class="${on ? 'in' : ''}" aria-pressed="${on}">
        ${icon(on ? 'check' : 'playlist')}<span>${esc(p.name)}</span><small>${playlistTracks(p).length}</small></button>`;
    }).join('')}
    <button value="done" class="menu-done">Done</button>`;
}

// "Add to this playlist": Kirtans and Lectures tabs (Lectures only on a device with the
// password), each searchable, each recording with + / ✓; tap anywhere on a row. Kirtans run
// Sacinandana Swami first, then by title; lectures newest first, found as on the Lectures page
// (titles, verses, places, dates).
function openAddSheet(plId) {
  const p = playlistById(plId);
  if (!p) return;
  const dlg = $('#add-dialog');
  const list = playlistTracks(p);
  dlg.dataset.pl = p.id;
  dlg.dataset.tab = list.length && isLecture(list[list.length - 1]) ? 'lectures' : 'kirtans'; // more of what it has
  $('#add-title').textContent = `Add to ${p.name}`;
  $('#add-q').value = '';
  renderAddList();
  dlg.showModal();
  $('#add-body').scrollTop = 0;
}
function renderAddList() {
  const dlg = $('#add-dialog');
  const p = playlistById(dlg.dataset.pl);
  if (!p) return;
  const lectures = S.lectState === 'ready';
  const tab = lectures ? dlg.dataset.tab : 'kirtans';
  $('#add-tabs').hidden = !lectures;
  for (const b of $$('#add-tabs .chip')) b.setAttribute('aria-current', b.dataset.tab === tab);
  $('#add-q').placeholder = tab === 'lectures' ? 'Search lectures: title, verse, place, year' : 'Search kirtans';
  $('#add-q').setAttribute('aria-label', $('#add-q').placeholder);
  addSub(p);
  const q = $('#add-q').value.trim();
  let all;
  if (tab === 'lectures') {
    const words = lectWords(q);
    if (words.length) lectKeys(true);
    all = words.length ? S.lectures.filter(t => lectHit(t, words)) : S.lectures;
  } else {
    const match = q ? kirtanMatch(q) : () => true;
    const rank = t => (ARTIST_ORDER.includes(t.artist) ? ARTIST_ORDER.indexOf(t.artist) : ARTIST_ORDER.length);
    all = kirtans()
      .filter(t => match(`${t.title} ${t.artist} ${t.type} ${t.place || ''} ${t.year || ''}`))
      .sort((a, b) => rank(a) - rank(b) || byTitle(a, b));
  }
  const list = all.slice(0, tab === 'lectures' ? 100 : 200);
  const row = t => {
    const on = p.ids.includes(t.id);
    const lecture = isLecture(t);
    const meta = (lecture ? [lectDate(t), t.title.startsWith(t.ref) ? '' : t.ref, t.place, t.duration && fmtDur(t.duration)]
      : [shownArtist(t), t.type, t.year, fmtDur(t.duration)]).filter(Boolean).map(esc).join(' · ');
    const data = `data-action="pl-add-toggle" data-pl="${p.id}" data-id="${t.id}"`;
    return `<li class="track add-row${lecture ? '' : ' has-thumb'}">
      <button class="track-main" ${data} tabindex="-1">${lecture ? '' : `<span class="track-thumb">${artHTML(t, true)}</span>`}<span class="track-text"><span class="track-title">${esc(t.title)}</span>
        <span class="track-meta">${meta}</span></span></button>
      <button class="icon-btn add-toggle${on ? ' in' : ''}" ${data} aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Add'} ${esc(t.title)}">${icon(on ? 'check' : 'plus')}</button>
    </li>`;
  };
  const what = tab === 'lectures' ? 'lectures' : 'kirtans';
  $('#add-body').innerHTML = list.length
    ? `<ul class="tracks">${list.map(row).join('')}</ul>${all.length > list.length ? `<p class="note add-more">${(all.length - list.length).toLocaleString()} more ${what}. Search to find the one you want.</p>` : ''}`
    : `<p class="empty">No ${what} match “${esc(q)}”.</p>`;
}
$('#add-q').addEventListener('input', renderAddList);
$('#add-dialog').addEventListener('close', () => { if (location.hash.startsWith('#/library/playlists')) route(); });

// Play next: straight after the current recording. Add to queue: at the end.
function playNext(id) {
  if (!S.current) return playOnly(id);
  S.queue.splice(S.qi + 1, 0, id);
  saveQueue();
  updatePlayerButtons();
  toast('Plays next');
}
function addToQueue(id) {
  if (!S.current) return playOnly(id);
  S.queue.push(id);
  saveQueue();
  updatePlayerButtons();
  toast('Added to the queue');
}
function playOnly(id) {
  S.from = S.foundAt = null;
  S.queue = [id];
  S.qi = 0;
  load(id);
}
function jumpTo(qi) {
  if (!S.queue[qi]) return;
  S.qi = qi;
  load(S.queue[qi]);
  renderQueue();
}
function removeFromQueue(qi) {
  if (qi <= S.qi) return;
  S.queue.splice(qi, 1);
  saveQueue();
  renderQueue();
  updatePlayerButtons();
}

function openQueue() {
  renderQueue();
  $('#queue-dialog').showModal();
}
function renderQueue() {
  const now = S.byId.get(S.current);
  const upcoming = S.queue.map((id, qi) => ({ t: S.byId.get(id), qi })).filter(x => x.t && x.qi > S.qi);
  const more = Math.max(0, upcoming.length - 100); // a list of thousands of lectures shows the next 100
  $('#queue-sub').textContent = upcoming.length ? `${countOf(upcoming.map(x => x.t))} up next${more ? '' : ` · ${fmtHours(sum(upcoming, x => x.t.duration))}`}` : 'Nothing else queued';
  // Like Spotify's queue: pictures, the playing kirtan on top with a play/pause button.
  const text = (t, meta) => `<span class="q-text"><span class="q-title">${esc(t.title)}</span><span class="q-meta">${esc(meta)}</span></span>`;
  const row = ({ t, qi }) => `<li class="q-row">
      <button class="q-main" data-action="queue-jump" data-qi="${qi}"><span class="q-art">${artHTML(t, true)}</span>${text(t, `${collectionName(t)} · ${fmtDur(t.duration)}`)}</button>
      <button class="icon-btn" data-action="queue-remove" data-qi="${qi}" aria-label="Remove from the queue">${icon('x')}</button>
    </li>`;
  $('#queue-body').innerHTML = (now ? `<ul class="q-list"><li class="q-row now">
      <span class="q-main"><span class="q-art">${artHTML(now)}</span><span class="q-text"><span class="q-title"><span class="eq"><i></i><i></i><i></i></span>${esc(now.title)}</span>
      <span class="q-meta">${esc(collectionName(now))}</span></span></span>
      <button class="q-play" data-action="toggle" aria-label="Play or pause">${icon('play', 'i-play')}${icon('pause', 'i-pause')}</button></li></ul>` : '')
    + (upcoming.length ? `<h4 class="queue-head">Next up</h4><ul class="q-list">${upcoming.slice(0, 100).map(row).join('')}</ul>${more ? `<p class="q-more">and ${more.toLocaleString()} more</p>` : ''}`
      : `<p class="empty">${S.repeat === 'once' ? 'Playback stops when this kirtan ends.' : 'Nothing else is queued.'} Tap ${icon('more')} next to any kirtan and choose <b>Play next</b> or <b>Add to queue</b>.</p>`);
}

/* ---------------- accounts: favourites and playlists on every device ---------------- */

// This device's favourites and playlists in the mergeable form (site/library.js).
function localLibrary() {
  const favs = {};
  for (const id of new Set([...Object.keys(S.favAt), ...S.favs])) favs[id] = { on: S.favs.has(id), at: S.favAt[id] || 0 };
  const playlists = {};
  for (const [id, at] of Object.entries(S.plDeleted)) playlists[id] = { deleted: true, at };
  for (const p of S.playlists) playlists[p.id] = { name: p.name, ids: p.ids, ...(p.cover && { cover: p.cover }), created: p.created || 0, at: p.at || 0 };
  const positions = {};
  for (const id of new Set([...Object.keys(S.posAt), ...Object.keys(S.positions)])) positions[id] = { pos: S.positions[id] || 0, at: S.posAt[id] || 0 };
  const last = store.get('last') ? { id: store.get('last'), at: S.lastAt || 0 } : null;
  return { favs, playlists, positions, last };
}
// Makes this device show a merged library, and keeps it.
function applyLibrary(lib) {
  const before = JSON.stringify(localLibrary());
  S.favs = new Set(Object.entries(lib.favs).filter(([, f]) => f.on).map(([id]) => id));
  S.favAt = Object.fromEntries(Object.entries(lib.favs).map(([id, f]) => [id, f.at]));
  S.plDeleted = Object.fromEntries(Object.entries(lib.playlists).filter(([, p]) => p.deleted).map(([id, p]) => [id, p.at]));
  // Update playlists in place, so code holding one (e.g. while a rename box is
  // open) still holds the playlist the app shows.
  const byId = new Map(S.playlists.map(p => [p.id, p]));
  S.playlists = Object.entries(lib.playlists).filter(([, p]) => !p.deleted)
    .map(([id, p]) => {
      const mine = Object.assign(byId.get(id) || { id }, { name: p.name, ids: p.ids, created: p.created, at: p.at });
      if (p.cover) mine.cover = p.cover; else delete mine.cover;
      return mine;
    })
    .sort((a, b) => (a.created || 0) - (b.created || 0));
  plShape = new Map(S.playlists.map(p => [p.id, shapeOf(p)]));
  store.set('favs', [...S.favs]);
  store.set('favAt', S.favAt);
  store.set('playlists', S.playlists);
  store.set('plDeleted', S.plDeleted);
  // Listening positions, so a kirtan started on one device continues on another.
  if (lib.positions) {
    for (const [id, p] of Object.entries(lib.positions)) {
      if ((p.at || 0) < (S.posAt[id] || 0) || id === S.current && !audio.paused) continue;
      S.posAt[id] = p.at;
      if (p.pos > 0) S.positions[id] = p.pos; else delete S.positions[id];
    }
    store.set('positions', S.positions);
    store.set('posAt', S.posAt);
  }
  // What was playing last, anywhere: shown in the mini player when nothing has played here yet.
  if (lib.last && lib.last.at > (S.lastAt || 0) && S.byId.has(lib.last.id)) {
    S.lastAt = lib.last.at;
    store.set('lastAt', S.lastAt);
    store.set('last', lib.last.id);
    if (!audio.src) {
      S.current = lib.last.id;
      if (!S.queue.includes(S.current)) S.queue = [S.current];
      S.qi = S.queue.indexOf(S.current);
      updateNowPlaying();
    }
  }
  if (S.current) updatePlayerButtons();
  // Only redraw when something actually changed, so syncing never flickers the page.
  if (JSON.stringify(localLibrary()) === before) return;
  if (location.hash.startsWith('#/library') || location.hash === '' || location.hash === '#/') route();
}

async function apiCall(path, body) {
  const sent = body === undefined ? undefined : JSON.stringify(body);
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: sent,
    credentials: 'same-origin',
    // Finishes even if the app is closed meanwhile. Browsers refuse it above 64 KB, so a big library goes without.
    keepalive: path === 'sync' && sent.length < 50000,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

// Sends this device's changes and takes the merged result; quietly retries later
// when offline. Signed-out people keep everything on the device, as before.
let syncTimer = null, syncDirty = store.get('syncDirty', false), changes = 0;
function scheduleSync() {
  changes++; // counted even when signed out, so a sync in flight knows it's out of date
  if (!S.user) return;
  syncDirty = true;
  store.set('syncDirty', true);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 800);
}
// Listening positions change all the time: send them within a minute, or straight
// away when playback pauses or the app is put away (see the listeners below).
function syncLater() {
  if (!S.user) return;
  syncDirty = true;
  store.set('syncDirty', true);
  if (!syncTimer) syncTimer = setTimeout(syncNow, 60000);
}
async function syncNow() {
  clearTimeout(syncTimer);
  syncTimer = null;
  if (!S.user || !isOnline()) return;
  const sentAt = changes;
  try {
    const { library } = await apiCall('sync', { library: localLibrary() });
    // Anything changed on this device while the reply was on its way is newer:
    // merge it in rather than overwrite it, and send it next.
    applyLibrary(mergeLibrary(library, localLibrary()));
    if (changes !== sentAt) return scheduleSync();
    syncDirty = false;
    store.set('syncDirty', false);
  } catch (err) {
    if (err.status === 401) return signedOutHere();
    syncTimer = setTimeout(syncNow, 30000); // network trouble: try again shortly
  }
}
window.addEventListener('online', () => { if (syncDirty) syncNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && syncDirty) syncNow(); });

// At start: check the account, then merge the account's library with this device's.
async function accountStart() {
  if (!isOnline()) return;
  try {
    const { user, library } = await apiCall('me');
    if (!user) { if (S.user) signedOutHere(); return; }
    S.user = user;
    store.set('user', user);
    applyLibrary(mergeLibrary(library, localLibrary()));
    syncNow();
  } catch {}
}
function signedOutHere() {
  S.user = null;
  store.set('user', null);
  if (location.hash.startsWith('#/library')) route();
}

// The password never leaves the device: it becomes a key (PBKDF2-SHA256,
// 600,000 rounds, salted with the email) and only the key is sent.
async function passwordKey(email, password) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: enc.encode(`kirtan-app|${email.trim().toLowerCase()}`) }, base, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Library: a card to sign in or create an account, or who's signed in.
function accountCard() {
  if (S.user) {
    const who = S.user.name || S.user.email;
    return `<section class="account-card in">
      <span class="avatar" aria-hidden="true">${esc(who.trim()[0]?.toUpperCase() || '·')}</span>
      <span class="account-text"><b>${esc(who)}</b><small>Favourites and playlists are saved to your account${S.user.name ? ` · ${esc(S.user.email)}` : ''}</small></span>
      <button class="icon-btn" data-action="account-menu" aria-label="Account options">${icon('more')}</button>
    </section>`;
  }
  return `<section class="account-card">
    <span class="account-text"><b>Keep your favourites and playlists safe</b>
      <small>Sign in, or create a free account, and they’re saved and on all your devices.</small></span>
    <span class="account-actions"><button class="btn" data-action="account" data-mode="login">Sign in</button>
      <button class="btn ghost" data-action="account" data-mode="signup">Create account</button></span>
  </section>`;
}

const ACCOUNT_MODES = {
  login: { title: 'Sign in', submit: 'Sign in', pw: 'Password', pwAuto: 'current-password',
    note: 'Forgot your password? Ask the person who runs this site to reset it for you.' },
  signup: { title: 'Create an account', submit: 'Create account', pw: 'Password (at least 8 characters)', pwAuto: 'new-password',
    note: 'We only keep your email, your name, and your favourites and playlists. You can delete your account at any time.' },
  password: { title: 'Change password', submit: 'Change password', pw: 'Current password', pwAuto: 'current-password',
    note: 'Your other devices will need the new password next time.' },
  delete: { title: 'Delete account', submit: 'Delete my account', pw: 'Password', pwAuto: 'current-password',
    note: 'This removes your account and everything saved to it online. This device keeps its favourites and playlists.' },
};
function openAccount(mode) {
  const dlg = $('#account-dialog'), form = $('#account-form');
  form.reset();
  form.dataset.mode = mode;
  const m = ACCOUNT_MODES[mode];
  $('#account-title').textContent = m.title;
  $('#account-submit').textContent = m.submit;
  $('#account-submit').classList.toggle('danger', mode === 'delete');
  $('#pw-label').textContent = m.pw;
  form.password.autocomplete = m.pwAuto;
  $('#account-note').textContent = m.note;
  $('#account-error').textContent = '';
  $('#account-tabs').hidden = !(mode === 'login' || mode === 'signup');
  for (const b of $$('#account-tabs button')) b.setAttribute('aria-current', b.dataset.mode === mode);
  $('#f-name').hidden = mode !== 'signup';
  $('#f-email').hidden = !(mode === 'login' || mode === 'signup');
  $('#f-newpassword').hidden = mode !== 'password';
  form.email.value = S.user?.email || form.email.value;
  if (!dlg.open) dlg.showModal();
  (mode === 'login' || mode === 'signup' ? form.email : form.password).focus();
}

async function submitAccount(e) {
  e.preventDefault();
  const form = $('#account-form'), mode = form.dataset.mode;
  const err = msg => { $('#account-error').textContent = msg; };
  const email = (S.user && (mode === 'password' || mode === 'delete') ? S.user.email : form.email.value).trim().toLowerCase();
  const pw = form.password.value;
  if (!isOnline()) return err('Connect to the internet first.');
  if ((mode === 'login' || mode === 'signup') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Please enter your email address.');
  if (mode === 'signup' && pw.length < 8) return err('Please choose a password of at least 8 characters.');
  if (mode === 'password' && form.newpassword.value.length < 8) return err('Please choose a new password of at least 8 characters.');
  if (!pw) return err('Please enter your password.');
  const btn = $('#account-submit');
  btn.disabled = true;
  btn.classList.add('busy');
  try {
    const key = await passwordKey(email, pw);
    if (mode === 'login' || mode === 'signup') {
      const { user } = await apiCall(mode, { email, name: form.name.value, key });
      S.user = user;
      store.set('user', user);
      $('#account-dialog').close();
      await accountStart(); // merges what this device already had into the account
      toast(mode === 'signup' ? 'Account created. Your favourites and playlists are saved.' : `Signed in. Welcome${user.name ? `, ${user.name}` : ''}!`);
    } else if (mode === 'password') {
      await apiCall('password', { key, newKey: await passwordKey(email, form.newpassword.value) });
      $('#account-dialog').close();
      toast('Password changed');
    } else if (mode === 'delete') {
      await apiCall('delete', { key });
      $('#account-dialog').close();
      signedOutHere();
      toast('Account deleted');
    }
    route();
  } catch (error) {
    err(error.message);
  } finally {
    btn.disabled = false;
    btn.classList.remove('busy');
  }
}
$('#account-form').addEventListener('submit', submitAccount);
$('#account-tabs').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) openAccount(b.dataset.mode); });
$('#account-cancel').addEventListener('click', () => $('#account-dialog').close());
$('#show-pw').addEventListener('change', e => { for (const i of $$('#account-form input[name$="password"]')) i.type = e.target.checked ? 'text' : 'password'; });

async function signOut() {
  if (!(await ask('Sign out? Your favourites and playlists stay saved in your account.', 'Sign out'))) return;
  if (syncDirty) await syncNow();
  try { await apiCall('logout', {}); } catch {}
  // This device forgets the account's library; signing in again brings it back.
  applyLibrary({ favs: {}, playlists: {} });
  for (const k of ['favs', 'favAt', 'playlists', 'plDeleted']) store.set(k, k === 'favs' || k === 'playlists' ? [] : {});
  signedOutHere();
  toast('Signed out');
  route();
}

function openAccountMenu() {
  $('#track-menu').innerHTML = `<h3 class="menu-title">${esc(S.user.name || 'Your account')}<small>${esc(S.user.email)}</small></h3>
    <button value="pw" data-action="account" data-mode="password">${icon('tick')}<span>Change password</span></button>
    <button value="out" data-action="sign-out">${icon('left')}<span>Sign out</span></button>
    <button value="del" data-action="account" data-mode="delete" class="danger">${icon('trash')}<span>Delete account</span></button>
    <button value="cancel" class="muted">Cancel</button>`;
  $('#track-dialog').showModal();
}

/* ---------------- sleep timer ---------------- */

function setSleep(value) {
  if (value === 'off' || !value) S.sleep = null;
  else if (value === 'end') S.sleep = { end: true };
  else S.sleep = { until: Date.now() + Number(value) * 60000 };
  updateSleepLabel();
}

function updateSleepLabel() {
  const left = !S.sleep ? '' : S.sleep.end ? 'End of kirtan' : `${fmtClock((S.sleep.until - Date.now()) / 1000)} left`;
  for (const btn of $$('#sleep-btn, #q-sleep')) {
    btn.classList.toggle('on', !!S.sleep);
    btn.setAttribute('aria-label', S.sleep ? `Sleep timer: ${left}` : 'Sleep timer');
  }
  $('#sleep-label').textContent = S.sleep?.end ? 'End' : left.replace(' left', '');
  $('#q-sleep span').textContent = left || 'Timer';
}

setInterval(() => {
  if (!S.sleep?.until) return;
  if (Date.now() >= S.sleep.until) {
    fadeOutAndPause();
    setSleep('off');
  } else {
    updateSleepLabel();
  }
}, 1000);

function fadeOutAndPause() {
  const start = audio.volume;
  let step = 0;
  const timer = setInterval(() => {
    step++;
    audio.volume = Math.max(0, start * (1 - step / 20));
    if (step >= 20) {
      clearInterval(timer);
      audio.pause();
      audio.volume = start;
    }
  }, 300);
}

/* ---------------- offline saving ---------------- */

async function askPersistence() {
  try { await navigator.storage?.persist?.(); } catch {}
}

function queueDownload(id) {
  if (S.saved.has(id) || S.downloads.has(id)) return;
  S.downloads.set(id, { progress: 0 });
  S.dlQueue.push(id);
  refreshTrack(id);
  pumpDownloads();
}

let pumping = false;
async function pumpDownloads() {
  if (pumping) return;
  pumping = true;
  askPersistence();
  while (S.dlQueue.length) {
    const id = S.dlQueue.shift();
    if (!S.downloads.has(id)) continue;
    try {
      await download(id);
    } catch (err) {
      S.downloads.delete(id);
      refreshTrack(id);
      if (err.name !== 'AbortError') {
        toast(err.name === 'QuotaExceededError' ? 'Not enough space on this device' : 'Couldn’t save. Check your connection.');
        if (err.name === 'QuotaExceededError') {
          for (const rest of S.dlQueue.splice(0)) { S.downloads.delete(rest); refreshTrack(rest); }
        }
      }
    }
  }
  pumping = false;
}

async function download(id) {
  const t = S.byId.get(id);
  const ctrl = new AbortController();
  S.downloads.get(id).ctrl = ctrl;
  // A lecture comes through our Worker (/lecture-audio/), since the library doesn't let other
  // sites save its files.
  const res = await fetch(t.dl || t.src, { signal: ctrl.signal, credentials: 'same-origin' });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || t.size || 1;
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0, lastPaint = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    const d = S.downloads.get(id);
    if (!d) throw new DOMException('cancelled', 'AbortError');
    d.progress = Math.min(1, received / total);
    if (performance.now() - lastPaint > 250) {
      lastPaint = performance.now();
      refreshTrack(id);
    }
  }
  const blob = new Blob(chunks, { type: res.headers.get('content-type') || 'audio/mpeg' });
  const cache = await caches.open(AUDIO_CACHE);
  await cache.put(t.dl || t.src, new Response(blob, { headers: { 'Content-Type': blob.type, 'Content-Length': String(blob.size) } }));
  await keepArt(t);
  if (t.dl) {
    S.lectBytes[id] = t.size = blob.size;
    store.set('lectBytes', S.lectBytes);
    if (t.tx) await keepTranscript(id); // so reading along works offline too
  }
  S.saved.add(id);
  S.downloads.delete(id);
  refreshTrack(id);
}

async function removeDownload(id) {
  const t = S.byId.get(id);
  await (await caches.open(AUDIO_CACHE)).delete(t.dl || t.src);
  if (t.tx) await (await caches.open(LECT_CACHE)).delete(transcriptUrl(id));
  S.saved.delete(id);
  refreshTrack(id);
}

async function onDownloadTap(id) {
  if (!('caches' in window)) return toast('Offline saving needs the https version of the site');
  const t = S.byId.get(id);
  const d = S.downloads.get(id);
  if (d) {
    d.ctrl?.abort();
    S.downloads.delete(id);
    S.dlQueue = S.dlQueue.filter(x => x !== id);
    refreshTrack(id);
  } else if (S.saved.has(id)) {
    if (await ask(`Remove “${t.title}” from this device?`, 'Remove')) removeDownload(id);
  } else if (!isOnline()) {
    toast('Connect to the internet to save');
  } else {
    queueDownload(id);
  }
}

// "Download file" (FILE_DOWNLOADS): the recording itself, to keep on the phone or computer or
// play in another app. The Worker sends it as a download, named by ?file=.
function downloadFile(t) {
  if (!t) return;
  if (!isOnline()) return toast('Connect to the internet to download');
  const name = `${[t.title, shownArtist(t)].filter(Boolean).join(' – ')}.m4a`;
  const a = document.createElement('a');
  a.href = `${t.src}?file=${encodeURIComponent(name)}`;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  toast(`Downloading “${t.title}”`);
}

/* ---------------- events ---------------- */

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id, list } = el.dataset;
  switch (action) {
    case 'play': playFrom(list, id); break;
    case 'resume': {
      // Continue listening keeps the list it was playing from, if it's still there.
      if (!S.queue.includes(id)) {
        S.queue = [id];
        S.from = S.foundAt = null;
      }
      S.qi = S.queue.indexOf(id);
      load(id);
      break;
    }
    case 'play-list': {
      // Play is in order (Shuffle next to it is the other way to start a list).
      const ids = S.lists[list] || [];
      if (!ids.length) break;
      S.shuffle = false;
      store.set('shuffle', false);
      startList(ids, ids[0], list);
      load(S.queue[0]);
      break;
    }
    case 'shuffle': {
      const ids = S.lists[list] || [];
      if (!ids.length) break;
      S.shuffle = true;
      store.set('shuffle', true);
      startList(ids, ids[Math.floor(Math.random() * ids.length)], list);
      load(S.queue[0]);
      break;
    }
    case 'shuffle-toggle': setShuffle(!S.shuffle); break;
    case 'embed': playEmbed(el.dataset.vid); break;
    case 'video': openVideo(el.dataset.vid); break;
    case 'toggle': togglePlay(); break;
    case 'next': next(); break;
    case 'prev': prev(); break;
    case 'back15': seekBy(-15); break;
    case 'fwd30': seekBy(30); break;
    case 'open-player': openPlayer(); break;
    case 'close-player': closePlayer(); break;
    case 'download': onDownloadTap(id); break;
    case 'download-current': if (S.current) onDownloadTap(S.current); break;
    case 'download-file': downloadFile(S.byId.get(id)); break;
    case 'save-list': {
      if (!isOnline()) return toast('Connect to the internet to save');
      const ids = (S.lists[list] || []).filter(x => !S.saved.has(x));
      ids.forEach(queueDownload);
      const sizes = ids.map(x => S.byId.get(x)?.size || 0); // a lecture's isn't known until it's saved
      toast(`Saving ${plural(ids.length, 'recording')}${sizes.every(Boolean) ? ` (${fmtMB(sum(sizes, x => x))})` : ''}`);
      break;
    }
    case 'fav-current': if (S.current) toggleFav(S.current); break;
    case 'loop': openRepeatMenu(); break;
    case 'speed': {
      const lecture = isLecture(S.byId.get(S.current));
      const list = lecture ? LECT_SPEEDS : SPEEDS;
      const speed = list[(list.indexOf(speedOf()) + 1) % list.length];
      if (lecture) S.lectSpeed = speed; else S.speed = speed;
      store.set(lecture ? 'lectSpeed' : 'speed', speed);
      audio.defaultPlaybackRate = audio.playbackRate = speed;
      updatePlayerButtons();
      toast(`Playback speed ${speed}×`);
      break;
    }
    case 'mark-played': setPlayed(id, !(S.played.has(id) && !S.positions[id])); break;
    case 'show-in-section': showInSection(id || S.current); break;
    case 'show-playlist':
      await closePlayerFirst();
      goAndReveal(`#/library/playlists/${el.dataset.pl}`, S.current);
      break;
    case 'transcript': setTimeout(() => openTranscript(id || S.current)); break;
    case 'watch': setTimeout(() => watchVideo(id || S.current)); break;
    case 'tx-now': txFollow(true); break;
    case 'tx-find': stepFind(Number(el.dataset.dir)); break;
    case 'tx-play':
      startList(S.lists.lectures?.includes(tx.id) ? S.lists.lectures : [tx.id], tx.id);
      load(tx.id);
      txControls();
      break;
    case 'lect-sort':
      S.lect.sort = S.lect.sort === 'old' ? 'new' : 'old';
      store.set('lectSort', S.lect.sort);
      S.lect.shown = LECT_PAGE;
      $('#lect-results').innerHTML = lectureResults();
      watchLectureList();
      break;
    case 'lect-search':
      Object.assign(S.lect, { q: el.dataset.q, year: 'All', shown: LECT_PAGE });
      lectScroll = 0; // new results start at the top
      location.hash = '#/lectures';
      break;
    case 'share': shareTrack(); break;
    case 'theme': setTheme(el.dataset.theme); break;
    case 'account': setTimeout(() => openAccount(el.dataset.mode)); break;
    case 'account-menu': openAccountMenu(); break;
    case 'sign-out': setTimeout(signOut); break;
    case 'theme-toggle': setTheme(isDark() ? 'light' : 'dark'); break;
    case 'share-track': shareTrack(id); break;
    case 'track-menu': openTrackMenu(el.dataset.current ? S.current : id, el.closest('.track')); break;
    case 'play-next': playNext(id); break;
    case 'add-queue': addToQueue(id); break;
    case 'add-to-playlist': setTimeout(() => openPlaylistPicker(id)); break;
    case 'toggle-fav': toggleFav(id); break;
    case 'queue': openQueue(); break;
    case 'lect-more': showMoreLectures(); break;
    case 'lect-clear': S.lect.q = ''; S.lect.shown = LECT_PAGE; route(); $('#lq')?.focus(); break;
    case 'lect-topic': S.lect.q = el.dataset.q; S.lect.shown = LECT_PAGE; route(); break;
    case 'lect-everywhere': S.lect.year = 'All'; S.lect.lang = 'All'; S.lect.shown = LECT_PAGE; route(); break;
    case 'lect-retry': S.lectState = 'unknown'; route(); break;
    case 'lect-signout': {
      await fetch('/api/lectures/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      if (S.dmState === 'ready') await fetch('/api/lectures/dm/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      forgetLectures();
      if (S.dmState !== 'off') forgetDm();
      lectTab(false);
      route();
      break;
    }
    case 'lect-tab': lectTab(!!el.dataset.dm); route(); break;
    case 'dm-retry': S.dmState = 'unknown'; route(); break;
    case 'dm-signout': {
      await fetch('/api/lectures/dm/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      forgetDm();
      route();
      break;
    }
    case 'queue-jump': jumpTo(Number(el.dataset.qi)); break;
    case 'queue-remove': removeFromQueue(Number(el.dataset.qi)); break;
    case 'pl-new': {
      const name = await askName('New playlist', '', 'Create');
      if (name) {
        const p = newPlaylist(name);
        location.hash = `#/library/playlists/${p.id}`;
        openAddSheet(p.id); // straight on to filling it, as on Spotify
      }
      break;
    }
    case 'pl-create-add': {
      const name = await askName('New playlist', '', 'Create');
      if (name) addToPlaylist(newPlaylist(name), id);
      if ($('#playlist-dialog').open) renderPicker(id);
      break;
    }
    case 'pl-toggle': {
      const p = playlistById(el.dataset.pl);
      if (p?.ids.includes(id)) removeFromPlaylist(p, id, false); else if (p) addToPlaylist(p, id);
      if ($('#playlist-dialog').open) renderPicker(id);
      break;
    }
    case 'pl-add': setTimeout(() => openAddSheet(el.dataset.pl)); break;
    case 'add-tab':
      $('#add-dialog').dataset.tab = el.dataset.tab;
      renderAddList();
      $('#add-body').scrollTop = 0;
      break;
    case 'pl-menu': openPlaylistMenu(el.dataset.pl); break;
    case 'pl-cover-menu': openCoverPicker(el.dataset.pl); break;
    case 'pl-cover': {
      const p = playlistById(el.dataset.pl);
      if (p) { el.dataset.id ? (p.cover = el.dataset.id) : delete p.cover; savePlaylists(); route(); }
      break;
    }
    case 'pl-add-toggle': {
      const p = playlistById(el.dataset.pl);
      if (!p) break;
      const on = !p.ids.includes(id);
      if (on && p.ids.length >= MAX_PL) {
        $('#add-sub').textContent = `A playlist can hold up to ${MAX_PL.toLocaleString()} recordings`;
        break;
      }
      on ? p.ids.push(id) : (p.ids = p.ids.filter(x => x !== id));
      savePlaylists();
      const btn = el.closest('li').querySelector('.add-toggle');
      btn.classList.toggle('in', on);
      btn.setAttribute('aria-pressed', on);
      btn.setAttribute('aria-label', `${on ? 'Remove' : 'Add'} ${S.byId.get(id)?.title || ''}`);
      btn.innerHTML = icon(on ? 'check' : 'plus');
      addSub(p);
      break;
    }
    case 'pl-edit': S.plEdit = S.plEdit === el.dataset.pl ? null : el.dataset.pl; route(); break;
    case 'pl-remove': removeFromPlaylist(playlistById(el.dataset.pl), id); break;
    case 'pl-move': movePlaylistItem(playlistById(el.dataset.pl), id, Number(el.dataset.dir)); break;
    case 'pl-rename': {
      const old = playlistById(el.dataset.pl);
      const name = old && await askName('Rename playlist', old.name, 'Save');
      const p = playlistById(el.dataset.pl); // the current one, in case a sync arrived meanwhile
      if (name && p) { p.name = name; savePlaylists(); route(); }
      break;
    }
    case 'pl-delete': {
      const p = playlistById(el.dataset.pl);
      if (!p || !(await ask(`Delete the playlist “${p.name}”? What’s in it stays in the app.`, 'Delete'))) return;
      S.playlists = S.playlists.filter(x => x.id !== p.id);
      savePlaylists();
      location.hash = '#/library/playlists';
      break;
    }
    case 'lyrics': openLyrics(); break;
    case 'sleep-menu': $('#sleep-dialog').showModal(); break;
    case 'clear-searches': store.set('searches', []); $('#results').innerHTML = searchResults(); break;
    case 'suggest': {
      S.query = el.dataset.q;
      $('#q').value = S.query;
      $('#results').innerHTML = searchResults();
      break;
    }
    case 'remove-all': {
      if (!(await ask('Remove all saved recordings from this device?', 'Remove all'))) return;
      await caches.delete(AUDIO_CACHE);
      await caches.delete(ART_CACHE);
      S.saved.clear();
      route();
      break;
    }
    case 'clear-history': {
      if (!(await ask('Clear your listening history?', 'Clear history'))) return;
      S.history = [];
      S.stats = { seconds: 0, since: Date.now() };
      store.set('history', S.history);
      store.set('stats', S.stats);
      route();
      break;
    }
    case 'install': S.installEvent?.prompt(); S.installEvent = null; break;
    case 'show-install': {
      const box = $('#install');
      if (!box) { location.hash = '#/'; break; }
      box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      box.classList.remove('flash');
      void box.offsetWidth;
      box.classList.add('flash');
      break;
    }
  }
});

$('#lyrics-dialog').addEventListener('close', () => { $('#lyrics-body').innerHTML = ''; });

$('#repeat-dialog').addEventListener('close', e => {
  setRepeat(e.target.returnValue);
  e.target.returnValue = '';
});

$('#sleep-dialog').addEventListener('close', e => {
  const v = e.target.returnValue;
  if (v) setSleep(v);
  e.target.returnValue = '';
});

// Desktop shortcuts: space play/pause, arrows skip, "/" search, Esc closes the player.
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space' && S.current) { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowLeft' && S.current) seekBy(-15);
  else if (e.key === 'ArrowRight' && S.current) seekBy(30);
  else if (e.key === '/') { e.preventDefault(); location.hash = '#/search'; }
  else if (e.key === 'Escape' && !$('#player').hidden) closePlayer();
});

function onConnectivity() {
  $('.offline-pill').hidden = isOnline();
  route();
}
window.addEventListener('online', onConnectivity);
window.addEventListener('offline', onConnectivity);
window.addEventListener('hashchange', route);
// Scrolling the results puts the keyboard away (iPhone), as in Spotify; what was typed stays.
document.addEventListener('touchmove', e => {
  const field = document.activeElement;
  if (field?.matches?.('input[type="search"]') && !field.contains(e.target)) field.blur();
}, { passive: true });
window.addEventListener('pagehide', savePosition);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvent = e; });

/* ---------------- start ---------------- */

// Shows the last recording in the mini player, ready to resume, with the rest of
// the queue it was playing from.
function restoreLast() {
  const last = store.get('last');
  if (S.current || !S.byId.has(last) || location.hash.startsWith('#/play/')) return;
  const saved = store.get('queue', null);
  const ids = (saved?.ids || []).filter(id => S.byId.has(id));
  S.current = last;
  S.queue = ids.includes(last) ? ids : [last];
  S.qi = S.queue.indexOf(last);
  S.order = S.shuffle && saved?.order ? saved.order.filter(id => S.byId.has(id)) : null;
  S.from = ids.includes(last) ? saved?.from || null : null;
  S.foundAt = ids.includes(last) ? saved?.foundAt || null : null;
  updateNowPlaying();
  setPlayingClass();
}

/* ---------------- lectures (password-protected) ---------------- */

// Sacinandana Swami's lectures from the Saranagati Library (owner, 25 Oct 2026): their own
// section, behind a password (worker/lectures.js). They play in the app's player straight
// from the library, so they can't be saved offline or shared as links.
//
// The list (2 MB) is kept on the device, so the page opens at once, even offline. Each
// start asks the server with the kept copy's ETag and downloads it only when it changed;
// a 401 (password changed, or locked here) forgets it.
const LECT_LIST = '/api/lectures';
const LECT_CACHE = 'kirtan-lectures';
let lectLoading = null;
function loadLectures() {
  lectLoading ??= (async () => {
    if (S.lectState !== 'ready') S.lectState = 'loading';
    const cache = 'caches' in window ? await caches.open(LECT_CACHE).catch(() => null) : null;
    const kept = await cache?.match(LECT_LIST).catch(() => null);
    if (kept && S.lectState !== 'ready') {
      const data = await kept.clone().json().catch(() => null);
      if (data) useLectures(data);
    }
    const fresh = refreshLectures(cache, kept?.headers.get('ETag')).then(() => loadRecent(cache));
    if (S.lectState !== 'ready') await fresh; // nothing kept: wait for the network
  })().finally(() => { lectLoading = null; });
  return lectLoading;
}

// The newest lectures, which Cloudflare checks for every 6 hours (worker/recent-lectures.js),
// so one shows here even when the Mac that makes the full list is off (owner, 16 Nov 2026).
// Any the full list doesn't have yet go in at the top; once the full list has them (with their
// transcripts and videos), its copy is the one used.
const LECT_RECENT = '/api/lectures/recent';
let lectRecent = [];
async function loadRecent(cache) {
  if (S.lectState !== 'ready') return;
  const kept = await cache?.match(LECT_RECENT).catch(() => null);
  const etag = kept?.headers.get('ETag');
  const res = await fetch(LECT_RECENT, { credentials: 'same-origin', cache: 'no-store', headers: etag ? { 'If-None-Match': etag } : {} }).catch(() => null);
  let data = null;
  if (res?.ok) {
    data = await res.clone().json().catch(() => null);
    if (data) await cache?.put(LECT_RECENT, res).catch(() => {});
  } else if (kept) data = await kept.json().catch(() => null);
  lectRecent = data?.lectures || [];
  if (mergeRecent()) lecturesChanged();
}
function mergeRecent() {
  const have = new Set(S.lectures.map(t => t.id));
  const extra = lectRecent.filter(l => !have.has(`lec-${l.id}`)).map(lectureTrack);
  if (!extra.length) return false;
  for (const t of extra) {
    S.byId.set(t.id, t);
    S.bySrc.set(t.dl, t);
    if (savedLectures.has(t.dl)) S.saved.add(t.id);
  }
  S.lectures = [...extra, ...S.lectures].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  S.lecturesOld = null;
  lectKeyAt = 0;
  lectKeys();
  return true;
}

async function refreshLectures(cache, etag) {
  const res = await fetch(LECT_LIST, { credentials: 'same-origin', cache: 'no-store', headers: etag ? { 'If-None-Match': etag } : {} }).catch(() => null);
  if (res?.status === 304) return;
  if (res?.status === 401) {
    const was = S.lectState;
    forgetLectures();
    if (was === 'ready') lecturesChanged();
    return;
  }
  const data = res?.ok && await res.clone().json().catch(() => null);
  if (!data) {
    if (S.lectState !== 'ready') S.lectState = 'error';
    return;
  }
  await cache?.put(LECT_LIST, res).catch(() => {});
  const was = S.lectState;
  useLectures(data);
  if (was === 'ready') lecturesChanged();
}

const lectureTrack = l => ({
  id: `lec-${l.id}`, section: 'lecture', type: 'Lecture', artist: 'Sacinandana Swami', title: l.title,
  year: l.year, date: l.date, ref: l.ref, place: l.place, with: l.with, language: l.language, into: l.into,
  src: l.url, dl: `/lecture-audio/${l.url.replace(/^https:\/\/www\.saranagati-library\.net\//, '')}`, external: true,
  duration: l.dur || S.lectDur[`lec-${l.id}`] || 0, size: S.lectBytes[`lec-${l.id}`] || 0, cover: SECTION_ART.Lectures, skey: '', tx: !!l.tx, yt: l.yt,
});
function useLectures({ lectures = [] }) {
  S.lectures = lectures.map(lectureTrack);
  S.lecturesOld = null;
  for (const t of S.lectures) {
    S.byId.set(t.id, t);
    S.bySrc.set(t.dl, t);
    if (savedLectures.has(t.dl)) S.saved.add(t.id);
  }
  S.lectState = 'ready';
  if (!mergeRecent()) { // a newer full list keeps the newest lectures it doesn't have yet
    lectKeyAt = 0;
    lectKeys();
  }
}

// Search keys (each lecture's words in lectNorm's spelling) take ~150 ms for the whole list,
// enough to make a phone stutter as the app opens, so they're made a few hundred at a time
// in quiet moments; a search before they're all made finishes them first.
let lectKeyAt = 0;
function lectKeys(all = false) {
  const list = S.lectures;
  const end = all ? list.length : Math.min(list.length, lectKeyAt + 300);
  for (; lectKeyAt < end; lectKeyAt++) {
    const t = list[lectKeyAt];
    t.skey = lectNorm(`${t.title} ${t.ref} ${t.date} ${t.year} ${t.place} ${t.with} ${t.language} ${t.into || ''}`);
  }
  if (!all && lectKeyAt < list.length) (window.requestIdleCallback || setTimeout)(() => lectKeys());
}

// Oldest first, made when first asked for.
function lecturesOld() {
  const oldest = list => list.slice().sort((a, b) => (a.date > b.date) - (a.date < b.date) || byTitle(a, b));
  return S.lect.dm ? (S.dmOld ??= oldest(S.dm)) : (S.lecturesOld ??= oldest(S.lectures));
}

function forgetLectures() {
  S.lectState = 'locked';
  S.lectures = [];
  lectRecent = [];
  S.lecturesOld = null;
  // Lectures saved on this device go too: nothing would show them any more.
  for (const id of [...S.saved]) if (id.startsWith('lec-')) S.saved.delete(id);
  savedLectures.clear();
  if (!('caches' in window)) return;
  caches.delete(LECT_CACHE).catch(() => {});
  caches.open(AUDIO_CACHE).then(async cache => {
    for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith('/lecture-audio/')) await cache.delete(req);
  }).catch(() => {});
}

// Disciple meetings (owner, 1 Nov 2026): the library's private recordings of Sacinandana Swami's
// meetings with his disciples, as a second tab in Lectures, with the library's own password for
// them (worker/lectures.js). The list is small (~30 KB), so it's simply asked for (with the kept
// copy's ETag) when the app starts on a device that has opened them, or when Lectures is shown.
const DM_LIST = '/api/lectures/dm';
let dmLoading = null;
function loadDm() {
  dmLoading ??= (async () => {
    if (S.dmState !== 'ready') S.dmState = 'loading';
    const cache = 'caches' in window ? await caches.open(LECT_CACHE).catch(() => null) : null;
    const kept = await cache?.match(DM_LIST).catch(() => null);
    const etag = kept?.headers.get('ETag');
    const res = await fetch(DM_LIST, { credentials: 'same-origin', cache: 'no-store', headers: etag ? { 'If-None-Match': etag } : {} }).catch(() => null);
    if (res?.status === 401 || res?.status === 503) {
      if (forgetDm(res.status === 503 ? 'off' : 'locked') === 'ready') lecturesChanged();
      return;
    }
    if (res?.ok) await cache?.put(DM_LIST, res.clone()).catch(() => {});
    // Offline, the copy kept on the device.
    const data = await (res?.ok ? res : res?.status === 304 || !res ? kept : null)?.json().catch(() => null);
    if (data) useDm(data);
    else if (S.dmState !== 'ready') S.dmState = 'error';
  })().finally(() => { dmLoading = null; });
  return dmLoading;
}

function useDm({ lectures = [] }) {
  S.dm = lectures.map(l => ({
    id: `dm-${l.id}`, section: 'lecture', dm: true, type: 'Disciple meeting', artist: 'Sacinandana Swami', title: l.title,
    year: l.year, date: l.date, ref: l.ref, place: l.place, with: l.with, language: l.language, into: l.into,
    src: `/dm-audio/${l.path}`, dl: `/dm-audio/${l.path}`, external: true,
    duration: S.lectDur[`dm-${l.id}`] || 0, size: S.lectBytes[`dm-${l.id}`] || 0, cover: SECTION_ART.Lectures, tx: false,
  }));
  S.dmOld = null;
  for (const t of S.dm) {
    t.skey = lectNorm(`${t.title} ${t.ref} ${t.date} ${t.year} ${t.place} ${t.with} ${t.language} ${t.into || ''}`);
    S.byId.set(t.id, t);
    S.bySrc.set(t.dl, t);
    if (savedLectures.has(t.dl)) S.saved.add(t.id);
  }
  S.dmState = 'ready';
  store.set('dm', true);
}

// Returns the state it was in.
function forgetDm(state = 'locked') {
  const was = S.dmState;
  S.dmState = state;
  S.dm = [];
  S.dmOld = null;
  store.set('dm', false);
  if (state === 'off') lectTab(false);
  // Meetings saved on this device go too.
  for (const id of [...S.saved]) if (id.startsWith('dm-')) S.saved.delete(id);
  for (const path of [...savedLectures]) if (path.startsWith('/dm-audio/')) savedLectures.delete(path);
  if ('caches' in window) {
    caches.open(LECT_CACHE).then(cache => cache.delete(DM_LIST)).catch(() => {});
    caches.open(AUDIO_CACHE).then(async cache => {
      for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith('/dm-audio/')) await cache.delete(req);
    }).catch(() => {});
  }
  return was;
}

// Which list the Lectures page shows: all lectures, or the disciple meetings. Each keeps its own
// search and menus.
function lectTab(dm) {
  if (S.lect.dm === dm) return;
  const { q, year, lang } = S.lect;
  Object.assign(S.lect, S.lectAway, { dm, shown: LECT_PAGE });
  S.lectAway = { q, year, lang };
}

// Lectures saved on this device (paths in the audio cache), found before the list arrives.
const savedLectures = new Set();
const transcriptUrl = id => `/api/lectures/transcript/${id.replace(/^lec-/, '')}`;
// A saved lecture's transcript is kept with it, including one that's made after it was saved.
async function keepTranscript(id) {
  try {
    const res = await fetch(transcriptUrl(id), { credentials: 'same-origin' });
    if (res.ok) await (await caches.open(LECT_CACHE)).put(transcriptUrl(id), res);
  } catch {}
}
async function keepSavedTranscripts() {
  if (!('caches' in window) || !isOnline()) return;
  const cache = await caches.open(LECT_CACHE).catch(() => null);
  for (const t of S.lectures) {
    if (t.tx && S.saved.has(t.id) && !(await cache?.match(transcriptUrl(t.id)))) await keepTranscript(t.id);
  }
}

// Pages that show lectures are drawn again when the list arrives or changes.
function lecturesChanged() {
  const page = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (['', 'lectures', 'library', 'search'].includes(page)) route();
  // The lecture in the player may have just got its transcript (the app had shown the copy of
  // the list kept on the device, from before it was made).
  const t = S.byId.get(S.current);
  if (isLecture(t)) {
    $('#player-tx').hidden = !t.tx;
    $('#player-video').hidden = !t.yt;
  }
}

// Mark as played (or not), from a lecture's ⋯ menu, as in Apple Podcasts.
function setPlayed(id, on) {
  if (on) S.played.add(id); else S.played.delete(id);
  store.set('played', [...S.played]);
  if (on && S.positions[id] && id !== S.current) {
    delete S.positions[id];
    S.posAt[id] = Date.now();
    store.set('positions', S.positions);
    store.set('posAt', S.posAt);
    syncLater();
  }
  if (location.hash.startsWith('#/lectures')) route(); else refreshTrack(id);
}

// Laid out like Apple Podcasts (owner, 25 Oct 2026): the show at the top with Play latest,
// Continue listening cards for lectures part-heard, then one search box with Year and
// Language menus (no wall of year buttons), and episode rows: date, title, details, and a
// play pill that shows time left. More rows load as you scroll.
function lecturesView() {
  const head = `<h1 class="page-title">Lectures</h1>`;
  if (S.lectState === 'unknown' || S.lectState === 'loading') {
    loadLectures().then(() => { if (location.hash.startsWith('#/lectures')) route(); });
    return `${head}<p class="page-sub">Loading…</p>`;
  }
  if (S.lectState === 'error') {
    return `${head}<p class="empty">The lectures need an internet connection. <button class="text-btn" data-action="lect-retry">Try again</button></p>`;
  }
  if (S.lectState === 'locked') {
    return `<div class="lect-show">${lectArt()}<div class="lect-show-text"><h1>Lectures</h1><p class="lect-by">Sacinandana Swami</p>
        <p class="lect-about">Sacinandana Swami's lectures from the Saranagati Library, 1985 to today. This section is private for now.</p></div></div>
      <form class="lect-gate" id="lect-login">
        <label for="lect-pw">Password</label>
        <input id="lect-pw" type="password" autocomplete="current-password" required>
        <button class="btn" type="submit">Open lectures</button>
        <p class="lect-msg" id="lect-msg" role="alert"></p>
      </form>`;
  }
  // Is the server set up for the disciple meetings, and are they open here? Asked once, quietly.
  if (S.dmState === 'unknown') loadDm().then(() => { if (location.hash.startsWith('#/lectures') && !S.lect.dm && S.dmState === 'off') route(); });
  if (S.dmState === 'off') lectTab(false);
  const lang = S.lect.dm ? S.lectAway.lang : S.lect.lang; // the lectures' language, also while the meetings are shown
  const inLang = S.lectures.filter(t => lang === 'All' || t.language === lang);
  const latest = inLang[0];
  S.lists['lectures-latest'] = inLang.map(t => t.id);
  const started = [...S.lectures, ...S.dm].filter(t => S.positions[t.id]).sort((a, b) => (S.posAt[b.id] || 0) - (S.posAt[a.id] || 0)).slice(0, 12);
  S.lists['lectures-continue'] = started.map(t => t.id);
  return `<div class="lect-show">${lectArt()}<div class="lect-show-text"><h1>Lectures</h1><p class="lect-by">Sacinandana Swami</p>
      <p class="lect-about">${S.lectures.length.toLocaleString()} lectures from the Saranagati Library, ${S.lectures.at(-1)?.year} to today.</p>
      ${latest ? `<div class="lect-show-actions"><button class="btn" data-action="play" data-list="lectures-latest" data-id="${latest.id}">${icon('play')}Play latest</button>
        <span class="lect-latest">${esc(lectDate(latest))}${latest.duration ? ` · ${fmtDur(latest.duration)}` : ''}</span></div>` : ''}</div></div>
    ${started.length ? `<section class="lect-section"><h2>Continue listening</h2><div class="lect-cards">${started.map(lectCard).join('')}</div></section>` : ''}
    <section class="lect-section">
      ${S.dmState === 'off' ? '<h2>All lectures</h2>' : `<div class="lect-tabs" role="tablist">
        <button role="tab" aria-selected="${!S.lect.dm}" data-action="lect-tab" data-dm="">All lectures</button>
        <button role="tab" aria-selected="${S.lect.dm}" data-action="lect-tab" data-dm="1">Disciple meetings</button></div>`}
      ${S.lect.dm ? dmPart() : lectFilters(S.lectures, 'Search lectures, verses, years')}
    </section>
    <p class="note">The lectures play from <a href="https://www.saranagati-library.net/" target="_blank" rel="noopener">saranagati-library.net</a>. Tap ${icon('download')} to save one for listening offline. <button class="text-btn" data-action="lect-signout">Lock lectures on this device</button> (removes saved lectures too)${S.lect.dm && S.dmState === 'ready' ? ` · <button class="text-btn" data-action="dm-signout">Lock disciple meetings</button>` : ''}</p>`;
}

// The search box and the Year and Language menus, over the lectures or the disciple meetings.
function lectFilters(list, placeholder) {
  const counts = {};
  for (const t of list) counts[t.language] = (counts[t.language] || 0) + 1;
  const langs = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (S.lect.lang !== 'All' && !counts[S.lect.lang]) S.lect.lang = S.lect.dm ? 'All' : 'English';
  const yearCounts = {};
  for (const t of list) if (S.lect.lang === 'All' || t.language === S.lect.lang) yearCounts[t.year] = (yearCounts[t.year] || 0) + 1;
  const years = Object.keys(yearCounts).map(Number).sort((a, b) => b - a);
  if (S.lect.year !== 'All' && !yearCounts[S.lect.year]) S.lect.year = 'All';
  return `<div class="lect-search">${icon('search')}<input id="lq" type="search" placeholder="${placeholder}" value="${esc(S.lect.q)}" autocomplete="off" enterkeyhint="search">
        <button class="icon-btn" id="lq-clear" data-action="lect-clear" aria-label="Clear search"${S.lect.q ? '' : ' hidden'}>${icon('x')}</button></div>
      <div class="lect-filters">
        <label class="lect-pick">${icon('calendar')}<select id="lyear" aria-label="Year"><option value="All">All years</option>${years.map(y => `<option value="${y}"${String(y) === String(S.lect.year) ? ' selected' : ''}>${y} (${yearCounts[y]})</option>`).join('')}</select></label>
        <label class="lect-pick">${icon('globe')}<select id="llang" aria-label="Language"><option value="All">All languages</option>${langs.map(l => `<option value="${esc(l)}"${l === S.lect.lang ? ' selected' : ''}>${esc(l)} (${counts[l].toLocaleString()})</option>`).join('')}</select></label>
      </div>
      <div id="lect-results">${lectureResults()}</div>`;
}

// The Disciple meetings tab: its password, then the meetings, listed like the lectures.
function dmPart() {
  if (S.dmState === 'unknown' || S.dmState === 'loading') {
    loadDm().then(() => { if (location.hash.startsWith('#/lectures') && S.lect.dm) route(); });
    return `<p class="page-sub">Loading…</p>`;
  }
  if (S.dmState === 'error') {
    return `<p class="empty">The disciple meetings need an internet connection. <button class="text-btn" data-action="dm-retry">Try again</button></p>`;
  }
  if (S.dmState === 'locked') {
    return `<form class="lect-gate" id="dm-login">
        <p class="lect-about">Sacinandana Swami's meetings with his disciples, from the Saranagati Library. They have a password of their own.</p>
        <label for="dm-pw">Password</label>
        <input id="dm-pw" type="password" autocomplete="current-password" required>
        <button class="btn" type="submit">Open disciple meetings</button>
        <p class="lect-msg" id="dm-msg" role="alert"></p>
      </form>`;
  }
  return lectFilters(S.dm, 'Search meetings, places, years');
}

function lectArt() {
  return `<span class="lect-art"><img src="${esc(SECTION_ART.Lectures)}" alt=""></span>`;
}

// Search that forgives spelling: Krishna = Krsna, Chaitanya = Caitanya, Shri = Sri,
// Gour = Gaur; "Bhagavatam 7.7" = SB 7.7, "Gita 2.13" = BG 2.13; "sb7.7" works too.
function lectNorm(s) {
  return norm(s).replace(/[-–—_/'’]+/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').replace(/sh/g, 's').replace(/ch/g, 'c')
    .replace(/ri/g, 'r').replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/ou/g, 'au').replace(/w/g, 'v');
}
// The same for kirtans (audit, 22 Dec 2026: "Sachinandana" found none of 119 recordings, "Gour Krsna" 3 of
// about 100), and a last "a" may be left off or added (Gaura = Gaur, Vrndavana = Vrindavan, Mayapura = Mayapur),
// and Narasimha, Nrsimha and Narashima are one name.
const kirtanNorm = s => lectNorm(s).replace(/\bna?ra?sim+h?a?/g, 'nrsim').replace(/([a-z]{4})a\b/g, '$1');
// As typed, or forgivingly: the plain match keeps half-typed names working ("naras…").
function kirtanMatch(q) {
  const plain = norm(q).split(/\s+/).filter(Boolean), loose = kirtanNorm(q).split(/\s+/).filter(Boolean);
  const all = (words, hay) => words.length > 0 && words.every(w => hay.includes(w));
  return text => all(plain, norm(text)) || all(loose, kirtanNorm(text));
}
// A searched word and the other ways it's written ("gita" also finds BG verses).
// (Written in lectNorm's spelling, since that's what they're compared with: "srimad" is "srmad".)
const LECT_ALSO = Object.fromEntries(Object.entries({
  sb: ['bhagavatam'], bhagavatam: ['sb'], srimad: ['sb', 'bhagavatam'], bg: ['gita'], gita: ['bg'], bhagavad: ['bg', 'gita'],
  cc: ['caritamrta'], caritamrta: ['cc'], noi: ['nectar of instruction'], nod: ['nectar of devotion'],
}).map(([w, also]) => [lectNorm(w), also.map(lectNorm)]));
// A number matches a whole number or the start of a verse ("1" finds "Retreat 1" and SB 1.2.6,
// not every date with a 1 in it); words match anywhere.
function lectWords(q) {
  return lectNorm(q).split(/[\s,;]+/).filter(Boolean).map(w => [w, ...(LECT_ALSO[w] || [])]
    .map(x => (/^\d/.test(x) ? new RegExp(`(^|\\s)${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\d)`) : x)));
}
const lectHit = (t, words) => words.every(alts => alts.some(w => (typeof w === 'string' ? t.skey.includes(w) : w.test(t.skey))));

function lectMatches() {
  const words = lectWords(S.lect.q);
  const inFilters = t => (S.lect.lang === 'All' || t.language === S.lect.lang) && (S.lect.year === 'All' || t.year === Number(S.lect.year));
  const hit = t => lectHit(t, words);
  if (words.length) lectKeys(true);
  const all = S.lect.dm ? S.dm : S.lectures;
  const list = (S.lect.sort === 'old' ? lecturesOld() : all).filter(t => inFilters(t) && hit(t));
  // Nothing in this language or year? Say how many are elsewhere.
  const elsewhere = words.length && !list.length ? all.filter(hit).length : 0;
  return { list, words, elsewhere };
}

const LECT_PAGE = 60;
function lectureResults() {
  const { list, words, elsewhere } = lectMatches();
  S.lists.lectures = list.map(t => t.id); // a lecture plays on through everything listed, not just what's shown
  const noun = S.lect.dm ? 'meeting' : 'lecture';
  if (!list.length) {
    return words.length ? `<p class="empty">No ${noun}s found for “${esc(S.lect.q)}”${S.lect.lang !== 'All' || S.lect.year !== 'All' ? ` in ${[S.lect.year !== 'All' && S.lect.year, S.lect.lang !== 'All' && S.lect.lang].filter(Boolean).join(', ')}` : ''}.
        ${elsewhere ? `<button class="text-btn" data-action="lect-everywhere">Show ${elsewhere} in all years and languages</button>` : 'Try a shorter word.'}</p>` : `<p class="empty">No ${noun}s here.</p>`;
  }
  // Topics with plenty of English lectures (25 Oct 2026: from about 60 to 1,400 each).
  const topics = ['Holy Name', 'Japa', 'Kirtan', 'Srimad-Bhagavatam', 'Bhagavad-gita', 'Radha', 'Caitanya', 'Vrindavan', 'Govardhan', 'Kartik', 'Retreat', 'Prabhupada', 'Vyasa Puja', 'Prayer'];
  const suggest = !S.lect.dm && !words.length && S.lect.year === 'All' && ['English', 'All'].includes(S.lect.lang)
    ? `<div class="lect-suggest">${topics.map(x => `<button class="chip" data-action="lect-topic" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '';
  S.lect.shown = Math.max(S.lect.shown || 0, LECT_PAGE);
  return `${suggest}<div class="lect-count"><span>${list.length.toLocaleString()} ${noun}${list.length === 1 ? '' : 's'}${words.length ? ` for “${esc(S.lect.q)}”` : ''}</span>
      ${list.length > 1 ? `<button class="text-btn" data-action="lect-sort">${S.lect.sort === 'old' ? 'Oldest first' : 'Newest first'}${icon('down')}</button>` : ''}</div>
    <ul class="lect-list" id="lect-list">${list.slice(0, S.lect.shown).map(t => lectureRow(t, words)).join('')}</ul>
    ${list.length > S.lect.shown ? `<div class="lect-sentinel" id="lect-sentinel"><button class="btn ghost" data-action="lect-more">Show more</button></div>` : ''}`;
}

// Marks the searched words in a title (only where the title has them as typed).
function markWords(text, words) {
  let out = esc(text);
  for (const w of words.flat().filter(x => typeof x === 'string' && x.length > 2)) {
    out = out.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>');
  }
  return out;
}

function lectLeft(t) {
  const pos = S.positions[t.id];
  if (!pos) return S.played.has(t.id) ? 'Played' : t.duration ? fmtDur(t.duration) : 'Play';
  return t.duration ? `${fmtDur(Math.max(60, t.duration - pos))} left` : `Resume`;
}

function lectureRow(t, words = []) {
  const playing = S.current === t.id;
  const pos = S.positions[t.id];
  const pct = pos && t.duration ? Math.min(100, Math.round((pos / t.duration) * 100)) : 0;
  const details = [t.title.startsWith(t.ref) ? '' : t.ref, t.place, t.with && `with ${t.with}`, t.into ? `${t.language} → ${t.into}` : t.language !== 'English' && t.language].filter(Boolean).map(esc).join(' · ');
  return `<li class="lect-row${playing ? ' playing' : ''}" data-id="${t.id}">
    <button class="lect-main" data-action="play" data-list="lectures" data-id="${t.id}">
      <span class="lect-date">${esc(lectDate(t))}</span>
      <span class="lect-title">${markWords(t.title, words)}</span>
      ${details ? `<span class="lect-details">${details}</span>` : ''}
    </button>
    <div class="lect-foot"><span class="lect-btns">
      <button class="lect-play${pos ? ' started' : ''}" data-action="play" data-list="lectures" data-id="${t.id}" aria-label="${playing ? 'Playing' : 'Play'} ${esc(t.title)}">
        ${playing ? `<span class="when-playing"><span class="eq"><i></i><i></i><i></i></span>Playing</span><span class="when-paused">${icon('play')}${lectLeft(t)}</span>`
          : `${icon(lectLeft(t) === 'Played' ? 'tick' : 'play')}<span>${lectLeft(t)}</span>`}${pct ? `<i class="lect-bar"><b style="width:${pct}%"></b></i>` : ''}
      </button>
      ${extrasHTML(t)}</span>
      <span class="lect-btns">${dlButton(t)}<button class="icon-btn more" data-action="track-menu" data-id="${t.id}" aria-label="More options">${icon('more')}</button></span>
    </div>
  </li>`;
}

function lectCard(t) {
  const pos = S.positions[t.id];
  const pct = pos && t.duration ? Math.min(100, Math.round((pos / t.duration) * 100)) : 0;
  return `<button class="lect-card" data-action="play" data-list="lectures-continue" data-id="${t.id}">
    <span class="lect-date">${esc(lectDate(t))}</span>
    <span class="lect-title">${esc(t.title)}</span>
    <span class="lect-card-foot">${icon('play')}<span>${lectLeft(t)}</span></span>
    ${pct ? `<i class="lect-bar"><b style="width:${pct}%"></b></i>` : ''}
  </button>`;
}

// More rows appear as you scroll near the end of the list.
let lectObserver = null;
function watchLectureList() {
  lectObserver?.disconnect();
  const sentinel = $('#lect-sentinel');
  if (!sentinel || !('IntersectionObserver' in window)) return;
  lectObserver = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) showMoreLectures(); }, { rootMargin: '600px' });
  lectObserver.observe(sentinel);
}
function showMoreLectures() {
  const { list, words } = lectMatches();
  const from = S.lect.shown;
  S.lect.shown += LECT_PAGE;
  $('#lect-list')?.insertAdjacentHTML('beforeend', list.slice(from, S.lect.shown).map(t => lectureRow(t, words)).join(''));
  if (S.lect.shown >= list.length) { lectObserver?.disconnect(); $('#lect-sentinel')?.remove(); }
}

/* ---------------- lecture transcripts ---------------- */

// A lecture's AI transcript (tools/transcribe.mjs, owner's test 26 Oct 2026), like Apple
// Podcasts': it follows along as he speaks (the paragraph being spoken is brighter, its line
// highlighted and kept in view), a tap on any line plays from there, and it can be searched.
// Scrolling it yourself stops it following until "Back to now".
const tx = { id: null, segs: [], at: -1, follow: true, hits: [], hit: -1 };

async function openTranscript(id) {
  const t = S.byId.get(id);
  if (!t?.tx) return;
  Object.assign(tx, { id, segs: [], at: -1, follow: true, hits: [], hit: -1 });
  $('#tx-title').textContent = t.title;
  $('#tx-sub').textContent = `Transcript · ${lectDate(t)}`;
  $('#tx-q').value = '';
  $('#tx-count').textContent = '';
  $('#tx-prev').hidden = $('#tx-next').hidden = $('#tx-now').hidden = true;
  $('#tx-body').innerHTML = '<p class="tx-load">Loading the transcript…</p>';
  txControls();
  if (!$('#transcript-dialog').open) $('#transcript-dialog').showModal();
  // Online it's fetched fresh; a saved lecture's copy is used when there's no connection.
  const data = await fetch(transcriptUrl(id), { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    || ('caches' in window ? await caches.open(LECT_CACHE).then(c => c.match(transcriptUrl(id))).then(r => r?.json()).catch(() => null) : null);
  if (tx.id !== id) return; // another one was opened meanwhile
  if (!data?.segments) {
    $('#tx-body').innerHTML = `<p class="tx-load">${isOnline() ? 'The transcript couldn’t be loaded. Please try again.' : 'The transcript needs an internet connection.'}</p>`;
    return;
  }
  tx.segs = data.segments;
  renderTranscript();
  followTranscript(true);
}

// Lines are grouped into paragraphs at pauses (or after a few sentences), each with its time.
function renderTranscript() {
  let html = '', para = '', from = 0, chars = 0;
  const close = () => {
    if (para) html += `<p class="tx-p"><span class="tx-at">${fmtClock(from)}</span>${para}</p>`;
    para = '';
    chars = 0;
  };
  tx.segs.forEach(([start, , text], i) => {
    const before = tx.segs[i - 1];
    if (para && (start - before[1] > 1.5 || (chars > 420 && /[.?!]$/.test(before[2])))) close();
    if (!para) from = start;
    para += `<span class="tx-s" data-i="${i}">${esc(text)} </span>`;
    chars += text.length;
  });
  close();
  $('#tx-body').innerHTML = `${html}<p class="tx-note">Transcribed automatically by AI (Whisper), so expect some mistakes, especially in Sanskrit words and names.</p>`;
}

// Play, back 15 and forward 30 for the lecture playing; another lecture's transcript offers to play it.
function txControls() {
  $('#tx-controls').innerHTML = tx.id === S.current
    ? `<button class="icon-btn" data-action="back15" aria-label="Back 15 seconds">${icon('back')}</button>
      <button class="q-play" data-action="toggle" aria-label="${audio.paused ? 'Play' : 'Pause'}">${icon('play', 'i-play')}${icon('pause', 'i-pause')}</button>
      <button class="icon-btn" data-action="fwd30" aria-label="Forward 30 seconds">${icon('fwd')}</button>`
    : `<button class="btn" data-action="tx-play">${icon('play')}Play this lecture</button>`;
}

// The line at this moment: the last one that has started.
function txIndexAt(sec) {
  let lo = 0, hi = tx.segs.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tx.segs[mid][0] <= sec + 0.25) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}

let txAutoScroll = 0;
function followTranscript(jump = false) {
  if (!tx.segs.length || tx.id !== S.current) return;
  const i = txIndexAt(audio.currentTime);
  if (i === tx.at && !jump) return;
  const body = $('#tx-body');
  body.querySelector('.tx-s.now')?.classList.remove('now');
  body.querySelector('.tx-p.on')?.classList.remove('on');
  tx.at = i;
  const line = i >= 0 && body.querySelector(`.tx-s[data-i="${i}"]`);
  if (!line) return;
  line.classList.add('now');
  line.parentElement.classList.add('on');
  if (tx.follow) {
    txAutoScroll = Date.now();
    line.scrollIntoView({ block: 'center', behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

function txFollow(on) {
  tx.follow = on;
  $('#tx-now').hidden = on || tx.id !== S.current;
  if (on) followTranscript(true);
}

// Scrolling by hand (not our own smooth scroll) stops following.
for (const ev of ['wheel', 'touchmove']) $('#tx-body').addEventListener(ev, () => { if (tx.follow) txFollow(false); }, { passive: true });
audio.addEventListener('timeupdate', () => { if ($('#transcript-dialog').open) followTranscript(); });
audio.addEventListener('seeked', () => { if ($('#transcript-dialog').open) followTranscript(); });

// A tap on a line plays from there.
$('#tx-body').addEventListener('click', e => {
  const line = e.target.closest('.tx-s');
  if (!line || window.getSelection()?.toString()) return;
  const at = tx.segs[line.dataset.i][0];
  if (tx.id === S.current && audio.src) {
    seekTo(at);
    if (audio.paused) audio.play().catch(() => {});
  } else {
    startList(S.lists.lectures?.includes(tx.id) ? S.lists.lectures : [tx.id], tx.id);
    load(tx.id, { at });
    txControls();
  }
  txFollow(true);
});

// Search inside the transcript: matches are marked, ↑/↓ (or Enter) step through them.
$('#tx-q').addEventListener('input', () => findInTranscript());
$('#tx-q').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  stepFind(e.shiftKey ? -1 : 1);
});
function findInTranscript() {
  const q = norm($('#tx-q').value.trim());
  const body = $('#tx-body');
  for (const line of body.querySelectorAll('.tx-s.found')) {
    line.classList.remove('found');
    line.textContent = `${tx.segs[line.dataset.i][2]} `;
  }
  tx.hits = [];
  tx.hit = -1;
  if (q.length > 1) tx.segs.forEach(([, , text], i) => { if (norm(text).includes(q)) tx.hits.push(i); });
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
  for (const i of tx.hits) {
    const line = body.querySelector(`.tx-s[data-i="${i}"]`);
    line.classList.add('found');
    line.innerHTML = `${esc(tx.segs[i][2]).replace(re, m => `<mark>${m}</mark>`)} `;
  }
  $('#tx-count').textContent = q.length < 2 ? '' : tx.hits.length ? '' : 'Not found';
  $('#tx-prev').hidden = $('#tx-next').hidden = !tx.hits.length;
  if (tx.hits.length) stepFind(1);
}
function stepFind(dir) {
  if (!tx.hits.length) return;
  tx.hit = (tx.hit + dir + tx.hits.length) % tx.hits.length;
  const body = $('#tx-body');
  body.querySelector('mark.here')?.classList.remove('here');
  const line = body.querySelector(`.tx-s[data-i="${tx.hits[tx.hit]}"]`);
  line.querySelector('mark')?.classList.add('here');
  if (tx.follow) txFollow(false);
  line.scrollIntoView({ block: 'center', behavior: 'smooth' });
  $('#tx-count').textContent = `${tx.hit + 1} of ${tx.hits.length}`;
}

// The Disciple meetings password.
document.addEventListener('submit', async e => {
  if (e.target.id !== 'dm-login') return;
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  $('#dm-msg').textContent = '';
  const res = await fetch('/api/lectures/dm/login', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: $('#dm-pw').value }),
  }).catch(() => null);
  btn.disabled = false;
  if (!res?.ok) {
    $('#dm-msg').textContent = res ? (await res.json().catch(() => ({}))).error || 'That didn’t work.' : 'No connection.';
    return;
  }
  S.dmState = 'unknown';
  await loadDm();
  route();
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'lect-login') return;
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  $('#lect-msg').textContent = '';
  const res = await fetch('/api/lectures/login', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: $('#lect-pw').value }),
  }).catch(() => null);
  btn.disabled = false;
  if (!res?.ok) {
    $('#lect-msg').textContent = res ? (await res.json().catch(() => ({}))).error || 'That didn’t work.' : 'No connection.';
    return;
  }
  S.lectState = 'unknown';
  await loadLectures();
  route();
});

(async function start() {
  // A shared link (/k/<id>) opens that kirtan in the player.
  const shared = /^\/k\/([A-Za-z0-9_-]+)/.exec(location.pathname);
  if (shared) history.replaceState(null, '', `/#/play/${shared[1]}`);
  await loadData();
  plShape = new Map(S.playlists.map(p => [p.id, shapeOf(p)])); // so the next save only marks real changes
  $('.offline-pill').hidden = isOnline();

  restoreLast();
  route();
  // Lectures load in the background on a device that has the password (from the copy kept
  // on it, then checked online), so a lecture in Favourites, History or the mini player shows up there too.
  loadLectures().then(() => {
    if (S.lectState !== 'ready') return;
    restoreLast();
    lecturesChanged();
    setTimeout(keepSavedTranscripts, 5000);
  });
  // …and the disciple meetings, on a device that has opened them.
  if (store.get('dm', false)) {
    loadDm().then(() => {
      if (S.dmState !== 'ready') return;
      restoreLast();
      lecturesChanged();
    });
  }
  setPlayingClass();
  accountStart();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  // Opened from a stored copy (a slow connection)? Catch up once the network answers.
  setTimeout(checkForUpdate, 6000);
})();
