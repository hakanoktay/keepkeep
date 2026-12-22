// What couldn't be downloaded: the card says which one, the app's Downloads
// view keeps it with the reason and Try again, and it leaves once downloaded.
const { test, expect } = require('./fixtures');

const img = (n) => ({ image_versions2: { candidates: [{ url: `https://scontent.cdninstagram.com/v/t51/${n}.jpg?stp=dst-jpg_e35_p1080x1080`, width: 1080, height: 1080 }] } });
const ALBUM = { items: [{ media_type: 8, taken_at: 1719323002, user: { username: 'alice' }, ...img('B1'),
  carousel_media: [{ media_type: 1, pk: '1', ...img('B1') }, { media_type: 1, pk: '2', ...img('B2') }] }] };

async function worker(context) {
  const [w] = context.serviceWorkers();
  return w || context.waitForEvent('serviceworker');
}
const failures = async (context) => (await worker(context)).evaluate(() => KeepKeepDownloads.failures());

// An Instagram page whose post answers `status.code` when asked for its files.
async function openPost(context, status) {
  await context.route(/\/api\/v1\/media\/\d+\/info\//, (r) => (status.code === 200
    ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(ALBUM) }) : r.fulfill({ status: status.code, body: '{}' })));
  const page = await context.newPage();
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('https://www.instagram.com/?page=album');
  const download = page.locator('[data-keepkeep="action-group"] button').nth(2);
  await expect(download).toBeVisible({ timeout: 5000 });
  return { page, download, header: page.locator('#keepkeep-downloads .header') };
}
// The files themselves come from a stand-in for the helper page.
const fakeFiles = async (context) => (await worker(context)).evaluate(() => {
  const real = chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage = async (m) => (m?.type === 'build'
    ? { outputs: m.files.map((f) => ({ url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', filename: f.filename, index: f.index, top: true, seal: seal(m.job, f.index) })) }
    : real(m));
});

test('Instagram refuses a post: the card names its owner, the list keeps it with the reason', async ({ context }) => {
  const { download, header } = await openPost(context, { code: 429 });
  await download.click();
  await expect(header.locator('.name')).toHaveText("Couldn't download @alice's post"); // read from the page: Instagram didn't say
  await expect(header.locator('.sub')).toHaveText('Try again in KeepKeep → Downloads');
  await expect.poll(async () => (await failures(context)).length).toBe(1);
  expect((await failures(context))[0]).toMatchObject({ id: 'post:ALB1', kind: 'post', key: 'ALB1', url: 'https://www.instagram.com/p/ALB1/', username: 'alice', reason: 'limit', tries: 1 });
});

test('a file that cannot be fetched is noted too; failing again counts, it is not listed twice', async ({ context }) => {
  const { download } = await openPost(context, { code: 200 }); // the photos themselves answer 404
  await download.click();
  await expect.poll(async () => (await failures(context)).map((f) => [f.reason, f.tries])).toEqual([['file', 1]]);
  await download.click();
  await expect.poll(async () => (await failures(context)).map((f) => [f.reason, f.tries])).toEqual([['file', 2]]);
});

test('Try again in the app downloads it, and it leaves the list', async ({ context, extensionId }) => {
  const status = { code: 404 };
  const { download, page } = await openPost(context, status);
  await download.click();
  await expect.poll(async () => (await failures(context)).length).toBe(1);
  await fakeFiles(context);
  status.code = 200;
  const app = await context.newPage();
  await app.goto(`chrome-extension://${extensionId}/app.html#downloads`);
  const row = app.locator('.missed li');
  await expect(row.locator('.who a')).toHaveText('@alice');
  await expect(row.locator('.why')).toHaveText("Instagram can't find it. It may have been deleted.");
  await expect(app.locator('.grid .card')).toHaveCount(0);
  await row.locator('.retry').click();
  await expect(app.locator('.missed')).toBeHidden();
  await expect(app.locator('.grid .card')).toHaveCount(1); // it is among the downloads now
  expect(await failures(context)).toEqual([]);
  await expect(page.locator('#keepkeep-downloads .bubble.item .name')).toHaveCount(2);
});

test('Shift-click that fails is tried again for that one photo only', async ({ context }) => {
  const status = { code: 500 };
  const { page, download } = await openPost(context, status);
  await download.click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await failures(context)).map((f) => f.id)).toEqual(['post:ALB1#B2.jpg']);
  await fakeFiles(context);
  status.code = 200;
  await (await worker(context)).evaluate(async () => {
    const [f] = await KeepKeepDownloads.failures();
    const [tab] = await chrome.tabs.query({ url: 'https://www.instagram.com/*' });
    await chrome.tabs.sendMessage(tab.id, { type: 'retry-downloads', items: [f] });
  });
  await expect.poll(async () => (await failures(context)).length).toBe(0);
  await expect(page.locator('#keepkeep-downloads .bubble.item .name')).toHaveText([/^alice_\d{10}_2\.jpg$/]);
});

test('Try all again stops asking once Instagram says "too many requests"', async ({ context }) => {
  let asked = 0;
  const { page } = await openPost(context, { code: 200 });
  await context.route(/\/api\/v1\/media\/\d+\/info\//, (r) => { asked++; return r.fulfill({ status: 429, body: '' }); });
  await (await worker(context)).evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://www.instagram.com/*' });
    await chrome.tabs.sendMessage(tab.id, { type: 'retry-downloads', items: ['A', 'B', 'C'].map((key) => ({ kind: 'post', key })) });
  });
  await expect.poll(async () => (await failures(context)).length).toBe(1);
  await page.waitForTimeout(2200); // the others would have been asked by now
  expect(asked).toBe(1);
});

test('the list: reason, removing one, clearing all; the downloads list is not touched', async ({ context, extensionId }) => {
  const app = await context.newPage();
  await app.goto(`chrome-extension://${extensionId}/app.html#about`);
  await app.evaluate(async () => {
    localStorage.setItem('keepkeep.downloads.goodToKnow.seen', '1');
    const f = (o) => KeepKeepDownloads.putFailure({ only: null, thumb: null, tries: 1, at: Date.now(), ...o });
    await f({ id: 'post:A', kind: 'post', key: 'A', url: 'https://www.instagram.com/p/A/', username: 'alice', reason: 'limit', tries: 3 });
    await f({ id: 'stories:7', kind: 'stories', key: '7', url: 'https://www.instagram.com/stories/bob/7/', username: 'bob', reason: 'network', at: Date.now() - 5000 });
    await f({ id: 'post:C', kind: 'post', key: 'C', url: 'https://www.instagram.com/p/C/', username: null, reason: 'file', at: Date.now() - 9000 });
    await KeepKeepDownloads.putPost({ key: 'Z', url: 'https://www.instagram.com/p/Z/', username: 'zoe', type: 'post', files: 1, at: 1, thumb: null });
  });
  await app.goto(`chrome-extension://${extensionId}/app.html#downloads`);
  await app.reload();
  await expect(app.locator('.missed h2')).toHaveText('Not downloaded (3)');
  await expect(app.locator('.missed .who a')).toHaveText(['@alice', '@bob', 'Post']);
  await expect(app.locator('.missed li').first()).toContainText('tried 3 times');
  await app.screenshot({ path: test.info().outputPath('missed.png') });
  await app.locator('.missed li .drop').first().click();
  await expect(app.locator('.missed h2')).toHaveText('Not downloaded (2)');
  await app.click('#clear-missed');
  await expect(app.locator('.missed')).toBeHidden();
  await expect(app.locator('.grid .card')).toHaveCount(1);
});

test('several downloads at the same moment: all reach the helper page, also while it opens', async ({ context }) => {
  const results = await (await worker(context)).evaluate(async () => {
    const out = new Set();
    for (let round = 0; round < 8; round++) {
      if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
      await Promise.all([0, 2, 5, 10, 20].map(async (ms, i) => {
        await new Promise((r) => setTimeout(r, ms));
        await ensureHelper();
        const b = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'build', job: `r${round}${i}`, mode: 'standard', files: [] }).catch((e) => ({ error: e.message }));
        out.add(b?.outputs ? 'ok' : b?.error || 'no answer');
      }));
    }
    return [...out];
  });
  expect(results).toEqual(['ok']);
});
