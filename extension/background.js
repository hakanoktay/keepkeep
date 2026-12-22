// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
// Background work the content script can't do itself because Instagram's CDN
// is on a different origin: making thumbnails (downloads an image, crops it to
// a square and returns a data: URL) and downloading posts.
importScripts('settings-defaults.js', 'app/whats-new.js', 'downloads-db.js'); // KeepKeepSettings; shouldShowWhatsNew, pagesToOpen; KeepKeepDownloads

const ALLOWED_HOSTS = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'thumbnail') {
    thumbnail(msg.url, msg.size).then(sendResponse, () => sendResponse(null));
    return true; // respond asynchronously
  }
  if (msg?.type === 'download') {
    startDownload(msg, sender.tab?.id).then(sendResponse, (err) => sendResponse({ error: String(err?.message || err) }));
    return true;
  }
  if (msg?.type === 'download-failed') {
    recordFailure(msg.target, msg.reason).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'stop-download' && Array.isArray(msg.jobs)) {
    // Stop in the card: the helper page stops building these jobs.
    for (const job of msg.jobs.filter((j) => typeof j === 'string')) {
      stopping.add(job);
      chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop', job }).catch(() => {});
    }
    return;
  }
  if (msg?.type === 'trash-downloads' && Array.isArray(msg.ids)) {
    trash(msg.ids.filter(Number.isInteger), Array.isArray(msg.posts) ? msg.posts : []).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'dl-progress') {
    // From the helper page; pass it on to the Instagram tab that asked.
    const tabId = jobs.get(msg.job);
    if (tabId != null) chrome.tabs.sendMessage(tabId, msg).catch(() => {});
  }
});

// ---- Downloads ----
//
// Files are fetched by the hidden helper page (offscreen.js), which reports
// progress, and saved in Downloads/KeepKeep/ with chrome.downloads, each photo
// and video as its own file.

const jobs = new Map(); // job id → tab id, for progress messages
const stopping = new Set(); // jobs the user stopped
const trashed = new Set(); // Chrome download ids deleted again from the card
const createdPosts = new Set(); // Downloads-view records this worker made (not ones from earlier downloads)

// `groups`: the posts / stories the files belong to ({ key, url, username,
// type, thumb, files: [index] }), recorded for the app's Downloads view.
// `target`: what the user asked for, for the list of what couldn't be downloaded.
async function startDownload({ job, mode, files, force, groups, target }, tabId) {
  const allowed = (url) => {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && ALLOWED_HOSTS.test(u.hostname);
    } catch {
      return false;
    }
  };
  // A video's DASH files (up to 1080p) only from Instagram's CDN too; the audio may be missing.
  const dashOk = (d) => d && allowed(d.video?.url) && (d.audio == null || allowed(d.audio.url));
  // `index`: the file's place in the page's list (progress messages use it).
  files = (files || []).map((f, index) => ({ ...f, index })).filter(({ url }) => allowed(url)).map((f) => ({
    index: f.index, id: typeof f.id === 'string' && /^\d{1,40}$/.test(f.id) ? f.id : null,
    url: f.url, fallback: allowed(f.fallback) ? f.fallback : null, filename: safeName(f.filename),
    ...(dashOk(f.dash) && { dash: f.dash }),
  }));
  if (!files.length) throw new Error('no files');
  // Files saved before are skipped (shown as done in the card) unless `force`
  // or the user turned it off (Downloads view: "Skip files downloaded before").
  const skipped = [];
  const { skipDownloaded } = await KeepKeepSettings.get();
  if (!force && skipDownloaded) {
    const seen = await Promise.all(files.map((f) => savedBefore(f, mode).catch(() => null)));
    files = files.filter((f, i) => {
      if (!seen[i]) return true;
      skipped.push(f.index);
      if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'dl-progress', job, index: f.index, done: true, skipped: true, at: seen[i].at }).catch(() => {});
      return false;
    });
  }
  if (!files.length) {
    await clearFailures(target, groups);
    return { ok: true, filenames: [], skipped };
  }
  if (stopping.delete(job)) return { ok: true, filenames: [], skipped, saved: [], ids: [], stopped: true };
  jobs.set(job, tabId);
  try {
    await ensureHelper();
    const built = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'build', job, mode, files });
    if (!built || built.error) throw new Error(built?.error || 'build failed');
    if (built.outputs.some((o) => o.seal !== seal(job, o.index))) {
      for (const { url } of built.outputs) chrome.runtime.sendMessage({ target: 'offscreen', type: 'revoke', url }).catch(() => {});
      throw new Error('a reply for another download');
    }
    if (!built.stopped) await clearFailures(target, groups); // before saving: a file Chrome can't write is noted after this
    const ids = [];
    for (const { url, filename, index, top } of built.outputs) {
      const id = await chrome.downloads.download({
        url, filename: `KeepKeep/${filename}`, conflictAction: 'uniquify', saveAs: false,
      });
      ids.push(id);
      const file = files.find((f) => f.index === index);
      releaseWhenDone(id, url, () => file?.id && !trashed.has(id) && KeepKeepDownloads.putFile({ id: file.id, top: !!top, at: Date.now(), dl: id, name: filename }).catch(() => {}),
        (error) => !trashed.has(id) && error !== 'USER_CANCELED' && recordFailure(target, 'disk').catch(() => {}));
    }
    recordPosts(groups, built.outputs.map((o) => o.index)).catch(() => {});
    return { ok: true, filenames: built.outputs.map((o) => o.filename), skipped, saved: built.outputs.map((o) => o.index), ids, ...(built.stopped && { stopped: true }) };
  } finally {
    jobs.delete(job);
    stopping.delete(job);
  }
}

