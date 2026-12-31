---
title: "Templates"
description: "Admin API endpoints for installing, upgrading, and removing a template in the deployed project."
---

:::note
Pending: [happyview#705](https://github.com/gamesgamesgamesgamesgames/happyview/pull/705), and [happyview#716](https://github.com/gamesgamesgamesgamesgames/happyview/pull/716) for registry references and `HAPPYVIEW_DEFAULT_TEMPLATES`.
:::

A template is a versioned piece of a project: lexicons, scripts, jobs, and the `happyview.toml` settings for them, published as a tar.gz package. Installing one merges its files into the deployed project. HappyView records each install, upgrade, and removal as one revision of the project with origin `template`, and builds and serves it as it does a [deploy](/docs/reference/admin/project). An instance with no deployed project gets its first one this way.

```sh
# All examples assume $TOKEN is an API key (hv_...)
AUTH="Authorization: Bearer $TOKEN"
```

Every endpoint needs `project:deploy`. An install also needs:

- `lexicons:create` when the template bundles or declares lexicons
- `plugins:create` when a plugin it needs isn't installed
- `backfill:create` when a backfill is chosen, or when the install would start one
- `script-variables:create` when a variable is stored

An instance started with `HAPPYVIEW_PROJECT` answers `409` on every endpoint: its project is changed by editing the files on disk.

The revision counts as [drift](/docs/reference/admin/project#dashboard-edits-and-drift): a later `hpy happyview deploy` that doesn't carry it is refused with `409 ProjectDrift`. Run `hpy happyview sync` first to bring it into the local project.

## The package

```text
template.toml        the manifest
happyview.toml       the settings it adds
src/                 the files it installs
tests/               its tests; never installed
README.md            shown in the preview
```

`happyview template check <package>` validates a package and builds it; see [the CLI reference](/docs/reference/cli#happyview-template).

`template.toml`:

```toml
[template]
id = "bookmarks"                   # 1 to 64 of a-z, 0-9, and -
name = "Bookmarks"
version = "1.0.0"
license = "MIT"
happyview = ">=3.0.0-beta.60"      # the HappyView versions it installs on

[requires.interpreters]
happyview-lua = { did = "did:plc:mo7vq4jbioxwafy5zkcc3eux", version = ">=0.1.0" }

[variables.BOOKMARKS_SCOPE]
description = "Which accounts to index."
default = "all"
required = true

[clients]
scopes = ["include:community.lexicon.bookmarks.authFull"]

[backfill."community.lexicon.bookmarks.bookmark"]
note = "Indexes every bookmark on the network."
```

`[backfill."<nsid>"]` offers the operator a backfill choice for that lexicon. Its default is the fragment's `[lexicons."<nsid>"] backfill`, or off when the fragment doesn't set one. For a network lexicon, the choice applies when the install first tracks it: the backfill starts then, as it does for a network lexicon added in the dashboard. A network lexicon the instance already tracks keeps its settings, and no backfill starts.

The package's `happyview.toml` may set only `[lexicons]`, `[scripts]`, `[network_lexicons]`, `[labels]`, `[jobs]`, and `[caches]`. Its files go under `src/lexicons/`, `src/jobs/`, `src/labels/`, `src/hooks/`, `src/identity/`, `src/account/`, `src/repo/`, or `src/lib/templates/<id>/`.

## Installed templates

An installed template is recorded in the project's `happyview.toml`:

```toml
[templates.bookmarks]
version = "1.0.0"
url = "https://example.com/bookmarks-1.0.0.tar.gz"
sha256 = "9f2c…"
network_lexicons = ["community.lexicon.bookmarks.bookmark"]
labels = ["did:plc:ar7c4by46qjdydhdevvrndac"]
detached = ["src/lexicons/community/lexicon/bookmarks/bookmark.json"]
```

A template installed from the registry records its publisher, project, channel, and package CID in place of `url`:

```toml
[templates.bookmarks]
did = "did:plc:mo7vq4jbioxwafy5zkcc3eux"
name = "bookmarks"
version = "1.0.0"
channel = "latest"
cid = "bafkrei…"
sha256 = "9f2c…"
```

`network_lexicons` and `labels` list the `[network_lexicons] include` and `[labels] subscribe` entries the template added. An entry the project had before the install isn't listed, and stays when the template goes. A file in `detached` was kept against the template: it is an ordinary project file, and upgrades skip it.

## List installed templates

```
GET /admin/templates
```

**Response**: `200 OK`

```json
[
  {
    "id": "bookmarks",
    "version": "1.0.0",
    "sha256": "9f2c…",
    "url": "https://example.com/bookmarks-1.0.0.tar.gz",
    "detached": []
  }
]
```

A registry install lists `did`, `name`, `channel`, and `cid` in place of `url`.

## Preview an install or upgrade

```
POST /admin/templates/preview
```

```json
{ "url": "https://example.com/bookmarks-1.0.0.tar.gz", "sha256": "9f2c…" }
```

`sha256` is optional. When given, a package with another hash is refused with `400`. When the template is already installed, the preview is of an upgrade to this package.

A template published to the registry is named by its project instead, with a `version` or a `channel` (`latest` when neither is given):

```json
{ "registry": { "did": "did:plc:mo7vq4jbioxwafy5zkcc3eux", "name": "bookmarks", "channel": "latest" } }
```

Send `url` or `registry`, not both; `sha256` goes only with `url`. HappyView resolves the version through the registry and refuses one its publisher marked uninstallable, one the registry doesn't hold, or one flagged as suspect. It fetches the package from the registry by the blob CID the version names and refuses bytes that don't match that CID. The package must be the named template (its `id` is the project name) at the named version.

**Response**: `200 OK`

| Field | Description |
| --- | --- |
| `id`, `name`, `version`, `sha256`, `url`, `happyview` | The package. A registry install has `registry` in place of `url`: `did`, `name`, `version`, `channel` (when resolved through one), `version_uri`, and the package `cid` |
| `step` | `install` or `upgrade` |
| `installed_version` | On an upgrade, the version installed now |
| `plugins` | Each plugin the template needs: `kind`, `name`, `did`, `requirement`, and `status`, which is `satisfied`, `install`, or `update`. An `install` carries the plugin's own [preview](/docs/reference/admin/plugins), whose `preview_digest` and accepted capabilities the install sends back |
| `files` | Each file and what happens to it: `added`, `updated`, `removed`, `adopted` (already there as the template has it), `shared` (another template has the same file), `kept`, or `detached` |
| `conflicts` | Each file that needs a choice, with `path`, `reason`, `choices`, and for a lexicon the compatibility diff's `changes` |
| `breaking` | On an upgrade, each lexicon that changes incompatibly, with `changes` and how many `records` it holds |
| `network_lexicons_added`, `network_lexicons_removed` | NSIDs added to or dropped from `[network_lexicons] include` |
| `settings_kept` | Each `happyview.toml` setting where the project's own value stays over the template's, such as `[lexicons."community.lexicon.bookmarks.bookmark"] backfill` |
| `source_changed_from` | On an upgrade from a different source than the installed one, the installed source: its URL, or `<did>/<name>` for a registry install |
| `unreadable_templates` | Other installed templates whose package couldn't be read. Files shared with them can't be told apart, so a removal keeps every file it would delete |
| `backfill` | Each lexicon whose backfill can be chosen, with its `default` and the manifest's `note` |
| `build` | The bundle dry run: `changes`, `backfills`, `warnings`, and `problems`, as a [deploy](/docs/reference/admin/project#deploy-a-project) reports them. `backfills` includes each network lexicon the install would first track with `backfill = true`. `deferred` is `true` when a plugin the template needs isn't installed yet, and the build waits for the install |
| `variables` | Each variable, with `description`, `default`, `required`, and whether it is `set` already |
| `client_scopes` | The scopes an API client should request for the template's procedures |
| `readme` | The package's README |
| `preview_digest` | Sent back with the install, which is refused if anything above changed |

Conflict `reason`s:

| `reason` | When | `choices` |
| --- | --- | --- |
| `differs` | The project has a different file at the template's path | `keep`, `replace`; only `keep` while another installed template's package can't be read, since the file may be its |
| `other_template` | Another installed template has a different file at this path | `keep` |
| `changed_on_both` | On an upgrade, the operator and the new version both changed the file | `keep`, `replace` |
| `changed_but_removed` | The operator changed a file the new version removes | `keep`, `remove` |
| `removed_but_changed` | The operator removed a file the new version changes | `keep`, `replace` |
| `manual_lexicon` | A dashboard lexicon has the template's NSID; the template's file would answer in its place | `keep`, `replace` |
| `network_lexicon` | The NSID's authority publishes it here, so the template can't bundle it | `keep` |
| `manual_script` | A dashboard script has the same trigger; the template's file would answer in its place | `keep`, `replace` |
| `changed_on_remove` | On a removal, the operator changed the file | `keep`, `remove` |
| `lexicon_on_remove` | On a removal, the file is a lexicon, whose records stay either way | `keep`, `remove` |

`keep` leaves the instance's copy and lists the file in `detached`. `replace` takes the template's.

Lexicons and scripts compare by content: a lexicon the compatibility diff calls identical or equivalent is adopted rather than a conflict.

A template lexicon that an installed plugin relies on is checked against the plugin's copy. If the plugin couldn't use the template's copy, the install is refused with `409 LexiconClaimed`, naming the plugins. The check runs again after the install adds the plugins it needs, so their copies count too.

## Install or upgrade a template

```
POST /admin/templates
```

```json
{
  "url": "https://example.com/bookmarks-1.0.0.tar.gz",
  "preview_digest": "c1d0…",
  "plugins": {
    "happyview-lua": { "preview_digest": "77ab…", "accepted_capabilities": [] }
  },
  "variables": { "BOOKMARKS_SCOPE": "all" },
  "backfill": { "community.lexicon.bookmarks.bookmark": false },
  "resolutions": { "src/lexicons/community/lexicon/bookmarks/bookmark.json": "keep" },
  "accept_breaking": false
}
```

| Field | Description |
| --- | --- |
| `url`, `sha256`, `registry` | As for the preview |
| `preview_digest` | The preview's |
| `plugins` | For each plugin the preview would install, by name, its preview's `preview_digest` and the consent fields of [adding a plugin](/docs/reference/admin/plugins) |
| `variables` | Values for the template's variables. A required variable with no default that isn't set already must be given. Unset variables with a default get the default |
| `backfill` | Backfill choices by NSID, written to `[lexicons."<nsid>"] backfill`. A network lexicon's choice starts its backfill when the install first tracks it |
| `resolutions` | A choice for every conflict, by path |
| `accept_breaking` | Confirms an upgrade whose `breaking` lexicons hold records, which may no longer validate |

The steps run in this order:

1. The preview is worked out again and compared with `preview_digest`.
2. Missing plugins are installed one by one, through the plugin install.
3. The package is stored, so a later upgrade or removal can compare against it.
4. The project is revised, built, and served in one atomic swap. The plugins are named in `[interpreters]` and `[libraries]`.
5. Variables are stored.

If a plugin install fails, the template isn't installed and the plugins installed before it stay; the message names them. If the build fails, the answer is `422 InvalidProject`, as for a deploy, and the project is unchanged. A refusal after the plugins were installed names the plugins that stay. A variable that can't be stored is listed in `unset_variables`; the template is installed.

**Response**: `200 OK`

```json
{
  "id": "bookmarks",
  "version": "1.0.0",
  "step": "install",
  "sha256": "4b1e…",
  "files": [{ "path": "src/lexicons/community/lexicon/bookmarks/bookmark.json", "action": "added" }],
  "network_lexicons_added": [],
  "network_lexicons_removed": [],
  "changes": { "lexicons": { "added": ["community.lexicon.bookmarks.bookmark"], "changed": [], "removed": [] } },
  "backfills": [],
  "warnings": [],
  "installed_plugins": [],
  "unset_variables": []
}
```

`sha256` is the new project bundle's.

### Errors

| Status | When |
| --- | --- |
| 400 | The package can't be fetched, doesn't match `sha256`, isn't a valid template, or needs another HappyView version; a registry version may not be installed, or its package is another template or version; a variable or backfill names something the template doesn't have; a required variable is missing |
| 403 | The caller lacks a permission the install needs |
| 404 | The registry has no such template version, or none on the channel |
| 409 | The preview is out of date; a conflict has no resolution; a plugin needs an update first; `accept_breaking` is needed; a plugin install failed; `LexiconClaimed`: a plugin relies on a lexicon the template would replace; the instance serves `HAPPYVIEW_PROJECT` |
| 422 | `InvalidProject`: the project wouldn't build |
| 502 | The registry can't be reached, answers for another project, or serves a package that doesn't match its CID; a plugin the template needs can't be resolved in its registry |

A plugin installed at a version that doesn't meet the template's requirement isn't updated by the install: update it on the Plugins page first.

## Remove a template

```
DELETE /admin/templates/{id}?dry_run=true
```

```json
{
  "resolutions": { "src/lexicons/community/lexicon/bookmarks/bookmark.json": "remove" },
  "keep_files": false,
  "variables": ["BOOKMARKS_SCOPE"]
}
```

The body is optional. With `dry_run=true`, the answer lists what would happen and nothing changes.

- Files the operator didn't change are removed. Files another installed template shares stay.
- A file the operator changed, and every lexicon file, needs a choice in `resolutions`: `keep` turns it into an ordinary project file, `remove` takes it out. Records stay either way.
- A lexicon file that's kept keeps its `[lexicons."<nsid>"]` settings. A removed one loses them.
- The `[network_lexicons] include` and `[labels] subscribe` entries listed in the template's `[templates]` entry are dropped, unless another installed template declares them; then they pass to that template's entry, and go when it does. Entries the project had before the install stay. A dropped network lexicon stays as a dashboard network row.
- If another installed template's package can't be read, every file the removal would delete is kept instead, and the answer lists the template in `unreadable_templates`, on a dry run and after the removal.
- `keep_files: true` keeps every file as an ordinary project file and takes out only the `[templates]` entry.
- A removal that keeps or removes a lexicon file needs `lexicons:create`.
- `variables` lists the template's variables to delete, which needs `script-variables:delete`.

Plugins are never removed. `removable_plugins` lists the ones the template needed that no other installed template needs.

**Response**: `200 OK`, with `files`, `conflicts` (on a dry run), `network_lexicons_removed`, `unreadable_templates`, `removable_plugins`, and, after a removal, the new bundle's `sha256`, `changes`, and `warnings`.

A removal with an unsettled conflict answers `409`, naming each. A template that isn't installed answers `404`.

## Default templates

`HAPPYVIEW_DEFAULT_TEMPLATES` lists templates a new instance starts with, separated by commas, each a URL or a registry reference: `<did-or-handle>/<template id>@<version|channel>`, or the at:// URI of a `software.release.version` record. HappyView installs them in the background on the first boot whose value lists them, after `HAPPYVIEW_DEFAULT_PLUGINS`.

- Each source is installed once, ever, and recorded under the instance setting `default_templates.applied`. A template an operator later removes stays removed.
- A source is recorded once its template is installed and its variables' defaults are stored. One that fails isn't recorded, and the next boot tries it again.
- A template already installed under the same id isn't upgraded. On the first boot that names it, any of its variables still unset get their defaults, and the source is recorded.
- Naming a template is consent to it. It is consent to a plugin the template would install only when `HAPPYVIEW_DEFAULT_PLUGINS` names that plugin by a registry reference to the same publisher and project. A template that would install any other plugin isn't installed; the log names the plugins, and the next boot tries again. List those plugins in `HAPPYVIEW_DEFAULT_PLUGINS` by DID, with a pinned version, such as `did:plc:mo7vq4jbioxwafy5zkcc3eux/happyview-lua@0.3.0`, so the plugin a template installs is the one the operator consented to.
- The template's defaults stand: its backfills, and its variables' default values. There are no conflict resolutions, so a template that conflicts with the project isn't installed. Required variables with no default are left for the operator to set.
- An instance started with `HAPPYVIEW_PROJECT` installs none of them.
