---
title: "Lexicons"
description: "Add a record lexicon to your project and start indexing its collection, then decide whether to backfill."
prerequisites:
  - /docs/getting-started/project-structure
---

Adding a record lexicon to our project makes our instance start indexing that collection. A lexicon can also reach an instance from the network or from the dashboard.

A lexicon is a schema document. An app uses three kinds:

- A **record lexicon** describes a kind of record. HappyView indexes every record of that collection it sees.
- A **query lexicon** or **procedure lexicon** describes an endpoint. HappyView serves it at `/xrpc/<NSID>`; [Queries and procedures](/docs/getting-started/queries-and-procedures) covers those.

We'll use Statusphere's `xyz.statusphere.status` as our running example: a status emoji a user sets on their account.

## Add a record lexicon

A lexicon's file path is its NSID: `xyz.statusphere.status` lives at `src/lexicons/xyz/statusphere/status.json`. Let's create that file:

```json
{
  "lexicon": 1,
  "id": "xyz.statusphere.status",
  "defs": {
    "main": {
      "type": "record",
      "key": "tid",
      "record": {
        "type": "object",
        "required": ["status", "createdAt"],
        "properties": {
          "status": { "type": "string", "minLength": 1, "maxGraphemes": 1, "maxLength": 32 },
          "createdAt": { "type": "string", "format": "datetime" }
        }
      }
    }
  }
}
```

Nice. Let's save it while `hpy happyview dev` runs. The instance rebuilds and starts listening to Jetstream for `xyz.statusphere.status` records. Each one that arrives is indexed: open **Data > Records** in the local dashboard to watch them come in.

If the `id` doesn't match the path, the build fails and tells us where the file should be.

The `"key": "tid"` in `main` says our statuses are keyed by TID, the kind of key a PDS picks for a new record. HappyView checks each record it indexes or writes against that `key`. A `literal:` key, such as `literal:self`, is enforced, so a record at any other key isn't indexed. [Record keys](/docs/reference/lexicons#record-keys) covers the rest.

Records arrive only when someone writes one, so the list can stay empty for a while. Watching an empty table isn't much of a demo, so let's backfill the records already on the network instead. That takes one more setting, below.

## Backfill what came before

Indexing starts from now: records written before our instance started listening aren't fetched unless we ask for a **backfill**. Let's turn it on for our status lexicon in `happyview.toml`:

```toml
[lexicons."xyz.statusphere.status"]
backfill = true
```

A backfill finds every account with records in that collection and fetches them from each account's PDS. It runs once per collection: when we deploy, or at an instance's next start, and not again after that. [Backfill](/docs/guides/backfill) covers watching one and running it again.

A local instance doesn't backfill unless we also set `backfill = true` under `[dev]`, so developing doesn't crawl the network every time we start.

## Use a lexicon someone else published

Many lexicons are already published by their authors, such as Bluesky's `app.bsky.feed.post`. Instead of copying it into our project, we can list it under `[network_lexicons]`, and the instance fetches it from the network and keeps it up to date:

```toml
[network_lexicons]
include = ["app.bsky.feed.post"]
```

A network lexicon is indexed like our own, but it never backfills on its own; start one from **Data > Backfills** if you want history. Only lexicons in our project can have record scripts beside them, because a script's path names its lexicon. A network query or procedure can have a script, named for its kind: `src/lexicons/app/bsky/feed/getFeedSkeleton.query.lua` answers `app.bsky.feed.getFeedSkeleton` once it's in `[network_lexicons]`. See [Name a script file](/docs/reference/scripts/types-and-triggers#name-a-script-file).

## Lexicons added in the dashboard

An operator can also add a lexicon to an instance in the dashboard, under **Data > Lexicons**, or through the admin API. Those **uploaded lexicons** live in that instance's database, not in our project. When a project file and an uploaded lexicon have the same NSID, the project's wins. Changing it in the dashboard changes the deployed project's file, which `hpy happyview sync` brings back into our project.

## Removing a lexicon

Delete the file and the instance stops indexing that collection. The records it already indexed stay; deleting them is a separate step under **Data > Records**.

An uploaded lexicon is removed in the dashboard instead, and there it can take its records with it: the delete dialog offers to delete the collection's records too, and tells us how many there are.

## Next steps

- [Queries and procedures](/docs/getting-started/queries-and-procedures): serve the records we index.
- [Reacting to records](/docs/getting-started/reacting-to-records): run a script when a record in your collection changes.
- [Lexicons reference](/docs/reference/lexicons): every lexicon type, network resolution, and what happens to methods you don't define.
