// What's new: opens once after an update that has notes (never on patch-only updates).
const { test, expect } = require('./fixtures');

test('shouldShowWhatsNew', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/app.html`);
  const r = await page.evaluate(() => [
    shouldShowWhatsNew('1.0.0', '1.1.0'), shouldShowWhatsNew('1.1.0', '1.1.1'),
    shouldShowWhatsNew('1.1.0', '1.1.0'), shouldShowWhatsNew('1.0.0', '9.9.9'),
    shouldShowWhatsNew('1.1.0', '1.0.0'), shouldShowWhatsNew('1.0.0', 'x'), shouldShowWhatsNew(undefined, '1.1.0'),
    shouldShowWhatsNew('1.0.0', '1.1.2'),
  ]);
  // 9.9.9 has no notes; 1.1.2 shows what 1.1.0 brought to someone who skipped it
  expect(r).toEqual([true, false, false, false, false, false, false, true]);
});

test('pagesToOpen: install opens welcome, update opens what\'s new only when it should', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/app.html`);
  const r = await page.evaluate(() => [
    pagesToOpen({ reason: 'install' }, '1.1.0'),
    pagesToOpen({ reason: 'update', previousVersion: '1.0.0' }, '1.1.0'),
    pagesToOpen({ reason: 'update', previousVersion: '1.1.0' }, '1.1.1'),
    pagesToOpen({ reason: 'update', previousVersion: '1.0.0' }, '1.2.0'),
    pagesToOpen({ reason: 'chrome_update' }, '1.1.0'),
  ]);
  expect(r).toEqual(['app.html#welcome', 'app.html#whats-new', null, null, null]);
});

const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
async function open(context, extensionId, data = {}) {
  const page = await context.newPage();
  const outside = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url())) outside.push(r.url()); });
  await page.goto(`chrome-extension://${extensionId}/app.html`);
  await page.evaluate((d) => chrome.storage.local.set(d), data);
  await page.goto(`chrome-extension://${extensionId}/app.html#whats-new`);
  await page.reload();
  await expect(page.locator('.whats-new h1')).toBeVisible();
  return { page, outside };
}

test('the view: headline, a card for each novelty with links that work, and the trust badges', async ({ context, extensionId }) => {
  const { page, outside } = await open(context, extensionId);
  await expect(page.locator('.whats-new .version')).toHaveText("What's new in 1.1.0");
  await expect(page.locator('.whats-new h1')).toHaveText('KeepKeep now has its own page');
  await expect(page.locator('.whats-new .points li')).toHaveCount(4);
  // The new page in small: sample pictures for someone who has saved nothing, all of them loading.
  await expect(page.locator('.preview-window .tiles img')).toHaveCount(10);
  await expect.poll(() => page.locator('.preview-window .tiles img').evaluateAll((l) => l.every((i) => i.naturalWidth === 240))).toBe(true);
  await expect(page.locator('.preview-window .n')).toHaveCount(0);
  await expect(page.locator('.new-card')).toHaveCount(6);
  for (const badge of await page.locator('.new-card .badge').all()) await expect(badge.locator('svg')).toBeVisible();
  await expect(page.locator('.whats-new .tag')).toHaveText(['No password', 'No tracking', 'No ads']);
  await expect(page.locator('.yours')).toHaveCount(0); // nothing saved: nothing claimed
  await expect(page.locator('.sidebar')).toBeHidden();
  const links = await page.locator('.whats-new a').evaluateAll((as) => as.map((a) => a.getAttribute('href').slice(1)));
  expect(await page.evaluate((ids) => ids.filter((id) => !KeepKeepApp.hasView(id)), links)).toEqual([]);
  await page.click('.whats-new a.go');
  await expect(page).toHaveURL(/#media$/);
  expect(outside).toEqual([]);
});

test('the user sees their own saves are still there', async ({ context, extensionId }) => {
  const { page } = await open(context, extensionId, {
    lists: [{ id: 'l1', name: 'Recipes', kind: 'm' }],
    'p:alice': { username: 'alice', addedAt: 1, lists: [] },
    ...Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((k, i) => ['m:' + k, { key: k, code: k, url: `https://www.instagram.com/p/${k}/`, type: 'post', addedAt: i, lists: [], thumb: PIC }])),
  });
  await expect(page.locator('.yours b')).toHaveText('6 posts, 1 profile and 1 list');
  await expect(page.locator('.preview-window .tiles img')).toHaveCount(5); // a full row of their own pictures, their list beside it
  expect(await page.locator('.preview-window .tiles img').evaluateAll((l) => l.every((i) => i.src.startsWith('data:')))).toBe(true);
  await expect(page.locator('.preview-window .list')).toHaveText(['Recipes']);
  await page.click('.preview-window');
  await expect(page).toHaveURL(/#media$/);
});

test('no sideways scrolling in a narrow window', async ({ context, extensionId }) => {
  const { page } = await open(context, extensionId);
  await page.setViewportSize({ width: 380, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