// The helper page's seal on a built file (the same function is in offscreen.js).
function seal(job, index) {
  let h = 0x90a3fcc3;
  for (const c of `${job}:${index}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

// The card's trash button: the files a stopped card had saved are deleted from
// the folder again, and KeepKeep forgets them (so they can be downloaded
// later). Only downloads KeepKeep itself made are touched.
async function trash(ids, posts) {
  let deleted = 0;
  for (const id of ids) {
    const [item] = await chrome.downloads.search({ id }).catch(() => []);
    if (!item || item.byExtensionId !== chrome.runtime.id) continue;
    trashed.add(id);
    if (item.state === 'in_progress') await chrome.downloads.cancel(id).catch(() => {});
    if (item.state === 'complete' && item.exists !== false) await chrome.downloads.removeFile(id).catch(() => {});
    await chrome.downloads.erase({ id }).catch(() => {});
    deleted++;
  }
  await KeepKeepDownloads.forgetFiles(ids).catch(() => {});
  for (const key of posts) if (typeof key === 'string' && createdPosts.delete(key)) await KeepKeepDownloads.forgetPost(key).catch(() => {});
  chrome.runtime.sendMessage({ type: 'downloads-changed' }).catch(() => {});
  return { ok: true, deleted };
}

function safeName(name) {
  return String(name || 'instagram').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
}

let helperReady = null;
async function ensureHelper() {
  // One check for everybody who asks meanwhile: hasDocument() is already true
  // while the page is still loading, and a download sent then got no answer.
  helperReady ||= (async () => {
    if (await chrome.offscreen.hasDocument()) return;
    await chrome.offscreen.createDocument({
      url: 'offscreen.html', reasons: ['BLOBS'], justification: 'Fetch Instagram media for download',
    });
  })().finally(() => { helperReady = null; });
  await helperReady;
}

// ---- What couldn't be downloaded ----
//
// Kept until it is downloaded or the user removes it, for "Not downloaded" in
// the app's Downloads view. `target`: { kind: 'post' | 'story' |
// 'highlight-story' | 'stories' (all of an account's) | 'highlight', key,
// only (one item of an album), url, username, thumb }.
const REASONS = ['limit', 'login', 'gone', 'network', 'file', 'disk', 'other'];
function failureId(t) {
  if (!['post', 'story', 'highlight-story', 'stories', 'highlight'].includes(t?.kind)) return null;
  if (typeof t.key !== 'string' || !/^[\w-]{1,80}$/.test(t.key)) return null;
  return `${t.kind}:${t.key}` + (t.only ? '#' + (t.only.fileKey || t.only.index) : '');
}

async function recordFailure(target, reason) {
  const id = failureId(target);
  let url = null;
  try { if (new URL(target.url).hostname === 'www.instagram.com') url = target.url; } catch {}
  if (!id || !url) return;
  const before = await KeepKeepDownloads.failure(id).catch(() => null);
  const thumb = String(target.thumb || '').startsWith('data:image/') ? target.thumb
    : target.thumb ? await thumbnail(target.thumb, 120).catch(() => null) : null;
  await KeepKeepDownloads.putFailure({
    id, kind: target.kind, key: target.key, url, only: target.only || null,
    username: typeof target.username === 'string' ? target.username : before?.username || null,
    thumb: thumb || before?.thumb || null, reason: REASONS.includes(reason) ? reason : 'other',
    tries: (before?.tries || 0) + 1, at: Date.now(),
  });
  chrome.runtime.sendMessage({ type: 'downloads-changed' }).catch(() => {});
}

// Downloaded now: off the list. A whole post also covers its single items, and
// each story downloaded covers its own line.
async function clearFailures(target, groups) {
  const id = failureId(target);
  const stories = (Array.isArray(groups) ? groups : []).map((g) => String(g?.key)).filter((k) => k.startsWith('story:'));
  const covered = (f) => f.id === id || (id && !target.only && f.id.startsWith(id + '#'))
    || ((f.kind === 'story' || f.kind === 'highlight-story') && stories.includes('story:' + f.key));
  const done = (await KeepKeepDownloads.failures().catch(() => [])).filter(covered);
  for (const f of done) await KeepKeepDownloads.forgetFailure(f.id).catch(() => {});
  if (done.length) chrome.runtime.sendMessage({ type: 'downloads-changed' }).catch(() => {});
}

// The posts / stories with at least one file downloaded now, for the app's
// Downloads view, with a small square picture (Instagram's addresses expire).
async function recordPosts(groups, indexes) {
  const got = new Set(indexes);
  const instagram = (u) => { try { return new URL(u).hostname === 'www.instagram.com'; } catch { return false; } };
  for (const g of Array.isArray(groups) ? groups : []) {
    if (typeof g?.key !== 'string' || !/^(story:)?[\w-]{1,80}$/.test(g.key) || !instagram(g.url)) continue;
    const files = (Array.isArray(g.files) ? g.files : []).filter(Number.isInteger);
    if (!files.some((i) => got.has(i))) continue;
    const before = await KeepKeepDownloads.post(g.key).catch(() => null);
    if (!before) createdPosts.add(g.key);
    const thumb = (g.thumb && await thumbnail(g.thumb, 240).catch(() => null)) || before?.thumb || null;
    await KeepKeepDownloads.putPost({
      key: g.key, url: g.url, username: typeof g.username === 'string' ? g.username : null,
      type: ['post', 'story', 'highlight'].includes(g.type) ? g.type : 'post', files: files.length, at: Date.now(), thumb,
    });
  }
  chrome.runtime.sendMessage({ type: 'downloads-changed' }).catch(() => {});
}

// The blob: URL has to stay valid until Chrome has written the file (including
// while a "Save as" window is open); free it afterwards.
// `onComplete` once the file is written (also if that happened before the
// listener was added: small files can finish at once).
// `onInterrupted(error)` if Chrome couldn't write it (disk full, cancelled…).
function releaseWhenDone(downloadId, url, onComplete, onInterrupted) {
  let over = false;
  const end = (state, error) => {
    if (over || state === 'in_progress') return;
    over = true;
    chrome.downloads.onChanged.removeListener(listener);
    if (state === 'complete') onComplete?.();
    else onInterrupted?.(error);
    chrome.runtime.sendMessage({ target: 'offscreen', type: 'revoke', url }).catch(() => {});
  };
  const listener = (delta) => { if (delta.id === downloadId && delta.state) end(delta.state.current, delta.error?.current); };
  chrome.downloads.onChanged.addListener(listener);
  chrome.downloads.search({ id: downloadId }).then(([item]) => item && end(item.state, item.error), () => {});
}

// ---- Files saved before (specs/2026-10-28-no-duplicate-downloads.md) ----
//
// Whether `file` was saved before and should be skipped: { at } or null
// (download it). A file saved in a lower quality than is possible now is
// downloaded again, and so is one Chrome reports as removed. Chrome's word
// that a file still exists can't be trusted (verified 2026-10-28: after the
// file was deleted, search() kept answering exists: true), so a skip never
// claims the file is in the folder: the card says "Downloaded before".
async function savedBefore(file, mode) {
  if (!file.id) return null;
  const rec = await KeepKeepDownloads.file(file.id);
  if (!rec) return null;
  const couldBeBetter = file.dash ? mode !== 'standard' : !!file.fallback;
  if (!rec.top && couldBeBetter) return null;
  const [item] = rec.dl != null ? await chrome.downloads.search({ id: rec.dl }) : [];
  if (item && (item.state !== 'complete' || item.exists === false)) return null;
  return { at: rec.at };
}

async function thumbnail(url, size) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.test(u.hostname)) return null;
  const res = await fetch(u);
  if (!res.ok) return null;
  const bitmap = await createImageBitmap(await res.blob());

  // Center-crop to a square.
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(size || 240, side);
  const canvas = new OffscreenCanvas(out, out);
  canvas.getContext('2d').drawImage(
    bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out,
  );
  bitmap.close();

  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return 'data:image/jpeg;base64,' + btoa(binary);
}

// ---- Anonymous stories: a masked toolbar icon, like a private window ----

async function showAnonIcon() {
  const { anonStories } = await KeepKeepSettings.get();
  const name = anonStories ? 'anon' : 'icon';
  await chrome.action.setIcon({ path: Object.fromEntries([16, 32, 48, 128].map((s) => [s, `icons/${name}${s}.png`])) });
  await chrome.action.setTitle({ title: anonStories ? 'KeepKeep – watching stories anonymously' : 'KeepKeep' });
}
chrome.storage.onChanged.addListener((changes, area) => area === 'local' && changes.anonStories && showAnonIcon());
chrome.runtime.onStartup.addListener(showAnonIcon);
chrome.runtime.onInstalled.addListener(showAnonIcon);

// ---- First run, only on install (never on updates) ----
// New users start with anonymous stories on (owner's choice); people who
// already use KeepKeep keep whatever they had, so an update changes nothing.

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') await chrome.storage.local.set({ anonStories: true });
  // Install: welcome. Update: what's new, only when this version has notes
  // and it is a minor/major step. Nothing else opens a tab.
  const page = pagesToOpen(details, chrome.runtime.getManifest().version);
  if (page) chrome.tabs.create({ url: page });
});
