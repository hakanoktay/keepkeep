// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
const TYPE_LABELS = {
  photo: 'Photo', album: 'Album', video: 'Video', reel: 'Reel', story: 'Story', post: 'Post',
  'story-video': 'Story', 'story-photo': 'Story', highlight: 'Highlight',
};
const TYPE_ICONS = { reel: 'reel', album: 'album', video: 'video', story: 'video', 'story-video': 'video', 'story-photo': 'video', highlight: 'video' };

const ICONS = {
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  tagFilled: '<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M2 12.4V4a2 2 0 0 1 2-2h8.4l9.6 9.6a1.2 1.2 0 0 1 0 1.7l-8.7 8.7a1.2 1.2 0 0 1-1.7 0zM7.5 5.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>',
  // Media type glyphs, shown in the corner of thumbnails as on Instagram's grids.
  reel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><path d="M2.5 8h19M9 2.5l3 5.5M15 2.5l3 5.5"/><path d="M10 11.5v6l5-3z" fill="currentColor"/></svg>',
  album: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 3h11a3 3 0 0 1 3 3v11h-2V6a1 1 0 0 0-1-1H7z"/><rect x="3" y="7" width="14" height="14" rx="2.5"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
  personAdd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 12.5-4.3"/><path d="M19 14v6M16 17h6"/></svg>',
  personCheck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4" fill="currentColor"/><path d="M3 21a7 7 0 0 1 12.5-4.3" fill="currentColor"/><path d="M15.5 18l2.5 2.5 4.5-5"/></svg>',
  mediaAdd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="13" height="13" rx="3"/><circle cx="6.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><path d="M2.5 13.5l3.5-3.5 5.5 5.5"/><path d="M19 14.5v7M15.5 18h7"/></svg>',
  mediaCheck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M5 2h7a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4zM6.5 5.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM3 13.3v.2A1.5 1.5 0 0 0 4.5 15h6.3l-4.8-4.8z"/><path d="M15.5 18.5l2.5 2.5 4.5-5"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v12M7 10.5l5 5 5-5"/><path d="M4 16.5v2a2.5 2.5 0 0 0 2.5 2.5h11a2.5 2.5 0 0 0 2.5-2.5v-2"/></svg>',
  personRemove: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 12.5-4.3"/><path d="M16 17h6"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
};

const $ = (sel) => document.querySelector(sel);

function icon(name) {
  const span = document.createElement('span');
  span.className = 'i';
  span.innerHTML = ICONS[name];
  return span;
}
let state = { profiles: [], media: [], users: {}, lists: [] };
let activeTab = 'profiles';
let activeList = null; // list id, or null for all
let filterUser = null;
let picker = null; // { recordKey, anchor } while the list picker is open

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

// Profile pictures are links to the profile, so right-click → "Open link in new tab" works.
function avatar(username, size) {
  const cls = 'avatar' + (size === 'tiny' ? ' tiny' : size ? ' small' : '');
  const pic = state.users[username]?.pic;
  const img = pic ? el('img', { class: cls, src: pic, alt: '' }) : el('span', { class: cls }, (username || '?')[0]);
  return el('a', { class: 'avatar-link', href: KeepKeep.profileUrl(username), target: '_blank', title: `Open @${username} on Instagram` }, img);
}

function profileLink(username) {
  return el('a', { href: KeepKeep.profileUrl(username), target: '_blank' }, '@' + username);
}

const inActiveList = (record) => !activeList || record.lists?.includes(activeList);
const visibleProfiles = () => state.profiles.filter(inActiveList);
const visibleMedia = () =>
  state.media.filter((m) => inActiveList(m) && (!filterUser || m.username === filterUser));

// Button that opens the list picker for a record; highlighted when the record is in any list.
function listButton(recordKey, record, extraClass = '') {
  const names = (record.lists || []).map((id) => state.lists.find((l) => l.id === id)?.name).filter(Boolean);
  return el('button', {
    class: `icon-btn list-btn ${extraClass} ${names.length ? 'on' : ''}`,
    'data-key': recordKey,
    title: names.length ? `Lists: ${names.join(', ')}` : 'Add to a list',
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); openPicker(recordKey, e.currentTarget); },
  }, icon(names.length ? 'tagFilled' : 'tag'));
}

