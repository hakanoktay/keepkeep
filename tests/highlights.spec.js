// Highlights (/stories/highlights/<id>/): the story pill saves the right
// owner and story and downloads the whole highlight; the app shows saved
// stories and highlights as such and downloads a highlight story by itself.
const { test, expect } = require('./fixtures');

const HL = 'https://www.instagram.com/stories/highlights/111/';
const cand = (n) => ({ image_versions2: { candidates: [{ url: `https://scontent.cdninstagram.com/v/${n}.jpg`, width: 1080, height: 1920 }] } });
const ITEM = (pk, t) => ({ pk, id: `${pk}_1`, media_type: 1, taken_at: t, expiring_at: t + 86400, user: { username: 'alice' }, ...cand(pk) });

// Instagram's answers, with a count of each request.
async function fakeApi(context) {
  const calls = { highlight: 0, info: 0 };
  await context.route(/\/api\/v1\/feed\/reels_media\/\?reel_ids=highlight%3A111/, (r) => {
    calls.highlight++;
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ reels: { 'highlight:111': { user: { username: 'alice' }, title: 'Trips', items: [ITEM('222', 1719323002), ITEM('223', 1719323062)] } } }) });
  });
  await context.route(/\/api\/v1\/media\/222\/info\//, (r) => {
    calls.info++;
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [ITEM('222', 1719323002)] }) });
  });
  return calls;
}

async function openHighlight(context, page = 'highlight') {
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 1280, height: 720 });
  await tab.goto(`${HL}?page=${page}`);
  await tab.mouse.move(640, 360); // the pill shows while the pointer is over the story
  const bar = tab.locator('[data-keepkeep="story-bar"]');
  await expect(bar).toHaveCSS('opacity', '1', { timeout: 5000 });
  return { tab, buttons: bar.locator('button') };
}

const stored = (page) => page.evaluate(() => chrome.storage.local.get(null));
// The files listed in the download card. The test CDN can't serve the files,
// so the card soon turns to "Couldn't download"; the rows are caught while shown.
async function rowsShown(tab) {
  const names = tab.locator('#keepkeep-downloads .bubble.item .name');
  for (const end = Date.now() + 5000; Date.now() < end; await tab.waitForTimeout(20)) {
    const list = await names.allTextContents();
    if (list.length) return list;
  }
  return [];
}

test('a highlight address is not a user called "highlights"', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  expect(await page.evaluate((u) => KeepKeep.parse(u), HL)).toBeNull();
  expect(await page.evaluate(() => KeepKeep.parse('https://www.instagram.com/stories/alice/333/').username)).toBe('alice');
});

test('the pill saves the owner and the story on screen, as a highlight', async ({ context, extensionId }) => {
  await fakeApi(context);
  const { tab, buttons } = await openHighlight(context);
  await buttons.nth(0).click(); // Profile
  await buttons.nth(1).click(); // Media
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect.poll(async () => Object.keys(await stored(ext)).filter((k) => /^[pm]:/.test(k)).sort()).toEqual(['m:story:222', 'p:alice']);
  await expect.poll(async () => (await stored(ext))['m:story:222']).toMatchObject({
    key: 'story:222', type: 'highlight', highlightId: '111', username: 'alice', url: HL,
  });
  expect((await stored(ext))['m:story:222'].expiresAt).toBeUndefined();
  await tab.close();
});

