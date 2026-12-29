---
title: "Jobs"
description: "Admin API endpoints for listing, cancelling, pausing, and resuming background jobs, reading their logs, and scheduling recurring jobs."
---

Admin API endpoints for managing background jobs. For a conceptual overview, see [Background jobs](/docs/getting-started/background-jobs).

## List jobs

```http
GET /admin/jobs
```

Returns a paginated list of jobs, newest first.

**Query parameters:**

| Parameter | Type   | Description                                                                           |
| --------- | ------ | ------------------------------------------------------------------------------------- |
| `status`  | string | Filter by status: `pending`, `running`, `pausing`, `paused`, `cancelling`, `cancelled`, `completed`, or `failed` |
| `type`    | string | Only jobs of this type, such as `happyview.delete-collection`, or `happyview.backfill` for backfills (with `include=backfills`) |
| `q`       | string | Only jobs whose id, type, or error contains this text, ignoring case |
| `sort`    | string | `created_at`, the only order available |
| `dir`     | string | `desc` (newest first, the default) or `asc` |
| `include` | string | `backfills` lists backfills among the jobs. Needs `backfill:read`. |
| `limit`   | number | Maximum number of results, 1 to 100 (default: 50)                                     |
| `cursor`  | string | The `cursor` from a previous response                                                 |

**Permission:** `jobs:read`

**Response:**

```json
{
  "jobs": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "job_type": "export",
      "status": "completed",
      "input": { "collection": "xyz.statusphere.status" },
      "progress": { "processed": 1500 },
      "result": { "processed": 1500 },
      "error": null,
      "created_by": "did:plc:abc123",
      "inherit_auth": false,
      "api_client_id": null,
      "dpop_key_id": null,
      "attempt": 1,
      "retries": 0,
      "max_retries": 0,
      "not_before": null,
      "schedule_id": null,
      "started_at": "2026-07-01T12:00:05+00:00",
      "completed_at": "2026-07-01T12:02:30+00:00",
      "created_at": "2026-07-01T12:00:00+00:00"
    }
  ],
  "cursor": "2026-07-01T12:00:00+00:00~550e8400-e29b-41d4-a716-446655440000"
}
```

`cursor` names the last job when there are more, and is `null` otherwise. Pass it back unchanged, URL-encoded, to get the next page in the same order. A `status` that names no status returns an empty list. An unknown `sort`, `dir`, `include`, or `fields` gets a `400`.

### Progress summary

Every job in the list, and `GET /admin/jobs/{id}`, also has `progress_summary`: its progress in one shape for every kind of job, or `null` when the job reports nothing it can show. `progress` stays the raw value the job wrote.

```json
{
  "processed": 4100000,
  "total": 6400000,
  "total_is_estimate": false,
  "unit": "repos",
  "stage": "scanning_repos",
  "records_seen": 912000,
  "records_written": 0,
  "rate_per_s": 850.4,
  "eta_s": 2704.6
}
```

| Field | Description |
| --- | --- |
| `processed`, `total` | How far the job has got, in `unit`s. `total` is `null` when unknown. |
| `total_is_estimate` | `true` when `total` is an estimate rather than an exact count, so `processed` can end above or below it. A backfill run by an external record store that counts records against its own estimate sets it. Always present; `false` unless the job says otherwise. |
| `unit` | `repos`, `records`, `events`, `accounts`, or a script job's own. |
| `stage` | What the job is doing now. |
| `records_seen` | Records the job has handled, whether or not they changed anything. |
| `records_written` | Records whose write changed what was stored: new, or different. A backfill of a collection you already hold sees many records and writes few. `null` when it can't be told, such as for records an external record store writes itself. |
| `rate_per_s` | `unit`s per second over about the last 30 seconds. |
| `eta_s` | Seconds left at that rate, when there's a `total`. |

A script job gets a summary when its progress uses these field names, `total_is_estimate` included. To poll running jobs cheaply, add `fields=progress`: each job then has only `id`, `job_type`, `status`, and `progress_summary`.

### Backfills in the list

