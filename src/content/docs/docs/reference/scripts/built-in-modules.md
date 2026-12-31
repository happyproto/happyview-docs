---
title: Built-in modules
description: "The internal.* modules every interpreter provides without a plugin: logging, time, TIDs, JSON, query caches, and, in Lua, async."
---

`import` loads installed libraries and built-in modules in TypeScript and JavaScript, and `require` loads the same two in Lua. [Libraries](/docs/reference/scripts/libraries) are plugins. Built-in modules come with every interpreter under the `internal.` prefix and need nothing installed. A plugin cannot claim a namespace starting with `internal.`.

The examples are in TypeScript. JavaScript uses the same code without the types, and Lua uses the same names through `require`, such as `local log = require("internal.logging")`.

| Module | Functions |
| --- | --- |
| `internal.logging` | `debug`, `info`, `warn`, `error`, each `(message[, fields])` |
| `internal.time` | `now()`, `to_iso8601(ms)`, `from_iso8601(text)` |
| `internal.tids` | `create()`, `to_tid(ms)`, `from_tid(tid)` |
| `internal.json` | `encode(value)`, `decode(text)`, and in Lua only `to_array(table)` |
| `internal.cache` | `refresh(nsid[, params])`, `invalidate(nsid[, params])` |
| `internal.async` | Lua only: `all(f1, f2, ...)` |

## `internal.logging`

```ts
import log from "internal.logging";
log.debug(message[, fields]);
log.info(message[, fields]);
log.warn(message[, fields]);
log.error(message[, fields]);
```

`fields` is an object stored as JSON on the event, so `log.error("save failed", { uri, err: String(err) })` is queryable rather than a stringified blob. `info`, `warn`, and `error` are recorded as `script.log` events in the [event log](/docs/guides/event-logs), carrying the trigger id and caller; `debug` writes only to the process log. In a job script, `info`, `warn`, and `error` also write to that job's own log.

In TypeScript and JavaScript, `console.log`, `info`, `debug`, `warn`, and `error` write through `internal.logging` at the matching level, with `console.log` at `info`.

## `internal.time`

```ts
import time from "internal.time";
time.now();                      // unix milliseconds
time.to_iso8601(ms);             // "2026-09-13T15:04:05.000Z", throws on an out-of-range timestamp
time.from_iso8601(text);         // unix milliseconds, or null on an unparseable string (nil in Lua)
```

`time.to_iso8601(time.now())` is the current UTC timestamp for a `createdAt` field.

## `internal.tids`

```ts
import tids from "internal.tids";
tids.create();           // a fresh TID for now
tids.to_tid(ms);         // TID for a unix-millisecond timestamp
tids.from_tid(tid);      // unix milliseconds, throws on an invalid TID
```

A TID is atproto's 13-character sortable record key. `tids.create()` is the rkey to use when a script needs to name a record before writing it.

## `internal.json`

```ts
import json from "internal.json";
json.encode(value);      // value -> JSON string
json.decode(text);       // JSON string -> value
```

Encoding rules and examples: [JSON](/docs/reference/scripts/json). Lua also has `json.to_array(table)`, which returns a copy marked as a JSON array, so an empty one encodes as `[]` rather than `{}`. Only Lua needs it, because a Lua table can't say on its own whether it's an empty array or an empty object.

## `internal.cache`

:::note[Pending]
`internal.cache` is in [gamesgamesgamesgamesgames/happyview#639](https://github.com/gamesgamesgamesgamesgames/happyview/pull/639) and needs an interpreter release that serves it.
:::

```ts
import cache from "internal.cache";
cache.refresh(nsid[, params]);     // { job_id: "..." }
cache.invalidate(nsid[, params]);  // { removed: 2 }
```

`nsid` names a [cached query](/docs/guides/caching-queries). `params` picks one of its answers, checked against the query's lexicon as a request's parameters are; without it, the call covers every answer the query holds.

`refresh` queues a job that runs the query again, and returns its id without waiting. While a refresh of the same answers is queued or running, no second one is queued; one that is running runs again when it finishes. `invalidate` drops the answers, so the next request runs the query, and returns how many it dropped.

Both throw `NOT_FOUND`, with ``cache '<nsid>' is not configured``, for a query that isn't cached, and `BAD_INPUT` for parameters its lexicon refuses.

## `internal.async`

Lua only. TypeScript and JavaScript run library calls at once with `Promise.all`. In Lua a library call blocks until it answers, so `all` is how a Lua script runs several at once. It takes functions and returns each function's first value, in argument order.

```lua
local async = require("internal.async")
local db = require("happyview.db")
local http = require("happyview.http")

function handle(input, ctx)
  local posts, profile = async.all(
    function() return db.records("app.example.post"):limit(10):run() end,
    function() return http.get("https://example.com/" .. input.did) end
  )
  return { posts = posts, profile = profile }
end
```

Every function runs to its end before `all` returns. If any of them raised, `all` then raises the error of the first one in argument order.

## Next steps

- [The script contract](/docs/reference/scripts/contract): `handle(input, ctx)` and what `ctx` carries
- [Libraries](/docs/reference/scripts/libraries): the `happyview.*` libraries, reached the same way via `import`
