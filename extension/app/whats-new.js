// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
// What's new: shown once after an update that has notes. This file also runs
// in the service worker (background.js imports it), so the decision code has
// no DOM; the view is registered only when the app page is there.
// Notes by the version that brought them; its patches (1.1.1, …) show them too.
// `title` / `lead`: the headline, the biggest novelty; `points`: what it can do
// ([title, text]), under its preview. `cards`: the other novelties, { icon, title, text, link: [href, text] }.
// `more`: smaller things, one line each. Only what is really new since the
// version before, in the words of documentation/.
const WHATS_NEW = {
  '1.1.0': {
    title: ['KeepKeep now has ', 'its own page'],
    lead: 'Until now, everything you saved lived in the small popup. Now it opens in a full tab, with room for all of it.',
    points: [
      ['See it all', 'Posts, reels, stories and profiles in big grids, with your lists beside them.'],
      ['Find it fast', 'Search, and filter by type, account, list or when you saved it.'],
      ['Do many at once', 'Select as many as you like: add to a list, download or remove. Or drag them onto a list.'],
      ['Open it right there', 'Click a post to see it at the side, with its caption, without leaving your grid.'],
    ],
    cards: [
      { icon: 'story', title: 'One story, or all of them', text: 'A story now has two download buttons. The single arrow saves only the story you are watching; the one below it saves them all. Highlights too.' },
      { icon: 'check', title: 'No more copies', text: 'KeepKeep remembers what it downloads from now on, and skips it the next time. Download again is always one click away.' },
      { icon: 'video', title: 'Videos up to 1080p', text: 'Pick Original or Best to get more than 720p. Standard stays the default: instant, and it opens everywhere.', link: ['#settings', 'Choose in Settings'] },
      { icon: 'album', title: 'Just the one on screen', text: 'In an album, Shift-click Download, or press D over the post, to save only the photo or video you are looking at.' },
      { icon: 'download', title: 'Downloads you can stop', text: 'One card shows every file. Stop and Resume as you like. Anything that fails waits in Downloads, with Try again.', link: ['#downloads', 'See Downloads'] },
      { icon: 'upload', title: 'Backup', text: 'Keep everything you saved in one file, or move it to another computer.', link: ['#settings', 'Make a backup'] },
    ],
    more: [
      'Save and download highlights.',
      'Put your lists in your own order by dragging them.',
      'Removed something by mistake? Undo brings it back, in the popup too.',
      "KeepKeep's save button is now on videos in Explore and on a profile's Reels tab too.",
    ],
  },
};

function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? ''));
  return m ? [+m[1], +m[2], +m[3]] : null;
}

// The version whose notes belong to `version`: the newest one with the same
// major and minor, not above it. Someone who updates from 1.0.0 straight to
// 1.1.1 still sees what 1.1.0 brought. null: no notes.
function notesVersion(version) {
  const v = parseVersion(version);
  if (!v) return null;
  return Object.keys(WHATS_NEW).filter((k) => {
    const n = parseVersion(k);
    return n && n[0] === v[0] && n[1] === v[1] && n[2] <= v[2];
  }).sort((a, b) => parseVersion(b)[2] - parseVersion(a)[2])[0] || null;
}

// True only if the current version has notes and its major or minor is higher
// than the previous one (patch-only updates, equal versions and downgrades: no).
function shouldShowWhatsNew(previous, current) {
  if (!notesVersion(current)) return false;
  const p = parseVersion(previous), c = parseVersion(current);
  if (!p || !c) return false;
  return c[0] > p[0] || (c[0] === p[0] && c[1] > p[1]);
}

// Which page to open after chrome.runtime.onInstalled, or null.
function pagesToOpen({ reason, previousVersion }, version) {
  if (reason === 'install') return 'app.html#welcome';
  if (reason === 'update' && shouldShowWhatsNew(previousVersion, version)) return 'app.html#whats-new';
  return null;
}