With `include=backfills`, backfills are listed among the jobs by `created_at`, and the cursor pages through both together. `status`, `type`, and `q` apply to them too. Each backfill comes as a job with `job_type` `happyview.backfill`:

- `input` has `collection`, `did`, `scope`, and `source`.
- `progress` has `processed`, `total`, `unit` (`"repos"`), `stage`, and `records`.
- `backfill` is the backfill's full record, as [`GET /admin/backfill/status`](/docs/reference/admin/backfill) lists it.

Pause, resume, and cancel a backfill through its own [backfill routes](/docs/reference/admin/backfill), not `/admin/jobs/{id}`.

## Get job

```http
GET /admin/jobs/{id}
```

Returns a single job by ID.

**Permission:** `jobs:read`

**Response:** Same shape as a single item in the list response.

## Cancel job

```http
POST /admin/jobs/{id}/cancel
```

Request cancellation of a job. If the job is `pending` or `paused`, it's immediately set to `cancelled`. If the job is `running`, it's set to `cancelling`, and the worker stops the job when the script next calls `ctx.job.should_stop()`.

**Permission:** `jobs:manage`

**Response:**

```json
{
  "status": "cancelling"
}
```

**Errors:**

| Status | Condition                                      |
| ------ | ---------------------------------------------- |
| 404    | Job not found                                  |
| 409    | Job is not `pending`, `running`, or `paused` (it is `completed`, `failed`, `cancelled`, `cancelling`, or `pausing`) |
| 409    | The job's status changed while the request ran; reload and try again |

## Pause job

```http
POST /admin/jobs/{id}/pause
```

Request pause of a running job. Sets the status to `pausing`, and the worker pauses the job when the script next calls `ctx.job.should_stop()`.

**Permission:** `jobs:manage`

**Response:**

```json
{
  "status": "pausing"
}
```

**Errors:**

| Status | Condition          |
| ------ | ------------------ |
| 404    | Job not found      |
| 409    | Job is not running |
| 409    | The job's status changed while the request ran; reload and try again |

## Resume job

```http
POST /admin/jobs/{id}/resume
```

Resume a paused job. Sets the status back to `pending` so the worker picks it up again.

**Permission:** `jobs:manage`

**Response:**

```json
{
  "status": "pending"
}
```

**Errors:**

| Status | Condition         |
| ------ | ----------------- |
| 404    | Job not found     |
| 409    | Job is not paused |
| 409    | The job's status changed while the request ran; reload and try again |

## Retry job

```http
POST /admin/jobs/{id}/retry
```

Run a failed job again. The same job goes back to `pending` with its input and progress, and the worker picks it up. Its `error`, `result`, `started_at`, `completed_at`, and `retries` are cleared, so a job with a retry policy gets its full set of retries again. `attempt` keeps counting.

Like a resumed job, a retried one runs from the beginning, so make each step safe to repeat.

Each retry writes a `job.retried` event with who asked for it and the job's last error.

A retried job runs as it was first queued. A job with inherited auth runs again under its creator's session, as a resumed one does. A retried space migration (`happyview.migrate-space-repo`) skips the cooldown and the feature-flag check that apply when a migration is queued, but the run still checks the grant and the PDS's state.

**Permission:** `jobs:manage`

**Response:**

```json
{
  "status": "pending"
}
```

**Errors:**

| Status | Condition         |
| ------ | ----------------- |
| 404    | Job not found     |
| 409    | Job is not failed |
| 409    | Another job with the same dedupe key is pending, running, or paused; the message names it |
| 409    | The job is a space hand-off; start the hand-off again instead |
| 409    | The job's status changed while the request ran; reload and try again |

## Get a job's log

```http
GET /admin/jobs/{id}/logs
```

Returns the lines a job's script logged with `internal.logging`, oldest first. Lines are deleted on the event log's retention (`event_log_retention_days`).

**Query parameters:**

| Parameter | Type   | Description                                       |
| --------- | ------ | ------------------------------------------------- |
| `limit`   | number | Maximum number of lines, 1 to 500 (default: 100)  |
| `cursor`  | string | The `cursor` from a previous response             |

