# API

Server pieces are Supabase (Postgres with RLS, Storage, Auth) and Edge Functions. Current interfaces:

## Supabase Auth (client, when configured)
Used through `src/modules/auth/`. Email + password sign-up (with email verification), sign-in, sign-out,
password reset email, and password update after following a reset link. Only the public anon key is used client-side.

## Cloud sync (client → Supabase, Milestone 10)
All through supabase-js with the user's session; RLS limits every query to the caller's rows.
- `projects`: `select id, version, updated_at, deleted_at` (list), `select … document` (one), `insert` at version 1,
  conditional `update … eq(version, expected)` setting `version = expected + 1` (0 rows back = someone else changed it),
  soft delete by setting `deleted_at` the same way.
- `assets`: upsert of picture metadata; files in Storage bucket `assets` at `<user>/<project>/<asset>.<png|jpg|webp>`.

## Edge Function `delete-account` (Milestone 10)
`POST /functions/v1/delete-account` with `Authorization: Bearer <user access token>` (supabase-js `functions.invoke`).
Responses: `200 { ok: true, removedFiles }`, `401 { ok: false, error }` (missing/expired sign-in), `405` (not POST),
`500 { ok: false, error }` (safe message; the user is not deleted if their files couldn't be removed).
Logic: `supabase/functions/_shared/deleteAccount.ts` (unit-tested), wiring: `supabase/functions/delete-account/index.ts`.

## Planned Edge Functions (server-side, hold secrets)
| Function | Milestone | Purpose |
|---|---|---|
| `ai-design` | 6 | Validates entitlement and credits, calls the configured AI provider, returns structured project operations and/or image assets. Rate-limited. |
| `entitlements` | later | Returns the user's plan limits from server-side records. |
| `roblox-*` | 8+ | Only for asset types officially supported by Roblox Open Cloud with OAuth; never passwords or cookies. |

Each function will be documented here with request and response shapes when implemented.
