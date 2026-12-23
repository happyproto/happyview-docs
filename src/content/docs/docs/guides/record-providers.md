---
title: "Record providers"
description: "The traits a record source or record storage implements to run HappyView with its own providers, and the conformance kit that tests one."
---

HappyView gets its records from a record source and, optionally, keeps some of them in an external record storage. Both are traits in an open crate, so you can build your own and run HappyView with them. The built-in setup is the Jetstream source with no external storage, which is what `happyview` runs unless you change it. Everything in [Backfill](/docs/guides/backfill) and the Jetstream settings in the [configuration reference](/docs/reference/configuration) (`JETSTREAM_URL` and the rest) describe that built-in source.

You only need this page if you're writing a provider.

## Sources and storages

A provider is one or both of:

- A **record source** (`RecordSource`) finds records on the network and hands them to HappyView. Jetstream is the one that ships. A source also owns its backfills and its admin routes.
- A **record storage** (`RecordStorage`) keeps the records of the collections it claims, outside the instance database. HappyView still runs record scripts, serves reads, and answers writes for those collections. It asks the storage where the bytes live.

HappyView gives a provider one thing, the `Host`. A provider never reaches into HappyView any other way, and anything it needs that `Host` lacks is a request to add it there.

The crates:

| Crate | Licence | What it is |
|---|---|---|
| `happyview-provider` | MIT OR Apache-2.0 | The contract: the three traits, the values that cross the boundary, and the database helpers a provider needs on both SQLite and Postgres. It has a `testkit` feature with a scripted source for tests. |
| `happyview-source-jetstream` | MIT | The Jetstream source, plus a builder to compose it into another provider. |
| `happyview` | MIT | The server. `happyview::run` takes your providers. |

Only what the crates re-export at their root is the stable API. Modules marked `#[doc(hidden)]` are public so HappyView's own tests can reach them. They are not part of the API and can change in any release.

## The `Host` trait

| Method | Meaning |
|---|---|
| `ingest(SourceEvent) -> IngestOutcome` | The whole ingest pipeline: tracked-collection check, CID check, record script, storage write (or delta, for a `stored` event), label backfill, `com.atproto.lexicon.schema` handling, account purges, and tombstones. Replaying an event is safe. |
| `ingest_batch(Vec<SourceEvent>) -> BatchOutcome` | The same, in order, in one write transaction where the storage allows. `BatchOutcome` holds one `IngestOutcome` per event and a `changed` flag for each (false for an identical repeat, a refused write, or anything not stored). |
| `ingest_with_error`, `ingest_batch_with_error` | The same two calls, plus the error text behind a failed event, for a source that reports or retries it. They default to calling the plain versions. |
| `tracked_collections() -> watch::Receiver<Vec<String>>` | The record collections this instance indexes. It changes as lexicons are added and removed. |
| `has_record_hook(collection, action) -> bool` | Whether a record script would run, so a source can skip work. |
| `held_dids_page(collections, after_did, limit)` | The DIDs that hold records in those collections, in order. |
| `holds_records(did, collections) -> bool` | Whether one DID holds records there. The default pages through `held_dids_page`; a host that can answer directly overrides it. |
| `database() -> ProviderDb` | The instance pool, a second pool for backfill work, and the backend, for the provider's own tables. |
| `setting(key)`, `put_setting(key, value)` | Instance settings. Keys are not namespaced. |
| `log_event(ProviderEvent)` | A row in the admin event log. |
| `http() -> reqwest::Client` | The shared HTTP client. |
| `instance() -> InstanceInfo` | The PLC, relay, and public URLs, and the `User-Agent` HappyView sends. |
| `resolve_pds(did)`, `resolve_handle(handle)` | One attempt at a lookup, with no cache in front of it. `resolve_pds` fetches the DID document from the PLC directory (or the `did:web` host) and reads its PDS endpoint. `resolve_handle` resolves a handle to its DID, and returns a DID it is given after checking it. The `ResolveError` says whether a retry could help and after how long. |
| `counters() -> Arc<IngestCounters>` | The `received`, `matched`, and `skipped` counters telemetry reports. A source increments them. `ingest` does not. |
| `observe_job_stage`, `note_job_progress` | Add a stage's time to a backfill job's stats, and report its progress for the ETA. The default ignores both. |
| `job_hook_stats_due`, `job_hook_stats`, `finish_job_hook_stats` | A backfill job's record script stats, for a source to publish on its event stream. The default answers `None`. |