test('a video story (no picture id) is found from the progress bar', async ({ context, extensionId }) => {
  await fakeApi(context);
  const { buttons } = await openHighlight(context, 'highlight-video');
  await buttons.nth(1).click(); // Media
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extensionId}/popup.html`);
  // The second segment holds the fill: the second story of the highlight.
  await expect.poll(async () => (await stored(ext))['m:story:223']?.type).toBe('highlight');
  expect((await stored(ext))['m:story:222']).toBeUndefined();
});

test('without a header link, the owner comes from Instagram (asked once)', async ({ context, extensionId }) => {
  const calls = await fakeApi(context);
  const { buttons } = await openHighlight(context, 'highlight-nolink');
  await buttons.nth(0).click();
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect.poll(async () => !!(await stored(ext))['p:alice']).toBe(true);
  expect(calls.highlight).toBe(1);
});

test('Download (and D) saves the whole highlight, named …_highlight', async ({ context }) => {
  const calls = await fakeApi(context);
  const { tab } = await openHighlight(context);
  await tab.keyboard.press('d');
  const names = await rowsShown(tab);
  expect(names).toHaveLength(2);
  for (const n of names) expect(n).toMatch(/^alice_\d{10}_highlight\.jpg$/);
  expect(calls.highlight).toBeGreaterThanOrEqual(1);
});

// Since 2026-11 Instagram's /api/v1/feed/reels_media/ answers 500, and its
// page loads the story viewer's stories through GraphQL. KeepKeep takes them
// from what the page loaded (stories-main.js), with Instagram's own shape.
const gqlReel = (id, items) => JSON.stringify({ data: { xdt_api__v1__feed__reels_media__connection: {
  edges: [{ node: { __typename: 'XDTReelDict', id, user: { username: 'alice', pk: '1' }, items: items.map((it) => ({ ...it, story_bloks_stickers: [], viewers: [] })) } }],
  page_info: { has_next_page: false } } }, extensions: {} });
async function oldApiDown(context, body) {
  const calls = { old: 0 };
  await context.route(/\/api\/v1\/feed\/reels_media\//, (r) => { calls.old++; r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"We\'re sorry, but something went wrong.","status":"fail"}' }); });
  await context.route(/\/graphql\/query/, (r) => r.fulfill({ contentType: 'application/json', body }));
  return calls;
}
// The page's own GraphQL request, as Instagram's viewer makes it (an XHR in the page).
const pageLoads = (tab) => tab.evaluate(() => new Promise((done) => {
  const x = new XMLHttpRequest();
  x.open('POST', '/graphql/query');
  x.onload = done;
  x.send('fb_api_req_friendly_name=PolarisStoriesV3HighlightsPageQuery');
}));

test('a highlight downloads from what the page loaded when Instagram\'s old address fails', async ({ context }) => {
  await oldApiDown(context, gqlReel('highlight:111', [ITEM('222', 1719323002), ITEM('223', 1719323062), ITEM('224', 1719323122)]));
  const { tab } = await openHighlight(context);
  await pageLoads(tab);
  await tab.keyboard.press('d');
  const names = await rowsShown(tab);
  expect(names).toHaveLength(3);
  for (const n of names) expect(n).toMatch(/^alice_\d{10}_highlight\.jpg$/);
});

test('a video story of a highlight is found from what the page loaded', async ({ context, extensionId }) => {
  const calls = await oldApiDown(context, gqlReel('highlight:111', [ITEM('222', 1719323002), ITEM('223', 1719323062)]));
  const { tab, buttons } = await openHighlight(context, 'highlight-video');
  await pageLoads(tab);
  await buttons.nth(1).click(); // Media
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect.poll(async () => (await stored(ext))['m:story:223']?.type).toBe('highlight');
  expect(calls.old).toBeLessThanOrEqual(1); // asked at most once before the page's data came
});

test('an account\'s stories download from what the page loaded when the old address fails', async ({ context }) => {
  const owner = { user: { username: 'alice', pk: '1' } };
  await oldApiDown(context, gqlReel('1', [ITEM('221', 1719323000), ITEM('222', 1719323002), ITEM('223', 1719323062)]));
  await context.route(/\/api\/v1\/media\/222\/info\//, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ ...ITEM('222', 1719323002), ...owner }] }) }));
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 1280, height: 720 });
  await tab.goto('https://www.instagram.com/stories/alice/222/?page=highlight');
  await pageLoads(tab);
  await tab.mouse.move(640, 360);
  await tab.keyboard.press('d');
  const names = await rowsShown(tab);
  expect(names).toHaveLength(3);
  for (const n of names) expect(n).toMatch(/^alice_\d{10}_story(_\d)?\.jpg$/);
});

test('opened from a link, the stories come from the JSON in the page (deep inside, as on Instagram)', async ({ context }) => {
  const owner = { user: { username: 'alice', pk: '1' } };
  await oldApiDown(context, '{}');
  await context.route(/\/api\/v1\/media\/222\/info\//, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ ...ITEM('222', 1719323002), ...owner }] }) }));
  // Instagram's shape: require → … → __bbox → result → data → xdt_api__v1__feed__reels_media → reels_media.
  let data = { __bbox: { result: { data: { xdt_api__v1__feed__reels_media: { reels_media: [{ id: '1', user: { username: 'alice' }, items: [ITEM('221', 1719323000), ITEM('222', 1719323002)] }] } } } } };
  for (let i = 0; i < 6; i++) data = { require: [['ScheduledServerJS', 'handle', null, [data]]] };
  const html = require('fs').readFileSync(require('path').join(__dirname, 'pages', 'highlight.html'), 'utf8')
    .replace('</body>', `<script type="application/json">${JSON.stringify(data)}</script></body>`);
  await context.route(/\/stories\/alice\/222\/\?inline$/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 1280, height: 720 });
  await tab.goto('https://www.instagram.com/stories/alice/222/?inline');
  await tab.mouse.move(640, 360);
  await tab.keyboard.press('d');
  expect(await rowsShown(tab)).toHaveLength(2);
});

// Verified on 2026-11-02 (ellaalexandra.x): opened from a link or the stories
// row, the address is /stories/<user>/ with no id; when the first story is a
// video there is no picture id either. The page's own stories data and the
// progress bar tell which one it is.
test('a video story opened without an id is found from the page\'s stories and the progress bar', async ({ context, extensionId }) => {
  const calls = await oldApiDown(context, '{}');
  const owner = { user: { username: 'alice', pk: '1' } };
  await context.route(/\/api\/v1\/media\/22[23]\/info\//, (r) => r.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ items: [{ ...ITEM(r.request().url().includes('/222/') ? '222' : '223', 1719323002), ...owner }] }) }));
  let data = { __bbox: { result: { data: { xdt_api__v1__feed__reels_media: { reels_media: [{ id: '1', user: { username: 'alice' }, items: [ITEM('222', 1719323002), ITEM('223', 1719323062)] }] } } } } };
  for (let i = 0; i < 6; i++) data = { require: [['ScheduledServerJS', 'handle', null, [data]]] };
  const html = require('fs').readFileSync(require('path').join(__dirname, 'pages', 'highlight-video.html'), 'utf8')
    .replace('</body>', `<script type="application/json">${JSON.stringify(data)}</script></body>`);
  await context.route(/\/stories\/alice\/\?video$/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 1280, height: 720 });
  await tab.goto('https://www.instagram.com/stories/alice/?video');
  await tab.mouse.move(640, 360);
  const bar = tab.locator('[data-keepkeep="story-bar"]');
  await expect(bar).toHaveCSS('opacity', '1', { timeout: 5000 });
  await bar.locator('button').nth(1).click(); // Media: the story on screen (the progress bar's second)
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect.poll(async () => Object.keys(await stored(ext)).filter((k) => k.startsWith('m:'))).toEqual(['m:story:223']);
  await tab.bringToFront();
  await tab.mouse.move(640, 360);
  await tab.keyboard.press('d'); // all of the account's stories
  expect(await rowsShown(tab)).toHaveLength(2);
  expect(calls.old).toBe(0);
});

test('the app files saved stories and highlights under Stories, with their labels', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/app.html`);
  await page.evaluate(() => chrome.storage.local.set({
    lists: [],
    'm:P': { key: 'P', type: 'post', username: 'bob', lists: [], addedAt: 3 },
    'm:story:1': { key: 'story:1', type: 'story-video', username: 'bob', lists: [], addedAt: 2 },
    'm:story:2': { key: 'story:2', type: 'highlight', highlightId: '9', username: 'bob', lists: [], addedAt: 1 },
  }));
  await page.goto(`chrome-extension://${extensionId}/app.html#media`); await page.reload();
  const keys = () => page.locator('.grid .card').evaluateAll((cs) => cs.map((c) => c.dataset.key));
  await page.selectOption('#f-type', 'stories');
  await expect.poll(keys).toEqual(['m:story:1', 'm:story:2']);
  await expect(page.locator('.card[data-key="m:story:1"] .type')).toHaveText('Story');
  await expect(page.locator('.card[data-key="m:story:2"] .type')).toHaveText('Highlight');
  await page.selectOption('#f-type', 'posts');
  await expect.poll(keys).toEqual(['m:P']);
});

