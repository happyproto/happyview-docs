---
title: "Release"
description: "How HappyView releases are cut, nightly or by hand: the CI gate, version numbers, binaries, container images and the SDK packages."
---

HappyView releases are cut by CI. On `beta`, a push no longer releases anything: a release run does, every night or when started by hand, and only for a commit that already passed CI (see [The release gate](#the-release-gate)). `release/v2` still releases on every push that passes its checks. A release gets a version computed from its commit messages, native binaries, container images and a GitHub release, all from the same run, and the GitHub release stays a draft until the binaries and images exist. The release notes are on the [changelog](/docs/changelog), which is generated from the GitHub releases.

Each branch runs the workflow files it carries. The sections from [How a version is chosen](#how-a-version-is-chosen) to [Pull request builds](#pull-request-builds) describe the pipeline on `beta`, the v3 line. [On release/v2](#on-releasev2) lists how the v2 fix line differs.

## Release lines

| Branch | Kind | Tag form | Container tags it moves |
| --- | --- | --- | --- |
| `beta` | Prerelease, v3 | `vX.Y.Z-beta.N` | The version |
| `release/v2` | Stable, 2.17.x only | `v2.17.Z` | The version, `2.17`, `2` and `latest` |
| `main` | Stable | `vX.Y.Z` | None until v3 ships stable. It stays at v2.17.0 |
| `alpha` | Parked and read-only | `vX.Y.Z-alpha.N`, up to `v3.0.0-alpha.67` | None |

Every build is also tagged with its commit's short SHA. A prerelease never moves `<major>.<minor>`, `<major>` or `latest`.

`latest` follows the newest 2.17.x release until v3 ships stable, because `beta` cuts only prereleases. A fix for v2 lands on `beta` first and is cherry-picked into `release/v2`; see [Fix v2 too](/docs/contributing/develop#fix-v2-too). Nothing merges `main` into `beta`.

## Release runs

A release run is a run of `.github/workflows/ci.yml` dispatched with `release` set. It runs none of the checks. It:

1. checks the [release gate](#the-release-gate) for the branch head and for each part it could release: the server and each SDK package;
2. works out what changed since the branch's last `v*` tag;
3. runs semantic-release for each part that changed and passed the gate;
4. if a server version was cut, builds and publishes everything for it in the same run (see [What a release publishes](#what-a-release-publishes)).

A release run ignores the other inputs (`server` and the package boxes), so starting one never forces a version of something that didn't change.

### Every night

The `Nightly release` workflow, `.github/workflows/nightly-release.yml`, starts at 09:23 UTC (03:23 US Central). For `main`, `beta` and `alpha` it:

- skips the branch if its `ci.yml` predates release runs (it lacks the `NIGHTLY_RELEASE_CONTRACT` marker), or if its head already carries a `v*` tag;
- leaves the branch alone while a release run for its head is still running;
- checks the release gate, and starts a release run only if some part changed and passed it;
- waits for the release runs it started.

Its summary has a row per branch. The workflow fails when:
- a branch's push run or a part's tests failed;
- a release run failed or was cancelled;
- a tagged head's GitHub release is still a draft, because its build failed;
- a GitHub API call for a branch failed. The other branches are still handled.

A branch whose push run is still running, was cancelled or is missing, or that has a part with untested changes, is listed as **waiting** and doesn't fail the workflow; the next night tries again. To clear a wait caused by a cancelled push run sooner, re-run that push run from the Actions tab. Once it passes, the next release run (nightly or by hand) releases the change.

GitHub can start scheduled workflows hours late. Nothing in the nightly run depends on the time it starts, so a late run, or a manual run on top of it, releases what is unreleased and nothing twice. A skipped night is caught up the next night, since semantic-release releases every commit since the last tag.

`release/v2` isn't part of it: it releases on push from its own workflow (see [On release/v2](#on-releasev2)).

### By hand

To release a branch now, for an urgent fix:

```sh
gh workflow run ci.yml --ref beta -f release=true
```

In the Actions tab, that is **CI → Run workflow**, with the branch picked and **Release** ticked.

A release run takes about 30 minutes, most of it the native build. It releases only the commit at the branch head, and only once that commit's push run has passed, which takes about 40 minutes after the push. A release run started before then releases nothing and says so in its summary.

For an emergency, `skip_ci_gate` releases without checking the push run:

```sh
gh workflow run ci.yml --ref beta -f release=true -f skip_ci_gate=true
```

## The release gate

A release run releases a branch head only if CI already passed it. The `ci-gate` job, which runs `scripts/release/ci-gate.sh`, checks the push runs of `ci.yml` on that branch, in two steps.

1. **The head's own push run succeeded.** Only the run's overall conclusion counts, so a job its path filter skipped passes only because the run as a whole did.
2. **Each part's code at the head was tested.** The parts are the server and each SDK package, with the paths of its filter in that `ci.yml` and its own release tags. A newer push cancels the older push's run, and the newer run tests only what the newer push changed, so a change can reach a head whose own run skipped that part's tests. Among the push runs for commits since the part's last release tag, the newest one in which all of the part's test jobs ran is the one that counts: those jobs must have passed, and none of the part's paths may have changed between its commit and the head. Only the part's own jobs count, so a `coverage` failure doesn't hold back the server, and a run cancelled partway through counts neither way.

| Gate result | Release run | Nightly run |
| --- | --- | --- |
| passed | releases the parts that passed | starts a release run |
| a part's tests failed | releases the other parts; the run fails | fails |
| the head's push run failed | releases nothing; the run fails | fails |
| the head's push run is running, cancelled or missing | releases nothing | lists the branch as waiting |
| a part changed after its last complete test | releases the other parts | lists the branch as waiting |

The server's test jobs are `unit-tests`, `e2e-tests`, `e2e-tests-sqlite`, `lua-differential`, `frontend`, `playwright`, `lint` and `portability`. Each SDK package's is its `test-<package>` job. An npm version can't be taken back, so a package releases only after its own tests ran green since its last tag.

Once started, a release job is never cancelled.

## How a version is chosen

[semantic-release](https://semantic-release.gitbook.io/) reads the commit messages since the branch's last release and picks the next version: `fix:` gives a patch, `feat:` a minor version, and a breaking change a major one. A push whose commits warrant no release cuts nothing. This is why commits follow [Conventional Commits](/docs/contributing/develop#use-conventional-commits).

semantic-release reads each commit's first line, and a merge commit's first line is `Merge pull request …`, which carries no type. A pull request whose commits all lack a type therefore releases nothing when it merges, even though its checks pass. The release job's log then says `Analysis of N commits complete: no release`. This matters most for a fix backported to `release/v2`: make sure at least one commit in the pull request starts with `fix:`. If one merged without, the next merge with a `fix:` commit releases both. To release it on its own, merge a signed-off `fix:` commit that changes a file under one of the server's paths (for example a wording fix in `.releaserc.json`), so its push run releases and builds it. An empty commit changes no such path, so its push run releases nothing. Don't release `release/v2` by starting `ci.yml` by hand: such a run can tag and publish a release while skipping its build, which happened to 2.17.13.

The `release` job runs a semantic-release version pinned in `ci.yml`. semantic-release creates the tag (`v<version>`) and the GitHub release. It records each tag's prerelease name (`beta`, `alpha` for the earlier v3 tags, and none for a stable version) in a git note. The job fetches the notes before it runs, because without them the version counter would restart from the newest tag on `main`.

`Cargo.toml` keeps version `0.1.0` in the repository. Each release build writes the tag's version into `Cargo.toml` and `Cargo.lock` first, with `scripts/stamp-version.sh`, so the binary reports the released version.

## What a release publishes

When `release` cuts a server version, `ci.yml` calls `.github/workflows/release-artifacts.yml` for the new tag, in the same run:

| Job | Publishes |
| --- | --- |
| `native` | Calls the `Release` workflow, `.github/workflows/release.yml`, which builds the native binaries and uploads them to the tag's GitHub release |
| `images` | A container image for `linux/amd64` and `linux/arm64`, pushed to `ghcr.io/gamesgamesgamesgamesgames/happyview` with the version and short-SHA tags |
| `publish` | Publishes the GitHub release, which semantic-release created as a draft, once `native` and `images` have succeeded |
| `tag-moving` | After `publish`: points `<major>.<minor>`, `<major>` and `latest` at the finished multi-architecture image. Each moves only when the version is the highest stable one of its line, never for a prerelease |
| `plan-release-records` or `publish-release-records` | The release records, after `publish`; see [Release records](#release-records) |

The `Release` workflow builds the native binaries with [cargo-dist](https://axodotdev.github.io/cargo-dist/), with the dashboard compiled in, and uploads them with a shell installer. The targets are macOS (`aarch64` and `x86_64`), Linux with glibc (`x86_64` and `aarch64`) and Linux with musl (`x86_64` and `aarch64`). Every version gets them, betas included.

If `native` or `images` fails, the run fails and the GitHub release stays a draft, which users and `hpy` don't see. If a job after `publish` fails, `tag-moving` or the release records, the release is already public and the run fails. Either way, the run's summary gives the command that finishes it; see [Rebuild a release](#rebuild-a-release).

### Release records

Every release also runs one of two jobs that describe it as `software.release` records in happyview.dev's repo (`did:plc:qneu5uamqs6cug7sjobbaexm`). Running instances read those records to learn of a newer HappyView; see [Upgrading HappyView](/docs/guides/upgrading). The records are written by `happyproto/actions/release-publish`, straight to the account's PDS.

| Job | Runs when | Does |
| --- | --- | --- |
| `plan-release-records` | the repository variable `PUBLISH_RELEASE_RECORDS` isn't `true` | a dry run with public reads only: the job log shows every record the release would write |
| `publish-release-records` | `PUBLISH_RELEASE_RECORDS` is `true` | writes them, in the `release-records` environment that holds the account's app password |

The release's channels come from its version:
- a beta → `v<major>-beta`
- an alpha → `v<major>-alpha`
- a stable release → `v<major>`, plus `latest` when its major is the repository variable `REGISTRY_LATEST_MAJOR`

`release/v2` runs the same two jobs for 2.17.x releases.

**Before cutting 3.0.0, set `REGISTRY_LATEST_MAJOR` to `3`.** It is `2` while v2 is the stable line. If it is still `2` when 3.0.0 ships, `latest` stays on 2.17.x, and v2 instances are never told that v3 is out. Once it is `3`, a 2.17.x fix moves only `v2`.

The `Backfill release records` workflow (`workflow_dispatch`) publishes past releases. It always prints its plan first, and writes only when dispatched with `dry-run` off.

## Rebuild a release

To rebuild an existing release's artifacts, or to finish one whose build failed:

```sh
gh workflow run release-artifacts.yml --ref beta -f tag=vX.Y.Z-beta.N
```

Dispatch it from a release branch, not from the tag: the jobs build the tag's code, and the branch supplies the workflow files and keeps the `release-records` environment within reach. The `native`, `images` and `records` inputs, all on by default, pick what to rebuild; `publish` goes ahead without the ones you leave off. A rebuild republishes the version's own image tags, and moves `<major>.<minor>`, `<major>` and `latest` only if the version is still the highest stable one of each line, so rebuilding an older version never moves them back.

It builds v3 and later only. To rebuild a 2.x release, re-run its CI run on `release/v2`, whose own workflow built it.

`gh workflow run release.yml --ref vX.Y.Z-beta.N -f tag=vX.Y.Z-beta.N` still rebuilds the native binaries alone, but leaves a draft release a draft. Dispatched with its default tag, `dry-run`, the `Release` workflow builds without publishing.

## The SDK packages

The five JavaScript SDK packages release from `beta`, with versions of their own, and none of them releases from `release/v2`: `@happyview/oauth-client`, `@happyview/oauth-client-browser`, `@happyview/oauth-client-node`, `@happyview/lex-agent` and `@happyview/nsid`.

A package releases in a release run when its files changed since the branch's last `v*` tag and the [release gate](#the-release-gate) passed. A package release needs no server version: it runs whether or not the server releases. `@happyview/oauth-client-browser`, `@happyview/oauth-client-node` and `@happyview/lex-agent` also release on changes to `packages/oauth-client/`, and `@happyview/nsid` on changes to the `happyview-nsid` crate. Each package runs semantic-release from its own directory and publishes to npm under the dist-tag `beta` from `beta`, or `latest` from `main`.

The three packages that depend on `@happyview/oauth-client` wait for its release when it changed. Before they publish, `scripts/resolve-workspace-deps.sh` replaces their `workspace:` ranges with the newest version of each dependency published under the branch's dist-tag. When that dist-tag has no version, it tries each earlier branch's dist-tag in turn: from `beta`, that is `latest`.

## Pull request builds

Pull request builds aren't releases, and they publish nothing on a release line. When a pull request changes the server, CI's `pr-build` job builds the Linux binaries and a container image for each architecture. It skips a pull request whose head branch is `beta` or `alpha`, and it also skips a draft pull request. The `PR images` workflow then pushes the image to `ghcr.io/gamesgamesgamesgamesgames/happyview:pr-<number>` and comments on the pull request with how to pull it. That workflow runs from the default branch and never runs the pull request's code, so it works for a pull request from a fork.

## On release/v2

`release/v2` cuts 2.17.x releases only, and carries the v2 line's workflow. Its differences from the pipeline above:

- `.releaserc.json` lists `release/v2` as its only branch, and refuses any version outside 2.17.x.
- A pull request into it must pass `v2-guard`, which refuses `feat` and breaking changes and v3 history. See [Fix v2 too](/docs/contributing/develop#fix-v2-too).
- The server's release runs on changes to fewer paths: changes under `scripts/` and `.github/workflows/` don't trigger it.
- It still releases on push, with no release runs and no nightly run. `release` waits on `unit-tests`, `e2e-tests`, `frontend`, `playwright` and `lint` in the same run, and has no guard against cancelled jobs. It fetches the git notes and pins its semantic-release version, as `beta` does.
- Its GitHub releases are published at once, not kept as drafts.
- The Dockerfile writes the version into `Cargo.toml` itself; there is no `scripts/stamp-version.sh`.
- The `build` job attaches two native binaries to the GitHub release, `happyview-linux-amd64` and `happyview-linux-arm64`. There is no `Release` workflow and no cargo-dist build.
- No SDK package releases from it.
- CI runs in full on draft pull requests, and `pr-build` builds their images too.

`main` carries the v2 workflow from before `release/v2` existed. It has cut nothing since v2.17.0, and no change merges into it until v3 ships stable.