## The `RecordSource` trait

| Method | Meaning |
|---|---|
| `id() -> &'static str` | A stable id. It names the source's migration table, `_happyview_source_<id>_migrations`. |
| `contract_version() -> u32` | Defaults to `CONTRACT_VERSION`. A source built for another version is refused at boot. |
| `migrations(backend) -> Option<&'static Migrator>` | The source's own schema for that backend. HappyView runs it after its own migrations. |
| `start(Arc<Self>, Arc<dyn Host>)` | Spawn live ingest and resume interrupted jobs, then return. |
| `admin_routes() -> axum::Router` | Mounted under `/admin`, behind HappyView's auth layer. The layer inserts an `AdminCaller` with the caller's DID and permission strings. A route takes `AdminCaller` or `AdminUser` (which also refuses the managed-hosting platform key) and calls `require("some:permission")`. A refusal is logged the way HappyView's own are. |
| `start_backfill(BackfillRequest) -> Result<Option<String>, BackfillError>` | Start a backfill of kind `Manual`, `Automatic`, or `Gap { after_seq }`. HappyView itself asks only for automatic ones. `None` means the source decided no job was needed. Otherwise the job id. |
| `has_backfill(collection)`, `backfill_running(collection)` | Whether a backfill exists or is running for a collection. |
| `status() -> serde_json::Value`, `metrics() -> Vec<(String, i64)>` | For the admin status page and telemetry. |

### A source's obligations

- Deliver every commit for the tracked collections, and always for `com.atproto.lexicon.schema`, whatever the tracked list says. Also deliver account, identity, and sync events.
- Send every record through `Host::ingest` or `ingest_batch`. A source never writes records itself.
- Deliver events for one record in order. Duplicates are fine.
- A backfill delivers a `Create` for every record it finds, so record scripts run on history. It uses `Origin::Backfill { job_id }`.
- Count `received`, `matched`, and `skipped` through `host.counters()`.

HappyView runs the record script on every delivery, including an identical redelivery. Only what is served is idempotent, so a record script with side effects should expect to run twice.

The record script runs before the record is written, so an event that comes back `IngestOutcome::Unavailable` has already run its script. Delivering it again runs the script a second time. Delivering the events after it in the same batch again runs their scripts again too, including the ones that applied. `ingest_batch` reports an outcome per event, in order, so a source can tell which events applied.

## The `RecordStorage` trait

HappyView keeps its own record tables for every collection a storage does not claim. A storage claims collections and serves them.

| Method | Meaning |
|---|---|
| `claims(collection) -> bool` | Whether the storage keeps this collection. It must not change for the life of a request. |
| `claimed() -> Vec<String>` | The collections it claims right now, for stats and label cleanup. |
| `read_route(collection) -> ReadRoute` | A pool on which `happyview_records_v2`, `happyview_dids`, `happyview_collections`, and `happyview_record_refs_v2` resolve to relations with the compact-record columns. HappyView runs its reads and the plugin query DSL against it. |
| `apply_delta(key, Delta, for_rev)` | Record the outcome of a record script, a local write, a delete, or an admin delete. `Delta` is `Proceed` (clear any delta), `Replace`, `Hide`, or `Pending` (a local write awaiting its echo). With `for_rev: Some(rev)` it applies only while the stored record is still at that rev, so a delta computed from an old version never lands on a newer one. `None` applies always. A record delete is a `Proceed` with `for_rev: None`. |
| `forget_account(did, collections)` | Account purges. It forgets this instance's deltas, not the records. |
| `delete_collection_batch(collection, limit)` | One batch of the delete-collection job. |
| `is_live(uri) -> bool` | Whether a record exists, for label cleanup. |
| `holds_account(did, collections) -> bool` | Whether the account holds records in these claimed collections (all of them when `None`). HappyView asks on account deletions and on live inactive statuses (deactivated, desynchronized, throttled), for every such DID with no local records: most accounts on the network, so answer it cheaply. A yes makes a deletion ask the account's PDS whether it is still active before anything is purged, as it does for an account held locally, and has an inactive status logged. An error counts as yes. The default, `false`, skips both for accounts held only by the storage. |
| `count(collection) -> Option<i64>` | How many records of the collection this instance's view holds. HappyView calls it for every claimed collection on each stats request, and for the delete-collection job's total, so answer it cheaply. `None`, the default, has HappyView run `COUNT(*)` on the read route. |
| `max_concurrent_deltas() -> Option<usize>` | How many deltas the storage can apply at once. HappyView runs no more of a backfill's record scripts concurrently than this. `None`, the default, sets no limit. |
| `raw_route() -> Option<ReadRoute>` | Optional. A pool where the compat views `happyview_records` and `happyview_record_refs` show claimed records; raw read-only SQL over those views runs there. Connect it as a role that cannot write. `None`, the default, keeps every raw query local. |
| `unavailable(&sqlx::Error) -> bool` | Whether the error means the storage is down. The default uses the same test as the instance database. |