test('the app downloads a saved highlight story by itself, not the whole highlight', async ({ context, extensionId }) => {
  const calls = await fakeApi(context);
  const ig = await context.newPage();
  await ig.goto('https://www.instagram.com/?page=blank');
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/app.html`);
  await page.evaluate(() => chrome.storage.local.set({
    lists: [], 'm:story:222': { key: 'story:222', type: 'highlight', highlightId: '111', username: 'alice', lists: [], addedAt: 1 },
  }));
  await page.goto(`chrome-extension://${extensionId}/app.html#media`); await page.reload();
  await page.click('.card[data-key="m:story:222"] .select');
  await page.click('#bulk-download');
  await expect(ig.locator('#keepkeep-downloads .bubble.item .name')).toHaveText([/^alice_\d{10}_highlight\.jpg$/]);
  expect(calls.info).toBe(1);
  expect(calls.highlight).toBe(0);
});

test('anonymous mode answers the "will be able to see" gate on highlights too', async ({ context }) => {
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 1280, height: 720 });
  await tab.goto(`${HL}?page=highlight-gate`);
  const card = tab.locator('.gate');
  await expect(card).toContainText('Watching anonymously');
  await expect(card).toContainText("alice won't see that you viewed their story.");
});

// The story bar has two download buttons: only the story being watched, and all.
for (const [what, url, suffix] of [['an account', 'https://www.instagram.com/stories/alice/222/', 'story'], ['a highlight', HL, 'highlight']]) {
  test(`the story bar downloads only the story on screen, or all of them: ${what}`, async ({ context }) => {
    const id = suffix === 'highlight' ? 'highlight:111' : '1';
    await oldApiDown(context, gqlReel(id, [ITEM('221', 1719322000), ITEM('222', 1719323002), ITEM('223', 1719324062)]));
    await context.route(/\/api\/v1\/media\/222\/info\//, (r) => r.fulfill({ contentType: 'application/json',
      body: JSON.stringify({ items: [{ ...ITEM('222', 1719323002), user: { username: 'alice', pk: '1' } }] }) }));
    for (const [title, pks] of [['Download only this story', ['222']], ['Download all of these stories (D)', ['221', '222', '223']]]) {
      const tab = await context.newPage();
      await tab.setViewportSize({ width: 1280, height: 720 });
      await tab.goto(`${url}?page=highlight`);
      await pageLoads(tab);
      await tab.mouse.move(640, 360);
      await tab.locator('[data-keepkeep="story-bar"]').getByTitle(title, { exact: true }).click();
      const names = await rowsShown(tab);
      expect(names).toHaveLength(pks.length);
      for (const n of names) expect(n).toMatch(new RegExp(`^alice_\\d{10}_${suffix}\\.jpg$`));
      await tab.close();
    }
  });
}

