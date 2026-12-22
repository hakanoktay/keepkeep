# KeepKeep — notes for Claude

KeepKeep (formerly InstaBasket) is a Chrome Manifest V3 extension for
instagram.com: save profiles and posts into your own lists, download photos
and videos in full quality, watch stories anonymously, and control videos.
There is no build step; `extension/` is loaded unpacked as is.

## Working with the owner

- The owner writes in Turkish; answer in Turkish. Everything in the repository
  (code, UI text, docs, store texts) is in English.
- Explain things plainly, like a person, not a machine. Be brief.
- Don't guess about Instagram's behaviour; check it (console snippets for the
  owner to run, or tests) before claiming something.
- "Instagram" may appear in the extension's name only as a descriptor at the
  end ("KeepKeep – … for Instagram"); never "Insta" / "Gram", never the
  Instagram logo or look in the icon or images (trademark).
- Never put the owner's email address in public files; the contact is GitHub
  Issues.
- Downloads: separate files straight into `Downloads/KeepKeep`. The owner
  explicitly rejected ZIPs, folder pickers, extra windows and advice to
  change Chrome settings. (Chrome's "Ask where to save each file" is off by
  default and cannot be bypassed by extensions; the owner has it off.)

- Anonymous stories are **on by default for new installs** (set in `background.js` on install only); existing users keep their setting.
- **Never lose users' data on update.** Since 1.0.0 is in users' hands,
  `chrome.storage.local` survives every store update, but only if the code
  still understands it: any change to the stored format must read the old
  format and migrate it (in `basket.js`), never reset or drop keys. Test an
  update from the 1.0.0 data before releasing: `tests/update.spec.js` installs
  1.0.0 from git (commit 4864539), fills it through its own code, then opens the same
  profile with today's extension/ and checks every record survives and shows. (For
  --load-extension Chrome reports that relaunch as 'install', not 'update'; which page
  opens on update is covered by `pagesToOpen` tests.)

## Layout