// ---- Tabs and lists bar ----

function selectTab(tab) {
  activeTab = tab;
  for (const b of document.querySelectorAll('.tab')) b.classList.toggle('active', b.dataset.tab === tab);
  $('#profiles').hidden = tab !== 'profiles';
  $('#media').hidden = tab !== 'media';
  renderLists();
}

const tabKind = () => (activeTab === 'profiles' ? 'p' : 'm');
const listsOf = (kind) => state.lists.filter((l) => l.kind === kind);

function renderLists() {
  const records = activeTab === 'profiles' ? state.profiles : state.media;
  const count = (id) => records.filter((r) => r.lists?.includes(id)).length;
  const chip = (id, name, n) => el('button', {
    class: 'chip' + (activeList === id ? ' active' : ''),
    onclick: () => { activeList = id; render(); },
  }, name, n != null ? el('span', { class: 'n' }, ` ${n}`) : null);

  const chips = $('#lists .chips');
  chips.replaceChildren(chip(null, 'All'), ...listsOf(tabKind()).map((l) => chip(l.id, l.name, count(l.id))));
  chips.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  updateScrollButtons();
  renderFooter();
}

// The chips row scrolls sideways: arrow buttons appear at whichever end has
// more lists, and a normal (vertical) mouse wheel scrolls it too – no trackpad needed.
function updateScrollButtons() {
  const chips = $('#lists .chips');
  const max = chips.scrollWidth - chips.clientWidth;
  $('.scroll-btn.left').hidden = chips.scrollLeft <= 1;
  $('.scroll-btn.right').hidden = chips.scrollLeft >= max - 1;
  $('.chips-wrap').classList.toggle('fade-left', chips.scrollLeft > 1);
  $('.chips-wrap').classList.toggle('fade-right', chips.scrollLeft < max - 1);
}
$('#lists .chips').addEventListener('scroll', updateScrollButtons, { passive: true });
$('#lists .chips').addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // already horizontal (trackpad)
  e.preventDefault();
  $('#lists .chips').scrollBy({ left: e.deltaY, behavior: 'auto' });
}, { passive: false });
for (const [cls, dir] of [['left', -1], ['right', 1]]) {
  $(`.scroll-btn.${cls}`).addEventListener('click', () => {
    const chips = $('#lists .chips');
    chips.scrollBy({ left: dir * chips.clientWidth * 0.7, behavior: 'smooth' });
  });
}

// "+" turns the lists row into a name field.
$('#new-list').addEventListener('click', () => {
  $('#lists').classList.add('creating');
  $('#new-list-form').hidden = false;
  $('#new-list-form input').value = '';
  $('#new-list-form input').focus();
});
function closeNewList() {
  $('#lists').classList.remove('creating');
  $('#new-list-form').hidden = true;
}
$('#new-list-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#new-list-form input').value.trim();
  if (!name) return;
  closeNewList();
  const list = await KeepKeep.createList(name, tabKind());
  activeList = list.id;
});
$('#new-list-form .cancel').addEventListener('click', closeNewList);
$('#new-list-form input').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeNewList(); } });

// ---- Footer: actions for the selected list ----

function renderFooter(mode = 'view') {
  const list = state.lists.find((l) => l.id === activeList);
  const footer = $('#list-footer');
  footer.hidden = !list;
  if (!list) return;
  const records = list.kind === 'p' ? state.profiles : state.media;
  const n = records.filter((r) => r.lists?.includes(list.id)).length;
  footer.querySelector('.list-name').replaceChildren(icon('tagFilled'), el('b', {}, list.name), el('span', { class: 'n' }, ` · ${n}`));
  footer.querySelector('.view').hidden = mode !== 'view';
  footer.querySelector('.rename-form').hidden = mode !== 'rename';
  footer.querySelector('.confirm').hidden = mode !== 'confirm';
  if (mode === 'rename') {
    const input = footer.querySelector('.rename-form input');
    input.value = list.name;
    input.select();
  }
  if (mode === 'confirm') {
    footer.querySelector('.question').replaceChildren(
      'Delete ', el('b', {}, `"${list.name}"`), '? ',
      el('span', { class: 'n' }, 'Its items stay saved.'));
    footer.querySelector('.confirm-delete').focus();
  }
}

