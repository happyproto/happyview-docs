---
title: "Project"
description: "Admin API endpoints for deploying a project bundle to an instance and reading which one it serves."
---

Admin API endpoints for deploying a project: the `happyview.toml` and `src/` that `hpy deploy` sends. A deploy is built by the same loader that builds `HAPPYVIEW_PROJECT` at boot, so a bundle that deploys is one that would boot. Every endpoint needs `project:deploy`.

```sh
# All examples assume $TOKEN is an API key (hv_...)
AUTH="Authorization: Bearer $TOKEN"
```

A deployed project is fully owned by the deploy: a lexicon or script removed from the bundle is removed from the instance. Lexicons and scripts created in the dashboard are never touched. A project file with the same id as a dashboard one answers in its place, with a warning, and removing the file lets the dashboard one answer again.

An instance started with `HAPPYVIEW_PROJECT` takes its project from that directory, and every endpoint answers `409` with `{"error": "ProjectFromFile"}`.

## Dashboard edits and drift

A lexicon or script the deployed project defines can be changed through the [lexicon](/docs/reference/admin/lexicons#lexicons-a-project-file-defines) and [script](/docs/reference/admin/scripts#scripts-a-project-file-defines) endpoints, and so the dashboard. The change is made to the deployed bundle's own files and the result is stored as a new bundle, built and served as a deploy is. `happyview.toml` is edited in place, keeping its comments and layout.

The bundle the last `PUT /admin/project` stored is the **base**. Every change made since is **drift**, listed by [`GET /admin/project`](#get-the-deployed-project). For each place drift touched, a deploy compares the base, the bundle served now, and the upload:

| The upload's version | State | |
| --- | --- | --- |
| matches what is served | | Not drift: the upload carries the change |
| matches the base | `remote` | The deploy would undo a change made on the instance |
| differs from both | `conflict` | Changed on both sides |

A deploy that would undo any drift is refused with `409 ProjectDrift`, unless it sends `force=true`. A dry run is never refused and reports the drift. `hpy happyview sync` fetches the base and the served bundle from [`GET /admin/project/bundles/{sha256}`](#get-a-kept-bundle) and merges them into the project.

Changes are kept apart from each other: two edits, or an edit and a deploy, that start from the same bundle can't both land. The second starts again from the first's result, or a deploy answers `412`.

## Deploy a project

```
PUT /admin/project?dry_run=true
```

`dry_run` and `force` are optional and default to `false`. `force=true` deploys over [drift](#dashboard-edits-and-drift).

The body is a tar.gz (`Content-Type: application/gzip`) of paths relative to the project root:

- `happyview.toml`
- files under `src/`; tests are accepted and never served
- `.happyview/build/<name>.wasm`, reserved for compiled script modules, which are planned and not yet available

Anything else, an absolute path, a backslash, a `..` component, a link, or a path given twice is refused with `422` and nothing is applied. So is a bundle that expands past 200 MiB or holds more than 10,000 entries. A body over 50 MiB is refused with `413`.

The bundle is built against the plugins installed now, so install the project's interpreters and libraries first. With `dry_run=true` everything is checked and reported and nothing is stored or served. Otherwise the bundle is stored in the database and served in one atomic swap; requests already running finish on the project they started with. The stored bundle is served again at every boot.

Send `If-Match` with the `sha256` from [`GET /admin/project`](#get-the-deployed-project) to make sure a deploy only replaces the project you saw. A mismatch answers `412`. Without the header the deploy replaces whatever is there.

```sh
curl -X PUT "http://localhost:3000/admin/project" \
  -H "$AUTH" -H "Content-Type: application/gzip" \
  -H 'If-Match: "9f2c…"' \
  --data-binary @project.tar.gz
```

**Response**: `200 OK`

```json
{
  "sha256": "4b1e…",
  "dry_run": false,
  "deployed_at": "2026-10-28T18:04:11.502+00:00",
  "changes": {
    "lexicons": { "added": ["com.example.post"], "changed": [], "removed": [] },
    "scripts": { "added": ["xrpc.query:com.example.listPosts"], "changed": [], "removed": [] },
    "modules": { "added": ["src/lib/format.lua", "rank"], "changed": [], "removed": [] },
    "network_lexicons": { "added": [], "changed": [], "removed": [] },
    "labelers": { "added": [], "changed": [], "removed": [] }
  },
  "backfills": ["com.example.post"],
  "warnings": [
    { "path": "happyview.toml", "message": "[instance] app_name differs from this instance's and is ignored by a deploy; [instance] configures the instance, not the project" }
  ]
}
```

| Field         | Description                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `sha256`      | Hex SHA-256 of the request body                                                                                     |
| `deployed_at` | When the project now served was deployed; `null` on a dry run. Redeploying the same bytes keeps the original time |
| `changes`     | What the deploy changes, compared with the project being served. Each kind has `added`, `changed`, and `removed`   |
| `backfills`   | Collections whose backfill started, or on a dry run would start                                                   |
| `warnings`    | Problems that did not stop the deploy, each with `path`, `message`, and sometimes `line`                           |
| `drift`       | The [drift](#dashboard-edits-and-drift) this bundle would undo, each with `kind`, `id`, `path`, `key` (inside `happyview.toml`), `state`, `at`, and `by`. On a forced deploy, what it undid |
| `plugin_drift` | Interpreters and libraries installed at another version than the base recorded, each with `id`, `deployed`, and `installed`. Reported, never refused: the client installs plugins before it deploys |

`changes` keys:

| Kind               | Keyed by                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `lexicons`         | NSID                                                                                                                 |
| `scripts`          | Trigger id, for every kind of trigger                                                                                |
| `modules`          | Project path for a shared source module (`src/lib/format.lua`)   |
| `network_lexicons` | NSID in `[network_lexicons] include`. Never `changed`; a removed one is no longer declared and stays as a dashboard row |
| `labelers`         | DID in `[labels] subscribe`, on the same terms                                                                      |

A backfill starts only for a record lexicon declared with `[lexicons."<nsid>"] backfill = true`, only if it is indexed, and only if its collection has never been backfilled on this instance. `HAPPYVIEW_PROJECT` follows the same rule at boot. `project:deploy` is enough to start it.

`[instance]`, `[dev]`, and `[jetstream]` configure the instance rather than the project. A deploy ignores them and says so in `warnings`. For `[instance]` it warns only when a key differs from what the instance runs with, and names those keys. `[interpreters]`, `[libraries]`, and `[happyview] version` are ignored without a warning: the plugins have to be installed before the deploy, and the deploying client checks the version.

### Errors

| Status | `error`              | When                                                                                     |
| ------ | -------------------- | ---------------------------------------------------------------------------------------- |
| 400    | the reason, as text  | The body could not be read                                                               |
| 403    | `InsufficientPermissions` | The caller lacks `project:deploy`; the message names it                             |
| 409    | `ProjectFromFile`    | The instance serves `HAPPYVIEW_PROJECT`                                                  |
| 409    | `ProjectDrift`       | The deploy would undo [drift](#dashboard-edits-and-drift). `drift` lists it. Nothing was applied |
| 412    | `PreconditionFailed` | `If-Match` does not name the deployed project, or another change landed while this one was stored. `current` holds its `sha256`, or `null` |
| 413    | `BundleTooLarge`     | The body is over 50 MiB                                                                  |
| 422    | `InvalidProject`     | The bundle is unsafe or the project does not build. Nothing was applied                 |

A `422` lists every problem found, not only the first:

```json
{
  "error": "InvalidProject",
  "message": "the project did not build, so nothing was applied",
  "problems": [
    {
      "path": "src/lexicons/com/example/post.json",
      "message": "the lexicon's id is 'com.example.wrong' but its path names 'com.example.post'; move the file to src/lexicons/com/example/wrong.json or change the id"
    }
  ]
}
```

## Get the deployed project

```
GET /admin/project
```

```sh
curl http://localhost:3000/admin/project -H "$AUTH"
```

**Response**: `200 OK`

```json
{
  "sha256": "7c0d…",
  "deployed_at": "2026-10-29T09:12:40.118+00:00",
  "deployed_by": "did:plc:editor",
  "origin": "dashboard",
  "base": {
    "sha256": "4b1e…",
    "deployed_at": "2026-10-28T18:04:11.502+00:00",
    "deployed_by": "did:plc:abc123"
  },
  "drift": [
    {
      "kind": "lexicon",
      "id": "com.example.post",
      "path": "happyview.toml",
      "key": ["lexicons", "com.example.post", "indexed"],
      "at": "2026-10-29T09:12:40.118+00:00",
      "by": "did:plc:editor"
    }
  ],
  "plugin_drift": []
}
```

| Field | Description |
| --- | --- |
| `sha256`, `deployed_at`, `deployed_by` | The bundle served now |
| `origin` | `hpy` for a bundle a deploy sent, `dashboard` for one a dashboard edit made |
| `base` | The last deploy |
| `drift` | Every place changed since `base`, the newest change to each. `kind` is `lexicon`, `script`, `network_lexicon`, or `labeler`. `key` is set for a key of `happyview.toml`; for a network lexicon or labeler it names the list it left |
| `plugin_drift` | Interpreters and libraries installed at another version than `base` recorded |

When the stored project did not build at boot, for example because an interpreter it needs was uninstalled, the instance still starts but serves no project, and the response carries the reason. Deploying again, after fixing what the problems name, clears it:

```json
{
  "sha256": "4b1e…",
  "deployed_at": "2026-10-28T18:04:11.502+00:00",
  "deployed_by": "did:plc:abc123",
  "error": {
    "message": "the deployed project did not build when the instance started, so none is being served",
    "problems": [
      {
        "path": "src/lexicons/com/example/listPosts.lua",
        "message": "no installed interpreter runs .lua files (no interpreter is installed); install one that does, or rename the file"
      }
    ]
  }
}
```

An instance with nothing deployed yet answers `404` with `{"error": "NoProject"}`.

## Get a kept bundle

```
GET /admin/project/bundles/{sha256}
```

Answers a kept bundle as `application/gzip`: the base, the one served now, or one of the few before it. `404` for any other hash.

A deploy reaches the instance that received it. Other instances sharing the database serve it from their next restart.
