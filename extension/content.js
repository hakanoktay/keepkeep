// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
// Adds and removes profiles and media. When a drag carrying a URL enters an
// Instagram page (from the address bar or a link on the page), shows the drop
// card in the corner (panel.js). `run` and `remove` are shared with buttons.js.
var KeepKeepDrop = (() => {
  const DRAG_END_DELAY = 400;
  const RETRY_AFTER = 6 * 60 * 60 * 1000; // retry missing details at most every 6 hours

  // ---- Saving to KeepKeep ----

  // Fetches an account's name and picture into the u: cache. Used for saved
  // profiles and for the owners of saved media alike.
  async function enrichUser(username) {
    let info = {};
    try {
      info = await InstaApi.profile(username);
    } catch {}
    const pic = await InstaApi.thumbnail(info.picUrl, 96);
    const update = { username, triedAt: Date.now() };
    if (info.fullName) update.fullName = info.fullName;
    if (pic) update.pic = pic;
    return KeepKeep.saveUser(update);
  }

  async function ensureUser(username) {
    if (!(await KeepKeep.getUser(username))?.pic) await enrichUser(username);
  }

  async function enrichMedia(item) {
    let info = {};
    try {
      if (item.code) info = await InstaApi.media(item.code);
      else if (item.type === 'story' || item.key?.startsWith('story:')) info = await InstaApi.story(item.key.slice(6));
    } catch {}
    const thumb = await InstaApi.thumbnail(info.thumbUrl, 240);
    const update = { key: item.key, triedAt: Date.now() };
    const username = item.username || info.username;
    if (username) update.username = username;
    // A story in a highlight stays a highlight and doesn't expire (Instagram
    // still reports the original story's 24 h expiry for it).
    const isHighlight = item.type === 'highlight';
    if (info.type && !isHighlight) update.type = info.type;
    if (info.expiresAt && !isHighlight) update.expiresAt = info.expiresAt * 1000;
    if (thumb) update.thumb = thumb;
    return KeepKeep.updateMedia(update); // null if it was removed meanwhile
  }

  // Adds a profile or a media item: a URL, or an item the buttons already
  // know (a story in a highlight, whose address doesn't say which one it is).
  // Adding media never adds its owner as a profile. `recordKey` in the result
  // is used to offer the list picker.
  async function add(raw) {
    const item = raw && typeof raw === 'object' ? raw : KeepKeep.parse(raw);
    if (!item) return { state: 'bad', text: 'Not an Instagram profile or post' };

    if (item.kind === 'profile') {
      const recordKey = 'p:' + item.username;
      if (await KeepKeep.getProfile(item.username)) {
        return { state: 'dup', text: `@${item.username} is already in profiles`, recordKey };
      }
      await KeepKeep.saveProfile({ username: item.username, addedAt: Date.now(), lists: [] });
      await ensureUser(item.username);
      return { state: 'done', text: `@${item.username} added ✓`, recordKey };
    }

    const recordKey = 'm:' + item.key;
    if (await KeepKeep.getMedia(item.key)) return { state: 'dup', text: 'Already in media', recordKey };
    await KeepKeep.saveMedia({ ...item, addedAt: Date.now(), lists: [] });
    const saved = await enrichMedia(item);
    if (!saved) return { state: 'bad', text: 'Removed from KeepKeep' }; // while its details were loading
    if (saved.username) await ensureUser(saved.username);
    return {
      state: 'done',
      text: saved.username ? `Media from @${saved.username} added ✓` : 'Media added ✓ (owner not found)',
      recordKey,
    };
  }

  // Fills in details that couldn't be fetched when something was added
  // (network errors etc.) in the background while Instagram is open. Once
  // Instagram answers "too many requests", this rests for some hours, in every tab.
  async function fillMissing() {
    const { profiles, media, users } = await KeepKeep.load();
    const stale = (x) => !x?.triedAt || Date.now() - x.triedAt > RETRY_AFTER;
    const usernames = new Set([...profiles.map((p) => p.username), ...media.map((m) => m.username).filter(Boolean)]);
    const jobs = [
      ...media.filter((m) => (!m.username || (m.code && !m.thumb)) && stale(m)).map((m) => async () => {
        if (!(await KeepKeep.getMedia(m.key))) return; // removed since the list was read
        const saved = await enrichMedia(m);
        if (saved?.username) await ensureUser(saved.username);
      }),
      ...[...usernames].filter((u) => !users[u]?.pic && stale(users[u])).map((u) => () => enrichUser(u)),
    ];
    for (const job of jobs.slice(0, 10)) {
      if (await InstaApi.isLimited()) return;
      await job().catch(() => {});
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  // ---- Adding and removing, with feedback in the corner card ----

  async function run(raw) {
    KeepKeepPanel.showBusy();
    let result;
    try {
      result = await add(raw);
    } catch {
      // chrome.storage becomes unavailable if the extension was reloaded but the page wasn't.
      result = { state: 'bad', text: 'Reload the page and try again' };
    }
    if (result.recordKey) await KeepKeepPanel.showResult(result, () => remove(result.recordKey));
    else KeepKeepPanel.showError(result.text);
    return result;
  }

  // Removes a saved profile or media item and offers to undo it.
  async function remove(recordKey) {
    const record = await KeepKeep.remove(recordKey);
    if (!record) return;
    const isProfile = recordKey.startsWith('p:');
    const user = record.username && (await KeepKeep.getUser(record.username));
    KeepKeepPanel.showRemoved(
      record.username ? '@' + record.username : 'Media',
      isProfile ? user?.pic : record.thumb,
      isProfile,
      async () => {
        await KeepKeep.restore(recordKey, record);
        await KeepKeepPanel.showResult({ state: 'dup', recordKey }, () => remove(recordKey));
      },
    );
  }

  // Show the drop card while a drag carrying a URL is over the page. dragover
  // keeps firing during the drag; once it stops (dropped, cancelled, left the
  // window) the card hides itself.
  let dragTimer;
  function hasUrl(e) {
    return e.dataTransfer && Array.from(e.dataTransfer.types).includes('text/uri-list');
  }
  for (const type of ['dragenter', 'dragover']) {
    window.addEventListener(type, (e) => {
      if (!hasUrl(e)) return;
      KeepKeepPanel.showDrop((url) => { clearTimeout(dragTimer); run(url); });
      clearTimeout(dragTimer);
      dragTimer = setTimeout(() => { if (KeepKeepPanel.isDropping()) KeepKeepPanel.hide(); }, DRAG_END_DELAY);
    }, true);
  }

  // Download progress, relayed by the background script.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'dl-progress') {
      const { job, index, loaded, total, done, phase, fraction, fallbackHeight, skipped, at } = msg;
      KeepKeepPanel.downloads.progress(job, index, loaded, total, done, { phase, fraction, fallbackHeight, skipped, at });
    }
  });

  // The popup's Profile / Media / Download icons act on what's open in this tab.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'page-info') {
      pageInfo().then(sendResponse, () => sendResponse(null));
      return true;
    }
    if (msg?.type === 'page-action') {
      pageAction(msg).then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: String(e?.message || e) }));
      return true;
    }
    // The app page asks for saved posts to be downloaded here (this tab has
    // the user's Instagram session). Answer at once; the work runs in the queue.
    // `force` ("Download again" in the Downloads view): files downloaded
    // before too, and a story key means just that story.
    if (msg?.type === 'download-keys') {
      const keys = (msg.keys || []).filter((k) => typeof k === 'string' && k.startsWith('m:')).map((k) => k.slice(2));
      sendResponse({ ok: true, started: keys.length });
      const round = stopRound;
      queue = queue.then(() => downloadKeys(keys, msg.force === true, round));
    }
    // "Try again" in the Downloads view: what couldn't be downloaded before.
    if (msg?.type === 'retry-downloads' && Array.isArray(msg.items)) {
      const items = msg.items.filter((t) => typeof t?.key === 'string' && /^[\w-]{1,80}$/.test(t.key));
      sendResponse({ ok: true, started: items.length });
      const round = stopRound;
      queue = queue.then(() => retry(items, round));
    }
  });

  const newJob = () => Math.random().toString(36).slice(2); // a download's id, for the card and the worker

  // Stop in the download card: the running downloads end with what is saved
  // so far, and posts still waiting in the queue are dropped. Resume brings
  // back what wasn't saved: the files of the stopped downloads and the posts
  // that were still waiting.
  const stopped = new Set(); // jobs
  const resumers = []; // what Resume starts again
  let stopRound = 0;
  KeepKeepPanel.downloads.onStop = (jobs) => {
    stopRound++;
    resumers.length = 0;
    for (const job of jobs) stopped.add(job);
    chrome.runtime.sendMessage({ type: 'stop-download', jobs }).catch(() => {});
  };
  KeepKeepPanel.downloads.canResume = () => resumers.length > 0;
  // The trash button of a stopped card: deletes the files it had saved.
  KeepKeepPanel.downloads.onTrash = ({ ids, posts }) => {
    resumers.length = 0;
    return chrome.runtime.sendMessage({ type: 'trash-downloads', ids, posts }).catch(() => ({ ok: false }));
  };
  KeepKeepPanel.downloads.onResume = () => {
    stopped.clear();
    for (const again of resumers.splice(0)) again();
  };
  function resumeFiles(target, username, files, videoQuality) {
    const job = newJob();
    KeepKeepPanel.downloads.start(job);
    save(job, target, username, files, videoQuality).catch((e) => failed(job, target, e));
  }

  // Requests run strictly one after another, with a pause between posts.
  let queue = Promise.resolve();
  const POST_GAP = 800;
  async function downloadKeys(keys, force = false, round = stopRound) {
    for (let i = 0; i < keys.length; i++) {
      if (i) await new Promise((r) => setTimeout(r, POST_GAP));
      if (stopRound !== round) { // stopped in the card: the posts still waiting aren't started, until Resume
        const rest = keys.slice(i);
        resumers.push(() => { const r = stopRound; queue = queue.then(() => downloadKeys(rest, force, r)); });
        KeepKeepPanel.downloads.resumable();
        return;
      }
      const key = keys[i];
      try {
        if (!key.startsWith('story:')) await download(key, undefined, force);
        else if ((await KeepKeep.getMedia(key))?.type === 'highlight') await downloadStoryItem(key.slice(6), 'highlight', force);
        else if (force) await downloadStoryItem(key.slice(6), 'story', true);
        else await downloadStory(key.slice(6));
      } catch { /* the balloon already says it failed */ }
    }
  }

  // Files saved before are skipped as usual, so a retry adds only what is
  // missing. When Instagram says "too many requests", the rest isn't tried.
  async function retry(items, round) {
    for (let i = 0; i < items.length; i++) {
      if (i) await new Promise((r) => setTimeout(r, POST_GAP));
      if (stopRound !== round) return; // still in the list
      const { kind, key, only } = items[i];
      lastReason = null;
      if (kind === 'post') await download(key, only || undefined);
      else if (kind === 'stories') await downloadStory(key);
      else if (kind === 'highlight') await downloadHighlight(key);
      else await downloadStoryItem(key, kind === 'highlight-story' ? 'highlight' : 'story');
      if (lastReason === 'limit') return;
    }
  }

  // ---- What couldn't be downloaded ----

  // What the page shows of a post or story when it is asked for: its owner and
  // picture. If Instagram refuses, nothing else would say which one it was.
  function seenOnPage(kind, key) {
    const place = KeepKeep.parse(location.href);
    if (kind !== 'post') {
      const user = location.pathname.match(/^\/stories\/([\w.]+)\//)?.[1];
      return { username: user && user !== 'highlights' ? user.toLowerCase() : null, url: user ? location.origin + location.pathname : null };
    }
    const link = [...document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]')].find((a) => KeepKeep.parse(a.href)?.code === key);
    const box = link?.closest('article') || (link?.querySelector('img') ? link : place?.code === key ? document.querySelector('main') : null);
    const pic = [...(box?.querySelectorAll('img') || [])].find((i) => i.clientWidth >= 100);
    const owner = [...(box?.querySelectorAll('a[href]') || [])].map((a) => KeepKeep.parse(a.href)).find((p) => p?.kind === 'profile');
    return { username: owner?.username || (place?.kind === 'profile' ? place.username : null), thumb: pic?.currentSrc || pic?.src || null };
  }

  function targetFor(kind, key, only) {
    let seen = {};
    try { seen = seenOnPage(kind, key); } catch {} // only for show
    return { kind, key, ...(only && { only }), username: seen.username || null, thumb: seen.thumb || null, url: seen.url || null };
  }

  function reasonOf(e) {
    const m = String(e?.message || e);
    if (/context invalidated/i.test(m)) return 'reload';
    if (/failed to fetch|network/i.test(m)) return 'network';
    if (/HTTP \d|not a photo or video|empty file/.test(m)) return 'file';
    if (/: 429$/.test(m)) return 'limit';
    if (/: 40[13]$/.test(m)) return 'login';
    if (/: 404$/.test(m)) return 'gone';
    return 'other';
  }

  const WHAT = { post: 'post', story: 'story', 'highlight-story': 'story', stories: 'stories', highlight: 'highlight' };
  let lastReason = null;
  // Says which one in the card, and notes it for the Downloads view.
  async function failed(job, target, e) {
    const reason = lastReason = reasonOf(e);
    const what = WHAT[target.kind];
    const say = () => KeepKeepPanel.downloads.fail(job, target.username ? `Couldn't download @${target.username}'s ${what}`
      : `Couldn't download ${what === 'stories' ? 'these' : 'this'} ${what}`, reason === 'reload' ? 'Reload the page and try again' : 'Try again in KeepKeep → Downloads');
    if (reason === 'reload') return say(); // the extension was updated: nothing can be stored from here
    const saved = target.username && target.thumb ? null
      : await KeepKeep.getMedia(target.kind === 'post' ? target.key : 'story:' + target.key).catch(() => null);
    target.username ||= saved?.username || null;
    target.thumb ||= saved?.thumb || null;
    target.url ||= target.kind === 'post' ? KeepKeep.postUrl(target.key) : target.kind === 'highlight' ? `https://www.instagram.com/stories/highlights/${target.key}/`
      : saved?.url || (target.username ? KeepKeep.storyUrl(target.username, target.key) : 'https://www.instagram.com/');
    say();
    await chrome.runtime.sendMessage({ type: 'download-failed', target, reason }).catch(() => {});
  }

  // The profile and/or post open in this tab: { profile, media: { key, code, url } }.
  async function pageInfo() {
    const item = KeepKeep.parse(location.href);
    if (!item) return {};
    if (item.kind === 'profile') return { profile: item.username };
    let username = item.username;
    if (!username && item.code) username = (await InstaApi.media(item.code).catch(() => ({}))).username || null;
    const storyPk = item.key.startsWith('story:') ? item.key.slice(6) : null;
    return { profile: username || null, media: { key: item.key, code: item.code, storyPk, url: item.url } };
  }

  // Adds, or removes if already saved; downloads the post.
  async function pageAction({ action, info }) {
    if (action === 'profile' && info.profile) {
      const key = 'p:' + info.profile;
      return (await KeepKeep.get(key)) ? remove(key) : run(KeepKeep.profileUrl(info.profile));
    }
    if (action === 'media' && info.media) {
      const key = 'm:' + info.media.key;
      return (await KeepKeep.get(key)) ? remove(key) : run(info.media.url);
    }
    if (action === 'download' && info.media?.code) return download(info.media.code);
    if (action === 'download' && info.media?.storyPk) return downloadStory(info.media.storyPk);
  }

  setTimeout(() => fillMissing().catch(() => {}), 3000);

  // Downloads every photo / video of a post in the highest quality, named
  // <username>_<YYMMDDHHmm of publishing>[_<n>].<ext>, into Downloads/KeepKeep,
  // each as its own file.
  // Progress is shown as balloons on the right.
  // `only` picks one item of an album – the one on screen: { fileKey } (a
  // photo, matched by file name across sizes) or { index }. Its file keeps
  // the name it gets when the whole album is downloaded.
  async function download(code, only, force = false) {
    const target = targetFor('post', code, only);
    const job = newJob();
    const ui = KeepKeepPanel.downloads;
    ui.start(job);
    try {
      const { photoSize, videoQuality } = await KeepKeepSettings.get();
      const post = await InstaApi.mediaFiles(code, { originals: photoSize === 'original' });
      target.username = post.username || target.username;
      target.thumb = post.thumbUrl || target.thumb;
      if (!post.files.length) throw new Error('no files');
      const stamp = compactTime(post.takenAt ? post.takenAt * 1000 : Date.now());
      const base = `${post.username || 'instagram'}_${stamp}`;
      const many = post.files.length > 1;
      // The post, for the app's Downloads view.
      const g = { key: code, url: KeepKeep.postUrl(code), username: post.username, type: 'post', thumb: post.thumbUrl };
      let files = post.files.map((f, i) => ({
        g, id: f.id, url: f.url, fallback: f.fallback, dash: f.dash, kind: f.kind, thumb: f.thumb,
        filename: `${base}${many ? `_${i + 1}` : ''}.${extension(f)}`,
      }));
      if (only) {
        const k = only.fileKey;
        files = k ? files.filter((f) => InstaApi.fileKey(f.url) === k || InstaApi.fileKey(f.fallback) === k)
          : files.filter((_, i) => i === only.index);
        if (files.length !== 1) throw new Error('item not found');
      }
      await save(job, target, post.username, files, videoQuality, force);
      return true;
    } catch (e) {
      await failed(job, target, e);
      return false;
    }
  }

  // Downloads all of the account's current stories at once (starting from the
  // one on screen), named <username>_<YYMMDDHHmm of each story>_story.<ext>.
  const downloadStory = (pk) => downloadStoryItems(() => InstaApi.storyReel(pk), 'story', targetFor('stories', pk));

  // A whole highlight (/stories/highlights/<id>/), as <username>_<YYMMDDHHmm>_highlight.<ext>.
  const downloadHighlight = (id) => downloadStoryItems(() => InstaApi.highlight(id), 'highlight', targetFor('highlight', id));

  // Just one story: the one on screen (the story bar), a saved story from a
  // highlight, or "Download again" for one in the Downloads view.
  const downloadStoryItem = (pk, suffix = 'story', force = false) => downloadStoryItems(async () => {
    const s = await InstaApi.story(pk);
    return { username: s.username, items: [{ takenAt: s.takenAt, files: s.files }] };
  }, suffix, targetFor(suffix === 'highlight' ? 'highlight-story' : 'story', pk), force);

  // Saves story items – { username, items: [{ takenAt, files }] } from `load` –
  // one file each, named <username>_<YYMMDDHHmm>_<suffix>[_n].<ext>.
  async function downloadStoryItems(load, suffix, target, force = false) {
    const job = newJob();
    const ui = KeepKeepPanel.downloads;
    ui.start(job);
    try {
      const reel = await load();
      target.username = reel.username || target.username;
      target.thumb = reel.items[0]?.files[0]?.thumb || target.thumb;
      const { videoQuality } = await KeepKeepSettings.get();
      const user = reel.username || 'instagram';
      const files = [];
      const used = new Set();
      for (const it of reel.items) {
        // Each story, for the app's Downloads view (its id is its file's).
        const id = it.files[0]?.id;
        const g = id ? { key: 'story:' + id, url: KeepKeep.storyUrl(user, id), username: reel.username, type: suffix === 'highlight' ? 'highlight' : 'story', thumb: it.files[0].thumb } : null;
        for (const f of it.files) {
          let name = `${user}_${compactTime(it.takenAt ? it.takenAt * 1000 : Date.now())}_${suffix}`;
          for (let n = 2; used.has(name); n++) name = name.replace(/(_\d+)?$/, '') + '_' + n; // same minute
          used.add(name);
          files.push({ g, id: f.id, url: f.url, dash: f.dash, kind: f.kind, thumb: f.thumb, filename: `${name}.${extension(f)}` });
        }
      }
      if (!files.length) throw new Error('no files');
      await save(job, target, reel.username, files, videoQuality, force);
      return true;
    } catch (e) {
      await failed(job, target, e);
      return false;
    }
  }

  // Lists the files in the card and has the background save them. Files
  // KeepKeep saved before are skipped there (specs/2026-10-28-no-duplicate-
  // downloads.md); the card then offers "Download again", which saves just
  // those, with `force`.
  async function save(job, target, username, files, videoQuality, force = false) {
    const ui = KeepKeepPanel.downloads;
    if (stopped.has(job)) { // stopped while Instagram was asked
      resumers.push(() => resumeFiles(target, username, files, videoQuality));
      return ui.finish(job, { stopped: true });
    }
    ui.items(job, { username, files });
    // The posts / stories the files belong to (`g`), with their files' places.
    const groups = [...new Set(files.map((f) => f.g).filter(Boolean))]
      .map((g) => ({ ...g, files: files.flatMap((f, i) => (f.g === g ? [i] : [])) }));
    const res = await chrome.runtime.sendMessage({
      type: 'download', job, mode: KeepKeepSettings.value('videoQuality', videoQuality), force, groups, target,
      files: files.map(({ id, url, fallback, dash, filename }) => ({ id, url, fallback, dash, filename })),
    });
    if (!res?.ok) throw new Error(res?.error || 'failed');
    const skipped = (res.skipped || []).map((i) => files[i]).filter(Boolean);
    const halted = res.stopped || stopped.has(job);
    if (halted) {
      const done = new Set([...(res.saved || []), ...(res.skipped || [])]);
      const rest = files.filter((_, i) => !done.has(i));
      if (rest.length) resumers.push(() => resumeFiles(target, username, rest, videoQuality));
    }
    ui.finish(job, { ...res, stopped: halted, posts: groups.map((g) => g.key), again: skipped.length ? () => downloadAgain(target, username, skipped, videoQuality) : null });
    stopped.delete(job);
  }

  function downloadAgain(target, username, files, videoQuality) {
    const job = newJob();
    KeepKeepPanel.downloads.start(job);
    save(job, target, username, files, videoQuality, true).catch((e) => failed(job, target, e));
  }

  // 2025-07-27 14:32 → "2507271432" (local time)
  function compactTime(ms) {
    const d = new Date(ms);
    const two = (n) => String(n).padStart(2, '0');
    return `${two(d.getFullYear() % 100)}${two(d.getMonth() + 1)}${two(d.getDate())}${two(d.getHours())}${two(d.getMinutes())}`;
  }

  function extension(file) {
    const m = new URL(file.url).pathname.match(/\.(jpe?g|png|webp|heic|mp4|mov)$/i);
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : file.kind === 'video' ? 'mp4' : 'jpg';
  }

  return { run, remove, download, downloadStory, downloadStoryItem, downloadHighlight };
})();