**Permission:** `jobs:read`

**Response:**

```json
{
  "logs": [
    {
      "id": "…",
      "jobId": "550e8400-e29b-41d4-a716-446655440000",
      "level": "info",
      "message": "processing item",
      "createdAt": "2026-07-01T12:00:06+00:00"
    }
  ],
  "cursor": null
}
```

`cursor` is set when there are more lines. A job with no lines, or an id that names no job, returns an empty list.

## Job object

| Field          | Type         | Description                                                                     |
| -------------- | ------------ | ------------------------------------------------------------------------------- |
| `id`           | string       | UUID                                                                            |
| `job_type`     | string       | The type name passed to `jobs.create`                                           |
| `status`       | string       | Current status (see [lifecycle](/docs/getting-started/background-jobs#statuses)) |
| `input`        | object       | Input data passed to `jobs.create`                                              |
| `progress`     | object       | Last progress update from `ctx.job.progress()`                                  |
| `result`       | object\|null | Return value of the script on completion                                        |
| `error`        | string\|null | Error message on failure                                                        |
| `created_by`   | string       | DID of the user or operator who enqueued the job                                |
| `inherit_auth` | boolean      | Whether the job inherits the creator's PDS auth                                 |
| `api_client_id` | string\|null | The API client whose session the job inherited, when it did                    |
| `dpop_key_id`  | string\|null | The DPoP key of the session the job inherited, when it did                     |
| `attempt`      | number       | How many runs of the job have started, including one that lost its worker        |
| `retries`      | number       | How many times a failed run has been retried under the job's retry policy       |
| `max_retries`  | number       | How many retries its policy allows; `0` when it has none                        |
| `not_before`   | number\|null | Epoch milliseconds before which no worker picks the job up: a retry waiting out its backoff |
| `schedule_id`  | string\|null | The [schedule](#job-schedules) that queued the job, if one did                  |
| `started_at`   | string\|null | ISO 8601 timestamp when the worker started executing                            |
| `completed_at` | string\|null | ISO 8601 timestamp when the job finished                                        |
| `created_at`   | string       | ISO 8601 timestamp when the job was enqueued                                    |

## Job schedules

A schedule queues a job of its type each time it comes due. See [Run a job on a schedule](/docs/getting-started/background-jobs#run-a-job-on-a-schedule).

### List schedules

```http
GET /admin/job-schedules
```

**Permission:** `jobs:read`

**Response:** `{ "schedules": [ … ] }`, each a [schedule object](#schedule-object), ordered by job type.

### Get a schedule

```http
GET /admin/job-schedules/{id}
```

**Permission:** `jobs:read`

**Errors:** `404` when there's no schedule with that id.

### Save a schedule

```http
PUT /admin/job-schedules/{id}
```

Creates the schedule, or replaces it. `id` is a name you choose, with the same rules as a job type: 1 to 128 of `a-z`, `0-9`, `.`, `_`, and `-`, starting with a letter or digit. Its next run is worked out from now, so a change takes effect at once.

**Permission:** `jobs:create` and `jobs:manage`

**Body:**

| Field | Type | Description |
| --- | --- | --- |
| `job_type` | string | The type to queue, which a `job.run:<type>` script handles. Not a `happyview.` type. Required |
| `cron` | string | A five-field cron expression (minute, hour, day of month, month, day of week), read in UTC |
| `interval_secs` | number | Seconds between runs, at least 60, counted from when the schedule is saved |
| `input` | object | The input every run gets. Default `{}` |
| `enabled` | boolean | Default `true`. A disabled schedule queues nothing |
| `missed` | string | `run_once` (default) queues one run for everything missed while no instance was running; `skip` queues none |
| `max_retries` | number | Retries for a failed run, 0 to 25. Default `0` |
| `backoff_ms` | number | The first retry's delay, 1000 to 21600000. Default `30000`; each later retry waits twice as long, up to 6 hours |

Give exactly one of `cron` and `interval_secs`.

**Response:** the saved [schedule object](#schedule-object).

**Errors:** `400` for an invalid id, job type, cadence, input, or retry policy. `409` when `happyview.toml` declares the schedule; change it there instead.

### Delete a schedule

```http
DELETE /admin/job-schedules/{id}
```

Jobs the schedule already queued are left alone.

**Permission:** `jobs:manage`

**Response:** `204 No Content`. `404` when there's no schedule with that id. `409` when `happyview.toml` declares the schedule; remove it from the file instead.

### Pause a schedule

```http
POST /admin/job-schedules/{id}/pause
```

Stops the schedule queuing runs. Works on any schedule, including one `happyview.toml` declares. Pausing a paused schedule changes nothing.

**Permission:** `jobs:manage`

**Response:** the [schedule object](#schedule-object), with `enabled: false`. `404` when there's no schedule with that id.

### Resume a schedule

```http
POST /admin/job-schedules/{id}/resume
```

Starts the schedule queuing runs again. Its next run is worked out from now, so runs missed while it was paused aren't queued.

**Permission:** `jobs:manage`

**Response:** the [schedule object](#schedule-object), with `enabled: true`. `404` when there's no schedule with that id.

### Schedule object

```json
{
  "id": "export.nightly",
  "job_type": "export",
  "cron": "0 3 * * *",
  "interval_secs": null,
  "input": { "collection": "xyz.statusphere.status" },
  "enabled": true,
  "missed": "run_once",
  "max_retries": 3,
  "backoff_ms": 60000,
  "next_run_at": 1765335600000,
  "last_job_id": "550e8400-e29b-41d4-a716-446655440000",
  "last_run_at": 1765249200412,
  "created_by": "did:plc:abc123",
  "created_at": "2026-12-09T06:00:00+00:00",
  "updated_at": "2026-12-09T06:00:00+00:00",
  "source": "admin"
}
```

`next_run_at` and `last_run_at` are epoch milliseconds. `last_job_id` is the last job it queued. `source` is `admin` for a schedule saved through this API and `project` for one `happyview.toml` declares; a project schedule's `created_by` is `happyview.toml`.

### How schedules run

Each instance looks for due schedules every 15 seconds. An instance that finds one due moves `next_run_at` on, and only the instance whose update lands queues the run, so instances sharing a database queue each run once.

A run is queued with the schedule's id as its dedupe key. If the schedule's last job is still `pending`, `running`, `pausing`, `paused`, or `cancelling` when the next run comes due, no second job is queued; the schedule moves on to its next time.

## Leases and recovery

A worker that starts a job holds it under a lease. The lease lasts 60 seconds, and the worker renews it every 20 seconds while the job runs. A lease runs out only when its worker has stopped renewing it, for example because its instance restarted, crashed, or hung.

Each instance looks for jobs whose lease has run out when it starts, and again every 60 seconds. It settles each one by status:

| Status | Becomes |
| --- | --- |
| `running` | `pending`, and the job is queued again. On the job's third lost lease it becomes `failed` instead, with the error `the job's worker stopped 3 times before it finished; it is not run again` |
| `cancelling` | `cancelled` |
| `pausing` | `paused` |

Pausing and resuming a job doesn't count as a lost lease. `attempt` counts every run that started, so it does include resumes.

Once a job's lease has run out and the job has been queued again, the old run can't change it: its progress writes and its result are discarded. At the old run's next renewal, `ctx.job.should_stop()` starts returning `true`, and the script is interrupted at its next host call.

### Several instances on one database

Instances that share a database only take over each other's jobs when the lease has run out, so starting one instance leaves the jobs another is running alone.

Each instance checks a lease against its own clock. Renewal leaves 40 seconds of margin, so if two hosts' clocks differ by more than about 40 seconds, one can treat a live lease as expired and run the job a second time. Keep every host's clock synchronised, for example with NTP.

Versions of HappyView from before leases claim jobs without one, and an instance with leases treats a running job that has no lease as stopped and queues it again. During an upgrade, either upgrade every instance at once or wait for running jobs to finish.
