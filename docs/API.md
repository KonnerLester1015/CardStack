# CardStack HTTP API v1

Health is `GET /healthz`. All other routes below use `/api/v1`. Use the configured origin, include the browser session cookie, and send an Origin header and application/json for all mutations, including DELETE. Normal JSON requests are capped at 32 KiB. Unknown fields are rejected. Successful creates may return 201. Other successful requests return 200. Errors have the shape `{"error":{"code":"stale","message":"This card changed. Reopen it and review the balance."}}`.

| Status        | Meaning                                                      |
| ------------- | ------------------------------------------------------------ |
| 400, 415, 422 | Malformed JSON, incorrect content type or failed validation  |
| 401           | Missing/expired session or invalid sign-in                   |
| 403           | Origin, setup secret, role or temporary password restriction |
| 404           | Unknown record or endpoint                                   |
| 409           | Version, duplicate, retry key or setup conflict              |
| 413, 429      | Too large or rate-limited                                    |
| 500           | Operation failed; check server health before retrying        |

## Public and account routes

| Method and path         | Input or result                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| GET /setup/status       | initialized boolean                                                                                                                     |
| POST /setup             | secret, username, password. Creates the first administrator and signs in.                                                               |
| POST /auth/login        | username, password. Sets an HttpOnly cookie.                                                                                            |
| PATCH /auth/me          | displayName (1–64 characters or null to use original username)                                                                          |
| GET /auth/me            | user, prefs, currency, generation                                                                                                       |
| POST /auth/logout       | Empty JSON object. Revokes this session.                                                                                                |
| POST /auth/password     | current, password. Rotates the session and signs out other devices.                                                                     |
| GET, PATCH /preferences | theme (system/light/dark), accent (indigo/purple/pink/blue/green/orange/red/slate), view (grid/list), sort (name/balance/added/updated) |

Only setup/status, setup and login are public. A temporary password permits only me, password and logout.

## Household routes

| Method and path                                                | Input or result                                                                                                                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /dashboard                                                 | Active balance, count, retailer count and totals by category ID                                                                                                                                           |
| DELETE /cards/:id                                              | version and confirm set to DELETE. Standard users can delete their own or shared cards. Administrators can delete any card. Others receive 403. Redacted financial events remain.                         |
| GET /household                                                 | People labels, directory and cards for the authenticated view                                                                                                                                             |
| GET /cards                                                     | Grouped results. Optional query keys search, category, owner (ID or shared), type, sort.                                                                                                                  |
| POST /cards                                                    | Opening fields below. Use a fresh UUID requestId for each new card.                                                                                                                                       |
| GET, PATCH /cards/:id                                          | Card detail. PATCH includes version and any editable metadata, excluding balance and internal fields.                                                                                                     |
| POST /cards/:id/purchase, /cards/:id/adjust, /cards/:id/reload | version, requestId, amount and optional note. Adjustment amount is the target balance.                                                                                                                    |
| GET /cards/:id/transactions                                    | Financial entries, page and limit                                                                                                                                                                         |
| GET /activity                                                  | Optional card, actor, retailer IDs, type, from (inclusive), until (exclusive) as UTC ISO timestamps. Returns events and more. Page starts at 1; limit defaults to 25, maximum 100.                        |
| GET /categories, /retailers                                    | Household directory, including retired retailers                                                                                                                                                          |
| POST /retailers                                                | name, categoryId, color (#RRGGBB), nullable siteUrl, balanceUrl and assetId, optional aliases (up to 10 other names). Links may be a bare host such as acehardware.com, stored as https://acehardware.com |
| PATCH /retailers/:id                                           | Any member. Any retailer fields, including retired boolean                                                                                                                                                |
| GET /retailers/assets/:id                                      | Sanitized PNG with no-store                                                                                                                                                                               |
| POST /retailers/assets                                         | Any member. image as bare base64, 1 MiB decoded: one PNG/JPEG/WebP frame up to 2048 pixels each dimension, or an SVG without external references, stored as PNG up to 192 pixels                          |
| GET /retailers/icons/:host                                     | Icon fetched from a retailer website host already in the directory, as a PNG up to 128 pixels, cached privately for CARDSTACK_ICON_DAYS days. 404 when there is none                                      |

Example opening request for USD. Replace the retailer UUID with one returned by the directory. Use integer minor units for every amount.

```json
{
  "requestId": "6de0603f-ac01-4254-8c20-9c39d84b32b2",
  "retailerId": "e89e3d0b-cfb9-47e5-a29a-f4ff26f224a7",
  "balance": 2500,
  "ownerId": null,
  "lastFour": "0017",
  "type": "unspecified",
  "location": "",
  "notes": "",
  "acquired": null,
  "expires": null
}
```

Example purchase body for `POST /api/v1/cards/:id/purchase` follows. If a response is interrupted, retry the exact body with the same ID. A successful replay returns the current card. For a version conflict reload the details and review the intended change before submitting a new request.

```json
{ "version": 1, "requestId": "dfcc421c-1c6e-4942-b802-c3467b7c7915", "amount": 525, "note": "" }
```

A multi-store card is a retailer whose optional accepts field lists up to 100 retailer IDs it works at. Stores cannot themselves be multi-store cards, and retailers being added must be active. PATCH without accepts keeps the list.

To open a card whose balance nobody knows, send balanceUnknown true with balance 0. It cannot take purchases or reloads until an adjustment sets the balance, which clears the flag.

Card type is physical, digital or unspecified. Calendar dates use YYYY-MM-DD. Owner null means shared. Maximum individual amount is 999,999,999,999 minor units. A household may have up to 7,999 cards to keep aggregate amounts exact.

## Administrator routes

| Method and path                          | Input or result                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| GET, POST /users                         | List accounts or create with username, password and role (user/admin).                                |
| PATCH /users/:id                         | role and/or disabled boolean                                                                          |
| POST /users/:id/reset-password           | password. Forces change and revokes sessions.                                                         |
| POST, PATCH /categories, /categories/:id | POST name, icon, sortOrder. PATCH a subset on the ID path.                                            |
| DELETE /categories/:id                   | to (another category ID)                                                                              |
| GET, PATCH /settings                     | Read currency (always USD) and generation, or submit hidden (card fields left off for the household). |
| GET /backups/export                      | Download v3 portable JSON. Versions 1 and 2 can still be restored                                     |
| POST /backups/validate                   | Raw backup. Returns mapping, counts, currency, total and token.                                       |
| POST /backups/restore                    | file (the validated object), token and confirm set to RESTORE. Replaces the collection atomically.    |

See the strict [shared schemas](../packages/shared/schema.ts) and [backup validator](../apps/server/src/backups.ts) for field limits and enum values. Backup, session, user and household responses must never enter an HTTP cache.
