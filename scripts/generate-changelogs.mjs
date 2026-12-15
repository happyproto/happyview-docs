#!/usr/bin/env node

const SERVER_REPO = "gamesgamesgamesgamesgames/happyview";
const SDK_REPO = "happyproto/happyview-js";
const API_BASE = "https://api.github.com";

const CHANGELOGS = [
  {
    name: "HappyView",
    title: "Changelog",
    repo: SERVER_REPO,
    output: "src/content/docs/docs/changelog.md",
    match: (tag) => /^v\d/.test(tag),
    formatVersion: (tag) => tag,
  },
  {
    name: "@happyview/oauth-client",
    repo: SDK_REPO,
    output: "src/content/docs/docs/reference/sdk/oauth-client/changelog.md",
    match: (tag) => tag.startsWith("@happyview/oauth-client-v"),
    formatVersion: (tag) => tag.replace("@happyview/oauth-client-", ""),
  },
  {
    name: "@happyview/oauth-client-browser",
    repo: SDK_REPO,
    output: "src/content/docs/docs/reference/sdk/oauth-client-browser/changelog.md",
    match: (tag) => tag.startsWith("@happyview/oauth-client-browser-v"),
    formatVersion: (tag) => tag.replace("@happyview/oauth-client-browser-", ""),
  },
  {
    name: "@happyview/oauth-client-node",
    repo: SDK_REPO,
    output: "src/content/docs/docs/reference/sdk/oauth-client-node/changelog.md",
    match: (tag) => tag.startsWith("@happyview/oauth-client-node-v"),
    formatVersion: (tag) => tag.replace("@happyview/oauth-client-node-", ""),
  },
  {
    name: "@happyview/lex-agent",
    repo: SDK_REPO,
    output: "src/content/docs/docs/reference/sdk/lex-agent/changelog.md",
    match: (tag) => tag.startsWith("@happyview/lex-agent-v"),
    formatVersion: (tag) => tag.replace("@happyview/lex-agent-", ""),
  },
];

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

async function fetchAllReleases(repo) {
  const releases = [];
  let page = 1;

  while (true) {
    const url = `${API_BASE}/repos/${repo}/releases?per_page=100&page=${page}`;
    const headers = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(url, { headers });

    if (!res.ok) {
      if (res.status === 403 && !token) {
        console.warn(
          "GitHub API rate limit hit. Set GITHUB_TOKEN or GH_TOKEN to authenticate."
        );
        return null;
      }
      throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
    }

    const batch = await res.json();
    if (batch.length === 0) break;
    releases.push(...batch);
    page++;
  }

  return releases;
}

function cleanReleaseBody(body) {
  if (!body) return "";
  let cleaned = body.trim();
  cleaned = cleaned.replace(/^#{1,3}\s+.*?\d+\.\d+\.\d+.*\n*/m, "");
  cleaned = cleaned.replace(/\n*---\n+First published \S+ from .*$/s, "");
  cleaned = cleaned.trim();
  return cleaned;
}

// The SDK releases made before the packages moved to their own repo were
// copied there, so their published_at is the copy's. semantic-release's
// heading still carries the real date.
function releaseDate(release) {
  const heading = release.body?.match(/^#{1,3}\s+.*\((\d{4}-\d{2}-\d{2})\)\s*$/m);
  return heading ? heading[1] : release.published_at.slice(0, 10);
}

function buildMarkdown(changelog, releases) {
  const matching = releases
    .filter((r) => !r.draft && changelog.match(r.tag_name))
    .sort((a, b) => releaseDate(b).localeCompare(releaseDate(a)) || new Date(b.published_at) - new Date(a.published_at));

  if (matching.length === 0) return null;

  const lines = [
    `---`,
    `title: "${changelog.title ?? `${changelog.name} changelog`}"`,
    `pagefind: false`,
    `tableOfContents:`,
    `  maxHeadingLevel: 2`,
    `---`,
    "",
    `<!-- Generated automatically from GitHub releases. Do not edit by hand. -->`,
    "",
  ];

  for (const release of matching) {
    const version = changelog.formatVersion(release.tag_name);
    const date = releaseDate(release);
    const title = release.name && release.name !== release.tag_name
      ? `${version} — ${release.name}`
      : version;

    lines.push(`## ${title}`);
    lines.push("");
    lines.push(`*${release.prerelease ? "Pre-release" : "Released"} ${date}*`);
    lines.push("");

    const body = cleanReleaseBody(release.body);
    if (body) {
      lines.push(body);
    }

    lines.push("");
  }

  return lines.join("\n");
}

import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { mkdirSync } from "node:fs";

const ROOT = dirname(new URL(import.meta.url).pathname).replace(
  /\/scripts$/,
  ""
);

// The sidebar links every changelog, so a build without API access still needs
// a page at each path. Existing files are left alone.
function writePlaceholders() {
  for (const changelog of CHANGELOGS) {
    const outPath = resolve(ROOT, changelog.output);
    if (existsSync(outPath)) continue;
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, placeholder(changelog, "The changelog could not be fetched for this build."));
  }
}

function placeholder(changelog, text) {
  return [
    `---`,
    `title: "${changelog.title ?? `${changelog.name} changelog`}"`,
    `pagefind: false`,
    `tableOfContents:`,
    `  maxHeadingLevel: 2`,
    `---`,
    "",
    text,
    "",
  ].join("\n");
}

async function main() {
  const byRepo = new Map();
  for (const repo of new Set(CHANGELOGS.map((c) => c.repo))) {
    console.log(`Fetching releases from ${repo}...`);
    const releases = await fetchAllReleases(repo);
    if (releases === null) {
      console.warn("Skipping changelog generation (no API access). Using existing files.");
      writePlaceholders();
      return;
    }
    console.log(`  found ${releases.length} releases.`);
    byRepo.set(repo, releases);
  }

  const generated = [];

  for (const changelog of CHANGELOGS) {
    let md = buildMarkdown(changelog, byRepo.get(changelog.repo));
    if (!md) {
      md = placeholder(changelog, "No releases yet.");
      console.log(`  ${changelog.name}: no releases found, wrote placeholder.`);
    } else {
      console.log(`  ${changelog.name}: wrote ${changelog.output}`);
    }

    const outPath = resolve(ROOT, changelog.output);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, md);
    generated.push(changelog);
  }

  console.log(`Generated ${generated.length} changelog(s).`);
}

main().catch((err) => {
  console.error("Changelog generation failed:", err.message);
  process.exit(1);
});
