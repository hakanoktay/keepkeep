// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
// The Downloads view: every post and story KeepKeep downloaded (newest first),
// from its record in IndexedDB (downloads-db.js; the service worker writes it
// and says "downloads-changed"). A card opens the side panel (post-panel.js:
// Download again, Save to Media). On top: the "Skip files downloaded before"
// switch and Forget. This is a history, not a collection: no lists, no
// dragging; Save to Media puts a post in the collection.
(() => {
  const { el, icon, view, state } = KeepKeepApp;
  let records = []; // newest first
  let failures = []; // what couldn't be downloaded, newest first
  let missed = null;
  const trying = new Map(); // id → when "Try again" was clicked
  let grid = null, empty = null, countLine = null, q = '';

  const { plural } = KeepKeep;

  async function load() {
    records = (await KeepKeepDownloads.posts().catch(() => [])).sort((a, b) => b.at - a.at);
    failures = (await KeepKeepDownloads.failures().catch(() => [])).sort((a, b) => b.at - a.at);
    state.downloads = records.length;
    KeepKeepApp.renderNav();
    paint();
  }

  function card(r) {
    const story = r.type === 'story' || r.type === 'highlight';
    return el('div', { class: 'card download', 'data-key': 'd:' + r.key },
      el('div', { class: 'thumb' },
        el('div', { class: 'preview' }, r.thumb ? el('img', { src: r.thumb, alt: '', loading: 'lazy', draggable: 'false' }) : el('div', { class: 'placeholder', text: 'No preview' })),
        story ? el('span', { class: 'type' }, icon('story'), 'Story') : null),
      el('div', { class: 'meta' },
        el('div', { class: 'row' },
          el('span', { class: 'owner' + (r.username ? '' : ' unknown'), text: r.username ? '@' + r.username : 'Owner not found' }),
          el('span', { class: 'date', text: KeepKeepApp.when(r.at) })),
        el('span', { class: 'files', text: plural(r.files, 'file') })));
  }

  const shown = () => records.filter((r) => !q || (r.username || '').includes(q.toLowerCase().replace(/^@/, '')));

  // "Not downloaded": which one, why, and Try again. Shown only when there is
  // something in it; a line leaves by itself once it is downloaded.
  const KINDS = { post: 'Post', story: 'Story', 'highlight-story': 'Story in a highlight', stories: 'All stories', highlight: 'Highlight' };
  const WHY = {
    limit: 'Instagram asked for a pause (too many requests). Try again later.',
    login: "Instagram refused it. Check that you're signed in and can see it.",
    gone: "Instagram can't find it. It may have been deleted.",
    network: 'The connection was lost.',
    file: "Instagram didn't send the file.",
    disk: "Chrome couldn't save the file. Is there space on your disk?",
    other: "It didn't work this time.",
  };
  const RETRY_WAIT = 60_000; // no answer for this long (stopped, tab closed): can be tried again
  const isTrying = (f) => { const t = trying.get(f.id); return t > f.at && Date.now() - t < RETRY_WAIT; };

  async function tryAgain(list) {
    const now = Date.now();
    for (const f of list) trying.set(f.id, now);
    paintMissed();
    if (await KeepKeepApp.retryDownloads(list)) setTimeout(paintMissed, RETRY_WAIT + 100);
    else { for (const f of list) trying.delete(f.id); paintMissed(); }
  }

  function missedRow(f) {
    const busy = isTrying(f);
    const name = f.username ? '@' + f.username : KINDS[f.kind] || 'Post';
    return el('li', { 'data-id': f.id },
      f.thumb ? el('img', { src: f.thumb, alt: '' }) : el('span', { class: 'no-pic' }, icon(f.kind === 'post' ? 'post' : 'story')),
      el('div', { class: 'what' },
        el('div', { class: 'who' }, el('a', { href: f.url, target: '_blank', rel: 'noopener', title: 'Open on Instagram', text: name }),
          el('span', { text: [f.username && KINDS[f.kind], KeepKeepApp.when(f.at), f.tries > 1 && `tried ${f.tries} times`].filter(Boolean).join(' · ') })),
        el('div', { class: 'why', text: WHY[f.reason] || WHY.other })),
      el('button', { type: 'button', class: 'btn retry', disabled: busy, onclick: () => tryAgain([f]) }, busy ? 'Trying…' : 'Try again'),
      el('button', { type: 'button', class: 'drop', title: 'Remove from this list', 'aria-label': `Remove ${name} from this list`,
        onclick: async () => { await KeepKeepDownloads.forgetFailure(f.id); load(); } }, icon('close')));
  }

  function paintMissed() {
    if (!missed?.isConnected) return;
    missed.hidden = !failures.length;
    if (!failures.length) return missed.replaceChildren();
    const idle = failures.filter((f) => !isTrying(f));
    missed.replaceChildren(
      el('div', { class: 'missed-head' }, el('h2', { text: `Not downloaded (${failures.length})` }),
        failures.length > 1 ? el('button', { type: 'button', class: 'btn primary', id: 'retry-all', disabled: !idle.length, onclick: () => tryAgain(idle) }, 'Try all again') : null,
        failures.length > 1 ? el('button', { type: 'button', class: 'link-btn', id: 'clear-missed', onclick: async () => { await KeepKeepDownloads.forgetFailures(); load(); } }, 'Clear') : null),
      el('ul', {}, failures.map(missedRow)));
  }

  function paint() {
    paintMissed();
    if (!grid?.isConnected) return;
    const list = shown();
    grid.replaceChildren(...list.map(card));
    empty.hidden = list.length > 0;
    empty.textContent = records.length ? 'Nothing matches.' : 'Nothing downloaded yet. Posts and stories you download appear here.';
    countLine.textContent = records.length ? `${records.length} downloaded` : '';
    KeepKeepApp.emit('downloads');
  }

  // What KeepKeep can't do here, said up front so a limit isn't taken for a bug
  // (specs/2026-10-28-no-duplicate-downloads.md): a card under the toolbar's
  // "Good to know" button, open by itself on the first visit only (remembered
  // in this browser); outside click or Escape closes it.
  const SEEN = 'keepkeep.downloads.goodToKnow.seen';
  const LIMITS = [
    ["KeepKeep can't see your Downloads folder.", "Chrome doesn't let extensions look at your files, so KeepKeep remembers what it downloaded, not what is still there. A file you deleted, moved or renamed still counts as downloaded: open it here and use Download again."],
    ['Only downloads from this version on are listed.', 'What you downloaded earlier is still in your folder, just not in this list.'],
    ['This list stays in this browser.', "It isn't part of Backup and doesn't move to another computer. Clearing this list, or removing KeepKeep, empties it; your files stay."],
    ['A post removed from Instagram is gone.', "If its owner deletes it or hides it from you, it can't be downloaded again; the files you already have stay yours."],
  ];
  // Cards under a toolbar button (Good to know, the switch's "?"): one open at
  // a time; outside click or Escape closes them.
  let pops = []; // [{ btn, card, onClose }]
  function showPop(p, open) {
    for (const o of pops) if (o !== p && !o.card.hidden) showPop(o, false);
    p.card.hidden = !open;
    p.btn.setAttribute('aria-expanded', String(open));
    if (!open) p.onClose?.();
  }
  function pop(btn, card, onClose) {
    const p = { btn, card, onClose };
    btn.addEventListener('click', () => showPop(p, card.hidden));
    pops.push(p);
    return p;
  }
  document.addEventListener('pointerdown', (e) => {
    for (const p of pops) if (!p.card.hidden && !p.card.contains(e.target) && !p.btn.contains(e.target)) showPop(p, false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const p of pops) if (!p.card.hidden) showPop(p, false); });

  function controls() {
    const forget = el('div', { class: 'forget' });
    const ask = () => forget.replaceChildren(
      el('span', { text: "Clear KeepKeep's list? Your files stay." }),
      el('button', { type: 'button', class: 'btn danger', id: 'forget-yes', onclick: async () => { await KeepKeepDownloads.forget(); idle(); load(); } }, 'Clear'),
      el('button', { type: 'button', class: 'btn quiet', onclick: idle }, 'Cancel'));
    const idle = () => forget.replaceChildren(countLine,
      el('button', { type: 'button', class: 'link-btn', id: 'forget', onclick: ask }, 'Clear this list'));
    idle();
    return el('div', { class: 'downloads-title' }, el('h1', { text: 'Downloads' }), forget);
  }

  function toolbar() {
    pops = [];
    const skip = el('input', { type: 'checkbox', id: 'skip-downloaded', onchange: (e) => chrome.storage.local.set({ skipDownloaded: e.target.checked }) });
    KeepKeepSettings.get().then(({ skipDownloaded }) => { skip.checked = skipDownloaded; });
    const helpBtn = el('button', { type: 'button', class: 'help', id: 'skip-help-btn', 'aria-label': 'What does this do?', 'aria-expanded': 'false', 'aria-controls': 'skip-help', text: '?' });
    const help = el('div', { class: 'pop-card skip-help', id: 'skip-help', role: 'note', hidden: true },
      el('b', { text: 'Skip files downloaded before' }),
      "KeepKeep remembers what it downloaded and doesn't save it again, so your folder gets no copies. \"Download again\" always saves it anyway.");
    pop(helpBtn, help);
    const noteBtn = el('button', { type: 'button', class: 'chip', id: 'good-to-know-btn', 'aria-expanded': 'false', 'aria-controls': 'good-to-know' }, icon('about'), 'Good to know');
    const note = el('div', { class: 'pop-card good-to-know', id: 'good-to-know', role: 'note', hidden: true },
      el('ul', {}, ...LIMITS.map(([head, text]) => el('li', {}, el('b', { text: head }), ' ', text))));
    const p = pop(noteBtn, note, () => { try { localStorage.setItem(SEEN, '1'); } catch {} });
    let seen = false;
    try { seen = localStorage.getItem(SEEN) === '1'; } catch {}
    // Not over the list of what couldn't be downloaded: that comes first.
    if (!seen) KeepKeepDownloads.failures().catch(() => []).then((f) => { if (!f.length && note.isConnected) showPop(p, true); });
    return el('div', { class: 'toolbar downloads-toolbar' },
      el('label', { class: 'search' }, icon('search'),
        el('input', { id: 'search', type: 'search', placeholder: 'Search owner', value: q, autocomplete: 'off',
          oninput: (e) => { q = e.target.value.trim(); paint(); } })),
      el('div', { class: 'tools' },
        el('div', { class: 'anchor' },
          el('div', { class: 'chip skip-toggle' },
            el('label', {}, skip, 'Skip downloaded before'),
            helpBtn),
          help),
        noteBtn),
      note);
  }

  view({
    id: 'downloads', title: 'Downloads', nav: 'main', icon: 'download', full: false,
    render(main) {
      grid = el('div', { class: 'grid' });
      empty = el('p', { class: 'empty', hidden: true });
      countLine = el('span', { class: 'count-line' });
      // A card opens the side panel; ⌘ / Ctrl / Shift-click opens Instagram in a new tab.
      grid.addEventListener('click', (e) => {
        const c = e.target.closest('.card[data-key]');
        if (!c) return;
        const r = find(c.dataset.key);
        if (e.metaKey || e.ctrlKey || e.shiftKey) { if (r) window.open(r.url, '_blank', 'noopener'); return; }
        KeepKeepApp.saved.openItem?.(c.dataset.key);
      });
      missed = el('section', { class: 'missed', hidden: true, 'aria-label': 'Not downloaded' });
      main.append(controls(), toolbar(), missed, grid, empty);
      load();
    },
  });

  const find = (key) => records.find((r) => 'd:' + r.key === key) || null;
  // For the side panel: a record by its key ("d:<post key>"), and the order of the grid.
  KeepKeepApp.downloads = { find, keys: () => shown().map((r) => 'd:' + r.key) };

  chrome.runtime.onMessage.addListener((msg) => { if (msg?.type === 'downloads-changed') load(); });
  load(); // the sidebar's count
})();
