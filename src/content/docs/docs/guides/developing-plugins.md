---
title: Developing plugins
description: "Build a HappyView plugin: its manifest, the exports each plugin type provides, and the host functions it imports."
---

A HappyView plugin is a WebAssembly module with a `manifest.json`. For installing and configuring plugins, see the [Plugins guide](/docs/guides/plugins). [Plugin SDK](/docs/reference/plugin-sdk) in the reference has every manifest field, capability, host function, and limit, and how to publish to the registry.

The [plugins](https://github.com/happyproto/plugins) repository has worked examples of every plugin type.

## Plugin manifest

Each plugin has a `manifest.json` that describes its metadata:

```json
{
  "id": "example-search",
  "name": "Example Search",
  "version": "1.0.0",
  "api_version": "2",
  "plugin_type": "library",
  "namespace": "example.search",
  "description": "Full-text search through an external search service.",
  "icon_url": "https://example.com/search-icon.png",
  "wasm_file": "example-search.wasm",
  "capabilities": ["secrets:read", "network:request"],
  "allowed_hosts": ["search.example.com"],
  "dependencies": [],
  "required_secrets": [
    {
      "key": "PLUGIN_EXAMPLE_SEARCH_API_KEY",
      "name": "Search API key",
      "description": "The key the search service issued for this instance."
    }
  ]
}
```

| Field              | Description                                           |
| ------------------ | ----------------------------------------------------- |
| `id`               | Unique plugin identifier                              |
| `name`             | Display name                                          |
| `version`          | Semantic version                                      |
| `api_version`      | Plugin API version. Must be `"2"`; the loader refuses anything older (see [Plugin types](#plugin-types)) |
| `description`      | Brief description shown during install                |
| `icon_url`         | Optional icon URL                                     |
| `plugin_type`      | `auth`, `library`, or `interpreter`; see [Plugin types](#plugin-types) |
| `namespace`        | A library's name in `require`; see [Library plugins](#library-plugins) |
| `wasm_file`        | WASM binary filename (default: `plugin.wasm`)         |
| `capabilities`     | Every capability the module's imports need; see [Capabilities](#capabilities) |
| `allowed_hosts`    | The hosts `network:request` may reach                 |
| `required_secrets` | Array of secrets the plugin needs                     |
| `settings`         | Typed settings the operator sets; see [Settings](#settings) |
| `hooks`            | Plugin hooks: triggers the operator's scripts can bind to; see [Plugin hooks](#plugin-hooks) |
| `dependencies`     | Other libraries this library calls; see [Dependencies](#dependencies) |
| `lexicons`         | Lexicon documents the plugin installs; see [Lexicons and record scripts](#lexicons-and-record-scripts) |
| `record_scripts`   | Collections a library handles before the operator's record script; see [Lexicons and record scripts](#lexicons-and-record-scripts) |
| `auth_type`        | An auth plugin's authentication type: `oauth2` (the default), `openid`, or `api_key` |

Each `required_secrets` key is a full environment variable name: `PLUGIN_`, then the plugin's `id` upper-cased with every non-alphanumeric character replaced by `_`, then the secret's own name. A plugin with the id `example-search` asks for `PLUGIN_EXAMPLE_SEARCH_API_KEY`. The plugin itself reads the part after that prefix: `host_get_secret("API_KEY")`.

### Settings

A plugin that needs configuration beyond secrets declares `settings`. Each one has a `key`, a `name` the dashboard shows, an optional `description`, a `type`, and an optional `default`:

```json
"settings": [
  { "key": "hosts", "name": "Group hosts", "type": "list", "default": [] },
  { "key": "public_only", "name": "Public groups only", "type": "bool", "default": true },
  { "key": "cache_seconds", "name": "Cache lifetime", "type": "number", "min": 0, "max": 300, "default": 30 },
  { "key": "mode", "name": "Mode", "type": "enum", "options": ["allow", "block"], "default": "allow" },
  { "key": "label", "name": "Label", "type": "string" }
]
```

| `type`   | Value                         | Extra fields                 |
| -------- | ----------------------------- | ---------------------------- |
| `string` | A string, up to 4096 bytes    |                              |
| `bool`   | `true` or `false`             |                              |
| `number` | A number                      | `min`, `max`, both optional  |
| `list`   | A list of strings, up to 1000 |                              |
| `enum`   | One of `options`              | `options`, required          |

A key is lowercase letters, digits, and `_`, starts with a letter, and is at most 64 characters. A plugin declares at most 64 settings. The loader refuses a manifest with a repeated key, an `enum` without options, a `min` above its `max`, or a default its own type doesn't allow.

The operator sets values on the plugin's page in the dashboard, or with [`PUT /admin/plugins/{id}/settings`](/docs/reference/admin/plugins#update-plugin-settings). The plugin reads them with `host::settings()` (the `host_settings_get` import), which needs no capability. It answers one entry for every declared setting: the operator's value, or the default, or `null` for a setting with neither. It reads on every call, so a change reaches a running plugin the next time it asks.

An update that drops a setting or changes its type keeps the operator's stored value, but the plugin no longer sees it: a dropped setting isn't in the answer, and a value of the old type reads as the default.

Settings aren't secret. They're stored as plain JSON and shown to anyone with `plugins:read`. Put credentials in `required_secrets`.

### Plugin hooks

When a setting isn't flexible enough, a plugin can declare a plugin hook: a trigger at a point where it asks the operator's own code what to do. Each plugin hook has a `name` and an optional `description`:

```json
"hooks": [
  { "name": "declaration_filter", "description": "(record) -> bool: whether to index a group declaration" }
]
```

A name is lowercase letters, digits, and `_`, starts with a letter, and is at most 64 characters. A plugin declares at most 32 plugin hooks, none twice.

The operator writes an ordinary script whose trigger is `hook:<plugin id>/<name>`, which in a project is the file `src/hooks/<plugin id>/<name>.<ext>`. The plugin runs it with `host::hook_call(name, input)` (the `host_hook_call` import), which needs no capability. It answers `Ok(Some(value))` with what the script's `handle` returned, or `Ok(None)` when no script has that trigger, so the plugin should fall back to sensible behaviour. A plugin can call only the plugin hooks its own manifest declares.

The script runs with the plugin's caller DID and no session, under the same instruction limit and wall clock as an XRPC script. A script failure comes back as `SCRIPT_ERROR`. Runs through plugin hooks nest at most four deep; past that the call answers `HOOK_DEPTH`. Document each plugin hook's input and the return value you expect, since the operator writes against that.

Renaming or removing a plugin hook leaves the operator's scripts on it behind. The dashboard lists them, so tell operators in your release notes.

### Lexicons and record scripts

A plugin can ship the lexicons it works with. List each document under `lexicons`, and HappyView stores it when the plugin is installed, updated, or reloaded, and again at boot. A record lexicon is indexed, and when the installer may start a backfill, its backfill starts too. A plugin ships at most 64 lexicons, each with an `id` and none twice.

```json
"lexicons": [
  {
    "lexicon": 1,
    "id": "com.example.thing",
    "defs": { "main": { "type": "record", "key": "tid", "record": { "type": "object", "properties": {} } } }
  }
],
"record_scripts": ["com.example.thing"],
"capabilities": ["record_scripts:shipped"]
```

The plugin owns those lexicons while it's installed. The operator can change their settings, such as `indexed`, but not their documents, and can't delete them. If the operator already has a lexicon with the same id, theirs stays. When the two copies are compatible, the plugin shares it: one is the other with optional fields added, or they differ only in wording. When they aren't, the plugin's document is ignored, and the install preview lists what differs. A copy that extends a network lexicon isn't compatible, because the lexicon's publisher hasn't published those additions. Either way, a record script for it needs `record_scripts:named`. When the operator's own copy is one the plugin's extends, the install can update it to the plugin's copy, if the operator chooses to. While the plugin is installed, HappyView keeps the lexicons it relies on usable by it. An operator can't change one to a copy the plugin's isn't compatible with, and a network update that would do that waits for the operator instead. When the plugin ships a copy that extends another plugin's, it takes the lexicon over with its wider copy. If the operator deletes a lexicon the plugin shares, or another plugin that held it is removed, the plugin takes it over and its records stay. If they delete theirs later, the plugin's takes its place the next time HappyView stores the plugin's lexicons. When the plugin is removed, the operator says whether to keep each one or remove it with its records. A kept lexicon is the operator's, but installing the same plugin again from the same registry publisher takes it back, unless the operator has changed it since. The plugin's copy must be the kept one or extend it. Installed from a URL, the plugin shares the kept lexicon instead. A lexicon whose plugin is no longer installed becomes the operator's at boot.

#### Network lexicons

A lexicon someone else publishes doesn't need a copy in your manifest. Declare it under `network_lexicons`, and HappyView fetches it from its authority when the plugin is installed and keeps it up to date from then on, as a network lexicon the operator added would be:

```json
"network_lexicons": [
  { "nsid": "org.example.declaration", "cid": "bafyrei..." }
]
```

Name each lexicon; wildcards aren't allowed. `cid` is optional. With it, HappyView computes the CID of the record the authority publishes and refuses the install when the two differ, so the plugin installs only against the definition you tested with. The pin is checked when the lexicon is first tracked: at install, or when a fallback moves to the authority's copy, which waits while the authority publishes something other than the pin. Later updates from the authority aren't checked against it; the lexicon follows its authority. A pin must be a dag-cbor, sha2-256 CID, as a record's is.

The install preview lists each declared lexicon with its authority, the CID it has now, and how it compares with any copy the instance already has. The operator consents to it as to a shipped lexicon, and declaring any needs `lexicons:create`. Plugins the operator configures to install at startup are installed without that check. When a declared lexicon is already tracked here, the preview says so in `note` if the copy here isn't the pinned one or a change to it is waiting for the operator, and the install leaves it as it is. An install that names its preview is refused if a declared lexicon's authority or CID changed since. When the authority can't be reached, the install is refused, unless the plugin also ships a copy of that lexicon under `lexicons`. That copy is how a plugin supports HappyView versions without `network_lexicons` too. On versions with the field, it is only a fallback: HappyView uses the authority's copy whenever it can fetch it, and moves a fallback to the authority's copy at boot once it can. The shipped copy must be one the authority's copy can serve: the same, the same in other wording, or the authority's with optional fields left out. One that adds to the authority's is refused.

While the plugin is installed, the operator can't delete a lexicon it declares or replace it with their own copy, and a delete from its authority waits for the operator. A record script for a declared lexicon needs only `record_scripts:shipped` when the plugin's declaration is what tracks it here, and the lexicon must be a record lexicon. If this instance already has it, as a network lexicon or from the operator, the project, or another plugin, the script needs `record_scripts:named`. Removing the plugin leaves the network lexicon tracked and indexed, for the operator to remove like any other; the removal's answer lists them under `network_lexicons_tracked`. From then on the lexicon is the operator's, so installing the plugin again needs `record_scripts:named` for a record script for it.

When a new version stops shipping a lexicon, HappyView doesn't hand it to the operator. The lexicon keeps working, and stays the plugin's and locked, until the operator keeps or removes it. The plugin's page and the lexicon's page in the dashboard say so, and the plugin's summary lists it under `dropped_lexicons`. Nothing is deleted unless the operator asks. Shipping it again in a later version clears the notice.

`record_scripts` lists the collections whose record events a library handles, through its `handle_record` export (see [Exports](#exports)). Each entry is one of three kinds, and each kind needs its own capability, which the operator approves at install:

| Entry | Capability | Covers |
| --- | --- | --- |
| An NSID from the plugin's own `lexicons` or `network_lexicons` that this instance doesn't already have from another source | `record_scripts:shipped` | That collection. A shipped one must be a record lexicon. |
| Any other NSID | `record_scripts:named` | That collection, once this instance has its lexicon installed and indexed. Until then the script doesn't run and nothing fails. |
| `"*"` | `record_scripts:any` | Every collection this instance indexes. It must be the only entry. |

`record_scripts:named` also covers the plugin's shipped entries, so a plugin declaring it needs no `record_scripts:shipped`.

The operator consents to each capability, to the collections listed under the first two, to the hosts in `allowed_hosts`, and to each lexicon the plugin ships or declares. An update, reload, or channel switch that adds any of these asks again. Hosts are compared as written, after lowercasing, so any change other than case asks again. A plugin installed from a URL is fetched from it again at boot, and if its manifest there asks for more, the plugin runs with only what was accepted until the operator reloads it and accepts the rest. One that can't start with only that isn't loaded until then. A lexicon a new version stops shipping is no longer covered as a shipped one. The script keeps running on it only if the new version still lists it, which makes it a named entry, or uses `"*"`.

On each create, update, and delete in a covered collection, HappyView runs the plugin's script before the operator's `record.*` script. That includes a collection whose lexicon the operator owns. The script answers `{"decision": "proceed"}`, `{"decision": "skip"}`, or `{"decision": "replace", "record": {...}}`. A skip ends there: the operator's script doesn't run, and the record isn't stored or, for a delete, isn't deleted. A replaced record is what the operator's script receives and what's stored unless that script changes it again. A replace on a delete counts as proceed. When several plugins handle one collection, they run in plugin id order.

A script that fails is retried like an operator's record script. If it fails every time, the event is stored as a [dead letter](/docs/guides/event-logs#dead-letters) naming the plugin, and the event goes on as if that script hadn't run. That's true for deletes as well. Retrying the dead letter runs the scripts again from that plugin's on, then the operator's, with the record as that plugin received it. Scripts after the failed one ran on the first attempt and run again on the retry, so keep any side effects they have safe to repeat. If the retry skips a record that was stored, the record is removed only while it's still what that plugin received; one a later script changed stays.

While an installed plugin fails to load, its record scripts don't run and records arrive without them. HappyView logs a warning at boot naming the plugin, and the dashboard lists it as not loaded.

[Plugin types](#plugin-types) below covers what each type requires, including an interpreter's `language_id` and `extensions`. [Plugin SDK](/docs/reference/plugin-sdk#the-manifest) lists every field, `publisher` included.

## Plugin types

The manifest's `plugin_type` field decides what the host expects the plugin to export and how scripts and other plugins use it. A manifest that omits `plugin_type` defaults to `auth`.

| Type | Description |
| --- | --- |
| `auth` (default) | Links a user's account on another platform. See [Auth plugins](#auth-plugins). |
| `library` | A plugin other plugins and scripts call into, via `host_call_library`, or by loading its namespace. See [Library plugins](#library-plugins) below. |
| `interpreter` | It runs the scripts written in one language. See [Interpreter manifests](#interpreter-manifests) below. |

Every plugin, `auth` included, needs `api_version` `"2"` and a `capabilities` list covering everything its compiled module imports. The loader refuses an older `api_version` with an error naming the plugin type and the version it found, and a manifest with no `api_version` at all as unreadable.

A `library` plugin may declare `namespace`, the name scripts load it by. It defaults to `id` when omitted.

Namespaces are dotted `publisher.name` (`happyview.db`); ids are hyphenated (`happyview-db`). A script's `require("happyview.db")` or `import` names the implementation it depends on, since a script is often read without the instance that runs it.

### Interpreter manifests

An `interpreter` manifest names its language and the file extensions it runs:

```json
{
  "id": "happyview-lua",
  "name": "Lua",
  "version": "1.0.0",
  "api_version": "2",
  "plugin_type": "interpreter",
  "language_id": "lua",
  "extensions": ["lua"],
  "capabilities": ["library:call", "script:host", "script:test", "wasi:clock", "wasi:random", "wasi:stdio"],
  "wasm_file": "happyview-lua.wasm"
}
```

| Field | Description |
| --- | --- |
| `language_id` | The language's name, stored as each script's `script_type`. Lowercase letters, digits, `-`, and `_`, starting with a letter. Two installed interpreters cannot share one |
| `extensions` | The file extensions this interpreter runs in a project's `src/`, without the dot. Each is 1 to 16 lowercase letters or digits, none may be `json` (lexicons use it), and none may be listed twice |

A file in a project's `src/` with one of these extensions belongs to this interpreter, which checks it when the project builds and runs it when it is a script. Two installed interpreters cannot claim the same extension: installing the second is refused with `files ending in .<ext> are already run by interpreter '<id>'`. A manifest with no `extensions` claims its older `file_extension` field instead, if it has one.

#### Prepared artifacts and local modules

An interpreter can hand HappyView a prepared form of a script, typically bytecode, so a run skips the parse. It can also let a project script import files that sit beside it in `src/`. Both are optional: an interpreter that does neither still runs every script from source.

**Preparing.** HappyView calls `validate` when a script is saved and for every file when a project builds. Three fields of its input matter here:

| Field | Meaning |
| --- | --- |
| `prepare` | `true` asks for an `artifact` beside the verdict. Absent means a plain check |
| `chunk_name` | The name to give the chunk. For a project file it is the path from the project root, such as `src/lib/format.lua`. Absent means `script` |
| `role` | `handler`, `module`, or `test`. Only a `handler` must define `handle`. Absent means `handler` |

`validate` answers with `valid` and `errors`, and may add `artifact` and `imports`:

```json
{
  "valid": true,
  "artifact": { "interpreter": "", "version": "", "engine": "puc-lua-5.4.7", "format": "lua-bytecode", "bytes": "G0x1YVQAGZMNChoKBAgIeFYAAAA=" },
  "imports": [{ "specifier": "../lib/format", "line": 2 }]
}
```

- Set `engine` and `format` yourself. HappyView overwrites `interpreter` and `version` with the build that answered, so an artifact can only be handed back to that build.
- `bytes` is standard base64 (RFC 4648 §4), padded, with no whitespace.
- `imports` lists every import whose specifier is a literal. HappyView checks each relative one when the project builds, and reports a missing file at its line.
- A dashboard script that imports a relative path is refused when it is saved, because it has no files beside it.
- An error's `message` carries no `chunk:line:` prefix. `line` says where, and HappyView names the file beside it.

**Running.** `execute` receives `chunk_name` and, when HappyView holds an artifact this build prepared from that exact source, `artifact`. When `artifact` is present, `source` is empty: load the artifact and name its chunk `chunk_name`. An `error` result may set `chunk` to the chunk `line` is in, in full, since a language may truncate the chunk name inside its own message. HappyView reports it to the caller as the error's `file`.

**Local modules.** For a specifier that starts with `./` or `../`, call `host_module_resolve` (`host::module_resolve` in the SDK, under `script:host`) with the `specifier` and a `referrer`: the importing chunk's name. It answers `{id, source, artifact?}`.

- `id` is the module's path from the project root. Two specifiers naming one file answer the same `id`, so de-duplicate by it, and name the module's chunk with it.
- `source` is always present. `artifact` is present only when it matches this build and that source. Load it when you have it, and the source otherwise.
- Only files in your own language resolve, and only from inside `src/`.

The import fails with one of these codes:

| Code | When |
| --- | --- |
| `NOT_FOUND` | No such file. The message names the specifier, the importer and where HappyView looked, and a same-named file in another language if there is one. Raise it as the script's error |
| `BAD_INPUT` | The specifier is not relative, uses `\`, or climbs out of `src/` |
| `UNSUPPORTED` | The script is a dashboard script, which has no files to import |

Keep a script-facing `load` text-only. Bytecode reaches the interpreter only from HappyView.

#### Running test files

`happyview test` hands each `*.test.<ext>` file to the interpreter that claims `<ext>`, as a run of kind `test`. The project-author side is in the [testing guide](/docs/getting-started/testing).

An interpreter that runs test files declares `script:test` beside `script:host`. The imports below need it, and a module that imports any of them without declaring it is refused at load. A host that predates test runs has no such imports, so a plugin built against them loads only on a host that has them. The SDK wrappers are `host::test_trigger`, `host::test_mock`, `host::test_calls`, `host::test_pds_writes`, and `host::test_report`, and the request and response types are in `happyview_plugin_sdk::wire`.

##### What `execute` receives

A test file's `ExecuteInput` differs from a handler's in these fields:

| Field | Value |
| --- | --- |
| `kind` | `"test"` |
| `source` | The file's text, or empty when `artifact` is present. The artifact was prepared by your `validate` with `role` `test`, so it defines no `handle` |
| `chunk_name` | The file's path from the project root, such as `src/lib/format.test.lua` |
| `input` | `null` |
| `context.trigger` | `test:<path>`, the same path |
| `context` | No `caller_did`, `has_pds_auth` is `false`, and there is no `job`, `method`, `collection`, `params`, or `space`. `env` is the project's `.env.test` |
| `limits.instructions` | `null`. A test file has no instruction budget; HappyView stops a file whose own code runs past 60 seconds of guest time, and time spent inside an import is not counted |
| `libraries` | As for any run |

Run the file, collect its tests, run them in order, and report each one through `host_test_report` once it has finished, after any `after_each`. Then return; the value returned is ignored. An `error` result fails the file as a whole, placed at its `chunk` and `line`, and so does a file that returns without reporting any test.

An interpreter built on an SDK from before test runs cannot decode `kind: "test"` and answers `BAD_INPUT`. HappyView reports that as an interpreter that predates test runs, naming it.

Each of the five test imports takes a JSON request and answers the usual `{"ok": ...}` or `{"error": {code, message, retryable}}` envelope. None of them traps.

| Import | Request | `ok` |
| --- | --- | --- |
| `host_test_trigger` | `TestTrigger`: `{kind, target, input?, did?, rkey?, as?}` | `TestTriggerResult`: `{status, body}` |
| `host_test_mock` | `TestMock`: `{namespace, responses}` | `null` |
| `host_test_calls` | `TestCalls`: `{namespace}` | `[TestCall]`: `[{method, args}]`, `args` the JSON array the call carried |
| `host_test_pds_writes` | `{}` | `[TestPdsWrite]`: `[{action, repo, collection, rkey, record?, cid?}]`, `record` and `cid` absent for a delete |
| `host_test_report` | `TestReport`: `{path, name, status, message?, file?, line?, duration_ms}` | `null` |

`TestTrigger.kind` is one of `query`, `procedure`, `record_create`, `record_update`, `record_delete`, `job`, and `label`. `target` is the method's NSID, the record's collection, the job type, or the label's subject URI. `input` is the query's parameters, the procedure's body, the record, the job's input, or the label's `{val, src?, neg?, cts?, exp?}`. `did` is a record's author and `rkey` its record key. `as` is the DID the trigger is forged as.

`TestReport.status` is `pass`, `fail`, or `skip`. `name` is the test's full name with its `describe` blocks joined by ` > `. `file` and `line` place a failing assertion, which may be in a module the test file required, and `message` says what failed. HappyView sets `path` to the file being run whatever you send, so `""` is fine.

##### What a trigger answers

Every kind answers `{status, body}`. A handler that fails is not an import error: it shows in `status` and `body`.

| Kind | `status` | `body` |
| --- | --- | --- |
| `query`, `procedure` | The HTTP status of the response | The response's JSON. A body that is not JSON is a string, and an empty one is `null` |
| `record_create`, `record_update`, `record_delete` | `200`, or `500` when a script failed or the outcome is `errored`, `unavailable`, or `invalid` | `{outcome, uri, cid, errors}`. `outcome` is `matched`, `skipped`, `schema_event`, `errored`, `unavailable`, or `invalid`; `cid` is `null` for a delete; `errors` lists each failed script's message |
| `job` | `200` when the job completed, `500` otherwise | `{id, status, result, error, progress}`, the job's row after its one run |
| `label` | `200`, or `500` when the label script failed or the label could not be stored | `{applied, errors}`. `applied` is the label as stored, or `null` |

**What clears and what persists.** Each test file gets its own database and its own record of calls, writes, mocks, and reports. Within a file, `host_test_report` clears the recorded library calls and PDS writes, so each test starts with none. Mocks are not cleared: one lasts for the rest of the file, until the same namespace is mocked again, which replaces it and restarts its lists.

`responses` maps each method name to the answer for its calls:

- A single value answers every call with that value.
- A list answers one call per element, in order. A call after the last fails with `MOCK_EXHAUSTED`. To answer with a list, wrap it in another: `[[1, 2]]` answers `[1, 2]` once.
- `{"$error": {"code": "TIMEOUT", "message": "slow"}}`, alone or as a list element, fails the call with that code and message. `code` must be a string, and `message`, when present, must be one too. An `$error` that breaks either rule is refused when the mock is set, with `BAD_INPUT` naming the method.

A mocked call never reaches the library, and is recorded for `host_test_calls` whether mocked or not. A namespace that is not mocked runs the real library.

##### Error codes

| Code | Where | When |
| --- | --- | --- |
| `UNSUPPORTED` | All five imports | The run is not a test file, or the instance is not running `happyview test` |
| `FORBIDDEN` | All five imports | The plugin lacks `script:test` |
| `BAD_INPUT` | All five imports | The request does not decode as the type above |
| `BAD_INPUT` | `host_test_trigger` | The test's own mistake: a query or procedure target that is not an NSID, a query input that is not an object of parameters, a record trigger for a collection with no record lexicon or one set to `indexed = false`, a missing `rkey` on `record_update` or `record_delete`, a record that is not an object or cannot be encoded as DAG-CBOR, an invalid job type, or a malformed label |
| `HOST_ERROR` | `host_test_trigger` | HappyView could not run the trigger |
| `BAD_INPUT` | `host_test_mock` | No installed library serves the namespace, `responses` is not an object, or an `$error` response is malformed |
| `NOT_MOCKED` | A library call | The namespace is mocked and its mock lists no response for the method. The message names the methods it does list |
| `MOCK_EXHAUSTED` | A library call | The method's list of responses has run out |
| Any `$error` code | A library call | The mock answered with `$error` |

#### Editor declarations

An interpreter can render the types a script sees into declaration files for its language, which `happyview types` writes for editors (see the [editor types guide](/docs/guides/type-generation)). It is the optional `get_declarations` export, which `interpreter_plugin!` emits when given `declarations:`:

```rust
interpreter_plugin! {
    info: PluginInfo::new("lua", "Lua", "1.0.0"),
    execute: execute,
    validate: validate,
    declarations: declarations,
}

fn declarations(input: &DeclarationsInput) -> Result<Declarations, PluginError> {
    Ok(Declarations { files: vec![DeclarationFile { path: "happyview/db.lua".into(), contents: render(input) }] })
}
```

The input is already parsed, so an interpreter only renders:

| Field | Holds |
| --- | --- |
| `libraries` | Each installed library's `namespace` and its surface as a `TypedSurface` |
| `lexicons` | Each project lexicon's `nsid`, `kind`, and its `main` def (`params`, `input`, `output`, or `record`) plus every other def by name |
| `ctx` | The `ctx` object per script kind: `query`, `procedure`, `record`, `label`, `job`, `test` |
| `events` | The `input` of a record-event script (its `record` is a type variable for the record lexicon) and of a label script |

Every type is a `TypeExpr`. A `ref` names a library's named type, or a lexicon def as `nsid#name`; one that names nothing in the input should render as unknown. `ctx` holds the data HappyView sets; functions the interpreter adds itself, such as `ctx.job.progress`, are yours to declare.

Return paths relative to your output directory, with `/`. A path that is absolute, uses `\` or `:`, has an empty, `.`, or `..` segment, or is `manifest.json` fails the run. HappyView calls the export outside any script run and gives it 30 seconds. An interpreter without it is skipped.

### Dependencies

A `library` plugin may declare other libraries it calls through `host_call_library`:

```json
{
  "dependencies": [
    { "id": "happyview-db", "version": ">=1.0.0" },
    { "id": "happyview-http" }
  ]
}
```

`version` is a semver requirement (`>=1.0.0`, `^1`, and so on); it defaults to `*` when omitted. The loader validates the whole dependency graph on every install and uninstall: a missing dependency, an installed version that doesn't satisfy the requirement, a dependency cycle, and a self-dependency are all rejected. Uninstalling a plugin that other libraries still depend on is refused too, unless the request passes `?force=true` (see [Remove a plugin](/docs/reference/admin/plugins#remove-a-plugin)) to cascade the removal.

Only library plugins can declare dependencies. The loader rejects any `dependencies` entry on an `auth` plugin or an `interpreter`.

## Host functions

Any plugin can import these host functions, under the capabilities that cover them. Further imports are listed under [Capabilities](#capabilities) and the sections after it:

| Import              | Description             |
| ------------------- | ----------------------- |
| `host_http_request` | Make HTTP requests      |
| `host_get_secret`   | Read configured secrets |
| `host_log`          | Write to server logs    |
| `host_kv_get`       | Read from KV storage    |
| `host_kv_set`       | Write to KV storage     |
| `host_kv_delete`    | Delete from KV storage  |

## Library plugins

A `library` plugin exports a callable API surface. Other plugins reach it through `host_call_library`; scripts load it by its namespace.

### Exports

| Export | Signature | Description |
| ------------------ | ----------------------------- | ------------------------------------------------------------------------ |
| `alloc`             | `(size: u32) -> u32`          | Allocate memory                                                          |
| `dealloc`           | `(ptr: u32, size: u32)`       | Deallocate memory                                                        |
| `plugin_info`       | `() -> i64`                   | Plugin metadata (the `PluginInfo` envelope)                           |
| `get_api_surface`   | `() -> i64`                   | Returns the JSON-encoded [API surface](#api-surface-format) describing this library's callable functions |
| `call`              | `(ptr: u32, len: u32) -> i64` | Dispatches one function call                                             |
| `handle_record`     | `(ptr: u32, len: u32) -> i64` | Required when `record_scripts` isn't empty. Answers one record event; see [Lexicons and record scripts](#lexicons-and-record-scripts) |

`handle_record`'s input is the event: `action` (`create`, `update`, or `delete`), `uri`, `did`, `collection`, `rkey`, and `record`, which a delete leaves out. It runs with no caller.

`call`'s input is a JSON envelope:

```json
{
  "function": "get",
  "args": ["https://api.example.com/status", { "headers": { "Accept": "application/json" } }],
  "context": {
    "caller_did": "did:plc:abc123",
    "has_pds_auth": false,
    "db_backend": "sqlite"
  }
}
```

- `function`: the export name being invoked
- `args`: a JSON array of positional arguments
- `context`: who the call is acting as. `caller_did` is `null` for an anonymous script, and `has_pds_auth` says whether the caller currently holds a PDS session. The host fills `db_backend` (`"sqlite"` or `"postgres"`) on every call; see [Database access](#database-access). `context` is threaded unchanged through every nested `host_call_library` hop, so a library can never widen who it's acting as.

### API surface format

`get_api_surface` describes the library's callable functions as data, so each interpreter can render them. Here is the `happyview-http` plugin's surface, trimmed to one export:

```json
{
  "namespace": "happyview.http",
  "description": "Outbound HTTP requests",
  "exports": [
    {
      "name": "get",
      "kind": "function",
      "description": "Send a GET request",
      "params": [
        { "name": "url", "type": "string" },
        {
          "name": "opts",
          "type": "object?",
          "description": "Request options",
          "properties": [
            { "name": "headers", "type": "object?", "description": "Header name to value" },
            { "name": "body", "type": "string?", "description": "Request body (ignored for get/head)" }
          ]
        }
      ],
      "returns": {
        "type": "object",
        "properties": [
          { "name": "status", "type": "integer" },
          { "name": "body", "type": "string|object", "description": "The body as text, or {\"$bytes\": \"<base64>\"} when it is not valid UTF-8" },
          { "name": "headers", "type": "object", "description": "Lower-cased header name to value" }
        ]
      }
    }
  ],
  "types": []
}
```

#### Types

Every `type` in a surface is a type string. HappyView parses them all, and an editor's declarations are rendered from what it reads, so a library describes itself once and every interpreter's language gets types for it.

| Write | Means |
| --- | --- |
| `string`, `integer`, `number`, `boolean`, `bytes`, `null`, `blob`, `cid-link` | That value |
| `unknown`, `any` | Anything. `unknown` asks the script to check first |
| `object`, `array` | An object with any keys, a list of anything |
| `'asc'`, `42`, `true` | Exactly that value |
| `T[]` | A list of `T` |
| `T?` | `T` or `null`. On a param or property it also means the caller may leave it out |
| `A \| B` | Either. Parentheses group: `(string \| integer)[]` |
| `Record` | A named type from the surface's `types` |

A param or property is `{name, type, description?, required?, default?}`. `required` defaults to false when the type ends in `?` and true otherwise. A type can also be an object: `{"type": "object", "properties": [...]}` for an object whose keys you list, and `{"type": "array", "items": ...}` or `{"anyOf": [...]}`, which mean `T[]` and `A | B`.

`types` holds the named types, each `{name, description?, type}`:

```rust
ApiSurface::new("happyview.db")
    .named_type(
        "RecordEnvelope",
        "An indexed record and where it came from",
        json!({"type": "object", "properties": [
            {"name": "uri", "type": "string"},
            {"name": "cid", "type": "string?"},
            {"name": "record", "type": "object"}
        ]}),
    )
    .export(ApiExport::function("get").param("uri", "string", "AT URI").returns(json!("RecordEnvelope?")))
```

A method on a constructor's object takes the same `description`, `params`, and `returns` as an export, through `ApiMethod::lazy("where").param(...).returns(...)` and `ApiExport::method`. A lazy method that gives no `returns` returns the object it was called on.

HappyView refuses to install a library whose surface does not parse, naming the export and the string: `library happyview-db describes itself wrongly: export 'get', returns: 'Recrd' names no type in this surface's types`. Check yours in the plugin's own tests:

```rust
#[test]
fn surface_parses() {
    happyview_plugin_sdk::declarations::assert_surface_parses(&surface());
}
```

Leaving something out is never an error: an export with no `returns` is typed as unknown.

#### Naming

A library's names reach a script as the surface spells them, in every language: `namespace`, export `name`, and method names are all snake_case, so `save_local` is `record.save_local` in Lua, JavaScript, and TypeScript alike. A namespace resolves by exact match, so a library published as `happyview.linked_repos` is loaded as `require("happyview.linked_repos")` or `import linkedRepos from "happyview.linked_repos"`.

#### Kinds and objects

An export's `kind` is `function`, `constant`, or `constructor`, and defaults to `function`.

Interpreters render `function` exports (as shown above) and `constructor` exports. `constant` is reserved and is not rendered. A `constructor` export returns an object. The surface lists the object's `methods`, each `{name, mode}` with mode `lazy` or `immediate`, plus the signature fields described under [Types](#types):

| Method mode | Calling it |
| --- | --- |
| `lazy` | Appends `{name: args}` to the object's accumulated steps and returns the object, so calls chain. |
| `immediate` | Makes one library call named after the constructor, sending `{"args": [...], "steps": [...], "call": {"name": ..., "args": [...]}}` as its single argument, and returns the result. |

Here is `happyview.db`'s `records` export:

```json
{
  "name": "records",
  "kind": "constructor",
  "description": "Build a query against one collection",
  "params": [{ "name": "collection", "type": "string" }],
  "methods": [
    { "name": "where", "mode": "lazy" },
    { "name": "sort", "mode": "lazy" },
    { "name": "limit", "mode": "lazy" },
    { "name": "cursor", "mode": "lazy" },
    { "name": "did", "mode": "lazy" },
    { "name": "run", "mode": "immediate" },
    { "name": "count", "mode": "immediate" },
    { "name": "first", "mode": "immediate" }
  ]
}
```

Calling `run()` after a chain of `where`/`sort`/`limit` sends this document as the library call's single argument:

```json
{
  "args": ["app.bsky.feed.post"],
  "steps": [
    { "where": ["author", "=", "did:plc:abc"] },
    { "where": ["text", "like", "%happyview%"] },
    { "sort": ["createdAt", "desc"] },
    { "limit": [20] }
  ],
  "call": { "name": "run", "args": [] }
}
```

Two limits follow from JSON in, JSON out. An object holds no guest memory between calls, so a library cannot hold an open resource, such as a transaction, across calls. A script cannot hand a library a function, so there are no callbacks, comparators, or subscriptions.

### Host imports for libraries

Beyond the [host functions](#host-functions) above, a plugin declaring `library:call` can import:

| Import | Signature | Description |
| ------------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `host_call_library`      | `(lib_ptr, lib_len, fn_ptr, fn_len, args_ptr, args_len) -> i64`           | Call a `function` of another installed library, named by its plugin id (`happyview-db`, not its namespace), with a JSON `args` array, acting as the caller's `context` |
| `host_call_library_start` | `(lib_ptr, lib_len, fn_ptr, fn_len, args_ptr, args_len) -> i32`          | Start the same call without waiting for it, and return its handle; see [Concurrent library calls](#concurrent-library-calls) |
| `host_call_library_wait_any` | `(req_ptr, req_len) -> i64`                                           | Wait until any of a JSON array of handles has settled, and return its result |
| `host_get_api_surface`   | `(lib_ptr, lib_len) -> i64`                                               | Fetch another library's API surface (cached after the first call per registration) |

A plugin declaring `database:read` or `database:write` can import:

| Import | Signature | Description | Requires |
| ------------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------------------- | --- |
| `host_db_query`          | `(sql_ptr, sql_len, params_ptr, params_len) -> i64`                       | Run a read query; see [Database access](#database-access)             | `database:read` or `database:write` |
| `host_db_execute`        | `(sql_ptr, sql_len, params_ptr, params_len) -> i64`                       | Run a write statement; see [Database access](#database-access)        | `database:write` |

`host_call_library` calls nest; a library calling a library that calls a third is normal. Depth is capped at 8: the ninth hop fails with a depth-exceeded error. Every hop counts, including the first one a script makes.

A plugin declaring the listed capability can import the matching function below. Each takes one JSON spec and returns the usual `{ok}`/`{error}` envelope, with error codes `INVALID_SPEC`, `DB_ERROR`, `STORAGE_UNAVAILABLE`, `BAD_INPUT`, `FORBIDDEN`, or `HOST_ERROR`; `host_lookup_record` answers every failure with `LOOKUP_ERROR` instead. `STORAGE_UNAVAILABLE` means the [record storage](/docs/guides/record-providers) that claims the collection is down; a script that passes it on answers `503`, which a client can retry:

| Import | Capability | Spec |
| --------------------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| `host_lookup_record`        | `records:read`                      | `{collection, external_id_field, external_id_value}` → `{uri, cid}` or null     |
| `host_records_query`        | `records:read`                      | `{collection, did?, filter?, sort?, limit?, cursor?}` → `{records, cursor?}`, each record an envelope |
| `host_records_count`        | `records:read`                      | `{collection, did?, filter?}` → integer                                         |
| `host_records_get`          | `records:read`                      | `{uri}` → envelope or null                                                      |
| `host_records_search`       | `records:read`                      | `{collection, field, query, limit?}` → envelopes                                |
| `host_backlinks_query`      | `records:read`                      | `{uri, collection, did?, limit?, cursor?}` → `{records, cursor?}`, each record an envelope |
| `host_table_query`          | `database:read` or `database:write` | `{table, filter?, sort?, limit?, count?}` → rows, or an integer when `count` is set |

An envelope is the record shape every library read answers, described in [Libraries](/docs/reference/scripts/libraries#conventions-every-library-follows).

`filter`, on `host_records_query`, `host_records_count`, and `host_table_query`, is `{field, op, value}` or `{combine: "and"|"or", conditions: [...]}`, nesting capped at 5.

#### Concurrent library calls

`host_call_library` holds the plugin until the call returns, so two calls made with it run one after the other. To run several at once, start each with `host_call_library_start`, which takes the same arguments and returns a handle (a positive integer) immediately, then collect them with `host_call_library_wait_any`.

`host_call_library_wait_any` takes a JSON array of handles, such as `[3, 1, 7]`, and holds the plugin until any one of them has settled. It returns that call's result in the same envelope `host_call_library` returns, with the handle beside it: `{"handle": 3, "ok": ...}` or `{"handle": 3, "error": {"code", "message", "retryable"}}`. If more than one has already settled, the lowest-numbered handle comes back first. A handle can be collected once.

Everything that can go wrong with a call comes back through its handle. That includes arguments that are not a JSON array (`BAD_INPUT`), a missing `library:call` capability (`FORBIDDEN`), an unknown library, the depth limit, and the library's own errors. `host_call_library_start` only returns `0` when the host cannot read the request from the plugin's memory. A wait the host can never answer (an empty list, or a handle that was never issued or has already been collected) returns `{"error": {"code": "BAD_INPUT", ...}}` with no `handle`, immediately.

At most 8 started calls run at once for each run or library call. A call started beyond that still gets its handle immediately and waits for a free slot before it begins. When a run returns, calls it started and never collected are allowed to finish, for up to the script wall clock, and their results are discarded. A failure among them is written to the plugin's log. When a run fails or times out, its outstanding calls are stopped.

With the SDK, these are `host::call_library_start` and `host::call_library_wait_any`.

#### Database access

`host_db_query` and `host_db_execute` run SQL untranslated against whichever backend HappyView is running on, except reads of the record views that external record storage serves (see below). Placeholders are backend-native (`?` on SQLite, `$1`, `$2` and so on on Postgres), the same rule as `raw` on [`happyview.sql`](/docs/reference/scripts/libraries). A plugin that supports both backends branches on placeholder syntax itself, using `db_backend` from the [call envelope](#library-plugins), the plugin equivalent of `happyview.db`'s `backend()`. Record and table queries go through the imports above; `host_db_query`/`host_db_execute` are for raw SQL only.

- `database:read` permits `host_db_query` only, and only read-only statements: every statement must be a query whose body and every CTE are `SELECT`s. `WITH … INSERT/UPDATE/DELETE` and a data-modifying CTE (`WITH x AS (DELETE FROM t RETURNING uri) SELECT * FROM x`) count as writes and are rejected before they run.
- `database:write` permits both imports for `INSERT`, `UPDATE`, `DELETE`, and, depending on the mode below, managing a plugin's own tables.
- Both share the same protected-table guard as `happyview.sql`. It blocks `happyview_*` tables (and `_sqlx_migrations`) by default, except an allowlist of tables holding public indexed data: `happyview_records`, `happyview_record_refs`, `happyview_records_by_collection`, `happyview_labels`, `happyview_lexicons`, and `happyview_jobs`. Space tables are blocked: a plugin reaches spaces through `happyview.spaces`, which applies each space's access rules for its caller. Secrets, tokens, auth/privilege state, trust config, and cryptographic key material stay blocked regardless of which database capability is declared.

**How Postgres isolates plugin SQL.** On Postgres, plugin raw SQL runs under one of three modes (SQLite keeps the guard above). `GET /admin/database/status` reports which, as `plugin_sql_mode`, chosen at boot:

- **`login-pool`** (strongest): plugin SQL runs on its own connection pool, logged in as an unprivileged `happyview_plugin` role, so its session user has no access to HappyView's own tables and no privileged role to switch back to. Set `PLUGIN_SQL_DATABASE_URL` to that role's connection string (same database) to enable it. In this mode a plugin may also create and manage **its own tables, functions, triggers, views, sequences, and types in its own `happyview_plugin` schema**. Its objects are never on HappyView's search path, so they cannot affect HappyView's own queries. `SECURITY DEFINER`, untrusted procedural languages, operators, casts, aggregates, rules, extensions, and event triggers stay refused, as do objects in any other schema and triggers on HappyView's tables.
- **`role`**: plugin SQL runs on the main connection, restricted per statement with `SET LOCAL ROLE` to a least-privileged role, plus a function allowlist. A plugin may use and manage its own tables, but not define functions or triggers (that needs the login pool). Enabled automatically when the HappyView database role can create the roles, or they are pre-provisioned.
- **`parser-only`**: a fallback when neither of the above could be set up. The parser is the whole boundary: data statements only (no table DDL), a fixed function allowlist, and relations restricted to the `public` schema.

HappyView checks the login role before it uses the pool, and refuses one that can create in the `public` schema (`plugin_sql_mode` then reads `refused`, and the boot log says why). On PostgreSQL 14 or earlier, every role can create in `public` by default, so remove that default and keep it for HappyView's own role (the one in `DATABASE_URL`):

```sql
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CREATE ON SCHEMA public TO <HappyView's database role>;
```

PostgreSQL 15 and later already work this way.

In every mode the parser refuses the `SET`/`RESET`-equivalent and session-state built-ins (`set_config`, advisory locks, large objects, SQL-text-executing functions), temporary objects, and `GRANT`/owner changes. A plugin's own tables are created in the `happyview_plugin` schema; tables it made in `public` before the schema existed keep working.

Two things to know about these rules:

- The function deny-list applies to the **statement text** only. A function body is a string the parser does not look inside, so in the login pool the database role, not the deny-list, is the boundary for whatever a plugin's own function does. That is by design (the role has no access to the protected tables), but don't rely on the deny-list reaching into function bodies.
- All `database:write` plugins share one write role and the one `happyview_plugin` schema. There is no per-plugin isolation there: one plugin can read, change, or drop another plugin's tables, functions, and triggers. Keep anything sensitive out of plugin-owned tables.

`happyview_records` and `happyview_record_refs` are views over HappyView's compact record tables. Reads work as they do on a table, including `json_extract(record, '$.field')` on SQLite and `record::jsonb->>'field'` on Postgres. Writes differ from a table's: upserts with `INSERT … ON CONFLICT` don't work, `RETURNING` gives back the values you supplied rather than the stored row, and writes on SQLite report 0 rows changed. Filtering on `uri` reads every row, so filter by `did`, `collection`, and `rkey` instead. [Raw SQL on the record views](/docs/guides/database/database-setup#raw-sql-on-the-record-views) lists them all.

**When record storage offers a raw read route.** An instance can keep some collections in external [record storage](/docs/guides/record-providers). When that storage offers a raw read route, reads of `happyview_records` and `happyview_record_refs` run there, not on the instance's own database:

- Read-only SQL through `host_db_query` that reads only those two views runs on the route, and so does `host_table_query` on either view. They see the storage's records.
- The route can run a different backend from the instance, so `db_backend` doesn't tell you its placeholders or dialect. A SQLite instance can have its record views served by Postgres. A failed routed query's error names the backend that ran it.
- A query must read only those two views, or neither. One that joins them with other tables fails with `FORBIDDEN`, as does a read of them that HappyView can't confirm is read-only, such as one with `FOR SHARE`. Split it into two queries.
- While the storage is down, a routed query fails with `STORAGE_UNAVAILABLE`.
- The views on the route show only the storage's records. Records of other collections that this instance holds locally can't be read through them.
- Writes through the views run on the instance's own database, and see only local rows, even a write that reads the views, such as `INSERT … SELECT`. Writes to the storage's collections are refused.

### Capabilities

Every host function except `host_log`, `host_lexicon_get`, `host_allowed_hosts`, `host_settings_get`, `host_hook_call`, and `host_script_panic` is gated by a capability. The loader reads the compiled module's import section and refuses to install a plugin whose imports are not all covered by declared capabilities, whatever its `plugin_type`. [Plugin SDK](/docs/reference/plugin-sdk#capabilities) lists every capability, its risk, what the operator is told, and the host functions it unlocks.

`network:request`, `network:request:defined`, and `network:request:unrestricted` are mutually exclusive, so declare exactly one. `network:request` requires a non-empty `allowed_hosts`; `network:request:unrestricted` requires `allowed_hosts` to be empty; `network:request:defined` also requires `allowed_hosts` to be empty, because its hosts come from the operator's plugin settings instead of the manifest. `allowed_hosts` entries, wherever they come from, are bare hostnames, optionally prefixed `*.` to allow subdomains, with no scheme, path, port, or whitespace:

```json
{
  "capabilities": ["network:request"],
  "allowed_hosts": ["api.example.com", "*.cdn.example.com"]
}
```

If your plugin talks to a self-hosted backend whose address the operator chooses, which you can't know when you publish, declare `network:request:defined` rather than `network:request`. Don't use `network:request:unrestricted` for that case either, because it lets the plugin reach any host. Until an operator lists hosts for the plugin under its settings, every request fails with "no hosts are configured for this plugin; an admin lists them under the plugin's settings". A plugin reads its own effective list back with `host::allowed_hosts()`: the operator-configured list under `network:request:defined`, the manifest's `allowed_hosts` under `network:request`, or an empty list under `network:request:unrestricted`.

### Acting as the caller

A plugin declaring `caller:read`, `caller:email`, `caller:write`, `caller:call`, `caller:proxy`, or `records:write` can import the matching function below. Each takes one JSON spec and returns the usual `{ok}`/`{error}` envelope:

| Import | Capability | Spec → result |
| --------------------------- | ------------ | ------------------------------------------------------------------------------- |
| `host_caller_xrpc_query`    | `caller:read`  | `{method, params?}` → the response body |
| `host_caller_get_session`   | `caller:read`  | `{}` → `{did, handle?}`, as the caller's PDS reports them |
| `host_caller_get_email`     | `caller:email` | `{}` → `{email?, email_confirmed?}`, absent unless the caller's sign-in granted the address |
| `host_caller_create_record` | `caller:write` | `{collection, rkey?, repo?, record, validate?}` → `{uri, cid}`; mirrored into the index |
| `host_caller_put_record`    | `caller:write` | `{uri, record, swap_cid?, validate?}` → `{uri, cid}`; mirrored into the index |
| `host_caller_delete_record` | `caller:write` | `{uri}` → nothing; removed from the index |
| `host_caller_upload_blob`   | `caller:write` | `{bytes, mime_type}` → the PDS's blob reference |
| `host_caller_xrpc_procedure`| `caller:call`  | `{method, input, params?}` → the response body |
| `host_caller_pds_procedure` | `caller:proxy` | `{method, input, proxy}` → the response body, relayed by the caller's PDS |
| `host_records_index_put`    | `records:write`| `{collection, rkey, did?, record, cid?}` → `{uri, cid}` |
| `host_records_index_delete` | `records:write`| `{uri}` → whether a row was removed |
| `host_lexicon_get`          | none           | `{nsid}` → the lexicon's JSON, or null when the instance holds none under that NSID |

`validate` decides how a write is checked against its lexicon. Left out, HappyView checks the record and the PDS validates it when it knows or can resolve the lexicon, which is `com.atproto.repo.createRecord`'s own default. `true` asks the PDS to validate strictly, which refuses a record whose lexicon it can't resolve; `false` skips both checks.

`host_caller_pds_procedure` sends a procedure to the caller's own PDS, under their session, with `atproto-proxy` set to `proxy`. The PDS relays it to that service with service auth for the caller. Use it for methods that only accept calls arriving from the member's own PDS, such as joining or leaving a group on a groups service. The PDS is always the one the caller's session names. The plugin chooses only `method`, which must be an NSID, and `proxy`, which must be `<did>#<service id>`, such as `did:web:groups.example#atgrp`. Anything else fails with `BAD_INPUT` before a request is sent.

The app the caller signed in with must request an `rpc:` scope for each method, such as `rpc:org.atgrp.requestJoin?aud=*`, or one naming the service in place of `*`. Where this instance knows the session's scopes, which it does for an app's session, a call without the scope fails with `NO_SESSION`, and the message names the scope it needs. Otherwise, the PDS refuses the call itself, and the refusal comes back as `PDS_ERROR`.

`host_records_index_put`'s `did` is optional on the wire but required to succeed: the host has no default author for a row and rejects a spec without one.

A library receives the script's session only when the script runner that made the call holds the user's PDS session: a procedure script running with PDS auth, a job created with `{ auth = true }`, or a query from a signed-in caller. That caller has to be the one who made the request, through an app's session or a sign-in to this instance; a service-auth caller's query gets no session. A query's session is read-only. `host_caller_get_session` and `host_caller_get_email` work from it, and every write (`host_caller_create_record`, `host_caller_put_record`, `host_caller_delete_record`, `host_caller_upload_blob`, `host_caller_xrpc_procedure`, and `host_caller_pds_procedure`) fails with `NO_SESSION`. So does a job created with `{ auth = true }` or a caller assertion from a query. An anonymous query, a record script, and a label script have no session, and a declared-capability call from one fails with `NO_SESSION`. The exception is `host_caller_xrpc_query`, which needs no session at all, the same as `happyview.xrpc`'s `query`, which it backs. The [AT Protocol reads and attestation](#at-protocol-reads-and-attestation) imports below also need no session, since each acts on a DID, blob, URI, or record named in its own spec rather than on the caller's repo.

A record write, put, or delete targets the caller's own repo, or the repo of the account the script is delegated to act for. Any other repo fails with `WRITABLE_REPO`, since a caller-acting write can never succeed against a repo the instance holds no credentials for.

Every import checks the plugin's declared capability first. Every `host_caller_*` import but `host_caller_xrpc_query` then checks for a session before decoding the spec. `host_caller_xrpc_query` decodes and runs on the capability check alone, and takes its claims from the call context's `caller_did` when there is no session. The two `host_records_index_*` imports also need no session and go straight from the capability check to decoding, and `host_lexicon_get` needs no capability at all.

The two `host_records_index_*` imports answer with the record imports' codes (`INVALID_SPEC`, `DB_ERROR`, `BAD_INPUT`, `FORBIDDEN`, `HOST_ERROR`). The `host_caller_*` imports use these:

- `FORBIDDEN`: the capability isn't declared.
- `NO_SESSION`: the runner holds no session, or a write was made with a query's read-only session. `host_caller_get_session`, `host_caller_get_email`, and `host_caller_pds_procedure` also return it for a service-auth caller. That call runs on the user's sign-in to this instance, and the session belongs to the user, not to the service that made the call. `host_caller_pds_procedure` also returns it when the session lacks the method's `rpc:` scope.
- `WRITABLE_REPO`: a write names a repo other than the caller's or the delegate's.
- `BAD_INPUT`: the spec doesn't decode, or is invalid.
- `AUTH_REQUIRED`: the session died.
- `PDS_ERROR`: the PDS rejected the write or procedure, or the service it relayed to rejected the procedure.
- `ACCOUNT_MOVED`: the PDS answered that the account is deactivated there, and the account's DID document names another PDS. The session's tokens only work at the PDS that issued them, so the user has to sign in again.
- `XRPC_ERROR`: the local handler or proxy rejected the call.
- `HOST_ERROR`: a failure with no PDS or XRPC status to report.

`caller:call` is Critical because an arbitrary procedure carries the same power as the user's whole session, including ones that change their account. `caller:proxy` is Critical for the same reason, and reaches further: any service the plugin names accepts the call as the user's own. `caller:email` is High because an email address is personal data. A job that returns the address, or reports it through `ctx.job.progress`, stores it in the job's row, where anyone with `jobs:read` can see it. `caller:write` is High because it is bounded to repo writes the PDS's own scope check still governs.

### AT Protocol reads and attestation

A plugin declaring `atproto:read` or `attest:sign` can import the matching function below. Each takes one JSON spec and returns the usual `{ok}`/`{error}` envelope, with error codes `RESOLVE_ERROR`, `BLOB_ERROR`, `NO_SIGNER`, `UNVERIFIABLE`, `FORBIDDEN`, `BAD_INPUT`, and `HOST_ERROR`. `host_attest_sign` is the only one that reads the call context. It signs as `ctx.caller_did` and refuses with `BAD_INPUT` if the call has none, since the DID is part of the signed content. `host_atproto_blob_download` refuses a resolved service endpoint that isn't `https`, or that names a loopback, link-local, or private address, before fetching it. A DID document is attacker-controlled input, and the plugin never chose this URL, so `allowed_hosts` doesn't apply to it the way it does to `host_http_request`. `host_atproto_resolve_did_doc` answers null for a malformed identifier, a handle that doesn't resolve, a method other than `did:plc` or `did:web`, and a document that is missing, invalid, or names another DID. It raises `RESOLVE_ERROR` when the directory or `did:web` host is rate limiting, failing, or unreachable:

| Import | Capability | Spec → result |
| --------------------------- | -------------- | ------------------------------------------------------------------------------- |
| `host_atproto_resolve_service` | `atproto:read` | `{did}` → the DID's advertised service endpoint, or null |
| `host_atproto_resolve_identity` | `atproto:read` | `{identifier}`, a handle or DID → `{did, handle?}`; `handle` is present only when confirmed in both directions |
| `host_atproto_resolve_did_doc` | `atproto:read` | `{identifier}`, a handle or DID → the DID document as served, or null when there is none; not cached |
| `host_atproto_blob_download`   | `atproto:read` | `{did, cid}` → `{bytes, mime_type, size}` |
| `host_labels_get`              | `atproto:read` | `{uris}` → a map of URI to `[{src, uri, val, cts}]`, every requested URI present |
| `host_attest_sign`             | `attest:sign`  | `{record}` → the signature object just added to it, signed as `ctx.caller_did` |
| `host_attest_verify`           | `atproto:read` | `{record, signature, repo_did}` → boolean |

### Linked repos and jobs

A plugin declaring `linked_repos:use`, `jobs:create`, `jobs:read`, or `jobs:read_any` can import the matching function below. Each takes one JSON spec and returns the usual `{ok}`/`{error}` envelope:

| Import | Capability | Spec → result |
| --------------------------------- | ------------------- | ------------------------------------------------------------------------------- |
| `host_linked_repos_list`          | `linked_repos:use`  | `{}` → array of `{id, did, handle, reason, status, scopes}` |
| `host_linked_repo_create_record`  | `linked_repos:use`  | `{did, collection, rkey?, record}` → `{uri, cid}` |
| `host_linked_repo_put_record`     | `linked_repos:use`  | `{did, collection, rkey, record, swap_cid?}` → `{uri, cid}` |
| `host_linked_repo_delete_record`  | `linked_repos:use`  | `{did, collection, rkey}` → nothing |
| `host_linked_repo_upload_blob`    | `linked_repos:use`  | `{did, bytes, mime_type}` → the PDS's blob reference |
| `host_linked_repo_call`           | `linked_repos:use`  | `{did, method, params?, input?}` → the response |
| `host_jobs_create`                | `jobs:create`       | `{job_type, input, auth, delay_ms?, max_retries?, backoff_ms?}` → the job id |
| `host_jobs_get`                   | `jobs:read`         | `{id}` → the job or `null`; only returns the caller's own jobs |
| `host_jobs_get_any`               | `jobs:read_any`     | `{id}` → the job or `null` |
| `host_jobs_list_any`              | `jobs:read_any`     | `{status?: [string], job_type?, limit?}` → jobs, newest first; `limit` defaults to 50, maximum 200, minimum 1 (0 is `BAD_INPUT`) |

The plugin capability `jobs:read` is distinct from the operator permission of the same name (see [Permissions](/docs/guides/permissions)): it controls what a plugin can read, not what an operator can see in the dashboard. Job views never include `inherit_auth`, `api_client_id`, or `dpop_key_id`.

No import needs a caller session, except `host_jobs_create` with `auth` set, which requires the runner to hold a DPoP session. `host_jobs_create` and `host_jobs_get` do need a caller DID, and answer `BAD_INPUT` without one.

`host_jobs_create` can delay and retry the job. `delay_ms` holds the first run back by up to 30 days (2,592,000,000 ms). `max_retries`, from 0 to 25, retries a failed run that many times, and `backoff_ms`, from 1,000 to 21,600,000 (6 hours), sets the first retry's delay. Each later retry doubles the delay, up to 6 hours. Without `backoff_ms`, the first retry waits 30 seconds. Leave the fields out to run the job once, as soon as a worker is free.

Errors reaching the guest: linked repos imports use `NOT_LINKED` (no grant for that DID), `SCOPE` (the grant's scopes don't cover the write), `NEEDS_REAUTH` (the grant needs re-authorization), `PDS_ERROR`, `FORBIDDEN`, `BAD_INPUT`, and `HOST_ERROR`. The jobs imports use `BAD_INPUT` (an invalid or reserved job type, a delay or retry setting out of range, a `limit` of 0, or a create or get with no caller DID), `FORBIDDEN`, and `HOST_ERROR`. `host_jobs_create` also uses `NO_SESSION`, for `auth` set on a runner with no DPoP session.

`host_linked_repo_call` has no scope pre-check; the PDS enforces the token's actual scope.

#### How bytes travel

Wherever an import's spec or answer carries bytes (a blob, an upload, an HTTP body), they're a JSON string when they're valid UTF-8, and the atproto data model's `{"$bytes": "<base64>"}` when they aren't. Scripts see the same two forms, and pass them on as they are. The SDK's `Bytes` type reads and writes both, so a library function that takes or returns content can use it for its own arguments too: `Bytes::from_value(&args[0])` reads one without copying it.

Data the host hands a plugin brings its own fuel. A library plugin can move a payload as large as the host allows, such as a multi-megabyte blob, without running out of the budget that bounds its computation.

### Stored blobs

A plugin declaring `blobs:read` or `blobs:write` can import the matching function below. Each takes one JSON spec and returns the usual `{ok}`/`{error}` envelope:

| Import | Capability | Spec → result |
| --- | --- | --- |
| `host_blob_put` | `blobs:write` | `{bytes, mime_type}` → `{cid}`. The CID is the hash of the content, so storing the same bytes twice stores one copy |
| `host_blob_get` | `blobs:read` | `{cid}` → `{bytes, mime_type, size}`, or null |
| `host_blob_stat` | `blobs:read` | `{cid}` → `{cid, mime_type, size}`, or null, without transferring the bytes |

### atproto spaces

A plugin declaring `spaces:read` or `spaces:write` can import the matching function below. These imports reach atproto spaces, which are off by default: until an instance turns them on, each import fails with `SPACES_DISABLED`. Each takes one JSON spec and returns the usual `{ok}`/`{error}` envelope. A space is `{uri, id, did, authority_did, creator_did, spaceType, skey, display_name, description, read_policy, write_policy, app_access, config, revision, created_at, updated_at}`; a member is `{did, access, read, write}`, where `access` is one of `read`, `write`, `read_self`, or `none`; an invite is `{invite_id, token, access, read, write, max_uses, expires_at}`; a record is `{uri, collection, rkey, record, cid, author_did}`.

| Import | Capability | Spec → result |
| --- | --- | --- |
| `host_spaces_info` | `spaces:read` | `{uri}` → the space, or null |
| `host_spaces_query` | `spaces:read` | `{uri, collection?, limit?, cursor?}` → `{records, cursor?}`, `cursor` absent on the last page |
| `host_spaces_members` | `spaces:read` | `{uri}` → array of members |
| `host_spaces_access` | `spaces:read` | `{uri, did}` → the DID's access, or null if they aren't a member or the space does not exist |
| `host_spaces_create` | `spaces:write` | `{spaceType, skey, display_name?, description?, read_policy?, write_policy?, app_access?, config?}` → the space |
| `host_spaces_accept_invite` | `spaces:write` | `{token}` → the space |
| `host_spaces_write_record` | `spaces:write` | `{uri, collection, record}` → `{uri, cid}` |
| `host_spaces_put_record` | `spaces:write` | `{uri, collection, rkey, record, swap_cid?}` → `{uri, cid}` |
| `host_spaces_delete_record` | `spaces:write` | `{uri, collection, rkey, swap_cid?}` → nothing |
| `host_spaces_add_member` | `spaces:write` | `{uri, did, access?, read?, write?, is_delegation?}` → the member |
| `host_spaces_set_member` | `spaces:write` | `{uri, did, access?, read?, write?, is_delegation?}` → the member, upserting rather than raising `CONFLICT` on an existing one |
| `host_spaces_remove_member` | `spaces:write` | `{uri, did}` → nothing |
| `host_spaces_update` | `spaces:write` | `{uri, display_name?, description?, read_policy?, write_policy?, app_access?, config?}` → the space |
| `host_spaces_delete` | `spaces:write` | `{uri}` → nothing |
| `host_spaces_create_invite` | `spaces:write` | `{uri, access?, read?, write?, max_uses?, expires_at?}` → the invite |

`spaces:read` needs no caller and enforces no space's read policy, which is why it's High rather than Medium, and its capability description says what it reaches. Every `spaces:write` import acts as `ctx.caller_did` and fails with `BAD_INPUT` when the call has none. A write against a space whose repo has migrated to the member's own PDS then uses that member's session and fails with `NOT_AUTHORIZED` if they have none. On `host_spaces_update`, a key absent from the spec leaves that field unchanged, `false` clears `display_name` or `description`, and a string sets it; `read_policy`, `write_policy`, `app_access`, and `config` replace whole when present.

The three imports that take access take it either as the `read`/`write` pair or as the `access` word, never both. Half a pair is refused too, because defaulting the missing half would grant or withdraw access the caller never asked for. The word cannot express write without read, so a member or invite that needs that combination names both booleans. A member and an invite are reported back with both: the pair, and the nearest word for it.

Errors reaching the guest: `SPACES_DISABLED` (the `spaces_enabled` feature flag is off), `NOT_FOUND`, `NOT_AUTHORIZED`, `CONFLICT`, `PDS_ERROR`, `BAD_INPUT`, `HOST_ERROR`, and `FORBIDDEN`.

#### Spaces on other hosts

The imports above reach spaces this instance hosts. The imports below reach spaces that live anywhere else, such as a group's spaces on its group host. They act as the script's caller and need the caller's session, so they fail with `NO_SESSION` from a script that has none. A signed-in caller's query has one, for reads only.

| Import | Capability | Spec → result |
| --- | --- | --- |
| `host_caller_spaces_list` | `spaces:read` | `{space_type?, space_did?, limit?, cursor?}` → the `com.atproto.space.listSpaces` answer from the caller's own PDS: the spaces they belong to |
| `host_caller_space_get_record` | `spaces:read` | `{space, repo, collection, rkey}` → the `com.atproto.space.getRecord` answer, or null when there is no such record |
| `host_caller_space_get_blob` | `spaces:read` | `{space, repo, cid}` → `{bytes, mime_type, size}` from `com.atproto.space.getBlob`, or null when there is no such blob. Only PNG, JPEG, GIF, WebP, and AVIF images of up to 1 MiB, checked against `cid`. Counts against the HTTP request and transfer budget |
| `host_caller_space_list_records` | `spaces:read` | `{space, repo, collection, limit?, cursor?}` → the `com.atproto.space.listRecords` answer |
| `host_caller_space_list_writers` | `spaces:read` | `{space, limit?, cursor?}` → the `com.atproto.space.listWriters` answer from the space's host: the repos in the space and each one's latest revision |
| `host_caller_space_create_record` | `spaces:write` | `{space, collection, rkey?, record, validate?}` → `{uri, cid}` |
| `host_caller_space_put_record` | `spaces:write` | `{space, collection, rkey, record, validate?}` → `{uri, cid}` |
| `host_caller_space_delete_record` | `spaces:write` | `{space, collection, rkey}` → the PDS's answer |

`space` is the space's URI, in either form. `repo` is the DID of the member whose copy of the space holds the records, read from that member's PDS. Answers are passed on as the PDS or host sent them.

To read across a space, list its writers with `host_caller_space_list_writers`, then read each writer's records. `cursor` there is a space revision: pass the last one you saw to get only the repos updated since. A host from before `listWriters` is asked with `listRepos`.

The three writes go to the caller's own PDS, which keeps their repo in the space, and only ever write the caller's own repo. That holds for a script delegated to act for another account too: these writes still go to the caller's repo, not the delegate's. A query's read-only session can't write, and fails with `NO_SESSION`. The app's sign-in must grant a space scope that covers writing the collection, such as `space:com.example.board?authority=*&collection=com.example.post`. A put can create or replace, so its scope must allow both. Where this instance knows the session's scopes, which it does for an app's session, a write without one fails with `NOT_AUTHORIZED` before anything is sent. Otherwise, the PDS refuses it.

To read a space, HappyView asks the caller's PDS for a delegation token. It trades that token at the space's host for a space credential, attesting as this instance's OAuth client, and signs each read with the key the credential is bound to. That only works when the app's sign-in grants a space scope covering the space, such as `space:org.atgrp.members?authority=*`. Without one, the caller's PDS refuses and the import fails with `NOT_AUTHORIZED`. A credential is kept for at most five minutes, and only for the caller, session, and space it was issued for. Records aren't cached, so a member who loses access loses it on the next read.

These imports aren't gated by the `spaces_enabled` feature flag, since they don't use this instance's own spaces. Errors reaching the guest: `NO_SESSION`, `NOT_AUTHORIZED` (not a member, or the sign-in doesn't grant the space or the write), `NOT_FOUND` (no such space, or a DID that doesn't resolve), `BAD_INPUT` (a URI that doesn't name a space by DID), `PDS_ERROR` (any other refusal from the PDS or host), `HOST_ERROR`, and `FORBIDDEN`.

### Using a library from a script

In Lua, `require(namespace)` loads an installed library. Each `function` export becomes a Lua function that blocks until the library answers, and each `constructor` export becomes a function returning a chainable object:

```lua
local db = require("happyview.db")

function handle(input, ctx)
  local page = db.records("app.bsky.feed.post")
    :where("author", "=", "did:plc:abc")
    :sort("createdAt", "desc")
    :limit(20)
    :run()

  -- each entry is an envelope; the post itself is entry.record
  return page.records
end
```

In JavaScript and TypeScript, `import` loads it, and every call that sends a request returns a promise:

```js
import db from "happyview.db";

export default async function handle(input, ctx) {
  const page = await db.records("app.bsky.feed.post")
    .where("author", "=", "did:plc:abc")
    .sort("createdAt", "desc")
    .limit(20)
    .run();

  // each entry is an envelope; the post itself is entry.record
  return page.records;
}
```

`where`, `sort`, and `limit` are lazy: each returns the same object, which is why they chain. `run` is immediate: it makes the library call and returns the result. See the library's own README for its full set of methods, such as `happyview-db`'s for this example.

A script resolves `namespace` against every installed `library` plugin's manifest `namespace` (or `id`, if `namespace` is unset). In Lua, requiring a name with no matching installed library plugin fails with:

```
module '<name>' not found -- is the '<name>' library plugin installed?
```

In Lua, an empty table argument (`{}`) is encoded as a JSON object, the same convention as `internal.json`'s `encode`. Pass it through `json.to_array({})` to send an empty JSON array instead.

### Using the SDK

The `happyview-plugin-sdk` crate (`crates/happyview-plugin-sdk` in the HappyView repo) provides the allocator, the packed-`i64` calling convention, the JSON envelope, and the `env` host imports, so a plugin doesn't implement them behind `extern "C"`. It is the plugin crate's only dependency.

- `library_plugin! { info: ..., surface: ..., call: ... }` generates the five ABI exports (`alloc`, `dealloc`, `plugin_info`, `get_api_surface`, `call`) from a `PluginInfo`, an `ApiSurface`-returning function, and a dispatch function. The `export_abi!` macro it builds on is also available directly for lower-level cases. [Plugin SDK](/docs/reference/plugin-sdk#macros) lists the macros for the other plugin types.
- `host::*` gives typed, `Result`-returning wrappers over every host import, such as `host::http_request`, `host::allowed_hosts`, `host::settings`, `host::hook_call`, `host::kv_get`/`kv_set`/`kv_delete`, `host::get_secret`, `host::call_library`, `host::call_library_start`/`call_library_wait_any`, `host::library_surface`, `host::db_query`/`db_execute`, `host::lookup_record`, and `host::log`/`debug`/`info`/`warn`/`error`. A native (non-wasm32) build compiles the whole SDK, so a plugin's own logic is testable with `cargo test`; the host wrappers report `host::HostError::NotWasm` there instead of calling anything.
- Only the imports a plugin actually calls end up in its compiled module; an unused `host::*` wrapper is dropped at link time, so the loader's import check sees exactly what the plugin uses.
- `happyview_plugin_sdk::wire` holds every type that crosses the WASM boundary (`PluginInfo`, `ApiSurface`, `CallInput`, `HttpRequest`/`HttpResponse`, `TokenSet`, and the rest). The host re-exports these rather than redefining them, so the two sides cannot drift. Plugins import them from `happyview_plugin_sdk::{PluginInfo, ...}` or `host::HttpRequest`.

The `happyview-http` plugin (outbound `get`/`post`/`put`/`patch`/`delete`/`head` through `host::http_request`) is the worked example. HappyView's test fixture at `tests/fixtures/sdk_http` is a close copy of it under its own id and namespace, with extra `allowed_hosts`, `settings`, and `hook` exports for the SDK's own tests.

All plugins, including the standard libraries, live in the [plugins repository](https://github.com/happyproto/plugins) and consume `happyview-plugin-sdk` as an ordinary dependency. HappyView itself ships no plugins, only the SDK crate and, for its own tests, some small fixtures.

## Auth plugins

An `auth` plugin links a user's account on another platform through OAuth, OpenID, or an API key, and looks up its profile.

### API endpoints

Apps reach an auth plugin through these public endpoints:

| Endpoint                                | Description                                    |
| --------------------------------------- | ---------------------------------------------- |
| `GET /external-auth/providers`          | List available auth providers                  |
| `GET /external-auth/accounts`           | List user's linked accounts                    |
| `GET /external-auth/{plugin}/authorize` | Start OAuth flow                               |
| `GET /external-auth/{plugin}/callback`  | OAuth callback handler                         |
| `POST /external-auth/{plugin}/unlink`   | Unlink account                                 |
| `POST /external-auth/{plugin}/connect`  | Connect with API key (for `api_key` auth type) |
| `POST /external-auth/{plugin}/refresh`  | Refresh the caller's tokens if they have expired |

`GET /external-auth/{plugin}/authorize?redirect_uri=...` returns `{"authorize_url", "state"}`. After the provider's callback, HappyView sends the user to `redirect_uri` with `auth=success`, or with `auth=error` and a `message`. The `redirect_uri` must be on the instance's own origin, or on an origin the calling app's API client registered: its client URI, a redirect URI, or an allowed origin. A registered loopback origin (`localhost`, `127.0.0.1`, or `[::1]`) matches on any port. Anything else gets a `400`.

`GET /external-auth/accounts` includes each link's `expires_at` (RFC 3339, or `null` for a token that never expires).

`POST /external-auth/{plugin}/refresh` returns `{"refreshed": bool, "expires_at": string|null}`. Tokens are never returned. It answers `404` when the caller has no link to that plugin, and `502` when the plugin's `refresh_tokens` call fails. It answers `409` when the token has expired and the provider issued no refresh token, so the account must be relinked.

The admin endpoints that install and manage plugins are in the [Plugins admin API](/docs/reference/admin/plugins).

### Plugin exports

An `auth` plugin must export these functions:

| Export              | Signature                     | Description                  |
| ------------------- | ----------------------------- | ---------------------------- |
| `alloc`             | `(size: u32) -> u32`          | Allocate memory              |
| `dealloc`           | `(ptr: u32, size: u32)`       | Deallocate memory            |
| `plugin_info`       | `() -> i64`                   | Plugin metadata              |
| `get_authorize_url` | `(ptr: u32, len: u32) -> i64` | Generate OAuth authorize URL |
| `handle_callback`   | `(ptr: u32, len: u32) -> i64` | Handle OAuth callback        |
| `refresh_tokens`    | `(ptr: u32, len: u32) -> i64` | Refresh expired tokens       |
| `get_profile`       | `(ptr: u32, len: u32) -> i64` | Get external profile info    |

The host calls `refresh_tokens` on demand, when a stored token is within 60 seconds of its `expires_at`. A token stored without an expiry is never refreshed. The response may omit `refresh_token`; the host then keeps the previous one.

## Next steps

- [Plugin SDK](/docs/reference/plugin-sdk): the manifest, capabilities, limits, and publishing
- [Official plugins repository](https://github.com/happyproto/plugins): ready-to-use plugins
- [Plugins guide](/docs/guides/plugins): install and configure plugins
- [API keys](/docs/guides/api-keys): authenticate programmatic access to admin endpoints
- [Permissions](/docs/guides/permissions): configure operator access to plugin management
