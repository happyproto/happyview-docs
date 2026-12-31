---
title: "Project structure"
description: "How a HappyView project is laid out: happyview.toml, happyview.lock, src/, and .happyview/, and how a file's path decides what it is."
prerequisites:
  - /docs/getting-started/running-locally
---

A project is a directory with a `happyview.toml` at its root and our code under `src/`. HappyView decides what each file is from its path alone.

Here's how our project will look after `create` and the next few pages:

```text
my-app/
├── happyview.toml         settings, interpreters and libraries
├── happyview.lock         exact plugin versions (written by hpy)
├── .env                   values for ctx.env while you develop
├── tsconfig.json          editor types for TS/JS (.luarc.json for Lua)
├── src/
│   ├── lexicons/          lexicons, and the scripts beside them
│   ├── jobs/              job scripts
│   ├── labels/            label scripts
│   └── lib/               modules your scripts import (any name works)
└── .happyview/            local data and downloads (not committed)
```

## `src/`: what a path means

| Path | What it is | Trigger |
| --- | --- | --- |
| `src/lexicons/com/example/hello.json` | A lexicon. Its `id` must equal its path: `com.example.hello` | none |
| `src/lexicons/com/example/hello.ts` | The script for a query or procedure lexicon beside it | `xrpc.query:com.example.hello` |
| `src/lexicons/app/bsky/feed/getFeedSkeleton.query.ts` | The script for a query or procedure that `[network_lexicons]` declares (`.procedure.` for a procedure). See [Name a script file](/docs/reference/scripts/types-and-triggers#name-a-script-file) | `xrpc.query:app.bsky.feed.getFeedSkeleton` |
| `src/lexicons/xyz/statusphere/status.create.ts` | A record script for a record lexicon beside it. `create`, `update`, `delete`, or `index` for all three | `record.create:xyz.statusphere.status` |
| `src/jobs/export.ts` | A job script | `job.run:export` |
| `src/labels/<NSID>.ts`, `src/labels/_actor.ts` | A label script, for labels on records of that collection or on accounts | `labeler.apply:<NSID>` |
| `src/account/delete.ts`, `src/identity/update.ts`, `src/repo/sync.ts` | A script for an account event, named by the event | `account:delete` |
| `src/hooks/<plugin>/<name>.ts` | A script for a plugin hook, a trigger a plugin declares | `hook:<plugin>/<name>` |
| `src/lib/format.ts`, or any other path | A module, which scripts import, in TypeScript and JavaScript as `@/lib/format` ([import aliases](/docs/reference/scripts/languages#import-aliases)) | none |
| `anything.test.ts` | A test, wherever it is | none |

The extension picks the language: `.ts`, `.js`, or `.lua`, as long as an interpreter for it is installed. The following pages write each kind of script; [Script types and triggers](/docs/reference/scripts/types-and-triggers#name-a-script-file) has every rule.

The build refuses a project it can't make sense of, and says which file and why. The usual causes:

- a lexicon whose `id` doesn't match its path, or two lexicons whose ids differ only in case;
- a record script with no record lexicon beside it, or a bare `status.ts` beside a record lexicon (it has to say `create`, `update`, `delete`, or `index`);
- a subdirectory under `src/jobs/` or `src/labels/`, which are flat;
- a script in a language no installed interpreter runs.

## `happyview.toml`

A project's `happyview.toml` looks like this:

```toml
[happyview]
version = "3.0.0-beta.3"        # the HappyView version hpy runs

[instance]
app_name = "statusboard"
superadmin = "did:plc:…"        # given the superadmin privilege at boot

[interpreters]
lua = { did = "did:plc:mo7vq4jbioxwafy5zkcc3eux", name = "happyview-lua", channel = "latest" }

[libraries]

[dev]
backfill = false                # only for hpy happyview dev
```

| Table | What it holds | On a deploy |
| --- | --- | --- |
| `[happyview]` | The HappyView version | Ignored: an instance keeps its own version |
| `[instance]` | `app_name`, and `superadmin` (a DID) | Ignored, with one warning naming the keys that differ from the instance's |
| `[interpreters]`, `[libraries]` | Each plugin's publisher `did`, `name`, and a `channel` or exact `version` | Installed by `hpy happyview deploy` from `happyview.lock`; the instance ignores the tables |
| `[lexicons."<NSID>"]` | Per-lexicon settings: `backfill`, `indexed`, `token_cost`, `rate_limited` | Applied |
| `[scripts."<trigger>"]` | Per-script settings: `description`, `outbound_xrpcs` | Applied |
| `[network_lexicons]` | `include`: NSIDs to track from the network | Applied |
| `[labels]` | `subscribe`: labeler DIDs to subscribe to | Applied |
| `[dev]` | `port`, `backfill` | Ignored, with a warning when set |
| `[jetstream]` | `protocol`, `compression` | Ignored, with a warning when set |

An unknown key anywhere is an error, as is a `[lexicons."<NSID>"]` that names neither a lexicon in `src/lexicons/` nor one in `[network_lexicons] include`. (Network lexicons here are pending: [happyview#705](https://github.com/gamesgamesgamesgamesgames/happyview/pull/705).)

We don't edit `[interpreters]` and `[libraries]` by hand: `hpy happyview add` changes them and `happyview.lock` together. See [Plugins and libraries](/docs/getting-started/plugins-and-libraries).

## `happyview.lock`

`hpy` writes it, and we commit it. It pins the exact version and content hash of every plugin, so our machine, CI, and our instance all run the same ones. `dev`, `check`, and `test` update it when it no longer matches `happyview.toml`. With `--locked` they fail instead, which is what CI wants. A deploy refuses a lock that doesn't match.

## `.env`

While we develop, scripts read `.env` as `ctx.env`, so let's keep API keys and other secrets there, not in our scripts, where they have a way of ending up in a commit. `create` writes a `.env.example` to copy from, and `.gitignore` keeps `.env` out of git.

`.env` isn't deployed. On an instance, `ctx.env` comes from the dashboard's **System > ENV Variables** page. Test runs read `.env.test` instead.

## `.happyview/`

Local state `hpy` and the local instance keep: the SQLite database, the plugins it loaded, generated secrets, and editor types. It's in `.gitignore`. We can delete it to start our local instance over.

## Next steps

- [Lexicons](/docs/getting-started/lexicons): add a record lexicon and start indexing.