$('#list-footer .rename').addEventListener('click', () => renderFooter('rename'));
$('#list-footer .delete').addEventListener('click', () => renderFooter('confirm'));
for (const b of document.querySelectorAll('#list-footer .cancel')) b.addEventListener('click', () => renderFooter('view'));
$('#list-footer .rename-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#list-footer .rename-form input').value.trim();
  if (name) await KeepKeep.renameList(activeList, name);
  renderFooter('view');
});
$('#list-footer .rename-form input').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); renderFooter('view'); } });
$('#list-footer .confirm-delete').addEventListener('click', async () => {
  const id = activeList;
  activeList = null;
  await KeepKeep.deleteList(id);
});

// ---- List picker ----

function openPicker(recordKey, anchor) {
  picker = { recordKey, anchor };
  renderPicker();
}

function closePicker() {
  picker = null;
  $('#picker').hidden = true;
}

function renderPicker() {
  const box = $('#picker');
  if (!picker) return;
  const [kind, key] = [picker.recordKey.slice(0, 1), picker.recordKey.slice(2)];
  const record = kind === 'p' ? state.profiles.find((p) => p.username === key) : state.media.find((m) => m.key === key);
  if (!record || !picker.anchor.isConnected) return closePicker();

  const lists = listsOf(kind);
  const input = el('input', { placeholder: 'New list…', maxlength: 40 });
  input.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      const list = await KeepKeep.createList(input.value, kind);
      await KeepKeep.setInList(picker.recordKey, list.id, true);
    } else if (e.key === 'Escape') {
      closePicker();
    }
  });

  box.replaceChildren(...[
    el('div', { class: 'title' }, 'Lists'),
    ...lists.map((list) => {
      const check = el('input', { type: 'checkbox', checked: !!record.lists?.includes(list.id) });
      check.addEventListener('change', () => KeepKeep.setInList(picker.recordKey, list.id, check.checked));
      return el('label', {}, el('span', { class: 'name' }, list.name), check);
    }),
    lists.length ? null : el('div', { class: 'none' }, 'No lists yet. Type a name to create one.'),
    input,
  ].filter(Boolean));
  box.hidden = false;

  // Place under the button, or above it when there's no room below, kept inside the popup.
  const r = picker.anchor.getBoundingClientRect();
  const left = Math.min(r.left, document.documentElement.clientWidth - box.offsetWidth - 8);
  box.style.left = `${Math.max(8, left)}px`;
  const below = innerHeight - r.bottom - 8;
  const top = below >= box.offsetHeight || r.top < box.offsetHeight ? r.bottom + 4 : r.top - box.offsetHeight - 4;
  box.style.top = `${Math.max(8, top) + window.scrollY}px`;
  if (!lists.length) input.focus();
}

document.addEventListener('click', (e) => {
  if (picker && !$('#picker').contains(e.target)) closePicker();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePicker(); });

// ---- Profiles ----

function renderProfiles() {
  const counts = {};
  for (const m of state.media) if (m.username) counts[m.username] = (counts[m.username] || 0) + 1;
  const profiles = visibleProfiles();

  $('#profiles .empty').hidden = profiles.length > 0;
  $('#profiles .empty').textContent = activeList
    ? 'No profiles in this list yet. Use the tag button on a profile to add it.'
    : 'No profiles yet. On Instagram, use the KeepKeep buttons or drag a profile link onto the page.';

  $('#profiles ul').replaceChildren(...profiles.map((p) => {
    const n = counts[p.username] || 0;
    const fullName = state.users[p.username]?.fullName;
    return el('li', {},
      avatar(p.username),
      el('div', { class: 'who' },
        profileLink(p.username),
        fullName ? el('div', { class: 'name' }, fullName) : null),
      listButton('p:' + p.username, p),
      el('button', {
        class: 'count-link',
        title: "Show this user's media",
        disabled: n === 0,
        onclick: () => { filterUser = p.username; activeList = null; selectTab('media'); render(); },
      }, `${n} media`),
      el('button', {
        class: 'icon-btn remove',
        title: 'Remove profile (their media is kept)',
        onclick: () => removeWithUndo('p:' + p.username, `Removed @${p.username}`),
      }, icon('trash')),
    );
  }));
}

