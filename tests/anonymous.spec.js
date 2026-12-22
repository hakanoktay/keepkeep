// Anonymous stories: "story seen" is answered in the page however it is sent,
// and everything else goes out unchanged.
const { test, expect } = require('./fixtures');

async function open(context, extensionId, anonStories) {
  const sent = [];
  await context.route(/\/api\/graphql|\/media\/seen/, (r) => {
    sent.push(r.request().url().replace(/^.*\?/, '') + ' ' + (r.request().postData() || ''));
    r.fulfill({ contentType: 'application/json', body: '{"real":true}' });
  });
  const p = await context.newPage();
  await p.goto(`chrome-extension://${extensionId}/popup.html`);
  await p.evaluate((v) => chrome.storage.local.set({ anonStories: v }), anonStories);
  const tab = await context.newPage();
  await tab.goto('https://www.instagram.com/?page=blank');
  await expect(tab.locator('html')).toHaveAttribute('data-keepkeep-anon-stories', anonStories ? '1' : '0');
  return { tab, sent };
}
// Sends `name` in every form; returns the fetch answers and what sendBeacon said.
const sendAll = (tab, name) => tab.evaluate(async (name) => {
  const body = (form) => `form=${form}&fb_api_req_friendly_name=${name}`;
  const post = (body) => ({ method: 'POST', body });
  const bytes = (s) => new TextEncoder().encode(s);
  const answers = [];
  for (const args of [
    ['/api/graphql', post(body('string'))],
    ['/api/graphql', post(bytes(body('bytes')))],
    ['/api/graphql', post(new Blob([body('blob')]))],
    [new Request('/api/graphql', post(body('request')))],
    [new URL('/api/graphql', location.href), post(body('url'))],
  ]) answers.push(await (await fetch(...args)).json());
  await new Promise((done) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/graphql');
    x.onload = done;
    x.send(body('xhr'));
  });
  return { answers, beacon: navigator.sendBeacon('/api/graphql', body('beacon')) };
}, name);
const FORMS = ['string', 'bytes', 'blob', 'request', 'url', 'xhr', 'beacon'];

test('"seen" never leaves the page, in any form', async ({ context, extensionId }) => {
  const { tab, sent } = await open(context, extensionId, true);
  const { answers, beacon } = await sendAll(tab, 'PolarisStoriesV3SeenMutation');
  await tab.evaluate(() => fetch(new URL('/api/v1/media/seen/?x', location.href), { method: 'POST' }));
  await tab.waitForTimeout(300);
  expect(sent).toEqual([]);
  expect(beacon).toBe(true);
  for (const a of answers) expect(a).toEqual({ data: {}, status: 'ok' });
});

for (const [name, on, what] of [['PolarisOtherQuery', true, 'other requests go out unchanged in anonymous mode'],
  ['PolarisStoriesV3SeenMutation', false, 'with anonymous stories off, "seen" is sent as usual']]) {
  test(what, async ({ context, extensionId }) => {
    const { tab, sent } = await open(context, extensionId, on);
    const { answers } = await sendAll(tab, name);
    await expect.poll(() => sent.length).toBe(FORMS.length);
    for (const a of answers) expect(a).toEqual({ real: true });
    for (const f of FORMS) if (f !== 'blob') expect(sent.some((s) => s.includes(`form=${f}&fb_api_req_friendly_name=${name}`)), f).toBe(true);
  });
}
