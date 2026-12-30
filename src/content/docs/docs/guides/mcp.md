---
title: Manage an instance with agents
description: Let an AI agent read and administer your HappyView instance through the HappyView MCP server, signed in as you or with an admin API key.
---

The HappyView MCP server, [`@happyview/mcp`](https://www.npmjs.com/package/@happyview/mcp), lets an agent such as Claude Code administer one HappyView instance through the [Model Context Protocol](https://modelcontextprotocol.io). The agent can read the instance's lexicons, records, scripts, plugins, jobs, backfills, dead letters, event log, and metrics, and, when you allow it, change them.

Use it to ask questions about a running instance in plain language, to triage failures, or to make small changes without opening the dashboard. For changes you want to keep, edit your project and [deploy it with `hpy`](/docs/getting-started/deploying) instead.

The server talks to the instance's [admin API](/docs/reference/admin/admin-api), either as you, after you sign in with your atproto account, or with an [admin API key](/docs/guides/api-keys). Its source is in the [happyview-mcp repository](https://github.com/happyproto/happyview-mcp).

:::tip[On HappyProto?]
If your instance is a HappyProto project, use the [HappyProto MCP server](https://happyproto.at/docs/mcp/) instead. It offers every tool on this page for each of your projects, without an API key per instance.
:::

## Requirements

- Node.js 22.20 or later in the 22 line, 24.12 or later in the 24 line, or 25 and up. The server runs with `npx`, so there's nothing else to install.
- To sign in with your account, HappyView 3.0.0-beta.53 or later, which has the MCP server's API client built in. On an older instance, use an API key.

## Sign in as yourself

Sign in once, in a terminal, with the account you use on the instance:

```sh
npx -y @happyview/mcp login alice.example.com --url https://happyview.example.com
```

Your browser opens your PDS's sign-in page. After you approve, the session is kept in your OS keychain or, where there's no keychain, in a file under `~/.config/happyview-mcp` that only you can read. `--no-browser` prints the sign-in URL instead of opening it.

Then add the server to your MCP client. For Claude Code, run:

```sh
claude mcp add happyview -- npx -y @happyview/mcp --url https://happyview.example.com
```

The agent acts with your own [permissions](/docs/guides/permissions) on the instance, no more. `npx -y @happyview/mcp status --url <url>` says who's signed in, and `logout` ends the session. If you sign in again while the server runs, it switches to the new session at its next refused call.

## Use an API key

An API key limits the agent to the permissions you give the key, so it's the way to give an agent the least access, and it suits CI. [Create an admin API key](/docs/guides/api-keys#creating-a-key) with only the permissions the agent needs. When `HAPPYVIEW_API_KEY` is set, the server uses it instead of any stored session. For Claude Code, run:

```sh
claude mcp add happyview \
  --env HAPPYVIEW_URL=https://happyview.example.com \
  --env HAPPYVIEW_API_KEY=hv_… \
  -- npx -y @happyview/mcp
```

For clients configured with JSON, add this to the client's MCP settings:

```json
{
  "mcpServers": {
    "happyview": {
      "command": "npx",
      "args": ["-y", "@happyview/mcp"],
      "env": {
        "HAPPYVIEW_URL": "https://happyview.example.com",
        "HAPPYVIEW_API_KEY": "hv_…"
      }
    }
  }
}
```

`HPY_HV_URL` and `HPY_HV_API_KEY`, the variables `hpy` reads, work too.

## Choose what the agent may do

The server sorts its tools into three tiers. By default it offers only reads. Two flags, added after the package name, offer more:

| Flag | Adds | Use it when |
| --- | --- | --- |
| (none) | Reads of everything the server covers. | You want answers and diagnosis, with no way for the agent to change anything. |
| `--allow-writes` | Changes that can be undone or only start work: saving lexicons, following network lexicons, reloading plugins, starting backfills, pausing, resuming, or cancelling jobs, and retrying one dead letter. | You want the agent to fix things it finds, within limits you can reverse. |
| `--allow-destructive` | Changes that can't be undone, and changes to code the instance runs: saving and deleting scripts, deleting lexicons, records, collections, and plugins, unfollowing network lexicons, installing plugins, retrying every dead letter at once, dismissing dead letters, and purging the event log. Implies `--allow-writes`. | You're working with the agent on the instance and will review each change. |

Tools outside the tiers you allow aren't offered at all. Your permissions, or the key's, still apply on top: a key without `records:delete` can't delete records whatever the flags say.

Every destructive tool asks you first, through your MCP client's own prompt. Saving a script shows the change to its source, and installing a plugin shows the capabilities, collections, hosts, and lexicons it asks for. If you decline, or the client can't ask, nothing changes. If your client can't show these prompts, `--confirm-in-chat` lets destructive tools answer with a preview and a one-time token instead. The agent can send that token back without asking you, so use it only with an agent you trust to show you the preview and wait.

When the instance serves a project deployed with `hpy`, changes to lexicons, scripts, and plugins become drift that the next deploy undoes. Those tools say so, and destructive ones say it before they run.

`--audit-log <path>` appends one JSON line per write or destructive call, naming the tool, the instance, and the outcome, without argument values.

## What the agent can reach

| Area | Reads | Writes | Destructive |
| --- | --- | --- | --- |
| Instance | `instance_overview`, `instance_project_get`, `settings_list`, `metrics_get`, `labelers_list`, `spaces_list`, `space_get` | | |
| Lexicons | `lexicons_list`, `lexicon_get`, `network_lexicons_list` | `lexicon_put`, `network_lexicon_add` | `lexicon_delete`, `network_lexicon_remove` |
| Records | `records_list` | | `record_delete`, `collection_delete` |
| Scripts | `scripts_list`, `script_get`, `script_languages`, `script_variables_list` | | `script_put`, `script_delete` |
| Plugins | `plugins_list`, `plugins_available` | `plugin_reload` | `plugin_install`, `plugin_remove` |
| Jobs and backfills | `jobs_list`, `job_get`, `job_logs`, `backfill_get` | `backfill_start`, `job_control` | |
| Dead letters | `dead_letters_list`, `dead_letter_get` | `dead_letter_retry` | `dead_letters_retry_all`, `dead_letter_dismiss` |
| Event log | `events_list` | | `events_purge` |

The server also has two prompts, `diagnose_instance` and `review_dead_letters`, which look things over and suggest fixes without changing anything. It offers lexicon schemas and script sources as resources (`happyview://lexicons/{nsid}` and `happyview://scripts/{id}`) that you can attach to a conversation.

It never shows or sets secrets: script variable values, plugin secrets, and API keys stay out of the conversation. It doesn't manage users, API keys, API clients, domains, or identity, and it doesn't deploy projects.

## Example prompts

With only reads allowed, you might ask:

> Check the health of my HappyView instance. Are any jobs failing, and what's causing the dead letters from the last day?

With `--allow-writes`, the agent can act on what it finds:

> The backfill for `com.example.post` stalled. Find out why, and if it's safe, cancel it and start a new one.

## Next steps

- [Permissions](/docs/guides/permissions) explains what each permission covers, for choosing an API key's.
- [Dead letters](/docs/reference/admin/dead-letters) and [backfill](/docs/guides/backfill) cover what the agent is looking at when it triages.
- The [README](https://github.com/happyproto/happyview-mcp#readme) covers running the server from a checkout and using its tools as a library.
