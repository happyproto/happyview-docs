---
title: "Platform"
description: "How a managed-hosting provider authenticates as the platform principal, and the endpoint it uses to set the superadmin."
---

Endpoints for a managed-hosting provider that runs this instance on someone else's behalf. Self-hosted instances don't use them.

## Enabling the platform principal

Set `PLATFORM_API_KEY_HASH` to the hex SHA-256 of a key in the `hv_` format:

```sh
KEY="hv_$(openssl rand -hex 16)"
printf '%s' "$KEY" | sha256sum | cut -d' ' -f1
```

On macOS, use `shasum -a 256` in place of `sha256sum`.

A request with `Authorization: Bearer <key>` is then authenticated as the **platform principal**. The key isn't stored with other API keys, so it can't be revoked from the dashboard; change or remove the variable and restart to rotate or disable it. When the variable is set, the dashboard shows "Managed by HappyProto".

The platform principal can:

- list, add, remove, and promote [domains](/docs/reference/admin/domains); while `PLATFORM_API_KEY_HASH` is set, the platform principal is the only caller that can add, remove, or promote one
- read [stats](/docs/reference/admin/stats), including [Jetstream status](/docs/reference/admin/stats#jetstream-status)
- read script and ingest [metrics](/docs/reference/admin/metrics), [records delivered](/docs/reference/admin/metrics#records-delivered), and [XRPC requests](/docs/reference/admin/metrics#xrpc-requests), but not the [live view](/docs/reference/admin/metrics#live)
- read a `TOKEN_ENCRYPTION_KEY` rotation's [status](/docs/reference/admin/encryption#rotation-status): counts per store and whether the previous key can be removed, never a stored value. It can't start a re-seal
- call the endpoints on this page

Every other admin endpoint refuses it with `403`.

A platform can also fix instance settings with `PLATFORM_LOCKED_SETTINGS`, so the operator can't change them; see [Settings a hosting platform fixes](/docs/reference/configuration#settings-a-hosting-platform-fixes). On a HappyProto instance, the platform fixes `space_access_log_retention_days` and `space_inspector_max_grant_minutes`.

## Set the superadmin

```
PUT /admin/platform/super-user
```

Makes `did` the only operator with superadmin, creating the operator if needed and taking superadmin from anyone else who holds it. Safe to repeat.

| Field | Type   | Required | Description         |
| ----- | ------ | -------- | ------------------- |
| `did` | string | yes      | The DID of the operator to hold superadmin |

```sh
curl -X PUT http://127.0.0.1:3000/admin/platform/super-user \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  -d '{ "did": "did:plc:abc123" }'
```

**Response**: `200 OK`

```json
{ "user_id": "550e8400-e29b-41d4-a716-446655440000", "did": "did:plc:abc123" }
```

Returns `400` if `did` isn't a DID and `403` for any caller other than the platform principal.

Once an operator holds superadmin, the first person to sign in is no longer given superadmin automatically. A provider should call this endpoint before the instance is publicly reachable.