// ---- Media ----

function renderMedia() {
  const saved = new Set(state.profiles.map((p) => p.username));
  const list = visibleMedia();

  $('#filter').hidden = !filterUser;
  if (filterUser) $('#filter span').textContent = `Only @${filterUser}`;
  $('#media .empty').hidden = list.length > 0;
  $('#media .empty').textContent = activeList
    ? 'No media in this list yet. Use the tag button on a thumbnail to add it.'
    : 'No media yet. On Instagram, use the KeepKeep buttons or drag a post, reel or video link onto the page.';

  $('#media .groups').replaceChildren(el('div', { class: 'cards' }, ...list.map((m) => mediaCard(m, saved))));
}

// One media item: the thumbnail (tag and open buttons on hover) and, always
// visible below it, the owner, their profile toggle and the delete button.
function mediaCard(m, savedProfiles) {
  const inList = m.lists?.some((id) => state.lists.some((l) => l.id === id));
  return el('div', { class: 'card' },
    el('div', { class: 'tile' },
      el('a', { href: m.url, target: '_blank', title: 'Open on Instagram' },
        m.thumb ? el('img', { src: m.thumb, alt: '' }) : el('div', { class: 'placeholder' }, 'No preview')),
      TYPE_ICONS[m.type] ? el('span', { class: 'type', title: TYPE_LABELS[m.type] }, icon(TYPE_ICONS[m.type])) : null,
      inList ? el('span', { class: 'in-list' }, icon('tagFilled')) : null,
      el('div', { class: 'tile-actions' },
        listButton('m:' + m.key, m, 'tile-btn'),
        el('a', { class: 'icon-btn tile-btn', href: m.url, target: '_blank', title: 'Open on Instagram' }, icon('open')))),
    el('div', { class: 'card-foot' },
      m.username ? avatar(m.username, 'tiny') : null,
      m.username
        // A real link, so right-click → "Open link in new tab" opens the profile;
        // a normal click filters to this user's media.
        ? el('a', {
          class: 'owner', href: KeepKeep.profileUrl(m.username), target: '_blank', title: `Show only @${m.username}`,
          onclick: (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            filterUser = m.username;
            renderMedia();
          },
        }, '@' + m.username)
        : el('span', { class: 'owner unknown' }, 'Owner not found'),
      m.username ? profileToggle(m.username, savedProfiles.has(m.username)) : null,
      el('button', {
        class: 'icon-btn remove', title: 'Remove from KeepKeep', onclick: () => removeWithUndo('m:' + m.key, 'Removed from KeepKeep'),
      }, icon('trash'))),
  );
}

// Adds the owner to Profiles, or (once added) shows that and removes on click
// – the same "saved → hover to remove" pattern as the buttons on Instagram.
function profileToggle(username, saved) {
  return el('button', {
    class: 'icon-btn profile-toggle' + (saved ? ' saved' : ''),
    title: saved ? `@${username} is in Profiles · click to remove` : `Add @${username} to Profiles`,
    onclick: () => (saved
      ? removeWithUndo('p:' + username, `Removed @${username}`)
      : KeepKeep.saveProfile({ username, addedAt: Date.now(), lists: [] })),
  }, icon(saved ? 'personCheck' : 'personAdd'), saved ? icon('personRemove') : null);
}

// Removing asks nothing; "Undo" brings the item back as it was (its lists
// too) for 6 seconds – the same as the buttons on Instagram and the app page.
let undoTimer;
async function removeWithUndo(key, text) {
  const record = await KeepKeep.remove(key);
  if (!record) return;
  const bar = $('#undo');
  bar.querySelector('span').textContent = text;
  bar.querySelector('button').onclick = async () => {
    clearTimeout(undoTimer);
    bar.hidden = true;
    await KeepKeep.restore(key, record);
  };
  bar.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { bar.hidden = true; }, 6000);
}

