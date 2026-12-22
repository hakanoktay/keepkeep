// Typing in KeepKeep's own fields (inside a shadow root) must not trigger the
// D key: "Food" as a list name used to start a download and close the field.
const { test, expect } = require('./fixtures');

const pic = { image_versions2: { candidates: [{ url: 'https://scontent.cdninstagram.com/v/B1.jpg', width: 1080, height: 1080 }] } };
const ITEM = { pk: '222', media_type: 1, taken_at: 1719323002, user: { username: 'alice' }, ...pic };

for (const [where, url, media] of [
  ['a post page', 'https://www.instagram.com/p/ALB1/?page=album-post', '[data-keepkeep="action-group"] button >> nth=1'],
  ['a story', 'https://www.instagram.com/stories/alice/222/?page=highlight', '[data-keepkeep="story-bar"] button >> nth=1'],
]) {
  test(`a list name with a "d" can be typed on ${where}`, async ({ context }) => {
    await context.route(/\/api\/v1\/media\/\d+\/info\//, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [ITEM] }) }));
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(url);
    await page.mouse.move(640, 360);
    await page.locator(media).click();
    await page.locator('#keepkeep-host .box.new').click();
    const input = page.locator('#keepkeep-host .box.new input');
    await expect(input).toBeFocused();
    await page.keyboard.type('Food ideas');
    await expect(input).toHaveValue('Food ideas');
    await expect(page.locator('#keepkeep-downloads .job')).toHaveCount(0);
    // Outside a field, D still downloads.
    await page.keyboard.press('Escape');
    await page.locator('#keepkeep-host .close').click();
    await page.mouse.move(640, 360);
    await page.keyboard.press('d');
    await expect(page.locator('#keepkeep-downloads .job')).toHaveCount(1);
  });
}
