# happyview.dev

The website and documentation for [HappyView](https://github.com/gamesgamesgamesgamesgames/happyview): the landing page, the docs and the blog. It is an [Astro](https://astro.build) site, with the docs on [Starlight](https://starlight.astro.build), styled with HappyUI from the HappyProto design system (`@happyview/design-system`), and deployed to [wisp.place](https://wisp.place).

## Working on it

```sh
bun install
bun run dev        # http://localhost:4321
bun run build      # builds dist/, and fails on a broken internal link or anchor
bun test           # the frozen-URL and link-style tests; run after a build
bun run test:browser  # search and the client router in Chromium; run after a build
```

## Where things are

- `src/content/docs/docs/` holds the v3 docs, served under `/docs/`. The v2 docs are their own site, [v2.happyview.dev](https://v2.happyview.dev), built from `happyproto/happyview-docs-legacy`; every `/docs/v2/` URL redirects there.
- `src/sidebar.ts` is the v3 sidebar. A page not listed there builds but is reachable only by link.
- `src/content/blog/` holds the blog posts. A post's file name is its URL.
- `src/content/landing/` holds the landing page's copy and the sample project it shows.
- `src/redirects.json` maps every URL the old site served to its new home: the old root URLs and the `/docs/v2/` pages go to the same page on v2.happyview.dev, and the few old root URLs that only held v3 pages go to those pages under `/docs/`. The build writes it to `dist/_redirects` for wisp.place, and `test/legacy-urls.test.ts` checks that every URL in `test/legacy-urls.txt` still answers.
- Pages change through Astro's client router, so a page's script runs through the design system's `onPage` (`@happyview/design-system/behaviors`): its setup runs on each page and returns what to undo before the next. The blog's controls and comments are Astro components whose scripts use `onVisible` (`src/scripts/lifecycle.ts`), built on it, to load once they scroll into view. `src/components/overrides/starlight/` holds Starlight components reworked for it, copied from the Starlight version in `version.ts`; a test fails when the installed Starlight differs, so an upgrade means comparing them first.
- Every page has the same header and footer (`src/components/site/`), HappyUI's `SiteHeader` and `SiteFooter` with HappyView's logotype (`src/assets/logotype.svg`). The links are in `src/site.ts`. Starlight's own header, footer, and theme picker are overridden with them.
- The theme is HappyUI's `ThemeSwitch` and `ThemeScript`, under the `starlight-theme` key, on every page. With nothing stored, no page sets `data-theme` and each follows the OS.
- HappyUI's tokens live on `.hv-root`. The landing page and the blog put it on `<body>` in `src/layouts/Base.astro`; `src/middleware.ts` adds it to Starlight's. `src/styles/site.css` styles the header and footer on both. `src/styles/docs.css` maps Starlight's colours, type, and parts to HappyUI, and styles the workbench pieces `remark-workbench` makes (`wb-term`, `wb-tree`, `wb-editor`).

## Writing a page

Every page has a `title` in sentence case and a one-sentence `description`. A how-to page may list `prerequisites`, as paths. Use Starlight's asides (`:::note`, `:::tip`, `:::caution`, `:::danger`) for callouts, and `<Tabs syncKey="lang">` from `@astrojs/starlight/components` for code in several languages, in the order Lua, JavaScript, TypeScript.

Reference pages own every key, flag and field. A guide explains the few a reader needs first and links to the reference for the rest. Give every v3 diagram an `accTitle`; a test checks it.

Links are root-absolute (`/docs/guides/backfill`), with no `.md`. Relative links resolve differently with and without a trailing slash, which is how the old site collected its broken links.

Every claim about HappyView should be checkable against its code on `beta`, the v3 branch. Mark behaviour that is only in an open pull request as pending, naming the pull request. A dashboard label an open pull request is changing may be quoted in its new wording, with one note on the page saying so.

## Generated content

- `bun run generate-changelogs` writes the changelogs from HappyView's GitHub releases. The build runs it.
- `node scripts/generate-permissions.mjs <happyview>/src/admin/permissions.rs` rewrites the permissions table in the glossary. CI checks it against HappyView's `beta`, the branch the repository variable `HAPPYVIEW_V3_REF` names.