async function render() {
  state = await KeepKeep.load();
  if (activeList && !state.lists.some((l) => l.id === activeList)) activeList = null;
  $('#profiles-count').textContent = `(${state.profiles.length})`;
  $('#media-count').textContent = `(${state.media.length})`;
  renderLists();
  renderProfiles();
  renderMedia();
  renderPageActions();
  if (picker) {
    // Buttons were re-rendered; re-anchor the picker to the new one.
    const [kind, key] = [picker.recordKey.slice(0, 1), picker.recordKey.slice(2)];
    const scope = kind === 'p' ? '#profiles' : '#media';
    const anchor = [...document.querySelectorAll(`${scope} .list-btn`)]
      .find((b) => b.dataset.key === picker.recordKey);
    if (anchor) picker.anchor = anchor;
    renderPicker();
  }
}

for (const b of document.querySelectorAll('.tab')) {
  b.addEventListener('click', () => {
    if (activeTab === b.dataset.tab) return;
    activeList = null; // lists are per tab
    selectTab(b.dataset.tab);
    render();
  });
}
$('#filter button').addEventListener('click', () => { filterUser = null; renderMedia(); });

// ---- Header: act on the post / profile open in the current tab ----
// Same icons and states as the buttons on Instagram: brand colour to add,
// green when saved (hover → red, click removes), Download for posts.

let page = null; // { tabId, info: { profile, media }, state: 'asking' | 'ready' | 'unreachable' }

const PAGE_ICONS = {
  profile: ['personAdd', 'personCheck', 'personRemove'],
  media: ['mediaAdd', 'mediaCheck', 'trash'],
};

// The buttons are laid out at once from the tab's address, so nothing moves
// afterwards; the page then fills in what the address doesn't say (a post's
// owner on /p/<code>/ takes a request to Instagram).
async function loadPage() {
  const reveal = () => document.body.classList.remove('page-unknown');
  setTimeout(reveal, 300); // never leave the header hidden
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  const item = tab?.url && KeepKeep.parse(tab.url);
  if (!item) return reveal();
  const info = item.kind === 'profile'
    ? { profile: item.username }
    : { profile: item.username || null, media: { key: item.key, code: item.code, storyPk: item.key.startsWith('story:') ? item.key.slice(6) : null, url: item.url } };
  page = { tabId: tab.id, info, state: 'asking' };
  renderPageActions();
  reveal();
  let answer = null;
  try {
    answer = await chrome.tabs.sendMessage(tab.id, { type: 'page-info' });
  } catch {} // Instagram tab opened before the extension was (re)loaded
  if (answer && (answer.profile || answer.media)) page.info = answer;
  page.state = answer ? 'ready' : 'unreachable';
  renderPageActions();
}

function renderPageActions() {
  if (!page) return;
  const { profile, media } = page.info;
  $('.page-actions').hidden = !profile && !media;
  for (const b of document.querySelectorAll('.page-btn')) {
    const action = b.dataset.action;
    const available = action === 'profile' ? !!(profile || media) : !!media;
    b.hidden = !available;
    if (!available) continue;
    b.disabled = page.state === 'unreachable' || (action === 'profile' && !profile);
    if (page.state === 'unreachable') {
      b.classList.remove('saved');
      b.replaceChildren(icon(action === 'download' ? 'download' : PAGE_ICONS[action][0]));
      b.title = 'Reload the Instagram tab to use this';
      continue;
    }
    if (action === 'download') {
      b.replaceChildren(icon('download'));
      b.title = media.storyPk ? "Download all of this account's stories" : 'Download this post (best quality)';
      continue;
    }
    if (action === 'profile' && !profile) {
      b.classList.remove('saved');
      b.replaceChildren(icon(PAGE_ICONS.profile[0]));
      b.title = page.state === 'asking' ? 'Finding the account…' : 'Account not found';
      continue;
    }
    const saved = action === 'profile'
      ? state.profiles.some((p) => p.username === profile)
      : state.media.some((m) => m.key === media.key);
    const [add, check, remove] = PAGE_ICONS[action];
    b.classList.toggle('saved', saved);
    b.replaceChildren(icon(saved ? check : add), saved ? icon(remove) : '');
    b.title = action === 'profile'
      ? (saved ? `@${profile} is in Profiles · click to remove` : `Add @${profile} to Profiles`)
      : (saved ? 'This post is in Media · click to remove' : 'Add this post to Media');
  }
}