| Path | What |
| --- | --- |
| `extension/manifest.json` | MV3 manifest, version, content script order |
| `extension/stories-main.js` | MAIN world, `document_start`: wraps fetch/XHR and answers the "story seen" request locally when anonymous mode is on; also reads the story viewer's reels from the page's GraphQL answers and the HTML's inline JSON (`reels_media`) and posts them (`{keepkeep: 'reels'}`) to `instagram.js` (`pageReels`, `pageHighlight`), which uses them before the old endpoint |
| `extension/veil.js`, `veil.css` | Anonymous-mode theme ("the veil"): purple tint via Instagram's CSS variables, story rings (89px canvases tinted with a filter), mask badges, capsule, reply/reaction warnings, the "will be able to see" gate answer |
| `extension/settings-defaults.js` | `KeepKeepSettings`: every setting, its values and its default (`get()`, `value(key, stored)`, `read`, `KEYS`, `VALUES`). Loaded first everywhere (veil.js's content-script group, popup, app, `importScripts` in background). No other file decides what an unset setting is (a test checks) |
| `extension/basket.js` | Storage of saved profiles / media / lists; also the shared `KeepKeep.plural`, `postUrl`, `storyUrl` |
| `extension/instagram.js` | Instagram data: `mediaFiles(code, {originals})`, `embedOriginals`, `story(pk)`, `storyReel(pk)`, `filesOf`, `fileKey`, `dashOf(item)` (1080p DASH info: `dash = {video, audio|null, duration, fallbackHeight}`, only when larger than the largest `video_versions` entry; `filesOf` adds it to video files) |
| `extension/panel.js` | In-page "add to list" card |
| `extension/content.js` | `download(code)`, `downloadStory(pk)`, `pageInfo`; normalises `videoQuality` (missing/other → `standard`, the owner's default since 2026-11-02) and sends `mode` + `dash` |
| `extension/video-join.js` | ES module, `import()`ed by the offscreen document: `joinDash({video, audio, mode, duration, onProgress, canEncode, signal})` → `{bytes, mode}`. Best = H.264 at 3× source bitrate clamped 4–12 Mbps (hardware encoder, then software, else Original); > 600 s → Original; unusable audio → throws; Original retry if the Best video track is refused |
| `extension/lib/` | `mediabunny.min.mjs` = Mediabunny 1.61.1 (MPL-2.0, unmodified), `mediabunny.LICENSE`, `README.md` (source: https://github.com/Vanilagy/mediabunny). Keep the license file when updating |
| `extension/buttons.js` | Profile / Media / Download buttons on posts, reels, profiles; the story hover pill; D key |
| `extension/video.js` | Scrubber and play/pause for every video |
| `extension/background.js` | Service worker: downloads (keeps `dash` only if its URLs pass `ALLOWED_HOSTS`), the record of files already downloaded (IndexedDB `keepkeep` / `downloaded`, by Instagram's item id; skips them unless `force`: `specs/2026-10-28-no-duplicate-downloads.md`), anonymous toolbar icon (`icons/anon*.png`) |
| `extension/downloads-db.js` | `KeepKeepDownloads`: IndexedDB `keepkeep` v3, stores `failed` (what couldn't be downloaded: target, reason, tries) and `downloaded` (files by Instagram item id) and `posts` (each post / story downloaded: key, url, username, type, files, at, thumb). Written by `background.js` (`importScripts`), read by the app; never in `chrome.storage` or backups |
| `extension/offscreen.js` | Fetches files (rejects non image/video/audio responses, fallback URL), progress, one blob per file (made as soon as it's built). DASH path when mode ≠ standard: sums both files' progress, phases `convert` / `join`, 25 s no-progress watchdog (`JOIN_STALL_MS`) aborts the join; any failure → single file (`url`, then `fallback`), balloon shows "· 720p" |
| `extension/app.html`, `app.css` | KeepKeep's own full tab (opened by the popup's "Open KeepKeep" button). Shell with sidebar (Profiles and Media, the lists section under them, Settings and About at the bottom); the CSS is the same family as the store images (Inter in `fonts/`, lilac) |
| `extension/app/core.js` | App shell and router: `KeepKeepApp.view(name, fn)` registers a view, `go(hash)` navigates, `state`, `on` / `emit` (events), `el` (DOM helper), `icon` |
| `extension/app/saved.js` | Profiles / Media grids: search, filters, live updates from storage, chunked rendering, selection, bulk actions (remove, add to list, download), undo. `KeepKeepApp.saved` = `{selected, filters, rerender(reset)}`: `rerender()` when data changed, `rerender(true)` when filters changed |
| `extension/app/post-panel.js` | Side panel: a media card opens the post on the right (Instagram's `/p/<code>/embed/captioned/` in an iframe; stories show the saved picture), with owner, date, lists, Download (`saved.bulkDownload`), Open on Instagram, Remove (`saved.removeWithUndo`); ← / → via `saved.keys()`, Escape closes. ⌘/Ctrl/Shift-click keeps opening a new tab. Uses `saved.openItem`. A profile card opens the profile in the same panel (picture, name, date, profile lists, Open on Instagram, Remove, a grid of the media saved from it; only data KeepKeep already has, no Instagram requests); a post opened there has "← @user" back and steps through that profile's posts. Future home of per-profile tabs / insights |
| `extension/app/downloads.js` | Downloads view (`#downloads`): everything downloaded, newest first, from `KeepKeepDownloads.posts()`, reloaded on the `downloads-changed` message; the "Skip files downloaded before" switch (`skipDownloaded`, on unless `false`) and Forget. A card opens the side panel (`d:<key>`: Download again = `bulkDownload(keys, { force: true })`, Save to Media). `KeepKeepApp.downloads = { find, keys }` |
| `extension/app/lists.js` | Lists in the sidebar: create, rename, delete, reorder; `KeepKeepApp.lists.dropTarget` makes an element accept dragged items |
| `extension/app/download.js` | Registers no view: sets `KeepKeepApp.saved.bulkDownload` (the bulk bar's Download button for selected media), which sends the `download-keys` message to an open Instagram tab; with none open it shows a notice with an "Open Instagram" link |
| `extension/app/settings.js` | Settings, Backup (export / import) and About views; import was folded in here (old `import.html` is gone). The backup format and merge rules are in `basket.js` (`exportData`, `importData`): import only adds, never deletes; every record is checked like untrusted input (`cleanRecord`: known fields only, pictures only as `data:image`, links only to www.instagram.com, invalid records left out and counted); the backup's settings are never set by themselves, they are offered (`settings` in the result, `applyBackupSettings`). Bump `BACKUP_VERSION` and keep reading old versions if the format changes |
| `extension/app/welcome.js` | First-run welcome view `app.html#welcome` (opened by `background.js` only on install), styled like the store images: the app headline first, steps, then the trust badges as the supporting line. The privacy message is never the headline |
| `extension/app/whats-new.js` | `WHATS_NEW` notes per version, `shouldShowWhatsNew(previous, current)`, `pagesToOpen(details, version)`; also loaded by `background.js` via `importScripts` (no DOM in the decision code), the view is registered only in the app page. Notes: `title`, `lead`, `cards`, `more` per minor version (patches show the minor's, `notesVersion`); the page also shows the user's own saves, or `images/sample` (public domain, sources in its README) when there are fewer than five. Add notes for each minor release |
| `extension/popup.*` | Popup: lists, single-pane settings slide (opens only via ⚙) |
| `ROADMAP.md` | Planned / under consideration / done |
| `documentation/` | User documentation, one Markdown file per section; `README.md` has the contents, the status of each section and the writing rules. Source for the website, then the store texts, then What's new. `_sources/` = raw unchecked notes from the code, not published |
| `specs/` | Design and plan of the app page (`2026-10-02-keepkeep-app-page.md`, `...-plan.md`) |
| `store/` | Chrome Web Store listing, privacy answers, images (`assets/`) |
| `docs/` | GitHub Pages site: `index.html`, `privacy.html`, `images/` |
| `scripts/package.sh` | Validates the manifest, writes `dist/keepkeep-<version>.zip` |
| `scripts/store-page.mjs`, `scripts/store-private.mjs` | Make `screenshot-2-page.png`, `screenshot-3-download.png` (today's card over the original) and `screenshot-private.png` from the real extension with made-up accounts; rerun after UI or version changes |
| `scripts/store-badges.mjs` | Adds the trust badges to the store images: `store/source/*.png` (badge-free originals, the owner loves these – don't redesign) → `store/assets/` |

## Instagram knowledge (verified)

- **Original photos:** the post's `/p/<code>/embed/captioned/` page has image
  URLs whose `stp` has no size (e.g. `dst-jpg_e35_tt6`), up to 3072 px. URLs
  are signed: editing or removing `stp` gives 403. "Standard" = the API's
  largest candidate (~1080 px).
- **Stories:** `/api/v1/media/<pk>/info/` for one story, then
  `reels_media?reel_ids=<user.pk>` for all current stories of the account.
  Avoid `web_profile_info` (429 rate limits). The story id can be read from
  `ig_cache_key` (base64) in the story image URL when the URL has no id.
- **Highlights:** `/stories/highlights/<id>/`; the address never changes
  while stepping through and names neither owner nor item. Owner: the
  story header's profile link (`/<username>/`). Whole highlight:
  `/api/v1/feed/reels_media/?reel_ids=highlight:<id>` (user, title, items in
  the viewer's order); one item: `/api/v1/media/<pk>/info/` works too (its
  `expiring_at` is the original story's, in the past — don't treat as expired).
  Video stories play from `blob:` with no poster, so no `ig_cache_key`: the
  item on screen is the progress bar's segment holding the fill (one segment
  per item, count = items) indexed into that list. Opened from a link,
  Instagram shows the "View as …?" gate first. Saved highlight stories:
  `m:story:<pk>` with `type: 'highlight'`, `highlightId`.
- **`/api/v1/feed/reels_media/` answers 500 (verified 2026-11-02)** for highlights and for an account's stories, every account; `/api/v1/media/<pk>/info/` still works. The page now loads the viewer's reels with GraphQL (`PolarisStoriesV3HighlightsPageQuery`, field `xdt_api__v1__feed__reels_media__connection`, items in the v1 shape; `video_versions` without width/height) or, opened from a link, as inline JSON (`xdt_api__v1__feed__reels_media.reels_media`, ~15 levels deep in `require`/`__bbox`). Story reel id = the owner's pk. Don't call GraphQL ourselves (doc_ids change); read what the page loaded. Opened from a link or the stories row the address is `/stories/<user>/` (no id) for a while; a video first story has no picture id, so `currentStory` finds it from the progress bar in `pageUserStories(username)`.
- **Saved stories' type** is what Instagram reports (`story-video`,
  `story-photo`); classify stories by the `story:` key, not by type.
- **Rate limits (2026-10-04):** `/api/v1/users/<id>/info/` and
  `web_profile_info` answer 429 to the web client, for days. Don't build on
  them; full-size profile pictures are on hold for that reason (the
  first-video-story case was solved from the page's own stories, 2026-11-02) (`ROADMAP.md`, "On hold"). Many quick real-site checks in a
  row trigger 429s on the owner's account: keep real-site probes few.
- **Refused embeds (2026-10-28):** some accounts' posts are refused in the
  embed view (`/p/<code>/embed/…` answers 200 with "The link to this photo or
  video may be broken…") although the post is live, signed in or not; every
  post of such an account (e.g. taystecandi), while other accounts embed
  fine. The page carries `EmbedBrokenMedia`; the app's side panel checks for it
  and shows the saved picture with a note instead.
- **Chrome's `downloads` `exists` (verified 2026-10-28):** stays `true` after
  the user deletes the file; don't build on it (Playwright tests can't check
  it either: they move downloads to their own folder).
- **Album dots:** buttons "Go to slide n"; the current one has
  `aria-current="step"`.
- **Theme:** CSS variables (`--accent`, `--blue-5`, `--ig-primary-button`, …)
  and `__fb-light-mode` / `__fb-dark-mode` classes.
- **Videos (verified 2026-10-05):** `video_versions` top out at 720p even for
  1080x1920 uploads. 1080p is only in `video_dash_manifest`: Representations
  are VP9 video and AAC audio, `BaseURL` is an absolute URL, and `mimeType`
  may sit on the `AdaptationSet` instead of the Representation; the audio may
  be served as `audio/mp4`. Measured on a 43 s 1080x1920 reel: Best (H.264
  High ~6.7 Mbps + HE-AAC) took 13.9 s end to end and gave 36 MB that macOS
  Quick Look opens; Original (VP9) is instant, 12 MB, and Quick Look can't
  open it. Best was the default until 2026-11-02; now **Standard** is (the
  owner's decision: 1080p files are big and joining can take long). Don't
  raise it again.

## One place for each job (don't copy)

A fix made in one copy and forgotten in another is how bugs come back, so
shared jobs live in one place and every part uses it:

- Settings and defaults: `settings-defaults.js` (`KeepKeepSettings`).
- Counts ("3 files"), post / story addresses: `basket.js` (`KeepKeep.plural`, `postUrl`, `storyUrl`, `profileUrl`, `parse`).
- The story on screen (highlights and an account's stories): `storyOnScreen(pks)` in `buttons.js`, with `storyIdOnScreen` and `progressPosition`.
- Stories the page loaded: `stories-main.js` → `instagram.js` (`pageReels`, `pageHighlight`, `pageUserStories`).
- Whether the user is typing (every page-wide key): `KeepKeep.isTyping(e)` in `basket.js`; never `e.target` (KeepKeep's fields are in shadow roots).
- Instagram's 429: `instagram.js` stores `limitedAt`; background work asks `InstaApi.isLimited()` and rests 6 h.
- Details for a saved item: `KeepKeep.updateMedia` (never brings back a removed one), not `saveMedia`.
- App page: trust badges and line (`KeepKeepApp.trustTags`, `TRUST_LINE`), dates (`when`, `fullDate`), `svg`, in `app/core.js`.
- A failed download, wherever it starts: `failed(job, target, e)` in `content.js` (card text + `download-failed` → `recordFailure` in `background.js`); it leaves the list through `clearFailures`. New download paths pass a `target` (`targetFor`) to `save`.
- Lists: every UI changes lists through `basket.js` (`createList`, `setInList`, `setInListMany`, …).
- Removing a saved item: no question anywhere, and Undo (Instagram's buttons and the corner card, the app's toast, the popup's `#undo`), through `KeepKeep.remove` / `restore`.

After a fix, check every place with the same problem (story viewer from the
row / a link / a profile, highlights, posts, reels, popup, app) and say which
were checked.

## Hard-won fixes (don't regress)

- Stories the page loaded (`stories-main.js`, `newest`): a newer answer with an
  unseen story replaces the reel; inline JSON is read once only. Keeping the
  longer list downloaded yesterday's stories in tabs left open.
- Story bar: Download = only the story on screen, Download all (and D) = all.
- `progressPosition` (`buttons.js`): the playing segment's fill is moved with
  `translateX(-100% → 0)`, so in the first segment it lies outside the story
  card (verified 2026-12-22). Count fills by their segment, never by position.
- Several downloads at once: everybody waits for the same `ensureHelper()` promise
  (`background.js`). `offscreen.hasDocument()` is already true while the page loads,
  and a `build` sent then is lost ("Couldn't download"; verified 2026-12-22).
- Button scanning is **throttled, not debounced** (a debounce starved while
  Instagram kept mutating the DOM), plus a 1 s `setInterval` safety net;
  hidden posts are skipped and a WeakMap re-adds action groups Instagram
  re-renders. This fixed buttons missing after closing the story viewer.
- The video overlay is mounted **inside the player** (the largest positioned
  ancestor about the video's size) so it scrolls with the post without lag;
  the mute-button position is stored relative to the video.
- Story pill: hover-only, dark backing, z-index 2147483647, keeps the card
  rect for 1.5 s to avoid flicker; the current story falls back to the image
  id.
- Download card (`panel.js` downloads): one card, fixed size, files in a
  scrolling list that never reorders, the current file in a fixed place above it. Every choice
  and every rejected idea is in `specs/2026-10-28-download-card.md`: read it
  before changing the card.
- Popup settings: the inactive pane is `display:none` (otherwise the popup
  auto-sizes to two columns).

## Testing

`cd tests && npm test` (Playwright, full Chromium via `channel: 'chromium'`;
the headless shell can't load extensions). `tests/fixtures.js` loads
`extension/` unpacked and answers `https://www.instagram.com/?page=<name>`
with `tests/pages/<name>.html`; CDN requests get 404 unless a test routes
them. Add a test for every fix, so it stays fixed. First-time setup:
`cd tests && npm install && npx playwright install chromium`.

Video tests (`dash`, `video-join`, `video-settings`, `video-download` specs) use fixtures in `tests/fixtures/media` (`make.sh` regenerates them). Playwright routes don't reach the offscreen document's requests, so `video-download.spec.js` answers them through CDP `Target.sendMessageToTarget` (non-flat sessions, deprecated: if Chromium drops it, those tests fail loudly).

Real Instagram: `./scripts/dev-chrome.sh` opens a separate Chrome profile
(`~/.keepkeep-dev-chrome`, the owner signed in there) with only the unpacked
extension and port 9222, so scripts can look at real pages with
`chromium.connectOverCDP('http://127.0.0.1:9222')`. Read only: never like,
follow, comment or post from it. Never delete `~/.keepkeep-dev-chrome`: it keeps the
owner's Instagram login and the unpacked extension between sessions. Chrome refuses this port on the everyday
profile, where the store version is also installed (buttons would show twice,
and the unpacked copy has its own, empty storage).

Earlier (1.0.0) notes: Playwright loading `extension/` unpacked
against local Instagram-like demo pages. The CDN is faked with a local HTTPS
server and `--host-resolver-rules`; serve page image requests with
`context.route` (they hang otherwise). Store images were captured from the
real extension UI on demo pages (Inter font) and composed with a script. The
earlier test scripts lived in a session scratchpad and are not in the repo.

## Status / next

- **1.1.0 is ready for the store (2026-12-22):** version bumped, texts, privacy page and images updated, ZIP by `scripts/package.sh`. The five screenshots are listed in `store/listing.md`. The privacy page is served from `main`, so `v1.1.0` is merged there before submitting. The owner submits it as **Public** (1.0.0 was Unlisted).
- 1.0.0 is published on the Chrome Web Store as **Unlisted** (item id
  `jelnnpodemcgdhehjokojjbahgjjgmeb`,
  https://chromewebstore.google.com/detail/jelnnpodemcgdhehjokojjbahgjjgmeb),
  publisher account "non-trader". The repository is `hakanoktay/keepkeep`,
  default branch `main`, GitHub Pages from `main` / `docs`.
- **Release timing (owner):** 1.1.0 is released only after the app page (full tab) is built and everything works; no version bump / ZIP before that.
- **Next version (1.1.0) is being built in the `v1.1.0` branch.** Done there,
  each with tests: the list card blink (also after the card closed by
  itself; closing now folds the list picker first), the "basket" wording,
  drag-to-reorder lists with no order numbers, the popup's aria-hidden
  warning, the password / privacy message (popup, welcome, About), "Made by
  Zetasis" and About, Export & import, the store name. What is left is the
  release itself (see the next bullet).
- **The app page is built in v1.1.0** (`app.html` + `app/*.js`, design and plan
  in `specs/`): Profiles / Media grids with search, filters, selection, bulk
  actions and drag to lists; lists sidebar; download via an Instagram tab;
  Settings / Backup / About; Welcome on install; What's new after updates. The
  release still waits for the owner's go: version bump, update test from the
  1.0.0 data, regenerate the "Private by design" screenshot with v1.1.0, the
  owner chooses which of the 6 screenshots to leave out, then the ZIP.
- **The privacy message (done in v1.1.0, keep it exact):** "Never asks for your
  password. Your data never leaves your computer." in the summary (manifest
  `description`), the welcome view and the popup / About (wording and placement
  in `ROADMAP.md`). The store description in `store/listing.md` opens with it,
  and every store image has the "No password · No tracking · No ads" badges
  (`scripts/store-badges.mjs`). Left for the release: the dedicated 2nd "Private
  by design" screenshot must be regenerated with v1.1.0. Never claim "collects
  no data" (the store panel lists Website content).
- Done in v1.1.0 (see the bullet above): list reordering, no order numbers,
  Export & import, no user-visible "basket" wording, the quiet "Made by
  Zetasis · ☕ Buy me a coffee" line (coffee link:
  https://buymeacoffee.com/zetasis; Zetasis website: https://zetasis.net), and
  the "Add to a list" card blink (cause and fix in `ROADMAP.md`). The owner
  wants even small visual glitches fixed: quality first.
- Store name decided and applied (v1.1.0): "KeepKeep – Downloader & Anonymous Story Viewer for Instagram"
  in `manifest.json` (the store takes it from there), `short_name`
  "KeepKeep"; inside the extension it is just "KeepKeep".
- After the next version, the owner's feature order: 1) the app page's next steps (it exists
  since v1.1.0), 2) caption search, 3) moodboard export, 4) influencer
  shortlist, 5) learning mode for Reels (see `ROADMAP.md`). Keep KeepKeep
  simple and elegant; no posting / scheduling.
- Positioning vs. Inssist ("INSSIST: Web Client for Instagram", ~600k users,
  free core + PRO): don't compete on feature count; KeepKeep's edge is
  simplicity and quality (lists, original-size downloads, the veil). Its
  single purpose is defined narrowly ("save, organise, download while
  browsing"); adding something outside it (e.g. scheduling) would mean
  rewriting the store purpose first. Free core + PRO (Insights, influencer
  shortlist) is the likely money model; selling PRO means switching the
  publisher account to "trader".
- Not started (waiting for the owner): kept story copies, one Quality setting for photos, videos and stories alike — see `ROADMAP.md`.
