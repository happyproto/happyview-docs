---
title: "XRPC caches"
description: "Admin API endpoints for caching query answers, and for refreshing and invalidating them."
---

:::note[Pending]
These endpoints are in [gamesgamesgamesgamesgames/happyview#639](https://github.com/gamesgamesgamesgamesgames/happyview/pull/639), not yet on `beta`.
:::

Admin API endpoints for cached queries. For how caching works, see [Caching queries](/docs/guides/caching-queries).

## List caches

```http
GET /admin/xrpc-caches
```

**Permission:** `scripts:read`

**Response:** `{ "caches": [ … ] }`, each a [cache object](#cache-object) with `entries` set to how many answers it holds, ordered by NSID.

## Get a cache

```http
GET /admin/xrpc-caches/{nsid}
```

**Permission:** `scripts:read`

**Response:** the [cache object](#cache-object), with `entries` listing its answers, most recently read first:

```json
{
  "params": { "limit": 10 },
  "size": 2048,
  "content_type": "application/json",
  "generated_at": 1765335600000,
  "expires_at": 1765335660000,
  "last_read_at": 1765335612000,
  "last_error": null,
  "last_error_at": null
}
```

The times are epoch milliseconds. `expires_at` is when the answer stops being fresh. `last_error` is the last refresh failure since the answer was generated, cut to 1 KB.

**Errors:** `404` when the query isn't cached.

## Save a cache

```http
PUT /admin/xrpc-caches/{nsid}
```

Caches the query, or replaces its settings. `nsid` must name a query lexicon. Answers already stored are kept, except past a lowered `max_keys`.

**Permission:** `scripts:manage`

**Body:**

| Field | Type | Description |
| --- | --- | --- |
| `ttl_secs` | number | How long an answer is fresh, 60 to 2592000. Required |
| `max_stale_secs` | number | How long past `ttl_secs` an answer is still served while it's refreshed, 0 to 2592000. Default `604800` (7 days) |
| `warm` | boolean | Refresh the answers on a schedule every `ttl_secs`. Default `false` |
| `idle_secs` | number | For a warm cache: an answer not read for this long is dropped instead of refreshed, 60 to 2592000. Default `86400` |
| `max_keys` | number | How many answers to keep, 1 to 1000. Default `1` for a query whose lexicon declares no parameters, otherwise `100` |
| `max_body_bytes` | number | The largest answer kept, 1 to 10485760. Default `1048576` |

The same fields make a `[caches."<NSID>"]` entry in [`happyview.toml`](/docs/reference/configuration). An unknown field is an error.

**Response:** the saved [cache object](#cache-object).

**Errors:** `400` for an invalid NSID or setting, or an NSID that isn't a query lexicon. `409` when `happyview.toml` declares the cache; change it there instead.

## Delete a cache

```http
DELETE /admin/xrpc-caches/{nsid}
```

Stops caching the query, and drops its answers and its warm schedule.

**Permission:** `scripts:manage`

**Response:** `204 No Content`. `404` when the query isn't cached. `409` when `happyview.toml` declares the cache; remove it from the file instead.

## Refresh answers

```http
POST /admin/xrpc-caches/{nsid}/refresh
```

Queues a job that runs the query again for one answer, or for every answer. The current answers are served until it finishes. While a refresh of the same answers is queued or running, no second one is queued; one that is running runs again when it finishes.

**Permission:** `scripts:manage`

**Body (optional):** `{ "params": { … } }`, the parameters of one answer, checked against the lexicon as a request's are. Without it, every answer is refreshed.

**Response:** `{ "job_id": "…" }`, the refresh job.

**Errors:** `404` when the query isn't cached. `400` for parameters the lexicon refuses.

## Invalidate answers

```http
POST /admin/xrpc-caches/{nsid}/invalidate
```

Drops one answer, or every answer, so the next request runs the query.

**Permission:** `scripts:manage`

**Body (optional):** `{ "params": { … } }`, as for [refresh](#refresh-answers).

**Response:** `{ "removed": 1 }`, how many answers were dropped.

**Errors:** `404` when the query isn't cached. `400` for parameters the lexicon refuses.

## Cache object

```json
{
  "nsid": "com.example.getLeaderboard",
  "ttl_secs": 300,
  "warm": true,
  "max_stale_secs": 604800,
  "max_keys": 100,
  "max_body_bytes": 1048576,
  "idle_secs": 86400,
  "source": "admin",
  "created_by": "did:plc:abc123",
  "created_at": "2026-12-10T06:00:00+00:00",
  "updated_at": "2026-12-10T06:00:00+00:00"
}
```

`source` is `admin` for a cache saved through this API and `project` for one `happyview.toml` declares; a project cache's `created_by` is `happyview.toml`.

A warm cache's schedule is listed under [job schedules](/docs/reference/admin/jobs#job-schedules) with the id `xrpc-cache:<nsid>` and `source: "cache"`. It can be paused and resumed there, but not replaced or deleted.

Refreshes run as jobs of type `happyview.xrpc-cache-refresh`. A refresh that fails completes with `{ "ok": false }` in its result rather than failing; see [When a refresh fails](/docs/guides/caching-queries#when-a-refresh-fails).