if (typeof KeepKeepApp !== 'undefined') {
  (() => {
    const { el, icon, view, state } = KeepKeepApp;
    const { plural } = KeepKeep;

    // The notes of the current version, or the newest ones (viewable before a version bump).
    function pick() {
      const version = notesVersion(chrome.runtime.getManifest().version)
        || Object.keys(WHATS_NEW).sort((a, b) => { const x = parseVersion(a), y = parseVersion(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }).pop();
      return [version, WHATS_NEW[version]];
    }

    // The new page in small, with the user's own latest saves and lists in it
    // (the pictures already stored), in full rows. With less than a row, sample
    // pictures (images/sample, public domain) and no counts: never empty boxes.
    const ROW = 5, SAMPLES = 10;
    function preview() {
      const { media, profiles, lists } = state;
      const own = media.filter((m) => m.thumb).map((m) => m.thumb);
      const sample = own.length < ROW;
      const pics = sample ? Array.from({ length: SAMPLES }, (_, i) => `images/sample/${i + 1}.jpg`) : own.slice(0, own.length < 2 * ROW ? ROW : 2 * ROW);
      const row = (name, text, n, on) => el('span', { class: 'row' + (on ? ' on' : '') }, icon(name), el('span', { class: 'name', text }), n ? el('span', { class: 'n', text: String(n) }) : null);
      const count = (list) => (sample ? 0 : list.length);
      const listed = lists.filter((l) => l.kind === 'm').slice(0, 4).map((l) => l.name);
      const mine = sample && !listed.length ? ['Nature', 'Travel', 'Ideas'] : listed;
      return el('a', { class: 'preview-window', href: '#media', 'aria-label': 'Open KeepKeep' },
        el('span', { class: 'side', 'aria-hidden': 'true' },
          el('span', { class: 'logo' }, el('img', { src: 'icons/logo.svg', alt: '' }), 'KeepKeep'),
          row('media', 'Media', count(media), true), row('profiles', 'Profiles', count(profiles)), row('download', 'Downloads'),
          mine.length ? el('span', { class: 'title', text: 'Media lists' }) : null,
          mine.map((l) => el('span', { class: 'row list' }, el('span', { class: 'name', text: l })))),
        el('span', { class: 'page', 'aria-hidden': 'true' },
          el('span', { class: 'heading', text: 'Media' }),
          el('span', { class: 'tools' }, el('span', { class: 'find' }, icon('search'), 'Search owner or list'), el('span', { text: 'All types' }), el('span', { text: 'All owners' })),
          el('span', { class: 'tiles' }, pics.map((src) => el('img', { src, alt: '' })))));
    }

    // Said only when something is saved: an update visibly lost nothing.
    function yours() {
      const { media, profiles, lists } = state;
      if (!media.length && !profiles.length) return null;
      const counts = [media.length && plural(media.length, 'post'), profiles.length && plural(profiles.length, 'profile'), lists.length && plural(lists.length, 'list')].filter(Boolean);
      const text = counts.length > 1 ? counts.slice(0, -1).join(', ') + ' and ' + counts.at(-1) : counts[0];
      return el('p', { class: 'yours' }, el('b', { text }), ' already there, waiting for you.');
    }

    function card({ icon: name, title, text, link }) {
      return el('li', { class: 'new-card' }, el('span', { class: 'badge' }, icon(name)),
        el('h2', { text: title }), el('p', { text }),
        link ? el('a', { href: link[0], text: link[1] }) : null);
    }

    function render(main) {
      const [version, { title, lead, points, cards, more }] = pick();
      main.append(el('div', { class: 'welcome whats-new' },
        el('div', { class: 'brand' }, el('img', { src: 'icons/logo.svg', alt: '', width: 40, height: 40 }), el('span', { text: 'KeepKeep' }),
          el('span', { class: 'version', text: `What's new in ${version}` })),
        el('h1', {}, title[0], el('em', { text: title[1] })),
        el('p', { class: 'lead', text: lead }),
        el('div', { class: 'actions' }, el('a', { class: 'cta go', href: '#media', text: 'Open KeepKeep' }),
          el('span', { class: 'hint' }, "Any time: KeepKeep's icon in the toolbar, then ", el('b', { text: 'Open KeepKeep' }), '.')),
        preview(),
        yours(),
        el('ul', { class: 'points' }, points.map(([head, text]) => el('li', {}, el('b', { text: head }), el('span', { text })))),
        el('h2', { class: 'section', text: "And there's more" }),
        el('ul', { class: 'cards' }, cards.map(card)),
        el('section', { class: 'more' }, el('h2', { text: 'Also new' }), el('ul', {}, more.map((text) => el('li', { text })))),
        el('section', { class: 'trust', 'aria-label': 'Privacy' }, KeepKeepApp.trustTags(), el('p', { text: KeepKeepApp.TRUST_LINE }))));
    }

    view({ id: 'whats-new', title: "What's new", nav: null, full: true, render });
  })();
}
