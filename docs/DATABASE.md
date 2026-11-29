# Data storage

## Local (IndexedDB, implemented in Milestone 2)
Database `avatarforge`, see `src/modules/core/storage.ts`.

| Store | Key | Indexes | Contents |
|---|---|---|---|
| `projects` | `id` | `updatedAt` | Full project documents (`ProjectDocument`, versioned JSON) |
| `versions` | `id` | `projectId` | Snapshots `{ id, projectId, createdAt, reason, document }` for version history |
| `assets` | `id` | `projectId` | Imported images as Blobs with format, dimensions, size |

Project JSON is defined in `src/modules/core/schema.ts` (`CURRENT_SCHEMA_VERSION`). Older documents are upgraded with
`migrateProject()` when loaded. Always add a migration step when changing the shape.

## Cloud (Supabase Postgres, Milestone 10)
Planned tables mirror spec §11: `profiles`, `projects`, `design_layers` (kept inside the project JSON document as the
single source; may be denormalised later), `design_assets`, `exports`, `ai_generations`, `subscriptions`, `plans`.
All with `owner_id`/`user_id` foreign keys to `auth.users`, RLS `using (auth.uid() = owner_id)`, and migrations in
`supabase/migrations/`. Plan prices and limits live in the `plans` table, never in code.
