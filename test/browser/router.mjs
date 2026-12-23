// The client router swaps pages without reloading them, so every script has to
// set itself up again on the new page and let go of the old one. These check
// that against the built site, one page type and one script at a time.
import { chromium } from 'playwright-core';
import { base, serve } from './serve.mjs';

const missing = '/docs/no-such-page/';
const failures = [];
const fail = (check, message) => failures.push(`${check}: ${message}`);

const watch = (page, check) => {
  const origin = new URL(base).origin;
  page.on('pageerror', (error) => fail(check(), `page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    const from = message.location().url;
    if (from && (new URL(from).origin !== origin || new URL(from).pathname === missing)) return;
    fail(check(), `console ${message.type()}: ${message.text()}`);
  });
};

const pageLoad = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        document.addEventListener('astro:page-load', resolve, { once: true });
        setTimeout(() => reject(new Error('no astro:page-load within 15s')), 15_000);
      }),
  );

// Follows a link the way a reader would. Links hidden in a closed group get a
// stand-in anchor, which the router treats the same.
const go = async (page, href) => {
  const loaded = pageLoad(page);
  const link = page.locator(`a[href="${href}"]:visible`).first();
  if (await link.count()) await link.click();
  else {
    await page.evaluate((href) => {
      const a = Object.assign(document.createElement('a'), { href });
      document.body.append(a);
      a.click();
      a.remove();
    }, href);
  }
  await loaded;
  await page.waitForTimeout(200);
};

const mark = (page) => page.evaluate(() => (window.__unswapped = true));
const swapped = (page) => page.evaluate(() => window.__unswapped === true);

// What the page holds on to: the listeners on window and document, and how many
// page bodies are still in memory. A page that is let go is collected, though
// one may still be waiting, so a leak shows as more than one extra body.
const holdings = async (cdp) => {
  const objectGroup = 'holdings';
  const counts = {};
  for (const target of ['window', 'document']) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: target, objectGroup });
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
    counts[target] = listeners.map((l) => l.type).sort().join(',');
  }
  await cdp.send('HeapProfiler.collectGarbage');
  const { result: prototype } = await cdp.send('Runtime.evaluate', { expression: 'HTMLBodyElement.prototype', objectGroup });
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: prototype.objectId, objectGroup });
  const { result: bodies } = await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId,
    functionDeclaration: 'function () { return this.length; }',
    returnByValue: true,
  });
  counts.bodies = String(bodies.value);
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup });
  return counts;
};

const luminance = (rgb) => {
  const [r, g, b] = rgb.match(/[\d.]+/g).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

const stop = await serve();
const browser = await chromium.launch();
let check = 'setup';
const step = async (name, run) => {
  check = name;
  console.log(`checking ${name}`);
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('took over 90s')), 90_000);
  });
  try {
    await Promise.race([run(), timeout]);
  } catch (error) {
    fail(name, error.message.split('\n')[0]);
  } finally {
    clearTimeout(timer);
  }
};

// Made-up replies for the blog's comments, which read them from Bluesky.
const shared = 'at://did:plc:fixtureauthor/app.bsky.feed.post/3fixture';
const reader = (n) => ({ did: `did:plc:fixture${n}`, handle: `reader${n}.example.test`, displayName: `Reader ${n}` });
const reply = (n, text, createdAt, facets) => ({
  $type: 'app.bsky.feed.defs#threadViewPost',
  post: { uri: `${shared}${n}`, author: reader(n), record: { text, createdAt, facets } },
});
const thread = {
  thread: {
    post: {
      uri: shared,
      author: reader(0),
      record: {
        text: 'A made-up post with a link.',
        createdAt: '2026-01-02T12:00:00.000Z',
        facets: [{ index: { byteStart: 22, byteEnd: 26 }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://example.test/' }] }],
      },
      likeCount: 1,
      repostCount: 0,
      replyCount: 2,
    },
    replies: [
      reply(2, 'Second.', '2026-01-03T12:00:00.000Z'),
      reply(1, 'First, see link.', '2026-01-02T13:00:00.000Z', [
        { index: { byteStart: 11, byteEnd: 15 }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'javascript:alert(1)' }] },
      ]),
    ],
  },
};

// Answers the comments' three requests with the made-up thread, and records
// each one.
const comments = async (page) => {
  const calls = [];
  await page.route(
    (url) => url.origin !== new URL(base).origin,
    (route) => {
      const url = new URL(route.request().url());
      const json = (body) => {
        calls.push(url.hostname === 'plc.directory' ? 'did' : url.pathname.split('/').pop());
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      };
      if (url.hostname === 'plc.directory')
        return json({ service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.test' }] });
      if (url.pathname === '/xrpc/com.atproto.repo.getRecord') return json({ value: { bskyPostRef: shared } });
      if (url.pathname === '/xrpc/app.bsky.feed.getPostThread') return json(thread);
      return route.fulfill({ status: 204 });
    },
  );
  return calls;
};

// Scrolls to the comments, which load only once they're in view, and waits for
// the made-up thread and both sets of controls.
const readComments = async (page) => {
  await page.locator('[data-comments]').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('[data-comments] time').length === 3, null, { timeout: 10_000 });
  await page.waitForSelector('.post-foot [data-action="recommend"]', { timeout: 10_000 });
};

// Brings both sets of controls and the comments into view, so all of them set up.
const readPost = async (page) => {
  await page.locator('.post-head').scrollIntoViewIfNeeded();
  await page.waitForSelector('.post-head [data-action="recommend"]', { timeout: 10_000 });
  await readComments(page);
};

// Other sites answer empty, so the blog's comments never wait on the network.
const newContext = async (options) => {
  const context = await browser.newContext(options);
  await context.route(
    (url) => url.origin !== new URL(base).origin,
    (route) => route.fulfill({ status: 204 }),
  );
  return context;
};

try {
  const context = await newContext({
    viewport: { width: 1280, height: 800 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const desktop = (name, run) =>
    step(name, async () => {
      const page = await context.newPage();
      watch(page, () => name);
      try {
        await run(page);
      } finally {
        await page.close();
      }
    });

  await desktop('page types', async (page) => {
    const tour = [
      ['/', 'h1'],
      ['/docs/', 'h1#_top'],
      ['/docs/changelog/', 'h1#_top'],
      ['/blog/', 'h1'],
      ['/blog/happyview-2.16/', '[data-engagement]'],
      [missing, 'h1#_top'],
      ['/', 'h1'],
    ];
    await page.goto(base + tour[0][0]);
    await mark(page);
    for (const [path, selector] of tour.slice(1)) {
      await go(page, path);
      if (!(await swapped(page))) fail(check, `${path} loaded in full`);
      if (new URL(page.url()).pathname !== path) fail(check, `${path} ended at ${page.url()}`);
      if (!(await page.locator(selector).count())) fail(check, `${path} has no ${selector}`);
    }
    for (const [path] of tour) {
      const response = await page.goto(base + path);
      if (!response) fail(check, `${path} did not load`);
    }
  });

  await desktop('blog islands on a hard load', async (page) => {
    const calls = await comments(page);
    await page.goto(`${base}/blog/happyview-2.10/`);
    await page.waitForSelector('.post-head [data-action="recommend"]', { timeout: 10_000 });
    if (calls.length) fail(check, `the comments asked for ${calls.join(', ')} before they were in view`);
    if (await page.locator('.post-foot [data-action]').count()) fail(check, 'the lower controls set up before they were in view');
    await readComments(page);
    if (calls.join() !== 'did,com.atproto.repo.getRecord,app.bsky.feed.getPostThread') fail(check, `the comments asked for ${calls.join(', ')}`);
    const names = await page.locator('[data-comments] [data-name]').allTextContents();
    if (names.join() !== 'Reader 0,Reader 1,Reader 2') fail(check, `the comments read ${names.join(', ')}`);
    const links = await page.locator('[data-comments] [data-text] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    if (links.join() !== 'https://example.test/') fail(check, `the comments link to ${links.join(', ')}`);

    const head = '.post-head';
    await page.click(`${head} [data-action="subscribe"]`);
    await page.waitForFunction(() => document.activeElement?.id === 'engagement-head-handle', null, { timeout: 5_000 });
    const prompt = await page.textContent(`${head} [data-prompt]`);
    if (!prompt?.endsWith('to subscribe for updates.')) fail(check, `sign-in asks "${prompt}"`);
    await page.keyboard.type('nodot');
    await page.keyboard.press('Enter');
    const invalid = await page.getAttribute('#engagement-head-handle', 'aria-invalid');
    const said = await page.textContent('#engagement-head-error[role="alert"]');
    if (invalid !== 'true' || !said?.startsWith('Enter a full handle')) fail(check, `a bare name says "${said}", aria-invalid ${invalid}`);
    await page.keyboard.type('.example.test');
    if (await page.locator('#engagement-head-error').count()) fail(check, 'typing left the error up');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#engagement-head-error', { timeout: 10_000 });
    if (!(await page.textContent('#engagement-head-error'))?.startsWith("Couldn't start sign-in")) fail(check, 'an unreachable handle said nothing');
    await page.keyboard.press('Escape');
    const closed = await page.evaluate((head) => ({
      inert: document.querySelector(`${head} [data-login] > div`)?.inert,
      back: document.activeElement?.matches(`${head} [data-action="subscribe"]`),
    }), head);
    if (!closed.inert || !closed.back) fail(check, `Escape left the form ${JSON.stringify(closed)}`);

    const toggle = page.locator('[aria-label="Select platform"]');
    await toggle.click();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') fail(check, 'the platform menu did not open');
    await page.click('[data-platform="blacksky"]');
    const join = await page.getAttribute('[data-platforms] a', 'href');
    if (!join?.startsWith('https://blacksky.app/profile/did:plc:fixtureauthor/post/')) fail(check, `the conversation link went to ${join}`);
    if ((await toggle.getAttribute('aria-expanded')) !== 'false') fail(check, 'picking a platform left the menu open');
    await page.evaluate(() => localStorage.removeItem('preferred-comment-platform'));
  });

  await desktop('blog islands after a swap', async (page) => {
    const calls = await comments(page);
    await page.goto(`${base}/blog/`);
    await mark(page);
    await go(page, '/blog/happyview-2.10/');
    await page.waitForSelector('.post-head [data-action="recommend"]', { timeout: 10_000 });
    await readComments(page);
    if (!(await swapped(page))) fail(check, 'the post loaded in full');
    if (calls.length !== 3) fail(check, `the comments asked for ${calls.join(', ')}`);
  });

  await desktop('blog islands let go between posts', async (page) => {
    const calls = await comments(page);
    const cdp = await context.newCDPSession(page);
    await page.goto(`${base}/blog/`);
    await mark(page);
    await go(page, '/blog/happyview-2.10/');
    await readPost(page);
    const first = await holdings(cdp);
    await go(page, '/blog/happyview-2.9/');
    await readPost(page);
    const loaded = pageLoad(page);
    await page.goBack();
    await loaded;
    await readPost(page);
    const again = await holdings(cdp);
    if (!(await swapped(page))) fail(check, 'a post loaded in full');
    for (const held of ['window', 'document']) {
      if (first[held] !== again[held]) fail(check, `${held} went from [${first[held]}] to [${again[held]}]`);
    }
    const threads = calls.filter((call) => call === 'app.bsky.feed.getPostThread').length;
    if (calls.length !== 9 || threads !== 3) fail(check, `three visits asked for ${calls.join(', ')}`);
    const toggle = page.locator('[aria-label="Select platform"]');
    await toggle.click();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') fail(check, 'the platform menu answered a click more than once');
    await page.keyboard.press('Escape');
    await page.click('.post-head [data-action="recommend"]');
    if (await page.evaluate(() => document.querySelector('.post-head [data-login] > div')?.inert)) fail(check, 'Recommend answered a click more than once');
  });

  await desktop('hidden stays hidden', async (page) => {
    await comments(page);
    const shown = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[hidden]:not([hidden="until-found"])')]
          .filter((el) => getComputedStyle(el).display !== 'none')
          .map((el) => el.outerHTML.slice(0, 80)),
      );
    await page.goto(`${base}/blog/happyview-2.10/`);
    await readPost(page);
    if ((await page.locator('[data-logout][hidden]').count()) === 0) fail(check, 'a signed-out post has no hidden Log out button');
    for (const [where, step] of [
      ['a blog post', async () => {}],
      ['a docs page after a swap', () => go(page, '/docs/')],
      ['a docs page on a hard load', () => page.goto(`${base}/docs/architecture/`)],
    ]) {
      await step();
      const visible = await shown();
      if (visible.length) fail(check, `${where} shows hidden elements: ${visible.join(' | ')}`);
    }
  });

  await desktop('search after a swap', async (page) => {
    await page.goto(`${base}/docs/`);
    await go(page, '/docs/architecture/');
    await page.click('site-search button[data-open-modal]');
    await page.fill('.pagefind-ui__search-input', 'lexicon');
    await page.waitForSelector('.pagefind-ui__result-link', { timeout: 10_000 });
    const status = await page.textContent('.search-status');
    if (!/\d+ results? for lexicon/.test(status ?? '')) fail(check, `status region says "${status}"`);
    const loaded = pageLoad(page);
    await page.keyboard.press('Enter');
    await loaded;
    if (await page.evaluate(() => document.querySelector('site-search dialog')?.open)) fail(check, 'the dialog stayed open');
  });

  await desktop('Cmd+K after the blog', async (page) => {
    await page.goto(`${base}/docs/`);
    await mark(page);
    const home = await page.textContent('h1#_top');
    await go(page, '/blog/');
    const loaded = pageLoad(page);
    await page.keyboard.press('ControlOrMeta+k');
    await loaded;
    await page.waitForSelector('.pagefind-ui__search-input:focus', { timeout: 10_000 });
    if (new URL(page.url()).search) fail(check, `the blog's shortcut left ${page.url()}`);
    await page.keyboard.press('Escape');
    await go(page, '/docs/faq/');
    const back = pageLoad(page);
    await page.goBack();
    await back;
    const title = await page.textContent('h1#_top');
    if (new URL(page.url()).pathname !== '/docs/' || title !== home) fail(check, `back from the FAQ showed "${title}" at ${page.url()}`);
    await go(page, '/blog/');
    await go(page, '/docs/');
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForTimeout(300);
    if (!(await page.evaluate(() => document.querySelector('site-search dialog')?.open))) fail(check, 'the dialog did not open');
    if (!(await swapped(page))) fail(check, 'a shortcut loaded a page in full');
    await page.keyboard.press('Escape');
    const kbd = await page.evaluate(() => {
      const shortcut = document.querySelector('site-search button kbd');
      return shortcut instanceof HTMLElement && shortcut.style.display !== 'none';
    });
    if (!kbd) fail(check, 'the shortcut hint is hidden after a swap');
  });

  await desktop('sidebar state', async (page) => {
    await page.goto(`${base}/docs/`);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`${base}/docs/`);
    const groups = () =>
      page.evaluate(() => [...document.querySelectorAll('#starlight__sidebar details')].map((details) => details.open));
    const initial = await groups();
    const open = initial.indexOf(true);
    const closed = initial.lastIndexOf(false);
    await page.locator('#starlight__sidebar details > summary').nth(open).click();
    await page.locator('#starlight__sidebar details > summary').nth(closed).click();
    const toggled = await groups();
    const scroll = await page.evaluate(() => {
      const sidebar = document.getElementById('starlight__sidebar');
      sidebar.scrollTop = 120;
      return sidebar.scrollTop;
    });
    const target = await page.evaluate(() => {
      const sidebar = document.getElementById('starlight__sidebar').getBoundingClientRect();
      const links = [...document.querySelectorAll('#starlight__sidebar a[href^="/docs/"]:not([aria-current])')];
      return links
        .find((link) => {
          const box = link.getBoundingClientRect();
          return box.height > 0 && box.top > sidebar.top + 40 && box.bottom < sidebar.bottom - 40;
        })
        ?.getAttribute('href');
    });
    await page.evaluate(() => {
      window.__samples = [];
      const sample = () => {
        const sidebar = document.getElementById('starlight__sidebar');
        window.__samples.push([location.pathname, sidebar?.scrollTop ?? -1]);
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await go(page, target);
    const frames = await page.evaluate((target) => window.__samples.filter(([path]) => path === target), target);
    const jumped = frames.find(([, top]) => Math.abs(top - scroll) > 2);
    if (jumped) fail(check, `a frame of ${target} painted the sidebar at ${jumped[1]}`);
    const after = await groups();
    if (after[open] !== toggled[open] || after[closed] !== toggled[closed]) {
      fail(check, `groups ${open} and ${closed} were ${toggled[open]}/${toggled[closed]}, now ${after[open]}/${after[closed]}`);
    }
    const kept = await page.evaluate(() => document.getElementById('starlight__sidebar').scrollTop);
    if (Math.abs(kept - scroll) > 2) fail(check, `sidebar scrolled to ${kept}, not ${scroll}`);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      delete document.visibilityState;
    });
    const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('sl-sidebar-state') ?? '{}').scroll);
    if (Math.abs(stored - scroll) > 2) fail(check, `hiding the tab stored scroll ${stored}`);
    await page.reload();
    const reloaded = await page.evaluate(() => document.getElementById('starlight__sidebar').scrollTop);
    if (Math.abs(reloaded - scroll) > 2) fail(check, `a reload after a swap put the sidebar at ${reloaded}`);
    await go(page, '/blog/');
    await go(page, '/docs/');
    const back = await groups();
    if (back[closed] !== toggled[closed]) fail(check, 'a group lost its state on the way through the blog');
  });

  await desktop('copy buttons and diagrams after a swap', async (page) => {
    await page.goto(`${base}/docs/`);
    await go(page, '/docs/contributing/develop/');
    const term = page.locator('.wb-term-copy[data-copy]').first();
    await term.click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    if (copied !== (await term.getAttribute('data-copy'))) fail(check, 'the terminal copy button copied nothing');
    await page.click('[data-copy-markdown] button');
    await page.waitForFunction(() => document.querySelector('[data-copy-markdown] [data-hv-copy-said]')?.textContent === 'Copied');
    const markdown = await page.evaluate(async () => {
      const url = document.querySelector('[data-copy-markdown]').dataset.copyMarkdown;
      return [await navigator.clipboard.readText(), await (await fetch(url)).text()];
    });
    if (!markdown[1] || markdown[0] !== markdown[1]) fail(check, 'Copy as Markdown copied something other than the page');
    if (await page.isVisible('[data-copy-markdown] .copy-fallback')) fail(check, 'the Markdown link showed after a copy that worked');
    await page.evaluate(() => {
      const refuse = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
      Object.assign(navigator.clipboard, { write: refuse, writeText: refuse });
    });
    await page.click('[data-copy-markdown] button');
    await page.waitForSelector('[data-copy-markdown] .copy-fallback', { state: 'visible' });
    const fallback = await page.evaluate(() => {
      const copy = document.querySelector('[data-copy-markdown]');
      return [copy.querySelector('.copy-fallback').getAttribute('href'), copy.dataset.copyMarkdown];
    });
    if (fallback[0] !== fallback[1]) fail(check, 'the Markdown link after a failed copy points somewhere else');
    await go(page, '/docs/architecture/');
    await page.waitForSelector('pre.mermaid svg', { timeout: 15_000 });
  });

  await desktop('synced tabs after a swap', async (page) => {
    await page.goto(`${base}/docs/`);
    await page.evaluate(() => localStorage.removeItem('starlight-synced-tabs__lang'));
    await go(page, '/docs/getting-started/background-jobs/');
    await page.locator('starlight-tabs[data-sync-key="lang"] [role="tab"]', { hasText: 'TypeScript' }).first().click();
    const selected = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('starlight-tabs[data-sync-key="lang"] [aria-selected="true"]')].map((tab) => tab.textContent?.trim()),
      );
    const here = await selected();
    if (here.some((label) => label !== 'TypeScript')) fail(check, `the sets on the page show ${here.join(', ')}`);
    await go(page, '/docs/getting-started/reacting-to-records/');
    const there = await selected();
    if (!there.length || there.some((label) => label !== 'TypeScript')) fail(check, `the next page shows ${there.join(', ')}`);
  });

  await desktop('back, forward, and scroll', async (page) => {
    await page.goto(`${base}/docs/architecture/`);
    await mark(page);
    await page.evaluate(() => scrollTo(0, 600));
    await page.waitForTimeout(300);
    await go(page, '/docs/faq/');
    if (await page.evaluate(() => scrollY)) fail(check, 'a new page did not start at the top');
    let loaded = pageLoad(page);
    await page.goBack();
    await loaded;
    await page.waitForTimeout(200);
    const y = await page.evaluate(() => scrollY);
    if (Math.abs(y - 600) > 2) fail(check, `back restored scroll ${y}, not 600`);
    loaded = pageLoad(page);
    await page.goForward();
    await loaded;
    if (new URL(page.url()).pathname !== '/docs/faq/') fail(check, `forward went to ${page.url()}`);
    if (!(await swapped(page))) fail(check, 'back or forward loaded a page in full');
  });

  await desktop('focus and the route announcer', async (page) => {
    for (const [from, to, skip] of [
      ['/docs/', '/blog/', '.hv-site-skip'],
      ['/blog/', '/docs/', '.hv-site-skip'],
    ]) {
      await page.goto(base + from);
      await page.focus(`header a[href="${to}"]`);
      const loaded = pageLoad(page);
      await page.keyboard.press('Enter');
      await loaded;
      await page.waitForTimeout(200);
      const said = await page.evaluate(() => document.querySelector('.astro-route-announcer')?.textContent);
      if (said !== (await page.title())) fail(check, `${to} announced "${said}"`);
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
      if (!(await page.evaluate((skip) => document.activeElement?.matches(skip), skip))) {
        fail(check, `Tab on ${to} went to ${focused}, not the skip link`);
      }
    }
  });

  await desktop('nothing piles up', async (page) => {
    const cdp = await context.newCDPSession(page);
    const round = async () => {
      for (const path of ['/docs/architecture/', '/docs/getting-started/background-jobs/', '/blog/', '/blog/happyview-2.16/', '/', '/docs/'])
        await go(page, path);
    };
    await page.goto(`${base}/docs/`);
    await round();
    const first = await holdings(cdp);
    await round();
    await round();
    const later = await holdings(cdp);
    for (const held of ['window', 'document']) {
      if (first[held] !== later[held]) fail(check, `${held} went from [${first[held]}] to [${later[held]}]`);
    }
    if (Number(later.bodies) > Number(first.bodies) + 1) fail(check, `bodies went from ${first.bodies} to ${later.bodies}`);
  });

  await context.close();

  await step('theme across page types', async () => {
    // With nothing stored, no page sets data-theme and each follows the OS.
    for (const [scheme, stored] of [
      ['dark', 'light'],
      ['dark', ''],
      ['light', ''],
      ['light', 'dark'],
    ]) {
      const want = stored || scheme;
      const os = await newContext({ colorScheme: scheme, viewport: { width: 1280, height: 800 } });
      const themed = await os.newPage();
      watch(themed, () => check);
      await themed.goto(`${base}/docs/faq/`);
      await themed.evaluate((stored) => localStorage.setItem('starlight-theme', stored), stored);
      await themed.reload();
      await themed.evaluate(() => {
        window.__samples = [];
        const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const sample = () => {
          const root = document.documentElement;
          const fill = [document.body, root]
            .map((el) => getComputedStyle(el).backgroundColor)
            .find((c) => !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(c));
          paint.fillStyle = fill ?? '#fff';
          paint.fillRect(0, 0, 1, 1);
          const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
          window.__samples.push([location.pathname, root.dataset.theme ?? '', `rgb(${r}, ${g}, ${b})`]);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      for (const path of ['/blog/', '/docs/', '/blog/happyview-2.16/', '/', '/docs/architecture/', '/blog/']) await go(themed, path);
      const samples = await themed.evaluate(() => window.__samples);
      const wrong = samples.find(([, theme, painted]) => theme !== stored || luminance(painted) > 0.5 !== (want === 'light'));
      if (wrong) fail(check, `${scheme} OS, ${stored || 'nothing'} stored: a frame of ${wrong[0]} painted ${wrong[2]} with data-theme="${wrong[1]}"`);
      const shown = await themed.evaluate(() => document.querySelector('[data-hv-theme-switch] input:checked')?.value);
      if (shown !== (stored || 'system')) fail(check, `${scheme} OS, ${stored || 'nothing'} stored: the switch shows ${shown}`);
      await os.close();
    }
  });

  await step('reduced motion', async () => {
    const still = await newContext({ reducedMotion: 'reduce' });
    const calm = await still.newPage();
    watch(calm, () => check);
    await calm.goto(`${base}/docs/`);
    await calm.evaluate(() => {
      window.__animated = 0;
      const sample = () => {
        window.__animated += document.getAnimations().filter((a) => a.effect?.pseudoElement?.startsWith('::view-transition')).length;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await go(calm, '/docs/faq/');
    if (await calm.evaluate(() => window.__animated)) fail(check, 'the page transition animated');
    await still.close();
  });

  await step('mobile menu', async () => {
    const phone = await newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    const mobile = await phone.newPage();
    watch(mobile, () => check);
    await mobile.goto(`${base}/docs/`);
    await mark(mobile);
    await mobile.click('button[popovertarget="starlight__sidebar"]');
    const loaded = pageLoad(mobile);
    await mobile.click('#starlight__sidebar a[href="/docs/faq/"]');
    await loaded;
    await mobile.waitForTimeout(200);
    const state = () =>
      mobile.evaluate(() => ({
        open: document.getElementById('starlight__sidebar')?.matches(':popover-open'),
        inert: document.querySelector('.main-frame')?.inert,
      }));
    const after = await state();
    if (after.open || after.inert) fail(check, `after a link the menu is ${JSON.stringify(after)}`);
    if (!(await swapped(mobile))) fail(check, 'the menu link loaded the page in full');
    await mobile.click('button[popovertarget="starlight__sidebar"]');
    await mobile.waitForTimeout(200);
    const reopened = await state();
    if (!reopened.open || !reopened.inert) fail(check, `the menu did not reopen: ${JSON.stringify(reopened)}`);
    await phone.close();
  });
} finally {
  await browser.close();
  stop();
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('the router kept every page working');
