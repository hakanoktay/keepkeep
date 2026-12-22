// Copyright (c) 2026 Hakan Oktay (Zetasis). All rights reserved. Not open source: see LICENSE.
// The card in the top-right corner of Instagram: the drop target while dragging,
// then the result of adding (with the list picker) or removing (with undo).
// Styled after Instagram's own menus and buttons, in light and dark mode.
var KeepKeepPanel = (() => {
  const RESULT_MS = 8000; // how long the card stays after adding (paused while hovered)
  const SHORT_MS = 2500; // errors and "removed"
  const SEARCH_FROM = 7; // show a search field when there are this many lists
  const FOLD_MS = 320; // the picker's open / close transition
  const FADE_MS = 160; // the card's fade out
  let host, card, els, onDrop, keyHandler, current, hideTimer;

  // The KeepKeep logo, inline (pages can't load extension files without extra permissions).
  // Its gradient id must be unique in a shadow root: a second copy needs its own id.
  const LOGO = '<svg viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="kk-logo" x1="486.4" y1="0" x2="-14.9" y2="908.9" gradientUnits="userSpaceOnUse"><stop offset="0.365" stop-color="#8119B5"/><stop offset="0.849" stop-color="#450B62"/></linearGradient></defs><rect width="1024" height="1024" rx="220" fill="url(#kk-logo)"/><path fill="#fff" d="M518.609 839.484H194V701.984H256.5V355.5H194V218H506.109V355.5H456.5V496.906L559.625 355.5V218H802.984V355.5H749.078L625.25 505.891V511.359C667.438 511.359 700.51 518.651 724.469 533.234C748.427 547.557 760.406 572.557 760.406 608.234V671.516C760.406 679.589 762.62 686.75 767.047 693C771.734 698.99 778.115 701.984 786.188 701.984H830.719V839.484H687.75C600.25 839.484 556.5 799.51 556.5 719.562V651.594C556.5 638.312 552.203 625.292 543.609 612.531C535.016 599.51 524.859 593 513.141 593H456.5V701.984H518.609V839.484Z"/></svg>';

  const ICONS = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  };

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .card {
      --bg: #fff; --elevated: #fafafa; --text: #000; --muted: #737373; --line: #dbdbdb;
      --secondary: #efefef; --secondary-hover: #e4dde9;
      --brand: #8119b5; --brand-hover: #450b62; --brand-tint: rgba(129, 25, 181, 0.07);
      --red: #ed4956; --shadow: 0 4px 12px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(129, 25, 181, 0.06);
      position: fixed; top: 16px; right: 16px; z-index: 2147483647; width: 340px;
      max-height: calc(100vh - 32px); display: flex; flex-direction: column;
      background: var(--bg); color: var(--text); border-radius: 12px; box-shadow: var(--shadow);
      font: 400 14px/18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      overflow: hidden; animation: in 0.18s ease-out;
    }
    .card.dark {
      --bg: #262626; --elevated: #363636; --text: #f5f5f5; --muted: #a8a8a8; --line: #363636;
      --secondary: #363636; --secondary-hover: #4a4a4a; --shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
      --brand: #aa56d5; --brand-hover: #c07fe0; --brand-tint: rgba(170, 86, 213, 0.14);
    }
    @keyframes in { from { opacity: 0; transform: translateY(-8px) scale(0.98); } }
    /* Closing: the list picker folds up first (see hide()), then the card fades. */
    .card.leaving { pointer-events: none; animation: out 0.16s ease-in forwards; }
    @keyframes out { to { opacity: 0; transform: translateY(-8px) scale(0.98); } }
    svg { display: block; width: 100%; height: 100%; }
    button { font: inherit; color: inherit; cursor: pointer; }

    /* Drop target while dragging */
    .drop {
      display: none; margin: 12px; padding: 22px 12px; border-radius: 8px; text-align: center;
      border: 2px dashed var(--line); color: var(--muted); font-weight: 600; transition: all 0.12s;
    }
    .drop .icon { width: 36px; height: 36px; margin: 0 auto 8px; color: var(--text); }
    .card.dropping .drop { display: block; }
    .card.dropping .head, .card.dropping .picker, .card.dropping .progress { display: none; }
    .card.over .drop { border-color: var(--brand); border-style: solid; background: var(--brand-tint); color: var(--brand); }
    .card.over .drop .icon { color: var(--brand); }

    /* Result row */
    .head { display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; }
    .thumb { flex: none; width: 44px; height: 44px; border-radius: 4px; object-fit: cover; background: var(--secondary); }
    .thumb.round { border-radius: 50%; }
    .thumb.icon { padding: 0; background: none; }
    .text { flex: 1; min-width: 0; }
    .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { color: var(--muted); font-size: 12px; margin-top: 2px; }
    .sub b { color: var(--text); font-weight: 600; }
    /* The result is stated in words, as in Instagram's own toasts; errors in red. */
    .card.bad .title { color: var(--red); }
    /* Instagram's grey spinner while fetching */
    .spinner { flex: none; width: 44px; height: 44px; display: grid; place-items: center; }
    .spinner span {
      width: 22px; height: 22px; border-radius: 50%; border: 2.5px solid var(--secondary); border-top-color: var(--muted);
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .text-btn { border: none; background: none; padding: 4px 6px; font-weight: 600; color: var(--brand); }
    .text-btn:hover { color: var(--text); }
    .text-btn.danger { color: var(--red); }
    .close { flex: none; width: 28px; height: 28px; padding: 6px; border: none; background: none; border-radius: 50%; color: var(--muted); }
    .close:hover { background: var(--secondary); color: var(--text); }

    /* List picker, opened with an animation after adding */
    .picker { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.32s cubic-bezier(0.2, 0.8, 0.2, 1); min-height: 0; }
    .picker.open { grid-template-rows: 1fr; }
    .picker-inner { overflow: hidden; min-height: 0; display: flex; flex-direction: column; border-top: 1px solid var(--line); }
    .picker-top { display: flex; align-items: center; gap: 8px; padding: 12px 14px 8px; }
    .picker-top .label { flex: 1; font-weight: 600; }
    .picker-top .hint { color: var(--muted); font-size: 12px; }
    .search { display: flex; align-items: center; gap: 8px; margin: 0 12px 8px; padding: 0 10px; height: 36px; border-radius: 8px; background: var(--secondary); color: var(--muted); }
    .search .i { width: 16px; height: 16px; flex: none; }
    .search input { flex: 1; min-width: 0; border: none; outline: none; background: none; font: inherit; color: var(--text); }
    .grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 4px 12px 12px;
      max-height: 244px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
      /* Fade the edges when the list scrolls */
      mask-image: linear-gradient(to bottom, transparent 0, #000 6px, #000 calc(100% - 14px), transparent 100%);
    }
    .box {
      position: relative; display: flex; flex-direction: column; justify-content: center; gap: 2px;
      min-height: 64px; padding: 10px 34px 10px 12px; text-align: left; border-radius: 8px;
      border: 1px solid var(--line); background: var(--bg);
      transition: border-color 0.12s, background 0.12s;
    }
    /* Boxes slide in only when the picker opens, not on every re-render. */
    .grid.entering .box { opacity: 0; transform: translateY(6px); animation: box-in 0.28s ease-out forwards; }
    @keyframes box-in { to { opacity: 1; transform: none; } }
    .box:hover { background: var(--elevated); }
    .box .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .box .count { color: var(--muted); font-size: 12px; }
    .box .tick {
      position: absolute; top: 50%; right: 10px; width: 20px; height: 20px; margin-top: -10px; padding: 3px;
      border-radius: 50%; border: 1.5px solid var(--line); color: transparent; transition: all 0.12s;
    }
    /* Reordering: drag a box (see startSort); the others slide out of its way. */
    .grid { user-select: none; }
    .grid.sorting .box:not(.dragging) { transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.12s, background 0.12s; }
    .box.dragging { z-index: 2; cursor: grabbing; transition: none; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18); }
    .card.dark .box.dragging { box-shadow: 0 6px 18px rgba(0, 0, 0, 0.6); }
    .box.settling { z-index: 2; transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s; }
    /* Selected: brand border and tint, with a filled circle and white check. */
    .box.on { border-color: var(--brand); background: var(--brand-tint); }
    .box.on .tick { background: var(--brand); border-color: var(--brand); color: #fff; }
    .box.new { align-items: center; justify-content: center; flex-direction: row; gap: 6px; padding: 10px; border-style: dashed; color: var(--muted); font-weight: 600; }
    .box.new .i { width: 18px; height: 18px; }
    .box.new input { width: 100%; border: none; outline: none; background: none; font: inherit; font-weight: 600; color: var(--text); text-align: center; }
    .empty { grid-column: 1 / -1; color: var(--muted); text-align: center; padding: 8px 0; font-size: 12px; }

    /* Countdown until the card closes; pauses on hover */
    .progress { height: 3px; background: transparent; flex: none; }
    .bar { height: 100%; background: linear-gradient(90deg, #450b62, #8119b5 50%, #aa56d5); transform-origin: left; }
    .bar:not(.run) { visibility: hidden; }
    .bar.run { animation: countdown var(--ms) linear forwards; }
    .card:hover .bar.run, .card:focus-within .bar.run { animation-play-state: paused; }
    @keyframes countdown { from { transform: scaleX(1); } to { transform: scaleX(0); } }
  `;

  function isDarkPage() {
    // Instagram's own theme, read from the page background.
    const c = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!c || (c[3] !== undefined && +c[3] === 0)) return matchMedia('(prefers-color-scheme: dark)').matches;
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 128;
  }

  function build() {
    host = document.createElement('div');
    host.id = 'keepkeep-host';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>
      <div class="card">
        <div class="drop"><div class="icon">${LOGO.replaceAll('kk-logo', 'kk-logo-drop')}</div>Drop to save to KeepKeep</div>
        <div class="head">
          <div class="thumb-slot"></div>
          <div class="text"><div class="title"></div><div class="sub"></div></div>
          <div class="action"></div>
          <button class="close" title="Close">${ICONS.close}</button>
        </div>
        <div class="picker"><div class="picker-inner">
          <div class="picker-top"><span class="label">Add to a list</span><span class="hint"></span></div>
          <label class="search" hidden><span class="i">${ICONS.search}</span><input placeholder="Search lists"></label>
          <div class="grid"></div>
        </div></div>
        <div class="progress"><div class="bar"></div></div>
      </div>`;
    card = root.querySelector('.card');
    els = Object.fromEntries(['thumb-slot', 'title', 'sub', 'action', 'picker', 'search', 'grid', 'bar', 'hint']
      .map((c) => [c, root.querySelector('.' + c)]));
    els.searchInput = els.search.querySelector('input');

    root.querySelector('.close').addEventListener('click', () => hide());
    els.bar.addEventListener('animationend', () => hide());
    els.searchInput.addEventListener('input', () => renderBoxes());

    card.addEventListener('dragenter', (e) => { e.preventDefault(); card.classList.add('over'); });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      card.classList.add('over');
    });
    card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget)) card.classList.remove('over'); });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      card.classList.remove('over');
      onDrop?.(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'));
    });
  }

  function mount(state) {
    if (!host) build();
    clearTimeout(hideTimer); // a new state while closing keeps the card
    if (!host.isConnected) {
      // Back on screen: the picker starts closed, never from where it was left.
      closePicker();
      document.documentElement.appendChild(host);
    }
    card.className = `card ${state}${isDarkPage() ? ' dark' : ''}`;
    stopTimer();
    setKeys(false);
  }

  // Closes the card: the list picker folds up first, then the card fades out.
  // `now` removes it at once (e.g. for the download balloons in its place).
  function hide(now) {
    current = null;
    setKeys(false);
    clearTimeout(hideTimer);
    if (!host?.isConnected) return;
    if (now) return host.remove();
    stopTimer();
    const folding = els.picker.classList.contains('open');
    els.picker.classList.remove('open');
    hideTimer = setTimeout(() => {
      card.classList.add('leaving');
      hideTimer = setTimeout(() => {
        host.remove();
        closePicker();
      }, FADE_MS);
    }, folding ? FOLD_MS : 0);
  }

  function startTimer(ms) {
    els.bar.style.setProperty('--ms', ms + 'ms');
    els.bar.classList.remove('run');
    void els.bar.offsetWidth; // restart the animation
    els.bar.classList.add('run');
  }

  function stopTimer() {
    els?.bar.classList.remove('run');
  }

  function setThumb(src, round) {
    const slot = els['thumb-slot'];
    if (src) {
      const img = Object.assign(document.createElement('img'), { className: 'thumb' + (round ? ' round' : ''), src });
      img.onerror = () => setThumb(null, round); // expired or blocked image: show the logo instead
      slot.replaceChildren(img);
    } else {
      const div = document.createElement('div');
      div.className = 'thumb icon' + (round ? ' round' : '');
      div.innerHTML = LOGO;
      slot.replaceChildren(div);
    }
  }

  function setHead(title, sub) {
    els.title.textContent = title;
    els.sub.replaceChildren(...(Array.isArray(sub) ? sub : [sub || '']));
    els.action.replaceChildren();
  }

  function closePicker() {
    els.picker.classList.remove('open');
    els.grid.replaceChildren();
  }

  // ---- States ----

  // `drop` is called with the dropped URL.
  function showDrop(drop) {
    onDrop = drop;
    if (card?.classList.contains('dropping') && host.isConnected) return;
    mount('dropping');
  }

  function isDropping() {
    return !!host?.isConnected && card.classList.contains('dropping');
  }

  function showBusy(title = 'Adding…', sub = 'Fetching details from Instagram') {
    // Adding again while the picker is on screen: keep it open until the new
    // result replaces its boxes, rather than animating it closed and open again.
    const keepPicker = !!host?.isConnected && els.picker.classList.contains('open') && !card.classList.contains('dropping');
    mount('busy');
    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    spinner.innerHTML = '<span></span>';
    els['thumb-slot'].replaceChildren(spinner);
    setHead(title, sub);
    if (keepPicker) current = null; // the boxes belong to the previous item: clicks and 1–9 do nothing
    else closePicker();
  }

  // A short notice with a thumbnail, e.g. after starting downloads.
  function showInfo(title, sub, thumb) {
    mount('done');
    setThumb(thumb, false);
    setHead(title, sub);
    closePicker();
    startTimer(4000);
  }

  function showError(text) {
    mount('bad');
    setThumb(null);
    setHead(text, '');
    closePicker();
    startTimer(SHORT_MS);
  }

  // After adding (or finding it already saved): the item, then the list boxes.
  async function showResult(result, onRemove) {
    const { recordKey } = result;
    const [record, lists, all] = await Promise.all([
      KeepKeep.get(recordKey), KeepKeep.getLists(recordKey[0]), chrome.storage.local.get(null),
    ]);
    if (!record) return showError('Something went wrong');
    const isProfile = recordKey.startsWith('p:');
    const user = record.username && all['u:' + record.username];

    mount(result.state === 'dup' ? 'dup' : 'done');
    setThumb(isProfile ? user?.pic : record.thumb, isProfile);
    const b = (t) => Object.assign(document.createElement('b'), { textContent: t });
    if (isProfile) {
      setHead('@' + record.username, [result.state === 'dup' ? 'Already in ' : 'Saved to ', b('Profiles')]);
    } else {
      const owner = record.username ? `@${record.username}` : 'Media';
      setHead(owner, [result.state === 'dup' ? 'Already in ' : 'Saved to ', b('Media')]);
    }
    if (onRemove) {
      const remove = Object.assign(document.createElement('button'), { className: 'text-btn danger', textContent: 'Remove' });
      remove.addEventListener('click', onRemove);
      els.action.replaceChildren(remove);
    }

    // Counts per list, for the boxes.
    const counts = {};
    for (const [k, v] of Object.entries(all)) {
      if (/^[pm]:/.test(k)) for (const id of v.lists || []) counts[id] = (counts[id] || 0) + 1;
    }
    current = { recordKey, record, lists, counts, inLists: new Set(record.lists || []) };
    els.searchInput.value = '';
    els.search.hidden = lists.length < SEARCH_FROM;
    els.hint.textContent = lists.length ? 'Press 1–9' : '';
    // Boxes slide in when the picker opens; if it stayed open, they just update.
    const entering = !els.picker.classList.contains('open');
    els.grid.classList.toggle('entering', entering);
    renderBoxes();
    if (entering) setTimeout(() => els.grid.classList.remove('entering'), 700);
    requestAnimationFrame(() => els.picker.classList.add('open'));
    setKeys(true);
    startTimer(RESULT_MS);
  }

  function renderBoxes() {
    if (!current) return;
    const q = els.searchInput.value.trim().toLowerCase();
    const shown = current.lists.filter((l) => !q || l.name.toLowerCase().includes(q));
    current.shown = shown;

    const boxes = shown.map((list, i) => {
      const box = document.createElement('button');
      box.className = 'box' + (current.inLists.has(list.id) ? ' on' : '');
      box.style.animationDelay = `${Math.min(i, 8) * 30}ms`;
      box.innerHTML = `<span class="name"></span><span class="count"></span><span class="tick">${ICONS.check}</span>`;
      box.querySelector('.name').textContent = list.name;
      const n = current.counts[list.id] || 0;
      box.querySelector('.count').textContent = `${n} item${n === 1 ? '' : 's'}`;
      box.title = q ? list.name : `${list.name} · drag to reorder`;
      box.dataset.id = list.id;
      box.addEventListener('click', () => {
        if (box.dataset.dragged) delete box.dataset.dragged; // the end of a drag, not a click
        else toggle(list.id);
      });
      // Reordering only makes sense on the full list, not on search results.
      if (!q) box.addEventListener('pointerdown', (e) => startSort(e, box));
      return box;
    });

    const add = document.createElement('button');
    add.className = 'box new';
    add.style.animationDelay = `${Math.min(shown.length, 8) * 30}ms`;
    add.innerHTML = `<span class="i">${ICONS.plus}</span><span>New list</span>`;
    add.addEventListener('click', () => {
      if (add.querySelector('input')) return;
      const input = Object.assign(document.createElement('input'), { placeholder: 'List name', maxLength: 40 });
      input.value = q && !shown.length ? els.searchInput.value.trim() : '';
      add.replaceChildren(input);
      input.focus();
      input.addEventListener('keydown', async (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') return renderBoxes();
        if (e.key !== 'Enter' || !input.value.trim()) return;
        const list = await KeepKeep.createList(input.value, current.recordKey[0]);
        current.lists.push(list);
        els.searchInput.value = '';
        els.search.hidden = current.lists.length < SEARCH_FROM;
        await toggle(list.id);
      });
    });

    const empty = !shown.length && q ? [Object.assign(document.createElement('div'), { className: 'empty', textContent: 'No matching lists' })] : [];
    els.grid.replaceChildren(...boxes, ...empty, add);
  }

  // ---- Reordering lists by dragging a box ----
  // Pointer events, not HTML drag and drop: a native drag would make the page
  // show the "Drop to save" card. A box only starts moving after a few pixels,
  // so a plain click still ticks it. The boxes in the way slide aside (FLIP);
  // on release the new order is saved and used everywhere (card, popup, 1–9).

  const DRAG_FROM = 5; // px of movement before a press becomes a drag
  const EDGE = 28; // px from the grid's top / bottom edge that scroll it

  function startSort(e, box) {
    if (e.button !== 0 || !current) return;
    const s = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, active: false };
    const move = (e) => {
      if (e.pointerId !== s.id) return;
      s.x = e.clientX;
      s.y = e.clientY;
      if (!s.active) {
        if (Math.hypot(s.x - s.x0, s.y - s.y0) < DRAG_FROM) return;
        s.active = true;
        const r = box.getBoundingClientRect();
        s.grabX = s.x0 - r.left; // where the box was grabbed
        s.grabY = s.y0 - r.top;
        box.setPointerCapture(s.id);
        els.grid.classList.remove('entering'); // its animation would override the transform
        els.grid.classList.add('sorting');
        box.classList.add('dragging');
        stopTimer(); // the card mustn't close mid-drag; saveOrder() restarts it
        frame();
      }
      follow();
    };
    const end = (e) => {
      if (e.pointerId !== s.id) return;
      removeEventListener('pointermove', move, true);
      removeEventListener('pointerup', end, true);
      removeEventListener('pointercancel', end, true);
      if (!s.active) return;
      s.active = false;
      box.dataset.dragged = '1'; // swallow the click that follows
      setTimeout(() => delete box.dataset.dragged, 0);
      // Glide into the slot it was dropped on.
      box.classList.replace('dragging', 'settling');
      box.style.transform = '';
      box.addEventListener('transitionend', () => box.classList.remove('settling'), { once: true });
      setTimeout(() => box.classList.remove('settling'), 300);
      els.grid.classList.remove('sorting');
      saveOrder();
    };
    // Keeps scrolling while the pointer rests near the grid's top or bottom.
    const frame = () => {
      if (!s.active) return;
      const g = els.grid.getBoundingClientRect();
      const step = s.y < g.top + EDGE ? -6 : s.y > g.bottom - EDGE ? 6 : 0;
      if (step) {
        els.grid.scrollTop += step;
        follow();
      }
      requestAnimationFrame(frame);
    };
    // The box whose slot is under the pointer swaps places with the dragged one.
    // Slots, not where boxes are on screen: one sliding away mustn't swap back.
    const follow = () => {
      const over = [...els.grid.querySelectorAll('.box[data-id]')].find((b) => {
        if (b === box) return false;
        const r = slot(b);
        return s.x >= r.left && s.x <= r.right && s.y >= r.top && s.y <= r.bottom;
      });
      if (over) flip(() => {
        const boxes = [...els.grid.querySelectorAll('.box[data-id]')];
        if (boxes.indexOf(over) > boxes.indexOf(box)) over.after(box);
        else over.before(box);
      });
      // Keep the dragged box under the pointer, wherever its slot is now.
      const r = slot(box);
      box.style.transform = `translate(${s.x - s.grabX - r.left}px, ${s.y - s.grabY - r.top}px)`;
    };
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', end, true);
    addEventListener('pointercancel', end, true);
  }

  async function saveOrder() {
    if (!current) return;
    const ids = [...els.grid.querySelectorAll('.box[data-id]')].map((b) => b.dataset.id);
    const byId = new Map(current.lists.map((l) => [l.id, l]));
    current.lists = ids.map((id) => byId.get(id));
    current.shown = current.lists;
    startTimer(RESULT_MS); // interacting keeps the card open
    await KeepKeep.reorderLists(current.recordKey[0], ids);
  }

  // A box's place in the grid, without the transform it may be sliding with.
  function slot(b) {
    const r = b.getBoundingClientRect();
    const t = getComputedStyle(b).transform;
    const m = t && t !== 'none' ? new DOMMatrixReadOnly(t) : { m41: 0, m42: 0 };
    return { left: r.left - m.m41, top: r.top - m.m42, right: r.right - m.m41, bottom: r.bottom - m.m42 };
  }

  // Runs `change` (which moves boxes in the DOM) and animates every other box
  // from where it was on screen to its new place.
  function flip(change) {
    const boxes = [...els.grid.querySelectorAll('.box:not(.dragging)')];
    const before = new Map(boxes.map((b) => [b, b.getBoundingClientRect()]));
    change();
    for (const b of boxes) {
      b.style.transition = 'none';
      b.style.transform = '';
    }
    for (const b of boxes) {
      const was = before.get(b);
      const now = b.getBoundingClientRect();
      if (was.left !== now.left || was.top !== now.top) b.style.transform = `translate(${was.left - now.left}px, ${was.top - now.top}px)`;
    }
    void els.grid.offsetWidth;
    for (const b of boxes) {
      b.style.transition = '';
      b.style.transform = '';
    }
  }

  async function toggle(listId) {
    if (!current) return;
    const on = !current.inLists.has(listId);
    if (on) current.inLists.add(listId);
    else current.inLists.delete(listId);
    current.counts[listId] = (current.counts[listId] || 0) + (on ? 1 : -1);
    renderBoxes();
    startTimer(RESULT_MS); // interacting keeps the card open
    await KeepKeep.setInList(current.recordKey, listId, on);
  }

  // 1–9 toggle the first nine lists while the picker is open.
  function setKeys(on) {
    if (keyHandler) removeEventListener('keydown', keyHandler, true);
    keyHandler = null;
    if (!on) return;
    keyHandler = (e) => {
      if (!current || e.metaKey || e.ctrlKey || e.altKey || !/^[1-9]$/.test(e.key)) return;
      if (KeepKeep.isTyping(e)) return;
      const list = current.shown?.[+e.key - 1];
      if (!list) return;
      e.preventDefault();
      e.stopPropagation();
      toggle(list.id);
    };
    addEventListener('keydown', keyHandler, true);
  }

  // After removing: what was removed, with an undo button.
  function showRemoved(title, thumb, round, onUndo) {
    mount('removed');
    setThumb(thumb, round);
    setHead(title, 'Removed from KeepKeep');
    closePicker();
    const undo = Object.assign(document.createElement('button'), { className: 'text-btn', textContent: 'Undo' });
    undo.addEventListener('click', onUndo);
    els.action.replaceChildren(undo);
    startTimer(5000);
  }

  // ---- Download card ----
  // One card for every download in progress, top right. Downloading several
  // posts one after another adds them to the same card ("Downloading 2 posts").
  // The smart list never scrolls: finished files fold into "✓ n saved", the
  // file being downloaded and the next two show, the rest wait in "+n more".
  // Rows glide in and out and the card eases to its new height. The minimise
  // button folds the list away; the header then says how far it is.

  const ROW_H = 52; // one file row
  const SLOTS = 3; // file rows: the one downloading and two in the list
  const DL_STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .stack {
      --bg: #fff; --text: #000; --muted: #737373; --secondary: #efefef; --brand: #8119b5; --green: #58c322; --red: #ed4956;
      --panel: #f7f5f9; --panel-track: #e6e0ec; --pill-line: #e3e3e3; --pill-text: #262626;
      --shadow: 0 6px 24px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.08);
      position: fixed; top: 16px; right: 16px; z-index: 2147483646; width: 320px; pointer-events: none;
      font: 400 14px/18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: var(--text);
    }
    .stack.dark { --bg: #262626; --text: #f5f5f5; --muted: #a8a8a8; --secondary: #363636; --brand: #aa56d5; --shadow: 0 6px 24px rgba(0, 0, 0, 0.55);
      --panel: #2f2a34; --panel-track: #453c4d; --pill-line: #4a4a4a; --pill-text: #f5f5f5; }
    .job {
      position: relative; background: var(--bg); border-radius: 14px; box-shadow: var(--shadow); overflow: hidden; pointer-events: auto;
      animation: slide-in 0.34s cubic-bezier(0.2, 0.8, 0.2, 1) both; transition: opacity 0.2s;
    }
    .job.leaving { animation: slide-out 0.32s ease-in both; }
    @keyframes slide-in { from { opacity: 0; transform: translateX(40px); } }
    @keyframes slide-out { to { opacity: 0; transform: translateX(40px); } }
    .bubble { position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; }
    .header { clip-path: inset(0 round 14px 14px 0 0); }
    .thumb { flex: none; width: 40px; height: 40px; border-radius: 6px; object-fit: cover; background: var(--secondary); display: grid; place-items: center; color: var(--muted); }
    .item .thumb { width: 36px; height: 36px; }
    .thumb.logo { background: none; }
    .thumb.logo svg { width: 100%; height: 100%; }
    .thumb svg { width: 20px; height: 20px; }
    .text { flex: 1; min-width: 0; }
    .name { font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { color: var(--muted); font-size: 12px; margin-top: 1px; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bad .name { color: var(--red); }
    .state { flex: none; width: 22px; height: 22px; display: grid; place-items: center; }
    .spin { width: 20px; height: 20px; border-radius: 50%; border: 2.5px solid var(--secondary); border-top-color: var(--muted); animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .done-mark { width: 22px; height: 22px; border-radius: 50%; background: var(--green); color: #fff; padding: 4px; animation: pop 0.25s ease-out; }
    @keyframes pop { from { transform: scale(0.4); opacity: 0; } }
    .pct { font-size: 12px; font-weight: 600; color: var(--muted); font-variant-numeric: tabular-nums; }
    .bar { position: absolute; left: 0; bottom: 0; height: 2px; width: 0; background: linear-gradient(90deg, #450b62, #8119b5 50%, #aa56d5); transition: width 0.3s ease; }
    .done .bar { background: var(--green); }
    /* Saved before, so not downloaded again (specs/2026-10-28-no-duplicate-downloads.md) */
    .skipped .done-mark { background: var(--secondary); color: var(--muted); }
    .skipped .bar { background: var(--secondary); }
    .again {
      flex: none; height: 26px; padding: 0 10px; border: 0; border-radius: 13px; background: var(--brand); color: #fff;
      font: 600 12px/26px inherit; font-family: inherit; white-space: nowrap; cursor: pointer; animation: pop 0.25s ease-out;
    }
    .again:hover { filter: brightness(1.1); }
    svg { display: block; width: 100%; height: 100%; }
    /* The minimise button */
    .min {
      flex: none; width: 24px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 7px; padding: 0;
      background: var(--secondary); color: var(--muted); cursor: pointer; transition: color 0.15s, filter 0.15s;
    }
    .min:hover { color: var(--text); filter: brightness(0.95); }
    .min svg { width: 14px; height: 14px; transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1); }
    .job.collapsed .min svg { transform: rotate(180deg); }
    /* While files download, a soft panel under the header holds the count,
       the bar and Stop (the header's own spinner and bar step aside). After
       Stop, one row says so and Resume sits in the header. */
    .panel {
      margin: 0 12px 12px; padding: 10px 10px 10px 12px; border-radius: 10px; background: var(--panel);
      display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 12px; row-gap: 7px; align-items: center;
    }
    .panel .count { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .panel .count b { color: var(--text); font-weight: 600; }
    .panel .meter { height: 4px; border-radius: 2px; background: var(--panel-track); overflow: hidden; }
    .panel .fill { width: 0; height: 100%; border-radius: 2px; background: linear-gradient(90deg, #450b62, #8119b5 50%, #aa56d5); transition: width 0.3s ease; }
    .panel .pill { grid-row: 1 / span 2; grid-column: 2; }
    .job.paneled .header .bar, .job.paneled .header .state, .job.halted .header .bar, .job.halted .header .state, .job.halted .header .min, .job.ended .header .min { display: none; }
    .pill {
      flex: none; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 11px 0 9px; border-radius: 13px; cursor: pointer;
      font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; white-space: nowrap;
      transition: background 0.15s, border-color 0.15s, color 0.15s, filter 0.15s;
    }
    .pill svg { width: 10px; height: 10px; }
    .stop { border: 1px solid var(--pill-line); background: var(--bg); color: var(--pill-text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06); }
    .stop:hover { background: #fff1f2; border-color: #f7c5ca; color: var(--red); }
    .resume { border: 1px solid transparent; background: var(--brand); color: #fff; box-shadow: 0 1px 3px rgba(129, 25, 181, 0.35); }
    .resume:hover { filter: brightness(1.1); }
    .note { display: flex; align-items: center; gap: 8px; padding: 11px 14px; border-top: 1px solid var(--secondary); font-size: 13px; }
    .note b { font-weight: 600; white-space: nowrap; }
    .note .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
    .note .m { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    /* Only when files were really saved (an earlier post): deletes them again */
    .trash {
      flex: none; margin-left: auto; width: 28px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px;
      background: none; color: var(--muted); cursor: pointer; transition: background 0.15s, color 0.15s;
    }
    .trash svg { width: 17px; height: 17px; }
    .trash:hover { background: #fff1f2; color: var(--red); }
    .trash:disabled { opacity: 0.4; cursor: default; }
    .panel.gone, .note.gone, .pill.gone { display: none; }
    /* The list: its height eases to the content; rows glide (see layout()). */
    .listbox { position: relative; overflow: hidden; border-top: 1px solid var(--secondary); transition: height 0.38s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s, border-color 0.25s; clip-path: inset(0 round 0 0 14px 14px); }
    .job.collapsed .listbox { opacity: 0; border-top-color: transparent; }
    .items { position: relative; padding: 4px; display: flex; flex-direction: column; }
    /* The files are one list in a window of fixed rows: it scrolls by itself to
       the file downloading, and by hand; the page under it doesn't scroll. */
    .track {
      position: relative; overflow-y: auto; flex: none; overscroll-behavior: contain;
      scrollbar-width: thin; scrollbar-color: transparent transparent;
      transition: height 0.38s cubic-bezier(0.2, 0.8, 0.2, 1), scrollbar-color 0.2s;
    }
    .track:hover { scrollbar-color: var(--secondary) transparent; }
    .reel .item { height: ${ROW_H}px; }
    /* The file downloading has its own fixed place above the list; scrolling never moves it. */
    .now { position: relative; flex: none; }
    .now .item { height: ${ROW_H}px; }
    .now.ruled { border-bottom: 1px solid var(--secondary); }
    .now .item.rise { animation: rise 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
    @keyframes rise { from { opacity: 0; transform: translateY(14px); } }
    .row { border-radius: 10px; transition: opacity 0.35s, transform 0.38s cubic-bezier(0.2, 0.8, 0.2, 1); }
    .row.gone { display: none; }
    .row.waiting { opacity: 0.5; }
    .row.out { position: absolute; left: 4px; right: 4px; opacity: 0; transform: translateY(-14px) scale(0.97); pointer-events: none; }
    .row.in { opacity: 0; transform: translateY(10px); }
    .item { padding: 8px 10px; }
    .item:hover { background: var(--secondary); }
    .sumrow { display: flex; align-items: center; gap: 10px; padding: 7px 10px; font-size: 12.5px; font-weight: 600; color: var(--muted); }
    .sumrow.saved { color: var(--text); height: 40px; }
    .sumrow.bad { color: var(--red); }
    .sumrow .check { width: 18px; height: 18px; border-radius: 50%; background: var(--green); color: #fff; padding: 3px; flex: none; transition: background 0.25s; }
    .sumrow.zero { color: var(--muted); }
    .sumrow.zero .check { background: var(--secondary); color: transparent; }
    .sumrow .check.pop { animation: pop 0.25s ease-out; }
    .stackthumbs { display: flex; margin-left: auto; }
    .stackthumbs img, .stackthumbs .ph { width: 24px; height: 24px; border-radius: 6px; object-fit: cover; border: 2px solid var(--bg); margin-left: -8px; background: var(--secondary); box-sizing: content-box; }
    .stackthumbs :first-child { margin-left: 0; }
    .sumrow.more { justify-content: center; font-weight: 500; font-size: 12px; padding: 4px 10px 6px; min-height: 28px; }
    /* Over one of KeepKeep's own buttons under the card: it fades and the click goes through. */
    .stack.through .job { opacity: 0.18; }
    .stack.through .job, .stack.through .job * { pointer-events: none; }
    .sumrow.more.back { color: var(--brand); cursor: pointer; }
    .sumrow.more.back:hover { text-decoration: underline; }
    @media (prefers-reduced-motion: reduce) { .row, .listbox, .job, .track { transition: none; animation: none; } }
  `;
  const DL_ICONS = {
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v12M7 10.5l5 5 5-5"/><path d="M4 16.5v2a2.5 2.5 0 0 0 2.5 2.5h11a2.5 2.5 0 0 0 2.5-2.5v-2"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 15l5-5 9 9"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
    stop: '<svg viewBox="0 0 10 10"><rect width="10" height="10" rx="2" fill="currentColor"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/></svg>',
    resume: '<svg viewBox="0 0 10 10"><path d="M2 1.2v7.6a.6.6 0 0 0 .9.5l6.2-3.8a.6.6 0 0 0 0-1L2.9.7a.6.6 0 0 0-.9.5z" fill="currentColor"/></svg>',
  };
  let dlHost, dlStack;
  const dlJobs = new Map(); // job → { username, items: [file], finished, failed }
  let board = null; // the card: { card, header, box, list, savedRow, moreRow, files: [], peak, collapsed, saved, endTimer }

  const el = (tag, cls, html) => Object.assign(document.createElement(tag), { className: cls || '', innerHTML: html || '' });
  const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const { plural } = KeepKeep;

  function dlMount() {
    if (!dlHost) {
      dlHost = document.createElement('div');
      dlHost.id = 'keepkeep-downloads';
      const root = dlHost.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${DL_STYLE}</style><div class="stack"></div>`;
      dlStack = root.querySelector('.stack');
    }
    if (!dlHost.isConnected) document.documentElement.appendChild(dlHost);
    dlStack.classList.toggle('dark', isDarkPage());
  }

  function bubble(cls, thumb, name, sub) {
    const b = el('div', `bubble ${cls}`);
    const t = thumb ? Object.assign(el('img', 'thumb'), { src: thumb }) : el('div', 'thumb logo', LOGO);
    if (thumb) t.onerror = () => t.replaceWith(el('div', 'thumb logo', LOGO));
    b.append(t, el('div', 'text'), el('div', 'state', '<div class="spin"></div>'), el('div', 'bar'));
    b.querySelector('.text').append(Object.assign(el('div', 'name'), { textContent: name }), Object.assign(el('div', 'sub'), { textContent: sub }));
    return b;
  }

  const setText = (b, name, sub) => {
    if (name != null) b.querySelector('.name').textContent = name;
    if (sub != null) b.querySelector('.sub').textContent = sub;
  };
  const markDone = (b) => {
    b.classList.add('done');
    b.querySelector('.state').innerHTML = `<div class="done-mark">${ICONS.check}</div>`;
    b.querySelector('.bar').style.width = '100%';
  };

  // The card, made on the first download and reused while any is running.
  function boardFor() {
    dlMount();
    if (board && board.card.isConnected && !board.card.classList.contains('leaving')) {
      clearTimeout(board.endTimer);
      return board;
    }
    const card = el('div', 'job');
    const header = bubble('header', null, 'Preparing download…', 'Finding the best quality');
    const min = el('button', 'min', DL_ICONS.chevron);
    min.title = 'Hide the files (the download goes on)';
    min.addEventListener('click', (e) => { e.stopPropagation(); if (board === b) collapse(!b.collapsed); });
    const panel = el('div', 'panel gone', `<div class="count"></div><button class="pill stop" type="button">${DL_ICONS.stop}Stop</button><div class="meter"><div class="fill"></div></div>`);
    const stop = panel.querySelector('.stop');
    stop.title = 'Stop downloading (the files saved so far stay)';
    const note = el('div', 'note gone');
    const resume = el('button', 'pill resume gone', `${DL_ICONS.resume}Resume`);
    resume.title = 'Download the files that were not saved';
    header.querySelector('.state').before(resume, min);
    const box = el('div', 'listbox');
    const list = el('div', 'items');
    const savedRow = el('div', 'row sumrow saved gone', `<span class="check">${ICONS.check}</span><span class="label"></span><span class="stackthumbs"></span>`);
    const now = el('div', 'now');
    const track = el('div', 'track');
    const reel = el('div', 'reel');
    track.append(reel);
    const moreRow = el('div', 'row sumrow more gone');
    list.append(savedRow, now, track, moreRow);
    const b = { card, header, panel, note, resume, box, list, now, track, reel, savedRow, moreRow, files: [], peak: 0, collapsed: false, saved: -1, browsing: false };
    stop.addEventListener('click', (e) => {
      e.stopPropagation();
      const jobs = [...dlJobs].filter(([, j]) => !j.finished && !j.failed).map(([job]) => job);
      if (!jobs.length || board !== b) return;
      stop.classList.add('gone');
      b.stopping = true;
      headerText();
      downloads.onStop?.(jobs);
      // Whatever doesn't answer soon is ended here, so the card never stays at "Stopping…".
      setTimeout(() => { for (const job of jobs) if (!dlJobs.get(job)?.finished && !dlJobs.get(job)?.failed) downloads.finish(job, { stopped: true }); }, 4000);
    });
    resume.addEventListener('click', (e) => {
      e.stopPropagation();
      if (board !== b || !b.halted) return;
      clearTimeout(b.endTimer);
      downloads.onResume?.();
    });
    // Scrolling by hand stops the list following the download; it comes back
    // to the file downloading 1.5 s after the pointer leaves the card, or at
    // once with "Back to current". The handlers keep to their own card: a
    // leaving card (no longer `board`) still gets pointer events.
    const relayout = () => { if (board === b) layout(); };
    const browse = () => { clearTimeout(b.backTimer); if (!b.browsing) { b.browsing = true; relayout(); } };
    const back = () => { clearTimeout(b.backTimer); if (b.browsing) { b.browsing = false; relayout(); } };
    for (const type of ['wheel', 'touchstart', 'pointerdown']) track.addEventListener(type, browse, { passive: true });
    card.addEventListener('pointerleave', () => { if (b.browsing) b.backTimer = setTimeout(back, 1500); });
    card.addEventListener('pointerenter', () => { clearTimeout(b.backTimer); if (b.ending) clearTimeout(b.endTimer); });
    card.addEventListener('pointerleave', () => { if (b.ending && board === b) leaveLater(b, 2500); });
    moreRow.addEventListener('click', (e) => { if (b.browsing) { e.stopPropagation(); back(); } });
    // The list's height eases with the window; the card follows once it has settled.
    track.addEventListener('transitionend', (e) => { if (e.propertyName === 'height' && board === b) fitHeight(); });
    box.append(list);
    box.style.height = '0px';
    card.append(header, panel, note, box);
    dlStack.append(card);
    board = b;
    return b;
  }

  const active = () => [...dlJobs.values()].filter((j) => !j.finished && !j.failed);

  // Header text: what's going on, for one post or several.
  function headerText() {
    const b = board;
    if (!b) return;
    const files = b.files.filter((f) => !f.job.failed);
    const posts = new Set(files.map((f) => f.job)).size;
    const done = files.filter((f) => f.done).length;
    paintPanel();
    if (!files.length || b.halted) return; // still preparing, or stopped (maybeEnd wrote it)
    if (posts > 1) setText(b.header, null, plural(files.length, 'file'));
    else setText(b.header, null, files[0].job.username ? '@' + files[0].job.username : '');
    if (posts > 1) setText(b.header, `Downloading ${plural(posts, 'post')}`);
    else if (files.length === 1) setText(b.header, `Downloading ${files[0].kind === 'video' ? 'video' : 'photo'}`);
    else setText(b.header, `Downloading ${files.length} files`);
  }

  // The panel: "2 of 5 saved · 44%", the bar and Stop, while anything runs.
  function paintPanel() {
    const b = board;
    const files = b.files.filter((f) => !f.job.failed);
    const on = active().length > 0 && !b.halted;
    b.panel.classList.toggle('gone', !on);
    b.card.classList.toggle('paneled', on);
    if (!on) return;
    const done = files.filter((f) => f.done).length;
    const pct = files.length ? Math.round(b.peak * 100) : 0;
    b.panel.querySelector('.count').innerHTML = b.stopping ? '<b>Stopping…</b>'
      : files.length ? `<b>${done} of ${files.length}</b> saved · ${pct}%` : 'Getting the files…';
    b.panel.querySelector('.fill').style.width = `${pct}%`;
  }

  function overall() {
    const b = board;
    const files = b.files.filter((f) => !f.job.failed);
    if (!files.length) return;
    const all = files.reduce((s, f) => s + (f.done ? 1 : f.f || 0), 0) / files.length;
    b.peak = Math.max(b.peak, all); // never steps back
    b.header.querySelector('.bar').style.width = `${Math.round(b.peak * 100)}%`;
    paintPanel();
  }

  function collapse(on) {
    const b = board;
    b.collapsed = on;
    b.card.classList.toggle('collapsed', on);
    b.header.querySelector('.min').title = on ? 'Show the files' : 'Hide the files (the download goes on)';
    fitHeight();
    headerText();
  }

  function fitHeight() {
    const b = board;
    b.box.style.height = b.collapsed ? '0px' : `${b.list.offsetHeight}px`;
  }

  // The file downloading (the first unfinished one; at the end the last file)
  // sits in its own fixed place, under "✓ n of N saved". The other files stay
  // in their order in a list below it, a window of up to two rows: it shows
  // the files after the one downloading and scrolls on as files finish, or by
  // hand (then it stays put). A finished file drops from the fixed place into
  // the list and the next one rises in. The card's height is fixed; it
  // changes only when another post joins.
  function layout() {
    const b = board;
    if (!b) return;
    const files = b.files.filter((f) => !f.job.failed);
    const open = files.findIndex((f) => !f.done);
    const cur = files[open < 0 ? files.length - 1 : open];
    // The fixed place: the current file; the list: all the others, in order.
    const was = b.now.firstElementChild;
    if (cur && was !== cur.el) {
      // Only the two rows move, so a list scrolled by hand stays where it is.
      const i = files.findIndex((f) => f.el === was);
      if (i >= 0) b.reel.insertBefore(was, files.slice(i + 1).find((f) => f.el.parentNode === b.reel)?.el || null);
      cur.el.classList.remove('rise');
      b.now.replaceChildren(cur.el);
      if (was) { void cur.el.offsetWidth; cur.el.classList.add('rise'); }
    }
    const rest = files.filter((f) => f !== cur);
    const slots = Math.min(rest.length, SLOTS - 1);
    const next = open < 0 ? rest.length : open; // the first file after the current one, in the list
    const start = Math.max(0, Math.min(next, rest.length - slots));
    rest.forEach((f, i) => {
      f.el.classList.toggle('away', i < start || i >= start + slots);
      f.el.classList.toggle('waiting', !f.done && !f.started);
    });
    cur?.el.classList.remove('away');
    cur?.el.classList.toggle('waiting', !cur.done && !cur.started);
    b.now.classList.toggle('ruled', slots > 0);
    b.track.style.height = `${slots * ROW_H}px`;
    if (!b.browsing && Math.abs(b.track.scrollTop - start * ROW_H) > 0.5) {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      b.track.scrollTo({ top: start * ROW_H, behavior: still || !b.card.isConnected ? 'instant' : 'smooth' });
    }
    const many = files.length > SLOTS;
    b.savedRow.classList.add('gone'); // the panel above says how many are saved
    b.moreRow.classList.toggle('gone', !many);
    const saved = files.filter((f) => f.done).length;
    if (saved !== b.saved) {
      b.savedRow.classList.toggle('zero', !saved);
      if (saved > b.saved && b.saved >= 0) {
        const check = b.savedRow.querySelector('.check');
        check.classList.remove('pop'); void check.offsetWidth; check.classList.add('pop');
      }
      b.saved = saved;
      const pics = files.filter((f) => f.done).slice(-4).map((f) => (f.thumb
        ? Object.assign(document.createElement('img'), { src: f.thumb, alt: '', onerror() { this.replaceWith(el('span', 'ph')); } })
        : el('span', 'ph')));
      b.savedRow.querySelector('.stackthumbs').replaceChildren(...pics);
    }
    b.savedRow.querySelector('.label').textContent = `${saved} of ${files.length} saved`;
    const more = rest.length - start - slots;
    b.moreRow.classList.toggle('back', b.browsing);
    b.moreRow.textContent = b.browsing ? 'Back to current' : more > 0 ? `+${more} more` : '';
    fitHeight();
    headerText();
  }

  // All done (or failed): the header says so, then the card leaves. Files
  // saved before were skipped: the header says that too, and "Download again"
  // saves just those (the card then waits longer, and while hovered).
  function maybeEnd() {
    const b = board;
    if (!b || active().length) return;
    const files = b.files.filter((f) => !f.job.failed);
    const skipped = files.filter((f) => f.skipped).length;
    const missed = [...dlJobs.values()].filter((j) => j.failed).length;
    const again = [...new Set(files.map((f) => f.job.again).filter(Boolean))];
    clearTimeout(b.endTimer);
    b.header.querySelector('.again')?.remove();
    const stoppedJobs = [...dlJobs.values()].filter((j) => j.stopped);
    b.halted = stoppedJobs.length > 0;
    b.card.classList.toggle('halted', b.halted);
    b.card.classList.toggle('ended', !b.halted); // done: the title gets the chevron's room
    paintPanel();
    if (b.halted) {
      // The header says whose files these are, one row says what happened,
      // Resume (across from the name) brings the rest back.
      const saved = files.filter((f) => !f.skipped).length;
      const total = saved + stoppedJobs.reduce((n, j) => n + (j.dropped || 0), 0);
      const users = [...new Set([...dlJobs.values()].map((j) => j.username).filter(Boolean))];
      setText(b.header, users.length === 1 ? '@' + users[0] : 'Download stopped', total ? plural(total, 'file') : '');
      b.note.innerHTML = `<span class="dot"></span><b>Download stopped</b><span class="m">· ${saved ? `${saved} of ${plural(total, 'file')} saved` : 'nothing was saved'}</span>`;
      // The post that was downloading never reached the folder; files of posts
      // that had finished did: the trash deletes those again.
      const done = [...dlJobs.values()].filter((j) => j.finished && !j.stopped && j.ids?.length);
      if (saved && done.length && downloads.onTrash) {
        const bin = el('button', 'trash', DL_ICONS.trash);
        bin.title = `Delete the ${plural(saved, 'saved file')} from Downloads/KeepKeep`;
        bin.setAttribute('aria-label', bin.title);
        bin.addEventListener('click', async (e) => {
          e.stopPropagation();
          bin.disabled = true;
          clearTimeout(b.endTimer);
          const res = await downloads.onTrash({ ids: done.flatMap((j) => j.ids), posts: done.flatMap((j) => j.posts || []) });
          if (board !== b) return;
          if (res?.ok) {
            for (const j of done) { for (const it of j.items) it.el.remove(); j.ids = []; }
            b.files = b.files.filter((f) => !done.includes(f.job));
            b.resume.classList.add('gone');
            b.note.innerHTML = `<span class="dot"></span><b>Download undone</b><span class="m">· ${plural(res.deleted || saved, 'file')} deleted</span>`;
            layout();
          } else {
            b.note.innerHTML = `<span class="dot"></span><b>Couldn't delete the files</b><span class="m">· they are in Downloads/KeepKeep</span>`;
          }
          leaveLater(b, 2500);
        });
        b.note.append(bin);
      }
      b.note.classList.remove('gone');
      b.resume.classList.toggle('gone', !downloads.canResume?.());
    } else if (files.length) {
      if (skipped === files.length) {
        setText(b.header, 'Already downloaded', files.length === 1 ? files[0].filename : `${plural(files.length, 'file')}, downloaded before`);
      } else {
        setText(b.header, 'Saved to Downloads/KeepKeep', skipped ? `${plural(files.length, 'file')} · ${skipped} downloaded before`
          : files.length === 1 ? files[0].filename : plural(files.length, 'file'));
      }
      // The red line about a failed one is gone by now: the end says it once more.
      if (missed) setText(b.header, null, `${plural(files.length, 'file')} · ${missed} not downloaded, see KeepKeep → Downloads`);
      markDone(b.header);
      b.header.classList.toggle('skipped', skipped === files.length);
    }
    if (again.length && !b.halted) {
      const button = el('button', 'again');
      button.textContent = 'Download again';
      button.title = 'Download the skipped files once more (e.g. if you deleted them)';
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        leave(b);
        again.forEach((fn) => fn());
      });
      b.header.querySelector('.state').before(button);
    }
    b.ending = true;
    if (!b.card.matches(':hover')) leaveLater(b, b.halted ? 6000 : again.length || missed ? 9000 : files.length ? 4000 : 3500);
  }

  function leaveLater(b, ms) {
    clearTimeout(b.endTimer);
    b.endTimer = setTimeout(() => { if (!active().length) leave(b); }, ms);
  }

  function leave(b) {
    clearTimeout(b.endTimer);
    clearTimeout(b.backTimer);
    for (const [job, j] of dlJobs) if (j.finished || j.failed) dlJobs.delete(job);
    b.card.classList.add('leaving');
    setTimeout(() => b.card.remove(), 320);
    if (board === b) board = null;
  }

  const downloads = {
    start(job) {
      hide(true); // the corner card would sit under the download card
      const b = boardFor();
      dlJobs.set(job, { items: [], username: null });
      b.ending = false;
      clearTimeout(b.endTimer);
      b.header.querySelector('.again')?.remove();
      b.panel.querySelector('.stop').classList.remove('gone');
      b.card.classList.remove('ended');
      b.stopping = false;
      if (b.halted) {
        // Resume: the same card goes on; the files saved before stay in it.
        b.halted = false;
        b.card.classList.remove('halted');
        b.note.classList.add('gone');
        b.resume.classList.add('gone');
        for (const j of dlJobs.values()) j.stopped = false;
        b.peak = 0;
        setText(b.header, 'Preparing download…', 'Finding the best quality');
      }
      paintPanel();
      if (b.header.classList.contains('done') || b.header.classList.contains('bad')) {
        b.header.classList.remove('done', 'bad', 'skipped');
        b.header.querySelector('.state').innerHTML = '<div class="spin"></div>';
        if (!b.files.length) setText(b.header, 'Preparing download…', 'Finding the best quality');
      }
    },

    items(job, { username, files }) {
      const j = dlJobs.get(job);
      if (!j || !board) return;
      j.username = username;
      for (const f of files) {
        const row = bubble('row item gone', f.thumb, f.filename, 'Waiting…');
        if (!f.thumb) row.querySelector('.thumb').innerHTML = DL_ICONS[f.kind] || DL_ICONS.image;
        row.querySelector('.state').innerHTML = '<span class="pct"></span>';
        row.classList.remove('gone');
        board.reel.append(row);
        const it = { el: row, job: j, kind: f.kind, filename: f.filename, thumb: f.thumb, loaded: 0, total: 0, done: false };
        j.items.push(it);
        board.files.push(it);
      }
      layout();
    },

    // `phase` while a video's DASH files are put into one MP4 after they were
    // fetched: 'convert' (Best) or 'join' (Original), `fraction` 0–1.
    // `fallbackHeight` (e.g. 720) when the video's single file was saved
    // instead of its DASH files: shown quietly after the size.
    // `skipped` (with `at`, when): downloaded before, not downloaded again.
    progress(job, index, loaded, total, done, { phase, fraction, fallbackHeight, skipped, at } = {}) {
      const it = dlJobs.get(job)?.items[index];
      if (!it || it.done || !board) return;
      if (skipped) {
        Object.assign(it, { done: true, skipped: true, started: true, f: 1 });
        it.el.classList.add('skipped');
        const when = at ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
        setText(it.el, null, `Downloaded before${when ? ' · ' + when : ''}`);
        markDone(it.el);
        overall();
        layout();
        return;
      }
      if (!it.started) { it.started = true; it.el.classList.remove('waiting'); }
      Object.assign(it, { loaded, total: total || it.total });
      it.f = phase ? Math.min(1, Math.max(0, fraction || 0)) : it.total ? loaded / it.total : 0;
      it.el.querySelector('.bar').style.width = `${Math.round(it.f * 100)}%`;
      if (done) {
        it.done = true;
        setText(it.el, null, fallbackHeight ? `${size(loaded)} · ${fallbackHeight}p` : size(loaded));
        markDone(it.el);
        layout();
      } else if (phase) {
        setText(it.el, null, phase === 'convert' ? `Converting ${Math.round(it.f * 100)}%` : 'Joining…');
        it.el.querySelector('.pct').textContent = '';
      } else {
        setText(it.el, null, it.total ? `${size(loaded)} of ${size(it.total)}` : size(loaded));
        it.el.querySelector('.pct').textContent = it.total ? `${Math.round(it.f * 100)}%` : '';
      }
      overall();
      if (board.collapsed) headerText();
    },

    // Something became resumable after the card had ended (posts that were
    // waiting in the queue): show Resume.
    resumable() {
      if (board?.halted) board.resume.classList.toggle('gone', !downloads.canResume?.());
    },

    finish(job, res) {
      const j = dlJobs.get(job);
      if (!j || !board) return;
      j.finished = true;
      j.again = res?.again || null;
      j.stopped = !!res?.stopped;
      j.ids = res?.ids || [];
      j.posts = res?.posts || [];
      if (j.stopped) {
        // A stopped post reaches the folder with nothing: its files leave the list.
        const kept = new Set(res?.saved || []);
        const gone = j.items.filter((it, i) => !kept.has(i));
        j.dropped = gone.filter((it) => !it.skipped).length;
        for (const it of gone) it.el.remove();
        board.files = board.files.filter((f) => !gone.includes(f));
        if (!board.files.length) board.browsing = false;
      }
      for (const it of j.items) if (!it.done) { it.done = true; markDone(it.el); }
      overall();
      layout();
      maybeEnd();
    },

    fail(job, text, sub = 'Try again in a moment') {
      const j = dlJobs.get(job);
      if (!j || !board) return;
      j.failed = true;
      for (const it of j.items) it.el.remove();
      board.files = board.files.filter((f) => f.job !== j);
      if (!board.files.length && !active().length) {
        // Nothing else running: the header tells it, as before.
        board.header.classList.add('bad');
        board.header.querySelector('.state').innerHTML = '';
        setText(board.header, text, sub);
      } else {
        // Others go on: a red line in the list for a few seconds.
        const row = el('div', 'row sumrow bad in');
        row.textContent = text;
        board.list.insertBefore(row, board.moreRow);
        requestAnimationFrame(() => row.classList.remove('in'));
        setTimeout(() => { row.classList.add('out'); setTimeout(() => { row.remove(); layout(); }, 320); }, 3500);
      }
      layout();
      maybeEnd();
    },
  };

  // Click-through, only for KeepKeep's own buttons under the card (Download,
  // Profile, Media…): over one of them the card fades and the click reaches
  // it, so the next download needn't wait. Anywhere else the card stays put.
  let throughFrame = 0, px = 0, py = 0;
  addEventListener('pointermove', (e) => {
    px = e.clientX; py = e.clientY; // the latest position, used by the next frame
    if (!dlStack?.children.length || throughFrame) return;
    throughFrame = requestAnimationFrame(() => {
      throughFrame = 0;
      const x = px, y = py;
      const card = dlStack.querySelector('.job');
      const r = card?.getBoundingClientRect();
      const over = r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      // The card's own buttons (minimise, Download again) always stay clickable.
      const onMin = [...(card?.querySelectorAll('.min, .pill, .again, .trash') || [])].some((n) => {
        const r = n.getBoundingClientRect();
        return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4;
      });
      const under = over && !onMin && document.elementsFromPoint(x, y).find((n) => n !== dlHost && !dlHost.contains(n));
      dlStack.classList.toggle('through', !!under?.closest?.('[data-keepkeep]'));
    });
  }, { passive: true, capture: true });


  return { isDarkPage, showDrop, isDropping, showBusy, showInfo, showError, showResult, showRemoved, hide, downloads };
})();