for (const b of document.querySelectorAll('.page-btn')) {
  b.addEventListener('click', async () => {
    if (!page || b.disabled || b.classList.contains('busy')) return;
    b.classList.add('busy');
    try {
      await chrome.tabs.sendMessage(page.tabId, { type: 'page-action', action: b.dataset.action, info: page.info });
    } finally {
      b.classList.remove('busy');
    }
  });
}

// ---- Settings view ----

function openSettings(open) {
  document.body.classList.toggle('settings-open', open);
  document.body.classList.toggle('settings-closing', !open);
  // The hidden pane is display:none (hidden from screen readers too); move
  // focus to the pane now shown, so it never stays on a hidden button.
  $(open ? '#settings-back' : '#settings').focus();
  if (open) renderSettings();
}
$('#settings').addEventListener('click', () => openSettings(true));
$('#settings-back').addEventListener('click', () => openSettings(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('settings-open') && !picker) openSettings(false);
});

async function renderSettings() {
  const { photoSize, videoQuality, anonStories } = await KeepKeepSettings.get();
  $('#anon-stories').checked = anonStories;
  for (const input of document.querySelectorAll('input[name=photo-size]')) input.checked = input.value === photoSize;
  for (const input of document.querySelectorAll('input[name=video-quality]')) input.checked = input.value === videoQuality;
  $('.about .version').textContent = 'v' + chrome.runtime.getManifest().version;
}
$('#anon-stories').addEventListener('change', (e) => chrome.storage.local.set({ anonStories: e.target.checked }));
// Like a private window: the mask button in the header switches anonymous
// stories on and off, and a purple band shows while it's on.
async function renderAnon() {
  const { anonStories: onNow } = await KeepKeepSettings.get();
  $('#anon-toggle').classList.toggle('on', onNow);
  $('#anon-toggle').title = onNow ? 'Stop watching stories anonymously' : 'Watch stories anonymously';
  $('#anon-band').hidden = !onNow;
  $('#anon-stories').checked = onNow;
}
$('#anon-toggle').addEventListener('click', async () => {
  const { anonStories } = await KeepKeepSettings.get();
  chrome.storage.local.set({ anonStories: !anonStories });
});
$('#anon-band button').addEventListener('click', () => chrome.storage.local.set({ anonStories: false }));
chrome.storage.onChanged.addListener((changes) => changes.anonStories && renderAnon());
renderAnon();
for (const input of document.querySelectorAll('input[name=photo-size]')) {
  input.addEventListener('change', () => chrome.storage.local.set({ photoSize: input.value }));
}
for (const input of document.querySelectorAll('input[name=video-quality]')) {
  input.addEventListener('change', () => chrome.storage.local.set({ videoQuality: input.value }));
}
loadPage();

chrome.storage.onChanged.addListener(render);
selectTab('profiles');
render();

// ---- Backup ----
// Export saves one file straight to Downloads/KeepKeep, like every download.
// Import needs a file picker, which can close the popup, so it lives on the app page.

$('#export').addEventListener('click', async () => {
  const status = $('#backup-status');
  status.classList.remove('bad');
  status.textContent = 'Exporting…';
  try {
    status.textContent = `Saved to Downloads/KeepKeep as ${await KeepKeep.downloadBackup()}`;
  } catch {
    status.classList.add('bad');
    status.textContent = 'Export failed. Please try again.';
  }
});

$('#import').addEventListener('click', () => {
  chrome.tabs.create({ url: 'app.html#settings' });
  window.close();
});

// ---- The full-tab app ----
$('#open-app').addEventListener('click', () => {
  chrome.tabs.create({ url: 'app.html#media' });
  window.close();
});
