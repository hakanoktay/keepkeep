// Store images of 1.1.0, from the extension's real interface with made-up
// accounts and generated landscapes (never real people's pictures):
//   screenshot-2-page.png      KeepKeep's own page (app.html)
//   screenshot-3-download.png  the existing image with today's download card
// Written to store/assets and docs/images.
// Usage (after `cd tests && npm install`):  node scripts/store-page.mjs
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from '../tests/node_modules/playwright/index.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = path.join(ROOT, 'extension');
const uri = (type, f) => `data:${type};base64,` + fs.readFileSync(path.join(ROOT, f)).toString('base64');
const png = (buf) => 'data:image/png;base64,' + buf.toString('base64');
const font = uri('font/woff2', 'store/source/inter.woff2');
const FACE = `@font-face{font-family:Inter;src:url(${font}) format('woff2');font-weight:100 900}`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-shot-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', deviceScaleFactor: 2, viewport: { width: 1060, height: 850 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
let [worker] = ctx.serviceWorkers();
worker ||= await ctx.waitForEvent('serviceworker');
const base = `chrome-extension://${new URL(worker.url()).host}`;

// A landscape in the style of the other store images: sky, sun, three hills.
const scene = `window.scene = (n) => {
  const P = [['#ff9a8b','#ffd3a5','#b06ab3','#7b3f98','#3c1f5c'],['#9ec5ff','#e8f3ff','#6b8fd6','#44619f','#263c6b'],['#8ff3ff','#f4fdff','#dfe8f0','#7ba3c4','#3c6382'],['#f9c46b','#ff9f7c','#d97e55','#a8502f','#4f2318'],['#c3a6ff','#ffe0f0','#9a7fd1','#6a4ca3','#33235c'],['#d9f59a','#f8ffe0','#7fbf6a','#3f8a4f','#1c4a34'],['#ff7eb3','#ffc3a0','#c2417c','#7d1f55','#3a0d2c'],['#1b1440','#5b3b8c','#3a2a6d','#241a4d','#120c2b']][n % 8];
  const c = document.createElement('canvas'); c.width = c.height = 360; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 260); g.addColorStop(0, P[0]); g.addColorStop(1, P[1]); x.fillStyle = g; x.fillRect(0, 0, 360, 360);
  x.fillStyle = 'rgba(255,250,220,.9)'; x.beginPath(); x.arc(90 + (n * 67) % 190, 105 + (n * 23) % 40, 30, 0, 7); x.fill();
  [2, 3, 4].forEach((k, i) => { x.fillStyle = P[k]; x.beginPath(); x.moveTo(0, 360); for (let a = 0; a <= 360; a += 4) x.lineTo(a, 185 + i * 55 + Math.sin(a / (46 + i * 14) + n * 1.7 + i * 2) * (30 - i * 7)); x.lineTo(360, 360); x.fill(); });
  return c.toDataURL('image/jpeg', 0.9);
};`;

const app = await ctx.newPage();
await app.goto(`${base}/app.html#about`);
await app.evaluate(scene);
await app.evaluate(async () => {
  const people = ['studio.nora', 'lens.and.light', 'wildcoast.travel', 'mira.bakes', 'atelier.vante', 'trailrunner.jo', 'slowcoffee.club', 'pixel.garden'];
  const lists = ['Moodboard', 'Recipes', 'Travel ideas', 'Campaign'].map((name, i) => ({ id: 'l' + i, name, kind: 'm' }));
  const d = { lists };
  const types = ['reel', 'album', 'photo', 'video'];
  for (let i = 0; i < 24; i++) d['m:X' + i] = { key: 'X' + i, code: 'X' + i, url: `https://www.instagram.com/p/X${i}/`, type: types[i % 4], username: people[(i * 3) % 8], addedAt: Date.now() - i * 7200e3, lists: ['l' + (i % 4)], thumb: scene(i), triedAt: Date.now() };
  people.forEach((username, i) => { d['p:' + username] = { username, addedAt: Date.now() - i, lists: [] }; d['u:' + username] = { username, pic: scene(i), triedAt: Date.now() }; });
  await chrome.storage.local.set(d);
});
await app.goto(`${base}/app.html#media`);
await app.reload();
await app.locator('.grid .card').first().waitFor();
await app.waitForTimeout(700);
const pageShot = png(await app.screenshot());

// Today's download card, halfway through three files.
const dl = await ctx.newPage();
await dl.setViewportSize({ width: 420, height: 420 });
await dl.goto(`${base}/offscreen.html`);
await dl.addStyleTag({ content: 'html,body{background:transparent}' });
await dl.evaluate(['settings-defaults.js', 'basket.js', 'panel.js'].map((f) => fs.readFileSync(path.join(EXT, f), 'utf8')).join('\n') + ';window.KeepKeepPanel = KeepKeepPanel;' + scene);
await dl.evaluate(() => {
  const d = KeepKeepPanel.downloads, MB = 1048576;
  d.start('j');
  d.items('j', { username: 'studio.nora', files: [1, 2, 3].map((n) => ({ filename: `studio.nora_2612181253_${n}.jpg`, kind: 'image', thumb: scene([0, 4, 1][n - 1]) })) });
  d.progress('j', 0, 2.5 * MB, 2.5 * MB, true);
  d.progress('j', 1, 1.1 * MB, 2.5 * MB, false);
});
await dl.waitForTimeout(900);
const card = png(await dl.locator('#keepkeep-downloads .job').screenshot({ omitBackground: true }));
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });

const logo = uri('image/svg+xml', 'extension/icons/logo.svg');
const check = '<svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.5 3.5 7.5-8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const svg = (c, d) => `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const lock = svg('#fff', '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>');
const eye = svg('#8119b5', '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-2.6 3.6M6.6 6.6C4.3 8 2.7 10.3 2 12c1 2.5 5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>');
const noads = svg('#8119b5', '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>');

const slide = `<!doctype html><style>${FACE}
*{box-sizing:border-box}
html,body{margin:0;width:1280px;height:800px;overflow:hidden;font-family:Inter}
body{position:relative;background:
  radial-gradient(900px 600px at 0% 0%,#fbf7fd 0%,rgba(251,247,253,0) 60%),
  radial-gradient(700px 520px at 100% 100%,#dcc0f0 0%,rgba(220,192,240,0) 70%),
  linear-gradient(135deg,#f6effa,#efe2f7)}
.left{position:absolute;left:64px;top:223px;width:390px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;color:#1d1321;margin-bottom:28px}
.brand img{width:34px;height:34px;border-radius:8px;box-shadow:0 6px 14px rgba(69,11,98,.25)}
h1{margin:0 0 20px;font-size:48px;line-height:1.03;font-weight:800;letter-spacing:-.035em;color:#1d1321}
h1 em{font-style:normal;background:linear-gradient(90deg,#6a0fa8,#a64bd6);-webkit-background-clip:text;color:transparent}
.lead{margin:0 0 26px;font-size:18.5px;line-height:1.5;color:#5b4f63}
ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:12px}
li{display:flex;align-items:center;gap:12px;font-size:16.5px;font-weight:600;color:#2a1d33}
.c{flex:none;width:24px;height:24px;border-radius:50%;background:#6a0fa8;display:grid;place-items:center}.c svg{width:16px;height:16px}
.trust{position:absolute;left:64px;top:676px}
.tags{display:flex;gap:8px;margin-bottom:10px}
.tag{display:flex;align-items:center;gap:8px;height:34px;padding:0 15px 0 12px;border-radius:999px;background:linear-gradient(135deg,#6a0fa8,#8119b5 55%,#9b3fd0);color:#fff;font:700 14.5px/1 Inter;box-shadow:0 6px 18px rgba(129,25,181,.22)}
.tag.soft{background:rgba(129,25,181,.10);color:#5a1385;box-shadow:none;border:1px solid rgba(129,25,181,.18)}.tag svg{width:16px;height:16px}
.sub{font:500 14px/1.45 Inter;color:#5b4f63}
.win{position:absolute;left:490px;top:88px;width:740px;border-radius:16px;overflow:hidden;background:#fff;border:1px solid rgba(129,25,181,.14);box-shadow:0 30px 80px rgba(69,11,98,.24)}
.top{height:34px;display:flex;align-items:center;gap:8px;padding:0 14px;background:#f3f0f6}.top i{width:11px;height:11px;border-radius:50%}
.win img{display:block;width:100%}
</style>
<div class="left"><div class="brand"><img src="${logo}">KeepKeep</div>
<h1>All you saved,<br><em>on its own page</em></h1>
<p class="lead">Big grids of your posts and profiles, with your lists beside them.</p>
<ul><li><span class="c">${check}</span>Search and filter</li><li><span class="c">${check}</span>Select many, drag onto a list</li><li><span class="c">${check}</span>Back up to one file</li></ul></div>
<div class="trust"><div class="tags"><div class="tag">${lock}No password</div><div class="tag soft">${eye}No tracking</div><div class="tag soft">${noads}No ads</div></div>
<div class="sub">Never asks for your password.<br>Nothing leaves your computer.</div></div>
<div class="win"><div class="top"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div><img src="${pageShot}"></div>`;

// The old image's bubbles sit at 938–1187 × 96–288, on white and the last
// story ring; the card (wider) goes over them, on a white patch.
const old = uri('image/png', 'store/assets/screenshot-3-download.png');
const download = `<!doctype html><style>html,body{margin:0;width:1280px;height:800px;overflow:hidden}.bg{position:absolute;inset:0;width:1280px;height:800px}
.patch{position:absolute;left:911px;top:85px;width:287px;height:215px;background:#fff}
.patch.low{left:953px;top:85px;width:245px;height:215px}
.card{position:absolute;right:92px;top:97px;width:262px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.16),0 1px 3px rgba(0,0,0,.08)}</style>
<img class="bg" src="${old}"><div class="patch" style="height:78px"></div><div class="patch low"></div><img class="card" src="${card}">`;

const browser = await chromium.launch();
for (const [name, html] of [['screenshot-2-page', slide], ['screenshot-3-download', download]]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  const shot = await page.screenshot();
  for (const dir of ['store/assets', 'docs/images']) fs.writeFileSync(path.join(ROOT, dir, name + '.png'), shot);
}
await browser.close();
console.log('✓ screenshot-2-page.png, screenshot-3-download.png');
