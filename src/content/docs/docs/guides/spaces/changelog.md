---
title: "Changelog"
description: "What changed in HappyView's atproto spaces, release by release."
---

## Next beta: the Nov 12 and Nov 24 space revisions

### Moving a space to another PDS

- **An operator can move a space HappyView created to another PDS.** The space keeps its DID and addresses, and HappyView stays on as its managing app. Moves are off by default, and work with the reference PDS; other PDSes haven't been tested. See [Moving a space to another PDS](/docs/guides/spaces/moving-spaces).
- **Admin tools for a space's DID:** read its state, add a rotation key, sign other PLC operations, and export HappyView's rotation key. Each is behind its own setting, the `spaces:manage-identity` permission and a re-authentication. See [The space's DID](/docs/guides/spaces/moving-spaces#the-spaces-did).
- **HappyView answers `com.atproto.managedspace.checkAccess`** for spaces it has moved, from the member list it keeps. See [HappyView as the managing app](/docs/guides/spaces/moving-spaces#happyview-as-the-managing-app).

### Moving repositories to authors' PDSes

- **A migration starts from an app's session** for the user. It moves the repository only when the session's grant allows creating its records, the user's PDS serves spaces, and the user's DID document names an `#atproto_kem` key and that PDS. It writes with that session. A space's own authority repository doesn't move. See [When a repository moves](/docs/guides/spaces#when-a-repository-moves).
- **Migrations resume.** A migration sends only what the PDS lacks, so a run that ended partway, or was taken over, picks up where it left off. Rate limits are waited out, or the migration is scheduled for later.
- **Writes during a migration reach the PDS.** Near the end of a move, a write may answer `503 RepoMoving` with `Retry-After`, or `409` if the repository moved while it was in progress. See [Writes while a repository moves](/docs/guides/spaces/records#writes-while-a-repository-moves).
- **A failed or cancelled migration tries to remove what migrations sent.** After a migration that didn't move the repository, another can't start for 10 minutes, then 1 hour, 6 hours and 24 hours as more come in a row.
- **The PDS learns the space's revoked credentials** before a migration sends it anything.

### Space URIs

- **`at:space/` URIs.** HappyView reads `at:space/<space-did>/<type>/<skey>` everywhere a space is named, as well as `at://<space-did>/space/<type>/<skey>`, and treats them as the same space. `space` fields and record `uri`s answer in the form the request used, and `space` on `createSpace` and `listSpaces` is in the `at:space/` form. A space's `uri` field and notices to syncers stay `at://`. See [Space URI forms](/docs/guides/spaces#space-uri-forms).
- **Lexicon validation:** the `space-ref` format is now checked (a space URI in either form), and `at-uri` fields accept `at:space/` URIs.

### Writes

- **`applyWrites` takes the lexicons' `$type`-tagged writes** beside the `action` shape, with the lexicons' rules for that shape. See [The lexicons' write shape](/docs/guides/spaces/records#the-lexicons-write-shape).
- **Caller-chosen record keys** on `createRecord` and `applyWrites` creates.
- **`applyWrites` now accepts at most 200 writes per call in either form.**

### Sync

- **`notifyRepoUpdate`** from repo hosts is taken as `notifyWrite`'s spec shape is, with the lexicon's required fields and a per-sender limit. See [notifyRepoUpdate](/docs/guides/spaces/notifications#notifyrepoupdate).
- **`notifyCredentialsRevoked`**, the Nov 12 name, is sent first and taken beside `notifyCredentialRevoked`. Either is taken with service auth addressed to an account whose repo in the space HappyView holds.
- **`listWriters`** serves the writer set as `#repoWrite` items. `listRepos` is still served. See [Listing writers](/docs/guides/spaces/records#listing-writers).
- **`listSpaces` checks an app session's `space:` grant against its filters**, as the beta text says: a filter left out counts as `*`, so an unfiltered listing needs `space:*?authority=*`. See [Listing spaces](/docs/guides/spaces/managing-spaces#listing-spaces).
- **`authorizeSpaceSync` answers `SpaceDeleted`** for a deleted space, when the request's delegation token or client attestation verifies. Any other request still gets `SpaceNotFound`.
- **Commit MACs in both revisions** when syncing a repo from its author's PDS. See [Repositories on authors' PDSes](/docs/guides/spaces#repositories-on-authors-pdses).

### Blobs

- **`getBlob` reads a native repo's blob through `com.atproto.space.getBlob`** on the author's PDS, with the author's OAuth session or, for a space HappyView hosts, a space credential HappyView issues itself. Public `sync.getBlob` doesn't serve a blob that only space records reference. It's still tried when the space call fails. See [Getting a blob](/docs/guides/spaces/records#getting-a-blob).
- **HappyView keeps copies of the blobs in the repos it holds.** `uploadBlob` keeps a copy, space records hold it, and a copy nothing holds is deleted after an hour. A migration to the author's PDS uploads them. See [Blob copies](/docs/guides/spaces/records#blob-copies).
- **New variable `SPACES_BLOB_MAX_BYTES`** (default 2,000,000). A write to a repo HappyView holds that references a larger blob is refused with `BlobTooLarge`.
- **Blob responses carry the reference PDS's headers:** `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` and a sandboxing `Content-Security-Policy`.

### Users whose PDS doesn't support spaces

- **Apps reach the spaces HappyView holds for these users** without a `space:` scope their PDS can't grant, within the scopes their session registered. An operator's own app needs nothing more; any other app needs the `dev.happyview.polyfillSpaces` permission set granted. A new API client setting, `require_space_consent`, says which. See [Spaces for users whose PDS doesn't support them](/docs/guides/spaces/polyfill-consent).
- **Upgrading:** sessions that signed in before the upgrade get `403` on these spaces until HappyView's first background check of their PDS finishes, usually within seconds of their first request. See [When it applies](/docs/guides/spaces/polyfill-consent#when-it-applies).

### Spaces HappyView doesn't host

- **Calls for a space HappyView doesn't host go to the caller's own PDS**, as the caller, for the methods Proposal 0016 implements on the user's PDS. This covers personal spaces. Space-host methods, space credentials and anonymous calls aren't forwarded. See [Spaces HappyView doesn't host](/docs/guides/spaces#spaces-happyview-doesnt-host).

---

## v2.17 beta and v3 alpha: Space moderation and access checks

### Admin endpoints

- **Operators can moderate spaces** through admin endpoints under `/admin/spaces`. See [Admin spaces](/docs/reference/admin/spaces).

### Access changes

- **`getSpace` is restricted** to the space's creator, an operator with superadmin, or a caller presenting a [space credential](/docs/guides/spaces/credentials).
- **`listRepos` requires a member with `read` access to the whole space, or a space credential.**
- **`listMembers` is restricted to the space's creator and operators with superadmin.** See [Listing members](/docs/guides/spaces/members#listing-members).

---

## v2.16: Space authority, signed credentials, and sync

Aligns credentials and sync with the latest [Proposal 0016](https://github.com/bluesky-social/proposals/blob/main/0016-permissioned-data/README.md) updates.

### Space authority

- **HappyView is the authority for spaces it creates.** New spaces use the instance's service identity DID (`did:web` or `did:plc`) as both the space URI DID and `authority_did`: `at://<instance DID>/space/<type>/<skey>`. Instances without a published service identity use the creator's DID, as before.
- **The creator administers the space.** `creator_did` controls `putMember`, `removeMember`, `updateSpace`, `deleteSpace`, and invites. `isOwner` in `listSpaces` reflects the creator.
- **Space keys are unique per type across the instance.** A second creator using the same type and `skey` gets `409 Conflict`.
- **`#atproto_space_host` service entry.** HappyView publishes an `AtprotoSpaceHost` entry when a space is created. `did:web` instances serve it at once. `did:plc` operators must sync service entries to the PLC directory for it, and the `#atproto_space` key, to reach their DID document.
- **OAuth scopes must name HappyView as the authority.** Apps requesting `space:` scopes need `authority=<HappyView DID>` or `authority=*`. The default `authority=self` does not cover HappyView-authority spaces.
- **Managing apps are reached through the service entry their identifier names** (e.g. `did:web:forum.example.com#forum`), not only `#atproto_pds`.

### Credentials

- **HTTP Message Signatures replace DPoP for credentials.** `getSpaceCredential` takes the delegation token as `Authorization: Bearer`, with an [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421) `atproto-space` signature by a fresh P-256 key. The body is `{space, clientAttestation?}`. No OAuth session is needed.
- **Credentials are bound to that key** through `cnf.kid`.
- **Credentials use the `Atproto-Space` scheme.** Requests carry `Atproto-Space-Audience` and an `atproto-space` signature over `authorization` and `atproto-space-audience`. The audience is the repo DID for repo reads and the authority DID for space-wide calls. Bearer space credentials are refused.
- **New error:** `BadSpaceSignature` (401).
- **Credentials last 10 minutes** (was 2 hours).
- **Delegation tokens are single-use.** A second exchange fails with `InvalidDelegationToken`. Tokens signed by the account's own key, as a spaces-capable PDS issues, are accepted beside HappyView's own.
- **Credentials for HappyView-authority spaces are signed with the instance's `#atproto_space` key**, so other hosts can verify them.
- **Member-list read policies require the `read` flag.** Write-only members and members limited to their own records cannot obtain credentials.
- **Revocation on read loss.** Removing a member, or setting their `read` to `false`, revokes their credentials. HappyView tells hosts of the space's native repos through `com.atproto.space.notifyCredentialRevoked`.

### Removed

- The `{grant}` body and OAuth caller flow on `getSpaceCredential`
- `dev.happyview.space.getSpaceCredential`
- Verification of credentials issued by other space authorities

### Sync

- **`registerNotify` takes a service identifier.** `{space, service}`, where `service` is a DID with an optional fragment, resolved to its endpoint. Returns `{expiresAt}`. Unresolvable identifiers fail with `ServiceNotResolvable`. Registering again replaces the previous registration.
- **Outbound `notifyWrite` calls.** Registered services receive `com.atproto.space.notifyWrite` once per commit, with service auth from HappyView and `{space, repo, repoRev, hash, spaceRev, prevSpaceRev?}`. `rev` repeats `repoRev`. It is deprecated, still sent in v3 alpha, and removal is not yet scheduled.
- **Inbound `notifyWrite` from repo hosts.** HappyView accepts `{space, repo, repoRev, hash}` with service auth signed by the writing account, and `rev` in place of `repoRev` (deprecated; still accepted in v3 alpha, and removal is not yet scheduled). The writer must pass the write policy. Stale revisions are ignored, and revisions more than 5 minutes in the future fail with `FutureRev`.
- **Space-wide revision.** Every accepted repo update advances a space revision.
- **`listRepos` serves the writer set.** Returns `{repos: [{did, repoRev, hash, spaceRev}], cursor?}` in space revision order, with `limit` (default 100, max 1000). `cursor` is a space revision: pass the last one processed to list only repos updated after it.
- **Fallback sweep.** HappyView re-syncs repos hosted on their authors' PDSes every 5 minutes.
- **Service auth `lxm` is enforced.** Inbound tokens bound to a different method are rejected.

### Backward compatibility

Deprecated. These forms are still served in v3 alpha; removal is not yet scheduled.

- `createSpace` and `updateSpace` accept a single `policy` or `mintPolicy` (`public`, `member-list`, `managing-app`) with a sibling `managingApp` or `managingAppDid`, applied to both reads and writes when `readPolicy` and `writePolicy` are absent.
- `appAccess` accepts `{"type": "open"}` and `{"type": "allowList", "allowed": [...]}`.
- `com.atproto.simplespace.addMember` and `dev.happyview.space.addMember` accept an `access` word.
- `registerNotify` accepts `{space, serviceDid, endpoint}` webhook registrations, returning `{id, expiresAt}`. `notifyWrite` accepts `{space, did, collection, rkey, cid}`.

### Request field renames

- **`spaceType` replaces `type`** in `simplespace.createSpace` and as a new `listSpaces` filter. `type` is still accepted in both. It is deprecated, still served in v3 alpha, and removal is not yet scheduled.

### Credential and notification errors

- **Credential lifetime is enforced.** Credentials lasting more than an hour, without a `jti`, or issued more than 5 seconds in the future are refused.
- **Named errors.** A credential addressed to the wrong DID fails with `BadSpaceAudience`, a revoked one with `CredentialRevoked`, and one for another space with `InvalidCredential`. `notifyWrite` for an unknown space fails with `SpaceNotFound`.
- **`notifyWrite` accepts the bare authority DID as its service-auth audience**, as well as `#atproto_space_host`.

### Deprecated

- **`config.records_public`.** It has never been enforced: setting it did not change who could read a space. Use a `public` `readPolicy` for a space anyone may read. It is still accepted and stored in v3 alpha; removal is not yet scheduled.

### Lua

- **`space:put_member{did, read, write, is_delegation?}`** sets a member's flags and returns `{did, read, write}`.
- **`space:members()`** entries include `read` and `write` booleans beside `access`.

In v3, scripts use `require("happyview.spaces")` instead. Its space handle sets a member with `set_member{ did, read, write, is_delegation? }`, or with an `access` word in place of `read` and `write`.

### Breaking changes

- Services using credentials must sign requests and use the `Atproto-Space` scheme.
- Apps must request `space:` scopes naming HappyView's DID as the authority.
- Syncers must accept `notifyWrite` calls in place of webhook payloads, or keep a legacy registration. Legacy registrations are deprecated. They are still served in v3 alpha; removal is not yet scheduled.

---

## v2.15: Repositories on authors' PDSes

### Removed

- **`com.atproto.simplespace.getConfig` and `com.atproto.simplespace.updateConfig`.** Both were added in v2.10.0.

### PDS migration

- **A space repository can move to its author's PDS.** Migration is behind the `feature.spaces_pds_migration` flag, and starts when the author logs in with a `space:` scope.
- **Dashboard login drops `space:` scopes** when the account's PDS does not support spaces.
- **`GET /admin/spaces/migration-status`** reports migration progress to operators. See [Space migration status](/docs/reference/admin/spaces#space-migration-status).
- **`community.lexicon.service.describe`** is served.
- **Writes are forwarded** to repositories that have moved to their authors' PDSes.

---

## v2.11: Final Proposal 0016 alignment

Aligns with the merged [Proposal 0016](https://github.com/bluesky-social/proposals/blob/main/0016-permissioned-data/README.md) specification.

### URI scheme change

- **`ats://` → `at://` with `space` path segment**: space URIs now use the standard `at://` scheme with a literal `space` segment: `at://<did>/space/<type>/<skey>`. Record URIs follow: `at://<did>/space/<type>/<skey>/<author>/<collection>/<rkey>`.

### Endpoint changes

- **`getRepoState` → `getLatestCommit`**: renamed to match the proposal. The old name is kept as a backward-compatible alias.
- **`getRepo`** (GET): new endpoint that exports a user's repo as a CAR v1 file (two roots: signedCommit + DRISL index)
- **`listRepoOps`** now inlines record values by default via LEFT JOIN against `space_records`. Pass `excludeValues=true` for metadata-only responses.

### Commit changes

- **`SignedCommit.ver`**: new version field (currently `1`) for future-proofing
- **Commit context string** now includes the author's DID: `tag || space || author || rev || ikm` (was `tag || space || rev || ikm`)

### Breaking changes

- All space URIs now use `at://` with a `space` segment instead of `ats://`. Apps using the old scheme must update.

---

## v2.10.0: Proposal 0016 alignment

Major restructuring to align with [atproto Proposal 0016](https://github.com/bluesky-social/proposals) (Permissioned Data).

### Namespace split

- **Protocol routes** now live under `com.atproto.space.*` (queries, data, credentials)
- **Management routes** now live under `com.atproto.simplespace.*` (create/update/delete spaces, membership, config)
- **`dev.happyview.space.*`** endpoints remain as backward-compatible aliases. Deprecated. Still served in v3 alpha; removal is not yet scheduled.
- Invite endpoints remain under `dev.happyview.space.*` as HappyView extensions

### New terminology

- **`owner_did` → `authority_did`**: the DID that controls the space. A separate `creator_did` tracks who originally created it.
- **`accessMode` → `mintPolicy`**: controls who can create permissioned repos: `member-list` (default), `public`, or `managing-app`
- **`appAllowlist`/`appDenylist` → `appAccess`**: controls third-party app access: `open` (default) or `allowList`
- **`getMemberGrant` → `getDelegationToken`**: renamed and changed from POST to GET. Returns a delegation token (JWT with `typ: atproto-space-delegation+jwt`, ES256K, 60-second TTL)
- **`redeemInvite` → `acceptInvite`**: renamed for clarity
- **Space credential `typ`**: changed from `space_credential` to `atproto-space-credential+jwt`
- **Space credential TTL**: reduced from 4 hours to 2 hours

### New access level

- **`read_self`**: a new membership access level that restricts reads to only the member's own records within the space

### New endpoints

- **`com.atproto.space.getRepoState`** (GET): returns per-user repo state including LtHash state and signed commit
- **`com.atproto.space.listRepoOps`** (GET): returns the record operation log for sync
- **`com.atproto.space.listRepos`** (GET): lists repos (authors) in a space
- **`com.atproto.space.getBlob`** (GET): retrieves a blob from a space
- **`com.atproto.space.registerNotify`** (POST): registers for write notifications
- **`com.atproto.space.notifyWrite`** (POST): pushes a write notification
- **`com.atproto.space.notifySpaceDeleted`** (POST): pushes a space-deleted notification
- **`com.atproto.simplespace.getConfig`** (GET): gets space configuration (mint policy, app access, managing app)
- **`com.atproto.simplespace.updateConfig`** (POST): updates space configuration

### Cryptographic primitives

- **LtHash**: homomorphic set-hash for per-user repo state. 2048-byte state with 1024 little-endian uint16 lanes using BLAKE3 XOF. Supports insert/remove operations for incremental record tracking.
- **Deniable commit signatures**: users sign context (space DID + rev + random IKM) rather than content hash, producing a MAC that proves authorship without binding the user to specific content.

### Data model changes

- New `happyview_space_repo_state` table: per-user LtHash state + signed commit per space
- New `happyview_space_record_oplog` table: ordered record operation log per space
- New `happyview_space_notify_registrations` table: write notification registrations
- Spaces now use `authority_did` and `creator_did` instead of `owner_did`
- `mint_policy` and `app_access` columns replace `access_mode`, `app_allowlist`, `app_denylist`

### Breaking changes

- Feature flag disabled response changed from `501 Not Implemented` to `404` with `FeatureDisabled` error code
- Deleting a space now cascades to all associated data (records, members, repo state, oplog, notifications, credentials)

---

## v2.8.0

### Bug fixes

- Spaces endpoints now use cursor-based pagination instead of offset-based

---

## v2.6.0

### New endpoints

- **`createRecord`:** create a record with an auto-generated TID rkey instead of requiring the caller to supply one
- **`applyWrites`:** batch multiple create, update, and delete operations in a single request

### Optimistic concurrency

- **`swapRecord`:** optional CID-based concurrency guard on `putRecord`, `deleteRecord`, and individual operations within `applyWrites`. Returns `409 Conflict` when the record's current CID doesn't match.
- **`swapCommit`:** optional revision-based concurrency guard on `applyWrites`. Asserts the space's current revision before applying any writes. Returns `409 Conflict` on mismatch.
- Spaces now track a `revision` field (TID) that advances on every write.

### Space DID separation

- Spaces now have their own `did` field, distinct from the `owner_did` of the space creator. For personal spaces these are the same DID; multi-party spaces will have their own DID.
- All URI construction and lookups use the space's DID. Ownership checks use `owner_did`.
- New database migration adds the `did` column to the `spaces` table.

### Two-step credential flow

- Replaced the single `getCredential` endpoint with a two-step flow:
  1. **`getMemberGrant`:** proves membership and returns an HMAC-SHA256 grant (5-minute TTL)
  2. **`getSpaceCredential`:** exchanges the grant for an ES256 space credential JWT (4-hour TTL)
- Removed the `refreshCredential` endpoint (repeat the two-step flow instead)

### Bearer auth for space credentials

- Space credentials are now passed as standard `Authorization: Bearer <token>` instead of a custom `X-Space-Credential` header. HappyView distinguishes credentials from other Bearer tokens by checking the JWT `typ` header (`space_credential`), matching Dan's reference implementation.
- No DPoP auth or client key needed when authenticating via space credential.

### Endpoint naming

- Space CRUD endpoints renamed to verbNoun format: `space.create` → `space.createSpace`, `space.get` → `space.getSpace`, `space.list` → `space.listSpaces`, `space.update` → `space.updateSpace`, `space.delete` → `space.deleteSpace`.
- Invite endpoints moved out of the `invite.*` sub-namespace: `invite.create` → `space.createInvite`, `invite.redeem` → `space.redeemInvite`, `invite.revoke` → `space.revokeInvite`, `invite.list` → `space.listInvites`.
- Old endpoint names are still available as legacy aliases and will be removed in a future release.

### Bug fixes

- Fixed `WriteOp` serde deserialization. `swapRecord` fields in `update` and `delete` operations now correctly deserialize from camelCase JSON.
- Credential `iss` claim now uses the space's DID instead of the owner's DID.
- `SpaceUri` parsing updated to use `did` (space DID) instead of `owner_did`.

---

## v2.5.0

_Released 2026-05-05_

Initial release of atproto spaces, off by default behind the `feature.spaces_enabled` experimental flag.

### Features

- Space CRUD: `create`, `get`, `list`, `update`, `delete`
- Record operations: `putRecord`, `getRecord`, `listRecords`, `deleteRecord`
- Membership management: `addMember`, `removeMember`, `listMembers`
- Invite system: `invite.create`, `invite.redeem`, `invite.revoke`, `invite.list`
- `ats://` URI scheme for addressing permissioned data
- Access model with `default_allow` / `default_deny` modes and app allowlists/denylists
- Space credentials for cross-service read access via `X-Space-Credential` header
- Delegation: adding a space as a member transitively grants access to its members
- Lua scripting context includes space metadata (`space.did`, `space.owner_did`, `space.type_nsid`, `space.skey`)
