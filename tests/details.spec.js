// Details fetched after saving: a post removed meanwhile stays removed, half
// records left by 1.0.0 are repaired, and "too many requests" is respected.
const { test, expect } = require('./fixtures');

const INFO = { items: [{ pk: '9', media_type: 1, user: { username: 'alice' }, image_versions2: { candidates: [] } }] };
const answer = (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(INFO) });
async function extPage(context, id) {
  const p = await context.newPage();
  await p.goto(`chrome-extension://${id}/popup.html`);
  return p;
}
const get = (p, key) => p.evaluate((k) => chrome.storage.local.get(k).then((o) => o[k] ?? null), key);

test('a post removed while its details load does not come back', async ({ context, extensionId }) => {
  let release, asked = 0;
  const gate = new Promise((r) => { release = r; });
  await context.route(/\/api\/v1\/media\/\d+\/info\//, async (r) => { asked++; await gate; await answer(r); });
  await context.route(/web_profile_info/, (r) => r.fulfill({ status: 404, body: '' }));
  const p = await extPage(context, extensionId);
  const rec = (k) => ({ key: k, code: k, url: `https://www.instagram.com/p/${k}/`, type: 'post', addedAt: 1, lists: [] });
  await p.evaluate((o) => chrome.storage.local.set(o), { 'm:GONE': rec('GONE'), 'm:KEPT': rec('KEPT') });
  const tab = await context.newPage();
  await tab.goto('https://www.instagram.com/?page=blank');
  await expect.poll(() => asked, { timeout: 10000 }).toBe(1);
  await p.evaluate(() => chrome.storage.local.remove('m:GONE'));
  release();
  // The other one is filled in (whichever came first), so the round went on.
  await expect.poll(async () => (await get(p, 'm:KEPT')).username, { timeout: 10000 }).toBe('alice');
  await p.waitForTimeout(1500);
  expect(await get(p, 'm:GONE')).toBeNull();
});

test('a half record left by 1.0.0 gets its address, date and lists back; others stay as they are', async ({ context, extensionId }) => {
  const p = await extPage(context, extensionId);
  const whole = { key: 'OK1', code: 'OK1', url: 'https://www.instagram.com/p/OK1/', type: 'photo', addedAt: 5, lists: ['x'], other: 1 };
  await p.evaluate((o) => chrome.storage.local.set(o), {
    'm:HALF': { key: 'HALF', triedAt: 1700000000000, type: 'reel', username: 'alice' },
    'm:story:55': { key: 'story:55', triedAt: 1700000000000, username: 'bob', type: 'story-video' },
    'm:story:56': { key: 'story:56', triedAt: 1700000000000 }, // no owner: no address can be made
    'm:OK1': whole,
  });
  await p.reload();
  await expect.poll(async () => (await get(p, 'm:HALF')).url).toBe('https://www.instagram.com/reel/HALF/');
  expect(await get(p, 'm:HALF')).toMatchObject({ key: 'HALF', code: 'HALF', username: 'alice', addedAt: 1700000000000, lists: [] });
  expect((await get(p, 'm:story:55')).url).toBe('https://www.instagram.com/stories/bob/55/');
  expect(await get(p, 'm:story:56')).toEqual({ key: 'story:56', triedAt: 1700000000000 });
  expect(await get(p, 'm:OK1')).toEqual(whole);
});

test('after "too many requests" (429), filling in details rests, in later pages too, and resumes hours later', async ({ context, extensionId }) => {
  let asked = 0;
  await context.route(/web_profile_info/, (r) => { asked++; r.fulfill({ status: 429, body: '' }); });
  const p = await extPage(context, extensionId);
  await p.evaluate(() => chrome.storage.local.set(Object.fromEntries(
    Array.from({ length: 5 }, (_, i) => [`p:user${i}`, { username: `user${i}`, addedAt: 1, lists: [] }]))));
  const visit = async () => {
    const t = await context.newPage();
    await t.goto('https://www.instagram.com/?page=blank');
    await t.waitForTimeout(6000); // starts after 3 s, then one a second
    await t.close();
  };
  await visit();
  expect(asked).toBe(1);
  await visit();
  expect(asked).toBe(1);
  await p.evaluate(() => chrome.storage.local.set({ limitedAt: Date.now() - 7 * 3600 * 1000 }));
  await visit();
  expect(asked).toBe(2);
});