## Claimed collections

These rules apply to each collection a storage claims.

### Reads

Reads go to the storage's `read_route`. The list, get, and query endpoints and the plugin query DSL behave as they do for any collection. HappyView's list and keyset queries page through `idx_records_v2_collection_indexed_at` and `idx_records_v2_collection_created_at_id`. Whatever relation the read route serves as `happyview_records_v2` must let the planner reach those indexes, or every page reads the whole collection.

### Writes

Writes from HappyView go through the storage too. A local write is a `Pending` delta until the record comes back from the source.

### Deletes

Deletes from an event clear the delta unconditionally: a `Proceed` with `for_rev: None`, so no `Replace` or `Hide` outlives the record and covers a later re-create of the same key. The storage owns removing the record itself. An admin delete does not clear anything. It hides the record with a `Hide` delta, also with `for_rev: None`.

### Events

Events carry `stored: true` when the body is already in the storage. HappyView then runs the record script and writes only its delta. HappyView refuses an event for a claimed collection that is not marked stored, with a `record.unstored_claimed` warning in the event log, so nothing is ever written to the local tables.

### Raw SQL

Raw SQL writes the local tables for unclaimed collections as it does on an instance with no storage, and without a raw route it reads them the same way. Read-only raw SQL that reads only `happyview_records` and `happyview_record_refs` runs on the storage's `raw_route` when it offers one, so it sees claimed records. So does a table query (`host_table_query`, or `sql.from` in Lua) of either view. Every read of those views then goes to the route, so records of unclaimed collections held in the local tables can't be read through them. A raw write runs locally whatever it reads, so `INSERT … SELECT FROM happyview_records` sees only local rows. To read one local collection quickly, see [Reading one collection](/docs/guides/database/database-setup#reading-one-collection). Placeholders and SQL dialect follow the route's backend. A query that mixes those views with other tables is refused, because it cannot run in one place. While the storage is unavailable, a routed query fails with `STORAGE_UNAVAILABLE`, which a script that passes it on answers as a 503. Any other database error from the route is reported with a note of which backend ran the query.

Without a raw route, a claimed collection's records are queryable only in the storage's own database. Writes to claimed collections stay refused, so a record script cannot create a local row that reads never see. A `sql.raw` write that names one of their records fails with an error that says to use `records.indexPut`; from a script, that is `save_local` in the `happyview.record` library. While a storage is configured, a raw write to `happyview_records` that names no collection or record URI is refused too, because HappyView cannot tell whether it touches a claimed record.

### Outages

When the storage is down (`unavailable` says so), requests for a claimed collection answer 503 `ServiceUnavailable`, which a client can retry:

- every XRPC read, whether the default get and list or a script's record queries;
- a write that fails before anything else accepted it: a script's index write or index delete, and an admin delete.

A write the caller's PDS has already accepted still answers 200. HappyView cannot show it until the storage is back, and the storage's own ingest brings the record in. An outage of the instance database stays a 500.

## Composing with Jetstream

A provider that wants Jetstream for most collections and its own path for the ones it claims builds the Jetstream source with two callbacks:

```rust
let source = JetstreamSource::builder()
    .live_filter(move |collection| !storage.claims(collection))
    .executor_for(move |collection| executors.get(collection).cloned())
    .build();
```

- `live_filter` says which tracked collections to stream live. Leave claimed ones out. It is asked again only when the tracked list changes, so keep its answers stable.
- `executor_for` says who runs a backfill for a collection. A `BackfillExecutor` has a `name()` and an async `run(JobHandle, collection) -> Result<JobTotals, String>`.

An executor's job is an ordinary row in the job system. It is listed, paused, cancelled, resumed, and swept like a crawl, and its `source` column holds the executor's `name()`. Through its `JobHandle` an executor reads the job's `id()` and the `host()`, reports `progress` and `stage`, calls `record_error`, polls `should_stop`, and keeps a resume point with `checkpoint`, which it reads back with `resume_from`. The checkpoint is stored per job and collection. `JobTotals.records` is added across resumes. An executor that panics fails its job. `record_error(None, ..)` is a single job-level slot; `Some(did)` keeps one row per DID. `note` replaces the job's note, a sentence the dashboard shows with the job, for example to say why the job read no records. `progress_unit(unit, total_is_estimate)` says what `progress` counts, such as `records`, and whether its total is an estimate. Without it, a job counts accounts against an exact total.

`stage` takes any string and stores it as the job's stage. While a job is running and its stage is `waiting_for_crawl`, the dashboard shows the job as waiting. Set that stage while the data the executor reads is still being filled.

`observe(stage, elapsed, n)` records time HappyView can't measure itself, such as a page read from your store or a write to it. HappyView adds `elapsed`, spread over `n` records, to the stage you name in the job's [script stats](/docs/reference/admin/backfill#script-stats). Stage names are free-form, for example `page_read` and `write`. A stage whose name ends in `_skipped` counts records and ignores `elapsed`, so report a skipped write as `observe("write_skipped", Duration::ZERO, 1)`. A zero-length `write` would pull down the mean of the real writes. Observed time doesn't count towards a record's time or the script share.

When an executor calls `progress` with a total, the job's stats include an ETA, based on how fast `processed` rises. The unit is whatever the executor counts.

How the pieces fit:

- A backfill of a collection that has an executor runs as that executor's job, whatever source was asked for.
- A backfill of every collection starts one executor job per executor collection and leaves them out of the main job. The response keeps the main job's id.
- Account backfills leave those collections out.
- A gap in the live stream is replayed for every collection the stream carries.
- If you forget `live_filter`, HappyView's safety net refuses the unstored events and warns. No data is lost, but you get a warning for every record.

### Describing a collection

`describe(collection)` is optional, and the default returns `None`. An executor that implements it returns a `CollectionSummary`:

| Field | Type | Meaning |
| --- | --- | --- |
| `message` | `String` | Shown to the operator as written |
| `records` | `Option<i64>` | How many of the collection's records the executor holds, if known |
| `state` | `Option<SummaryState>` | `Queued`, `Running`, `Complete`, or `Failed`. `Queued` means filling is due and hasn't started |
| `retry_at` | `Option<String>` | After an attempt to fill the collection found nothing, the time of the next attempt, as RFC 3339 with a `+00:00` offset. `None` when no attempt is scheduled |

`CollectionSummary` implements `Default`, so you can set only the fields you know and end with `..Default::default()`.

HappyView calls `describe` for [`GET /admin/backfill/collections/{nsid}`](/docs/reference/admin/backfill#backfill-state-of-a-collection), and the dashboard shows the summary next to the collection's backfills. The summary describes the collection as it is now, so it can change after the job ends.

## Running HappyView with your providers

`happyview::run(command, Providers)` is the one entry point. `Providers { source, storage }` takes the source and, optionally, a storage. `Providers::default()` is the built-in Jetstream source with no storage, which is what the `happyview` binary passes.

```rust
use std::process::ExitCode;

use happyview::{Providers, cli, run};
use happyview_source_jetstream::JetstreamSource;

fn main() -> ExitCode {
    let command = match cli::parse(std::env::args_os().skip(1)) {
        Ok(command) => command,
        Err(usage) => {
            eprintln!("{usage}");
            return ExitCode::from(2);
        }
    };
    let source = JetstreamSource::builder()
        .live_filter(|collection| !collection.starts_with("app.example.private."))
        .build();
    let providers = Providers { source, storage: None };
    let runtime = tokio::runtime::Runtime::new().expect("failed to start tokio");
    runtime.block_on(run(command, providers))
}
```

The binary accepts the same commands as `happyview`, and `run` prints the usage for `--help` itself. The `happyview` binary also loads a `.env` file before a plain serve; the example leaves that out, so add `dotenvy::dotenv().ok()` before `run` when the command is `Command::Serve` if you want it. Swap in your own `Arc<dyn RecordSource>` or set `storage` to `Some(Arc<dyn RecordStorage>)` the same way.

## Testing a provider

The conformance kit runs a fixed set of cases against your providers. Each case boots a fresh instance, feeds it records, and checks what HappyView then serves. The cases cover record scripts that replace, skip, or leave a record on create, a skip on update, updates, deletes, history from a backfill, account removal, and redelivery. Two more check the 503 a claimed read answers while the storage is down, and that a storage's raw route shows the same body XRPC serves (skipped for a storage with no raw route). A provider passes by behaving as the built-in one does.

You supply two things: a function that builds your `Providers`, and a `Feeder` that puts records into your provider's world. The kit calls the function once per case so cases do not share state.

```rust
use happyview::testkit::conformance::{self, Feeder};

#[tokio::test]
async fn my_provider_conforms() {
    conformance::run(|| async {
        // `build_my_providers` is your own function: it makes fresh
        // providers and the feeder that puts records into their world.
        build_my_providers().await
    })
    .await;
}
```

`Feeder::new(put, delete)` takes two functions, each given a `RecordEvent`. For a source, they deliver the event the way your source would. For a claiming storage, `put` writes the stored row first and then delivers the event with `stored: true`, and `delete` removes the row and then delivers the delete. `Feeder::after_each` adds a check of your own after each case, and `without_delete_bodies` says your deletes carry no body. The cases use the collection `conformance::COLLECTION`. A storage claims that one, and must also give `Feeder::make_unavailable`, a function that takes the storage down so its reads fail as `unavailable` recognises. The 503 case fails, saying so, when a claiming storage leaves it out. For providers that claim nothing, that case checks only that the query serves.

`tests/conformance.rs` in the repository has two complete runs: the default providers with a scripted source, and an external storage.

In your own crate, depend on HappyView with its `testkit` feature in `[dev-dependencies]`, and on the contract crate's `testkit` feature if you use `ScriptedSource`. The contract crate lives in the same repository as HappyView, so take both from the same git source. For v3, that is the `beta` branch:

```toml
[dev-dependencies]
happyview = { git = "https://github.com/gamesgamesgamesgamesgames/happyview", branch = "beta", features = ["testkit"] }
happyview-provider = { git = "https://github.com/gamesgamesgamesgamesgames/happyview", branch = "beta", features = ["testkit"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Put the test above in `tests/conformance.rs` and run it. The `[dev-dependencies]` entries already turn the `testkit` features on, so the command names none:

```bash
TEST_DATABASE_URL=postgres://... HAPPYVIEW_LUA_PLUGIN=/path/to/lua-plugin \
  cargo test --test conformance
```

- `HAPPYVIEW_LUA_PLUGIN` is required because the record scripts are real Lua. Point it at the Lua interpreter plugin. CI fetches it with `scripts/fetch-lua-plugin.sh`.
- `TEST_DATABASE_URL` is a Postgres URL or a file SQLite URL such as `sqlite:///path/t.db?mode=rwc`. The conformance run panics if either variable is unset. It does not skip.

## Contract version

The contract carries a version, `CONTRACT_VERSION` in `happyview-provider`. A change that breaks providers bumps it. At boot HappyView checks the record source's `contract_version()` and refuses a source built for another version. The check covers the record source only. `RecordStorage` carries no version, so a storage is not checked.

The contract crate's telemetry logs under the target `happyview_provider::telemetry`, so a `RUST_LOG` filter has to name that target to include it.
