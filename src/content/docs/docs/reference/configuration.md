---
title: Configuration reference
description: "Every environment variable, instance setting, and happyview.toml key HappyView reads, with defaults and accepted values."
---

HappyView takes its configuration from three places. When one value is set in more than one, the first in this list wins:

1. **Instance settings**, saved in the dashboard (mostly under **System > General**) or through `PUT /admin/settings/{key}`. Only the [keys listed below](#instance-settings) work this way.
2. **The process environment.** A variable set to an empty value still counts as set.
3. **`happyview.toml`**, for the few variables a project file can supply, marked in the tables.

Anything none of them sets takes its default. Running `happyview` with no arguments (serving) also loads a `.env` file into the environment; `happyview dev`, `test`, `check`, and `types` don't.

## Server

| Variable | Default | What it does |
| --- | --- | --- |
| `PUBLIC_URL` | required | The URL the instance is reached at. Boot fails without it. |
| `HOST` | `0.0.0.0` | Address to listen on. |
| `PORT` | `3000` | Port to listen on. An unreadable value means `3000`. `happyview.toml`: `[dev] port`, under `dev` only. |
| `BASE_PATH` | none | Serve under a path prefix, such as `/happyview`. A trailing `/` is trimmed; `/` alone means none. A value that doesn't start with `/` stops boot. |
| `STATIC_DIR` | the dashboard compiled into a release binary (the `embedded-dashboard` feature); `./web/out` otherwise | Serve the dashboard from this directory instead. |
| `HAPPYVIEW_PROJECT` | none | A project directory to build and serve at boot. A directory that doesn't exist stops boot. |
| `HAPPYVIEW_USER_AGENT` | `HappyView/<version> (+<PUBLIC_URL>)` | The `User-Agent` on outbound requests. |
| `APP_NAME` | none | Your app's name, shown on OAuth consent screens and linked-repo pages. `happyview.toml`: `[instance] app_name`. Instance setting `app_name`. |
| `LOGO_URI`, `TOS_URI`, `POLICY_URI` | none | Links published in OAuth client metadata. Instance settings `logo_uri`, `tos_uri`, `policy_uri`; an uploaded logo wins over `logo_uri`. |
| `CLIENT_URI` | none | `client_uri` in OAuth client metadata. Instance setting `client_uri`. |
| `RUST_LOG` | see below | The log filter. |

`RUST_LOG`'s default depends on the command: `happyview=debug,tower_http=debug,sqlx=warn` when serving, `happyview=info,tower_http=warn,sqlx=warn` under `dev`, `warn` for `check` and `types`, `error` for `test`.

## Database

| Variable | Default | What it does |
| --- | --- | --- |
| `DATABASE_URL` | required | `sqlite://…` or `postgres://…`. Boot fails without it. |
| `DATABASE_BACKEND` | from the URL | `sqlite` or `postgres`. |
| `DATABASE_MAX_CONNECTIONS` | `16` (SQLite), `32` (Postgres) | The main connection pool's size. |
| `BACKFILL_DATABASE_MAX_CONNECTIONS` | sized from the backfill concurrency, at most `16` (SQLite) or `256` (Postgres) | The backfill pool's size. At least `1`. |
| `SQLITE_JOURNAL_SIZE_LIMIT` | `67108864` (64 MiB) | Largest size the WAL is trimmed to after a checkpoint. `-1` means no limit. |
| `SQLITE_SYNCHRONOUS` | `NORMAL` | `NORMAL` or `FULL`. |
| `SQLITE_CHECKPOINT_INTERVAL_SECS` | `60` | Seconds between WAL checkpoints. `0` turns them off. |
| `SQLITE_WAL_CHECKPOINT_BYTES` | 64 MiB | WAL size that triggers a checkpoint early. `0` turns it off. |
| `SQLITE_TMPDIR`, then `TMPDIR` | the system's | Where a scheduled `VACUUM`'s free-space check looks, as SQLite does. |
| `RECORD_COMPRESSION` | `zstd` | `zstd` or `none`. Compresses record bodies on SQLite. |
| `ZSTD_DICT_TRAIN_AT` | `5000` | Records a collection needs before a compression dictionary is trained for it. |
| `RECORD_COMPRESSION_INTERVAL_SECS` | `600` | Seconds between compression passes. |

## Secrets and sign-in

| Variable | Default | What it does |
| --- | --- | --- |
| `SESSION_SECRET` | none | Signs the dashboard's session cookie. Must be at least 32 bytes; generate one with `openssl rand -base64 48`. When it's unset, too short, or the placeholder `change-me-in-production`, the instance still starts, but nobody can sign in to the dashboard, and the dashboard shows why. |
| `TOKEN_ENCRYPTION_KEY` | none | Base64 of exactly 32 bytes (`openssl rand -base64 32`). Encrypts stored OAuth sessions and tokens, keys, plugin secrets, script variables, and the attestation key. Without a valid one, app sign-in, atproto spaces, and service identity don't work; an invalid value is logged and ignored. To replace it, see [Rotating the encryption key](/docs/guides/rotating-the-encryption-key). |
| `TOKEN_ENCRYPTION_KEY_PREVIOUS` | none | The old key in a [key rotation](/docs/guides/rotating-the-encryption-key). HappyView tries it on any stored value the current key can't open, and re-seals those values under the current key. Unset it after `GET /admin/encryption/rotation` shows `previous_key_can_go: true`. It has to be base64 of 32 bytes and needs a valid `TOKEN_ENCRYPTION_KEY` beside it, or boot stops. Setting it to the current key has no effect. |
| `SUPERADMIN_DID` | none | A DID given the superadmin privilege at every boot. A value that isn't a DID stops boot; empty means unset. Once set, the first person to sign in is no longer given superadmin. `happyview.toml`: `[instance] superadmin`. |
| `PLATFORM_API_KEY_HASH` | none | The SHA-256, as 64 hex characters, of the key a hosting platform uses for `/admin/platform`. See [Platform](/docs/reference/admin/platform). |
| `DEFAULT_RATE_LIMIT_CAPACITY` | `100` | Request budget for a new API client. |
| `DEFAULT_RATE_LIMIT_REFILL_RATE` | `2.0` | Requests per second a new API client's budget refills by. |
| `XRPC_CALLER_BUDGETS` | `shared` | What an XRPC call spends when it has no proved API client and no service auth. `shared`: one `anonymous` budget for all of them, unlimited unless an API client with that key sets a limit. `per_caller`: a budget of the defaults above for each caller, a signed-in user's own, else one per address; it needs `TRUSTED_PROXIES` set, even on an instance with no proxy in front (`127.0.0.1/32` will do there), and without it calls stay shared and HappyView logs why. Any other value is logged as an error and `shared` is used. Instance setting `xrpc_caller_budgets`, also in the dashboard under System > General. A call with service auth spends a budget of the defaults per calling service either way; under `per_caller`, a service that hasn't called lately also spends its address's. |
| `TRUSTED_PROXIES` | none | Comma-separated IPs or CIDR ranges of the reverse proxies in front of HappyView. When a request comes from one, the nearest `X-Forwarded-For` address that isn't one is the caller's address, which the per-address rate limits key on. Unset, `X-Forwarded-For` is ignored and the connection's address is used. |
| `ATTESTATION_PRIVATE_KEY` | stored, else generated | A hex secp256k1 key for [attestation signing](/docs/guides/attestation-signing). |
| `ATTESTATION_KEY_ID` | `did:web:localhost#attestation` | The key's id in signatures. Read only when `ATTESTATION_PRIVATE_KEY` is set; otherwise the stored key's id is used, else `did:web:<PUBLIC_URL host>#attestation`. |
| `ATTESTATION_SIG_TYPE` | `games.gamesgamesgamesgames.attestation` | The signature's `$type`. Read only when `ATTESTATION_PRIVATE_KEY` is set. |

## Management tickets and caller assertions

Off unless set. Both are for a hosting platform that manages many instances from one sign-in; see [Management tickets](/docs/reference/authentication#management-tickets).

| Variable | Default | Effect |
| --- | --- | --- |
| `MANAGEMENT_TICKET_ISSUER` | none | The issuer whose management tickets this instance accepts on its admin API. Set with the two below, or not at all. |
| `MANAGEMENT_TICKET_AUDIENCE` | none | The name a ticket must carry as `aud` to be for this instance. |
| `MANAGEMENT_TICKET_JWKS` | none | The issuer's public keys, a JSON key set (`{"keys": [...]}`) of P-256 keys with a `kid` each. During a key rotation, both keys. A partial or invalid setting is logged and leaves tickets off. |
| `MANAGEMENT_RETURN_ORIGINS` | none | Comma-separated origins, beside the instance's own domains, that an attached account's sign-in started through the [admin API](/docs/reference/admin/service-identity#sign-in-as-the-attached-account) may return to. |
| `DID_WEB_HOST` | none | The one host `did:web` may be set up on. Set, `did:web` is allowed only while the instance's primary domain is this host. Unset, `did:web` names the primary domain, whatever it is. |
| `CALLER_ASSERTION_KEY` | none | A private P-256 JWK with a `kid`. Lets scripts ask for a [caller assertion](/docs/reference/scripts/contract#caller-assertions), signed with this key. Set with the one below, or not at all. |
| `CALLER_ASSERTION_AUDIENCES` | none | The services, separated by commas, a caller assertion may be addressed to. A partial or invalid setting is logged and leaves caller assertions off. |

## Network

| Variable | Default | What it does |
| --- | --- | --- |
| `INGEST_PAUSED` | `false` | `true` pauses ingest: no Jetstream or other record source streams, no backfill runs, and every cursor stays where it was. Everything else is served as usual, including collections a record storage serves. An automatic backfill asked for while paused starts once ingest resumes. Unset it and restart to catch up from the saved cursors, as far back as Jetstream keeps events. Any value other than `true` or `false` is logged as an error, shown in the dashboard, and pauses ingest. Read at boot. [`GET /admin/ingest`](/docs/reference/admin/stats#ingest) reports it. |
| `JETSTREAM_URL` | `wss://jetstream1.us-east.bsky.network` | The Jetstream to follow. |
| `JETSTREAM_PROTOCOL` | `auto` | `auto`, `v2`, or `v1`. `happyview.toml`: `[jetstream] protocol`. |
| `JETSTREAM_COMPRESSION` | `true` | `true` or `false` (also `1`/`0`, `yes`/`no`, `on`/`off`). `happyview.toml`: `[jetstream] compression`. |
| `JETSTREAM_WORKERS` | `8` | Records processed in parallel, `1` to `64`. |
| `JETSTREAM_STALL_TIMEOUT_SECS` | `60` | Seconds a Jetstream connection may go without delivering an event before HappyView treats it as stalled, logs `jetstream.stalled`, and reconnects from its saved position. `0` turns the stall timeout (and its backoff) off. Each stall in a row at the same position, with no event delivered, doubles the timeout for the next connection, up to 15 minutes; a value above `900` stays as set. Jetstream sends account and identity events to every subscriber, so a healthy connection is never quiet for long. |
| `RELAY_URL` | `https://bsky.network` | The relay backfill asks which accounts hold a collection. |
| `PLC_URL` | `https://plc.directory` | The PLC directory DIDs are resolved through. |
| `ALLOW_PRIVATE_DESTINATIONS` | `false` | `true`, `1`, or `yes` switches off the check that keeps outbound requests away from non-public addresses (loopback, private ranges, link-local, and the like), for every request. Each boot logs a warning while it's on. Process environment only. |
| `ALLOW_PRIVATE_HOSTS` | none | Hosts, separated by commas, that plugins and scripts may reach at non-public addresses. A bare name, such as `search`, allows any port; `host:port` or a URL allows that port only. Other requests still refuse them. Process environment only. |

HappyView refuses outbound connections to non-public addresses, except to the hosts of `PLC_URL`, `RELAY_URL`, `JETSTREAM_URL`, `TELEMETRY_COLLECTOR_URL`, `PLUGIN_REGISTRY_URL`, `PLUGIN_URLS`, `HAPPYVIEW_DEFAULT_PLUGINS`, `HAPPYVIEW_DEFAULT_TEMPLATES`, and the `HTTP_PROXY`, `HTTPS_PROXY`, and `ALL_PROXY` variables, each on its URL's port only. See [Keep outbound requests off private addresses](/docs/guides/hardening#keep-outbound-requests-off-private-addresses).

## Backfill

| Variable | Default | What it does |
| --- | --- | --- |
| `BACKFILL_CONCURRENT_PDS` | `10` | PDSes fetched from at once. Instance setting `backfill_concurrent_pds`. |
| `BACKFILL_CONCURRENT_DIDS_PER_PDS` | `3` | The most accounts fetched at once from one PDS. HappyView runs fewer while the PDS is rate-limiting or failing, and works back up as it answers; see [Rate limiting](/docs/guides/backfill#rate-limiting). Instance setting `backfill_concurrent_dids_per_pds`. |
| `BACKFILL_CONCURRENT_RESOLUTION` | `100` | The most DIDs resolved at once. Lookups to the PLC directory run fewer at once after a 429, and work back up as it answers. Instance setting `backfill_concurrent_resolution`. |
| `BACKFILL_RATE_LIMIT_DOMAINS` | `host.bsky.network` | Comma-separated host suffixes whose PDSes share one rate-limit budget, such as one operator's hosts behind one limiter. A crawl paces every host under a suffix together. `none` paces each host on its own. Instance setting `backfill_rate_limit_domains`. |
| `BACKFILL_RETENTION_DAYS` | `28` | Days a finished backfill's per-account detail is kept. `0` keeps it. Instance setting `backfill_retention_days`. Held to the [`log_retention_days` limit](/docs/guides/instance-limits#log_retention_days) when one is set. |
| `BACKFILL_DISCOVERY_WINDOW` | `50000` | Units of work discovered ahead of fetching. A unit is one account under one collection. |
| `BACKFILL_HOOK_CONCURRENCY` | `4` | Record scripts run at once for one batch of a backfill, `1` to `32`. A value outside the range is moved inside it, and a value that isn't a number uses `4`; both log a warning. Records from the live stream always run their scripts one at a time. A record storage that applies fewer deltas at once lowers it, and HappyView logs a warning. See [Record scripts run concurrently](/docs/guides/backfill#record-scripts-run-concurrently). |
| `BACKFILL_SOURCE` | `crawl` | `crawl` fetches from each PDS, `replay` reads a Jetstream archive, and `auto` replays when the Jetstream has an archive and otherwise crawls. |
| `BACKFILL_REPLAY_CONCURRENCY` | `8` | Archive segments read at once, `1` to `64`. |
| `BACKFILL_REPLAY_DIR` | `<temp>/happyview-replay` | Where archive segments are kept while replaying. |
| `BACKFILL_REPLAY_MARKER_TAIL_HOURS` | `12` | How far back from the archive's newest data a network replay reads account and sync markers. `0` reads the job's whole range. |
| `JETSTREAM_API_KEY` | none | Key for the Jetstream archive replay reads. |

The three concurrency settings take effect on the next backfill. The backfill connection pool is sized from them once, at boot, so a raised value reaches the pool only after a restart.

## Plugins

| Variable | Default | What it does |
| --- | --- | --- |
| `PLUGIN_DIR` | `./plugins` | Where installed plugins are kept. Under `dev`, `<project>/.happyview/plugins`. |
| `PLUGIN_CACHE_DIR` | `plugin-cache` beside a SQLite database; none on Postgres | Where compiled plugins are cached on disk, so a restart doesn't recompile them. It must belong to the user HappyView runs as and be private to it, or the cache stays in memory. Registry plugin files that passed their CID check are kept in its `artifacts` directory, up to 512 MiB, so a restart doesn't need the network for them. |
| `PLUGIN_PDS_FALLBACK` | `false` | `true` fetches a registry plugin's files and records from its publisher's PDS when the registry can't serve them, under the same CID checks. Off, a registry that can't be reached fails the install or the load, and only [local copies](/docs/guides/plugins#local-copies) still load. Any value other than `true` or `false` leaves it off and is reported on the dashboard. |
| `PLUGIN_REGISTRY_URL` | `https://api.happyproto.at` | The plugin registry. Empty or `off` stops HappyView reading a registry. It doesn't turn off the update check; `UPDATE_CHECK` does. |
| `HAPPYVIEW_DEFAULT_PLUGINS` | none | Plugins to install on the first boot whose value lists them, separated by commas, each a URL or a [registry reference](/docs/guides/plugins#registry-references). Each source is installed once, ever: one an operator later removes stays removed. |
| `HAPPYVIEW_DEFAULT_TEMPLATES` | none | Templates to install on the first boot whose value lists them, after `HAPPYVIEW_DEFAULT_PLUGINS`, separated by commas, each a URL or a registry reference. Each is installed once, ever, and a plugin a template would install needs naming in `HAPPYVIEW_DEFAULT_PLUGINS`. See [Default templates](/docs/reference/admin/templates#default-templates). |
| `PLUGIN_URLS` | none | Plugins to load at every boot, separated by commas: `id\|url`, optionally followed by `\|sha256:<hash>`, or a [registry reference](/docs/guides/plugins#registry-references), alone or as `id\|<reference>`. Unlike `HAPPYVIEW_DEFAULT_PLUGINS`, each is loaded again at every start. |
| `PLUGIN_<ID>_<NAME>` | none | A plugin's secret, used when the instance holds none for that plugin. `<ID>` is the plugin's id upper-cased, with every other character as `_`. |

## Scripts and jobs

| Variable | Default | What it does |
| --- | --- | --- |
| `SCRIPT_INSTRUCTION_LIMIT` | `1000000` | Instructions a query, procedure, record, or label script may run, from `1000` to `1000000000`. Instance setting `script_instruction_limit`. |
| `SCRIPT_WALL_CLOCK_SECONDS` | `10` | Seconds a query, procedure, record, or label script may run, from `1` to `300`. Instance setting `script_wall_clock_seconds`. |
| `SCRIPT_REQUEST_SECONDS` | `30` | Seconds a query or procedure's script run may take in all, waiting on HappyView included, from `1` to `300`. Instance setting `script_request_seconds`. |
| `HAPPYVIEW_SCRIPT_ENV_FILE` | none | A `.env`-style file whose values are added to scripts' `ctx.env`, re-read on every run. `dev` sets it to `<project>/.env`, `test` to `<project>/.env.test`. |
| `JOB_WORKER_CONCURRENCY` | `1` | Background jobs run at once, up to `32`. |
| `HOSTNAME` | `happyview` | Names this instance's job worker in each job's `claimed_by`. |
| `HAPPYVIEW_INSTANCE_ID` | `HOSTNAME`, then the system's hostname, then a random id | Names this process in stored script metrics, trimmed and cut to 128 characters. Give each instance sharing a database its own. |
| `SCRIPT_METRICS_ENABLED` | `true` | `true` or `false`. Whether scripts' timings are recorded for the [**Script performance**](/docs/reference/admin/metrics) page. Instance setting `script_metrics_enabled`. |
| `FEATURE_SPACES_ENABLED` | `false` | `true` turns on [atproto spaces](/docs/guides/spaces), which are off by default. Instance setting `feature.spaces_enabled`: a stored value wins over this variable, unless the setting is [fixed](#settings-a-hosting-platform-fixes). |
| `SPACES_BLOB_MAX_BYTES` | `2000000` | Largest space blob, in bytes, that HappyView keeps a copy of for a repository it holds. The default is Bluesky's image limit (`app.bsky.embed.images`, `maxSize`). A record in such a repository that references a larger blob is refused with `BlobTooLarge`. A value that isn't a positive whole number is logged and the default is used. See [Getting a blob](/docs/guides/spaces/records#getting-a-blob). |

An out-of-range script limit in the environment is logged and the default is used; one saved as an instance setting is refused when saved. See [Limits](/docs/reference/scripts/limits).

## Space inspector

The [space inspector](/docs/guides/spaces#moderating-spaces) lets operators with `spaces:inspect` read private space contents under a time-limited access grant.

| Variable | Default | What it does |
| --- | --- | --- |
| `SPACE_INSPECTOR_ENABLED` | `false` | `true`, in any case, turns the space inspector on. Instance setting `feature.space_inspector_enabled`, the **Enable Space Inspector** switch. |
| `SPACE_INSPECTOR_MAX_GRANT_MINUTES` | `60` | The longest an access grant can last, in minutes. A value that isn't a whole number means `60`. Below `5` is raised to `5`, and above `525600` (one year) is lowered to it. Instance setting `space_inspector_max_grant_minutes`. |

A grant asks for 60 minutes by default, or the maximum if that's shorter.

## Space hand-off

An admin can move a space whose DID this instance created to another PDS, and act on the space's DID. The space gets an account on that PDS, and the account needs an email address.

| Variable | Default | What it does |
| --- | --- | --- |
| `SPACE_HANDOFF_ACCOUNT_MAILBOX` | _(none)_ | An email address, such as `spaces@example.com`. Each moved space's account gets this address with the space in a `+` tag, such as `spaces+space-abc123@example.com`. A space can't be moved until it's set. |
| `SPACE_HANDOFF_ROTATION_KEYS` | `off` | `admin` lets admins with `spaces:manage-identity` add a rotation key to a space's DID. A stored setting wins. |
| `SPACE_HANDOFF_PLC_OPERATIONS` | `off` | `admin` lets them sign other PLC operations for a space's DID. A stored setting wins. |
| `SPACE_HANDOFF_KEY_EXPORT` | `off` | `admin` lets operators with superadmin export HappyView's rotation key for a space's DID. A stored setting wins. |
| `SPACES_MANAGING_APP_FRAGMENT` | `happyview_spaces` | The fragment, with or without `#`, of the name HappyView answers `checkAccess` under for spaces it has moved, as in `<instance DID>#happyview_spaces`. A change applies to moves made after it. |

## Logging, retention, and telemetry

| Variable | Default | What it does |
| --- | --- | --- |
| `EVENT_LOG_RETENTION_DAYS` | `30` | Days event log entries, job logs, and stored script metrics are kept. `0` keeps them. [Protected events](/docs/guides/event-logs#protected-events) follow `SPACE_ACCESS_LOG_RETENTION_DAYS` instead. Instance setting `event_log_retention_days`. Held to the [`log_retention_days` limit](/docs/guides/instance-limits#log_retention_days) when one is set. |
| `SPACE_ACCESS_LOG_RETENTION_DAYS` | `365`, or `0` while `EVENT_LOG_RETENTION_DAYS` is `0` | Days [protected events](/docs/guides/event-logs#protected-events) are kept, and ended access grants with them. `0` keeps them. Events tied to a grant that still exists are kept whatever their age. Instance setting `space_access_log_retention_days`. |
| `DEAD_LETTER_RETENTION_DAYS` | `30` | Days a resolved dead letter is kept. `0` keeps them. An unresolved one is never removed. |
| `RECORD_TOMBSTONE_RETENTION_HOURS` | `72` | Hours a deleted record's tombstone is kept. `0` keeps them. |
| `VERBOSE_EVENT_LOGGING` | `false` | `true` logs every record script run and skip. It writes a lot. Instance setting `verbose_event_logging`. |
| `TELEMETRY_COLLECTOR_URL` | `https://telemetry.happyview.dev/v1/snapshot` | Where [telemetry](/docs/guides/telemetry) reports go, when it's turned on. |
| `UPDATE_CHECK` | on | `off` stops the instance checking for a newer HappyView. It's the only switch for the check. See [Upgrading HappyView](/docs/guides/upgrading#what-the-check-sends). |
| `TELEMETRY_MANAGED_BY` | none | Set only by a hosting platform: it turns telemetry on and locks its settings. Lowercase letters, digits, and `-`, at most 64 characters; anything else stops boot. |

## Instance limits

[Instance limits](/docs/guides/instance-limits) come from a limits file or from the `HAPPYVIEW_LIMIT_*` variables. Setting both stops boot. With neither, nothing is limited.

| Variable | Default | What it does |
| --- | --- | --- |
| `HAPPYVIEW_LIMITS_FILE` | none | Path to a JSON limits file. Boot stops if it's missing or invalid. Checked for changes every 2 seconds. |
| `HAPPYVIEW_LIMIT_SEATS` | unlimited | Most operators, the superadmin included. A whole number. |
| `HAPPYVIEW_LIMIT_API_CLIENTS` | unlimited | Most active API clients. A whole number. |
| `HAPPYVIEW_LIMIT_ANONYMOUS_XRPC` | allowed | `false` refuses XRPC calls from a caller who isn't identified. `true` or `false`. |
| `HAPPYVIEW_LIMIT_LOG_RETENTION_DAYS` | unlimited | A cap, in days, on `event_log_retention_days` and `backfill_retention_days`. A whole number, `1` or more. |

The `HAPPYVIEW_LIMIT_*` variables are read once, at boot, and a value that can't be read stops boot.

## Development only

| Variable | Default | What it does |
| --- | --- | --- |
| `HAPPYVIEW_DEV_BACKFILL` | `false` | Whether `dev` backfills. Exactly `true` or `false`. `happyview.toml`: `[dev] backfill`. |
| `HAPPYVIEW_WATCH_POLL_MS` | file events | Poll for changes every this many milliseconds, `50` to `60000`, instead of using file events. For `dev` and `test --watch`. |
| `HAPPYVIEW_NETWORK` | none | Which network `dev` is on. `hpy happyview dev --network local` sets it to `local`, which also lets outbound requests reach non-public addresses, as `ALLOW_PRIVATE_DESTINATIONS` does. With any other value, or none, `dev` prints a warning that writes reach your real PDS. |

[happyview dev](/docs/reference/cli#happyview-dev) lists the defaults `dev` fills in.

## Instance settings

These keys can be saved as instance settings, and then win over the environment. **System > General** in the dashboard edits most of them; `PUT /admin/settings/{key}` sets any of them, and `DELETE` returns a key to its environment value. Both need `settings:manage`.

| Setting | Environment variable |
| --- | --- |
| `app_name` | `APP_NAME` |
| `logo_uri`, `tos_uri`, `policy_uri`, `client_uri` | `LOGO_URI`, `TOS_URI`, `POLICY_URI`, `CLIENT_URI` |
| `backfill_concurrent_pds`, `backfill_concurrent_dids_per_pds`, `backfill_concurrent_resolution` | `BACKFILL_CONCURRENT_*` |
| `backfill_rate_limit_domains` | `BACKFILL_RATE_LIMIT_DOMAINS` |
| `backfill_retention_days` | `BACKFILL_RETENTION_DAYS` |
| `event_log_retention_days` | `EVENT_LOG_RETENTION_DAYS` |
| `space_access_log_retention_days` | `SPACE_ACCESS_LOG_RETENTION_DAYS` |
| `feature.space_inspector_enabled`, `space_inspector_max_grant_minutes` | `SPACE_INSPECTOR_ENABLED`, `SPACE_INSPECTOR_MAX_GRANT_MINUTES` |
| `script_instruction_limit`, `script_wall_clock_seconds`, `script_request_seconds` | `SCRIPT_INSTRUCTION_LIMIT`, `SCRIPT_WALL_CLOCK_SECONDS`, `SCRIPT_REQUEST_SECONDS` |
| `script_metrics_enabled` | `SCRIPT_METRICS_ENABLED` |
| `xrpc_caller_budgets` | `XRPC_CALLER_BUDGETS` |
| `verbose_event_logging` | `VERBOSE_EVENT_LOGGING` |
| `feature.spaces_enabled` | `FEATURE_SPACES_ENABLED` |

`GET /admin/settings` lists every setting with where its value came from: `database`, `env`, `project`, or `platform` for a [fixed setting](#settings-a-hosting-platform-fixes). The logo, the XRPC proxy, rate-limit costs, and telemetry are also stored as settings, through their own endpoints and dashboard pages.

### Settings a hosting platform fixes

A hosting platform can fix instance settings so the operator can't change them. It sets `PLATFORM_LOCKED_SETTINGS` to a comma-separated list of setting keys, such as `space_access_log_retention_days,space_inspector_max_grant_minutes`.

| Variable | Default | What it does |
| --- | --- | --- |
| `PLATFORM_LOCKED_SETTINGS` | none | Setting keys from the table above that the hosting platform fixes. |

A fixed setting:

- reads its environment variable, whatever is stored in the database;
- answers `PUT` and `DELETE /admin/settings/{key}` with `409 Conflict`;
- lists in `GET /admin/settings` with source `platform`, and any stored value for it is left out.

Boot fails when a fixed setting's variable is unset. It also fails when a fixed `space_access_log_retention_days` or `space_inspector_max_grant_minutes` isn't a whole number above `0`. A key the running version doesn't have is logged as a warning and ignored.

## happyview.toml

The keys a project's `happyview.toml` can set. Every table is optional, and an unknown key anywhere is an error reported with its line. [Project structure](/docs/getting-started/project-structure) explains how they're used.

| Key | Type | Default | What it does |
| --- | --- | --- | --- |
| `[happyview] version` | string | none | The HappyView version `hpy` runs. A different running version only warns. |
| `[instance] app_name` | string | none | Supplies `APP_NAME`. |
| `[instance] superadmin` | DID | none | Supplies `SUPERADMIN_DID`. |
| `[interpreters]."<language>"` | `{ did, name, channel \| version }` | none | An interpreter, by language id. `channel` is `latest`, `beta`, or `alpha`; `version` pins an exact one. Exactly one of them. |
| `[libraries]."<namespace>"` | `{ did, name, channel \| version }` | none | A library, by namespace, as for interpreters. |
| `[dev] port` | integer, 1 to 65535 | none | Supplies `PORT` under `dev`. |
| `[dev] backfill` | boolean | `false` | Supplies `HAPPYVIEW_DEV_BACKFILL` under `dev`. |
| `[network_lexicons] include` | list of NSIDs | empty | Network lexicons to track. |
| `[labels] subscribe` | list of DIDs | empty | Labelers to subscribe to. |
| `[jetstream] protocol` | `auto`, `v2`, or `v1` | none | Supplies `JETSTREAM_PROTOCOL`. |
| `[jetstream] compression` | boolean | none | Supplies `JETSTREAM_COMPRESSION`. |
| `[lexicons."<NSID>"] backfill` | boolean | `false` | Backfill this record lexicon's collection once. |
| `[lexicons."<NSID>"] indexed` | boolean | `true` | `false` stops indexing the collection, keeping what's indexed. |
| `[lexicons."<NSID>"] token_cost` | integer | the cost set for the lexicon's type | How much of an API client's rate-limit budget one call to this endpoint uses. |
| `[lexicons."<NSID>"] rate_limited` | boolean | `true` | `false` turns rate limiting off for this query or procedure: a call spends no tokens. |
| `[scripts."<trigger>"] description` | string | none | Shown with the script in the dashboard. |
| `[scripts."<trigger>"] outbound_xrpcs` | list of strings | the methods found in the script's source | The XRPC methods the script calls, recorded with it and listed by the admin API. A service auth call to a procedure script is refused when the list names any method other than the one called. |
| `[jobs."<id>"]` | table | none | A recurring job schedule with id `<id>`. It takes the [admin API's schedule fields](/docs/reference/admin/jobs#save-a-schedule); `job_type` defaults to `<id>`. Boot and deploy sync these schedules; see [Declare it in happyview.toml](/docs/getting-started/background-jobs#declare-it-in-happyviewtoml). |
| `[caches."<NSID>"]` | table | none | Cache this query's answers. It takes the [admin API's cache fields](/docs/reference/admin/xrpc-caches#save-a-cache); `ttl_secs` is required. Boot and deploy sync these caches; see [Caching queries](/docs/guides/caching-queries). Pending: [happyview#639](https://github.com/gamesgamesgamesgamesgames/happyview/pull/639). |
| `[templates."<id>"]` | `{ version, sha256, url \| did, name, channel, cid, network_lexicons, labels, detached }` | none | An installed [template](/docs/reference/admin/templates). `version` and `sha256` are required; `url` and `did` can't both be set; `network_lexicons` and `labels` list the `[network_lexicons]` and `[labels]` entries the template added; `detached` lists files kept against the template. Written by `happyview template add` and the admin API. Pending: [happyview#705](https://github.com/gamesgamesgamesgamesgames/happyview/pull/705). |

A deploy ignores `[happyview]`, `[instance]`, `[interpreters]`, `[libraries]`, `[dev]`, and `[jetstream]`; see [Deploying](/docs/getting-started/deploying).

`[lexicons."<NSID>"]` names a lexicon under `src/lexicons/` or one in `[network_lexicons] include`; anything else is an error. For a network lexicon, `backfill` and `indexed` apply when the instance first tracks it. A backfill starts then only through a [template](/docs/reference/admin/templates) install; a deploy that declares one stores the setting without starting it. Pending: [happyview#705](https://github.com/gamesgamesgamesgamesgames/happyview/pull/705).

In v3, `[lexicons."<NSID>"]` takes no `target_collection` or `action`. A file that still sets either fails to load with ``happyview.toml:2: unknown field `target_collection` ``. A query or procedure names its collection in its script; see [Upgrading to v3](/docs/guides/upgrading-to-v3#queries-and-procedures-need-a-script).