// A tab open for a day: the account's stories change while their number doesn't.
const reelsIn = (tab) => tab.evaluate(() => new Promise((done) => {
  addEventListener('message', function got(e) {
    if (e.data?.keepkeep !== 'reels') return;
    removeEventListener('message', got);
    done(Object.fromEntries(e.data.reels.map((r) => [r.id, r.items.map((it) => it.pk)])));
  });
  postMessage({ keepkeep: 'reels?' }, location.origin);
}));
test('stories loaded again replace the older ones; a partial answer drops only what expired', async ({ context }) => {
  const now = Math.floor(Date.now() / 1000);
  const old = ITEM('221', now - 90000), a = ITEM('222', now - 3000), b = ITEM('223', now - 2000), c = ITEM('224', now - 1000);
  let id = '1', items = [];
  await context.route(/\/graphql\/query/, (r) => r.fulfill({ contentType: 'application/json', body: gqlReel(id, items) }));
  const inline = { reels_media: [{ id: '1', user: { username: 'alice' }, items: [old, a] }] };
  await context.route(/\?inline$/, (r) => r.fulfill({ contentType: 'text/html', body: `<body><script type="application/json">${JSON.stringify(inline)}</script></body>` }));
  const tab = await context.newPage();
  await tab.goto('https://www.instagram.com/?inline');
  const load = async (list, reel = '1') => { id = reel; items = list; await pageLoads(tab); return (await reelsIn(tab))[reel]; };
  expect((await reelsIn(tab))['1']).toEqual(['221', '222']);
  expect(await load([a, b])).toEqual(['222', '223']); // as many as before, one new; the page's first JSON doesn't come back
  expect(await load([old, a, b])).toEqual(['221', '222', '223']);
  expect(await load([b])).toEqual(['222', '223']); // 221 expired; 222 didn't
  expect(await load([c])).toEqual(['224']);
  // A highlight's stories all have an expiry in the past: none is dropped for it.
  await load([old, a], 'highlight:111');
  expect(await load([a], 'highlight:111')).toEqual(['221', '222']);
});

// Verified on the real site on 2026-12-22 (naamapasswell): the fill of the
// story playing slides in from the left (translateX(-100%) → 0), so in the
// first segment it is outside the story card until almost the end.
for (const done of [0, 50]) {
  test(`the first story is found from the progress bar at ${done}%, its fill still left of the card`, async ({ context }) => {
    await oldApiDown(context, gqlReel('1', [ITEM('222', 1719323002), ITEM('223', 1719323062)]));
    const asked = [];
    await context.route(/\/api\/v1\/media\/\d+\/info\//, (r) => {
      const pk = r.request().url().match(/media\/(\d+)/)[1];
      asked.push(pk);
      r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [{ ...ITEM(pk, 1719323002), user: { username: 'alice', pk: '1' } }] }) });
    });
    const seg = (fill) => `<div style="width:160px;height:2px;background:#555">${fill}</div>`;
    const html = require('fs').readFileSync(require('path').join(__dirname, 'pages', 'highlight-video.html'), 'utf8')
      .replace(/(display:flex;gap:10px">)[\s\S]*?(\n  <\/div>)/, `$1${seg(`<div style="width:100%;height:2px;background:#fff;transform:translateX(${done - 100}%)"></div>`)}${seg('')}$2`);
    await context.route(/\/stories\/alice\/\?first$/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const tab = await context.newPage();
    await tab.setViewportSize({ width: 1280, height: 720 });
    await tab.goto('https://www.instagram.com/stories/alice/?first');
    await pageLoads(tab);
    await tab.mouse.move(640, 360);
    await tab.locator('[data-keepkeep="story-bar"]').getByTitle('Download only this story').click();
    expect(await rowsShown(tab)).toHaveLength(1);
    expect(asked).toEqual(['222']);
  });
}
