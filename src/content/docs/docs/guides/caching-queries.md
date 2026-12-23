---
title: Caching queries
description: Serve a slow query's answer from a cache, refreshed on a schedule or when your data changes.
---

:::note[Pending]
Query caching is in [gamesgamesgamesgamesgames/happyview#639](https://github.com/gamesgamesgamesgamesgames/happyview/pull/639), not yet on `beta`. Calling `internal.cache` from a script also needs an interpreter release that has it.
:::

Some queries are expensive to answer and change slowly: a leaderboard, a count across a collection, a feed everyone sees the same way. Caching one tells HappyView to keep its answers and serve them, rather than running the script on every request.

Caching is opt-in, per query NSID. A cached query runs **anonymously**: its script gets no caller DID and no session, so one stored answer is right for everyone who asks. Don't cache a query whose answer depends on who is asking.

## Turn it on

Declare the cache in `happyview.toml`:

```toml
[caches."com.example.getLeaderboard"]
ttl_secs = 300
```

Or save it through the admin API, which is how a project that deploys lexicons and scripts through the API sets it:

```http
PUT /admin/xrpc-caches/com.example.getLeaderboard
Content-Type: application/json

{ "ttl_secs": 300 }
```

The NSID must name a query. A cache declared in `happyview.toml` is owned by the file: the admin API refuses to replace or delete it. Every field is listed in the [admin API reference](/docs/reference/admin/xrpc-caches#save-a-cache).

## How answers are served

Each set of parameters has its own answer. Parameters are checked against the lexicon first, and only the ones the lexicon declares count, so `?limit=10` and `?limit=10&x=1` share an answer.

- **Hit.** An answer younger than `ttl_secs` is served as stored.
- **Stale.** An answer older than `ttl_secs`, but by no more than `max_stale_secs` (7 days by default), is served while one refresh job replaces it. Across every instance sharing the database, one refresh of an answer starts per `ttl_secs`.
- **Miss.** With no servable answer, the request runs the query. Requests that arrive for the same parameters meanwhile wait for that run, rather than running it again.

Only a `200` whose body is a JSON object is stored, and only one within `max_body_bytes`. Anything else is returned to the caller and not stored. Past `max_keys` answers, the one read least recently is dropped. `max_keys` defaults to 1 for a query with no parameters and 100 for one with them.

Every answer carries `HappyView-Cache: hit`, `stale`, or `miss`. A stored answer also carries `Last-Modified` and `Cache-Control: public, max-age=<seconds left>`, so a CDN in front of HappyView can cache it too; a stale one says `max-age=0`.

## Keep it warm

A cache with `warm = true` is refreshed on a [schedule](/docs/getting-started/background-jobs#run-a-job-on-a-schedule) every `ttl_secs`, so answers are replaced before they go stale. Each run refreshes every answer read within `idle_secs` (a day by default) and drops the rest. With no answers stored, it fills the one for no parameters, when the lexicon allows a call with none.

```toml
[caches."com.example.getLeaderboard"]
ttl_secs = 300
warm = true
```

The schedule is listed among the job schedules with `source: "cache"`; it can be paused there, and is changed or removed through its cache.

## When a refresh fails

A refresh that fails keeps the answer it was replacing. The failure is recorded on the answer, which the admin API shows as `last_error`, and logged as an `xrpc_cache.refresh_failed` [event](/docs/guides/event-logs). The refresh job still completes, with `{ "ok": false }` in its result. The old answer is served stale until it's `max_stale_secs` past its `ttl_secs`; after that, requests run the query themselves.

## Refresh from a script

When a script changes data a cached query reads, it can refresh or drop the cached answers with [`internal.cache`](/docs/reference/scripts/built-in-modules#internalcache):

```lua
local cache = require("internal.cache")

function handle(input, ctx)
  -- ...write the score...
  cache.refresh("com.example.getLeaderboard")
  cache.invalidate("com.example.getPlayer", { did = input.did })
end
```

`refresh` queues a refresh job and returns at once; the current answers are served until it finishes. `invalidate` drops the answers, so the next request runs the query.

The admin API has the same two calls: [refresh](/docs/reference/admin/xrpc-caches#refresh-answers) and [invalidate](/docs/reference/admin/xrpc-caches#invalidate-answers).

## Several instances

Answers are stored in the database, so every instance sharing it serves the same ones. Each instance also keeps recently read answers in memory for up to 5 seconds, and reads cache settings every 5 seconds, so an invalidation or a settings change made on one instance takes up to 5 seconds to reach the others.
