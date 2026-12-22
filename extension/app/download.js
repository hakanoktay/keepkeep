// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
// Downloads from the app page. Instagram data needs the user's own session, so
// the work runs in the content script of an open instagram.com tab; this page
// only picks the tab, sends the keys and says what happened.
(() => {
  const { el, icon, state } = KeepKeepApp;
  const URLS = ['https://www.instagram.com/*', 'https://instagram.com/*'];
  let notice, timer;

  function hideNotice() { clearTimeout(timer); notice?.remove(); notice = null; }
  function showNotice(content, autoHide) {
    hideNotice();
    notice = el('div', { id: 'notice', role: 'status' }, el('span', {}, content),
      el('button', { class: 'close', type: 'button', title: 'Dismiss', 'aria-label': 'Dismiss', onclick: hideNotice }, icon('close')));
    document.body.append(notice);
    if (autoHide) timer = setTimeout(hideNotice, 8000);
  }

  // An active tab in the last focused window, else the most recently used one.
  async function pickTab() {
    const tabs = await chrome.tabs.query({ url: URLS });
    if (!tabs.length) return null;
    const win = await chrome.windows.getLastFocused().catch(() => null);
    return tabs.find((t) => t.active && win && t.windowId === win.id)
      || [...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  }

  // A story key downloads all of its account's current stories, so one story
  // key per owner is enough; stories with no known owner stay as they are.
  // A story from a highlight downloads just itself, so each one is kept.
  function oneStoryPerOwner(keys) {
    const owners = new Map(state.media.filter((m) => m.type !== 'highlight').map((m) => ['m:' + m.key, m.username]));
    const seen = new Set();
    return keys.filter((k) => {
      const owner = k.startsWith('m:story:') && owners.get(k);
      if (!owner) return true;
      if (seen.has(owner)) return false;
      seen.add(owner);
      return true;
    });
  }

  // Sends the work to an Instagram tab; false (with a notice) if none could take it.
  async function send(message) {
    const tab = await pickTab();
    if (!tab) {
      showNotice([el('span', { text: 'Open Instagram in a tab to download ' }),
        el('a', { href: 'https://www.instagram.com/', target: '_blank', rel: 'noopener', text: 'Open Instagram' })]);
      return false;
    }
    try {
      const res = await chrome.tabs.sendMessage(tab.id, message);
      if (!res?.ok) throw new Error('no answer');
      showNotice(`Downloading ${res.started} ${res.started === 1 ? 'item' : 'items'} in your Instagram tab`, true);
      return true;
    } catch {
      showNotice('Reload your Instagram tab, then try again');
      return false;
    }
  }

  // `force` ("Download again" in the Downloads view): files downloaded before
  // too, and each story key just that story.
  async function bulkDownload(keys, { force = false } = {}) {
    const wanted = keys.filter((k) => k.startsWith('m:'));
    const media = force ? wanted : oneStoryPerOwner(wanted);
    if (!media.length) return;
    await send({ type: 'download-keys', keys: media, force });
  }

  // What couldn't be downloaded before (records of KeepKeepDownloads.failures()).
  KeepKeepApp.retryDownloads = (records) => send({ type: 'retry-downloads', items: records.map(({ kind, key, only }) => ({ kind, key, only })) });
  KeepKeepApp.saved.bulkDownload = bulkDownload;
})();
