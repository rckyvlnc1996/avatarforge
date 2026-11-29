# Data storage

## Local (IndexedDB, implemented in Milestone 2)
Database `avatarforge`, see `src/modules/core/storage.ts`.

| Store | Key | Indexes | Contents |
|---|---|---|---|
| `projects` | `id` | `updatedAt` | Full project documents (`ProjectDocument`, versioned JSON) |
| `versions` | `id` | `projectId` | Snapshots `{ id, projectId, createdAt, reason, document }` for version history |
| `assets` | `id` | `projectId` | Imported images as Blobs with format, dimensions, size |
| `exports` | `id` | `projectId` | Export history `{ exportType, format, fileName, width, height, size, validation, createdAt }` (no file contents; added in DB version 2, Milestone 7) |
| `collections` | `id` | — | Collections `{ id, name, projectIds, createdAt, updatedAt }` (added in DB version 3, Milestone 9). For cloud sync also `ownerId`, `nameUpdatedAt` and `members` (`{ [projectId]: { addedAt, removedAt } }`, removals kept as tombstones), filled in by `putCollection` from each change |
| `syncState` | `projectId` | — | Cloud sync bookkeeping per project: account, cloud revision last seen, local version at that time, pictures already uploaded, last error + retry time, `deleted` tombstone, `conflict` details (added in DB version 5, Milestone 10) |
| `cloudSync` | `key` | — | Sync bookkeeping for everything except projects (added in DB version 6): `collection:<id>` (cloud version last seen, local `updatedAt` at that time, `deleted` tombstone) plus `collections` / `exports` / `academy` (errors and back-off). Export records get `synced: true` once in the cloud |
| `avatarThumbs` | `projectId` | — | Cache of the design rendered on the 3D avatar `{ projectId, sourceKey, blob, createdAt }`; `sourceKey` = style version + design hash, so it is redrawn only when the design changes. Never backed up or duplicated (added in DB version 4, redesign). The key `showcase` holds the Home showcase picture |

Deleting a project removes its versions, assets, export history and cached avatar picture in one transaction and takes it out of every
collection. Assets have `assetType` `image`, `paint`, `thumbnail` or `product` (3D product pictures, Milestone 9).

Project documents are schema v5 (Milestone 9 added `product`: category, `variantOf`/`variantName`, `outfitId`,
`pictureAssetIds`). The item name and description live only in `publishing.listing`.

### Backup file (`.avatarforge.json`, Milestone 7)
`{ kind: "avatarforge-project-backup", backupVersion: 1, app, exportedAt, project, assets: [{ id, format, width, height, assetType, data (base64) }] }`.
Only the current design and the pictures it uses are included (not version history). Restoring runs `migrateProject()`
and always creates a new project with new project, layer and asset ids. Files over 60 MB are refused.

Project JSON is defined in `src/modules/core/schema.ts` (`CURRENT_SCHEMA_VERSION`). Older documents are upgraded with
`migrateProject()` when loaded. Always add a migration step when changing the shape.

Format history: v1 (Milestone 2) → v2 (Milestone 3: pattern/gradient layers, part `regionId`, image crop/adjust,
verified template version) → v3 (Milestone 4: optional `colorRoles`, `clipRegionId`, `fitMode`; star/heart/triangle/
diamond shapes; zigzag/hearts/grid patterns) → v4 (Milestone 8: `publishing` = status history log `{status, at, source:
'app'|'user', note?}` (newest 100), checklist ticks, listing text (name/description/price notes) and the design
fingerprint + time of the last verified export). `metadata.publishStatus` stays the current status.

## Cloud (Supabase, Milestone 10)
Migrations live in `supabase/migrations/` and are applied by `.github/workflows/supabase-migrate.yml`
(see DEPLOYMENT.md). Policy tests: `supabase/tests/`.

| Table | Purpose | Notes |
|---|---|---|
| `profiles` | One row per account (`id` = auth user) | Created by a trigger on sign-up. Only display name / avatar path; no real name or birthday. |
| `projects` | Cloud copy of each design | `id` = the phone's project id; `document` = the project JSON without image bytes (≤ ~2 MB); `version` = cloud revision used for conditional updates; `deleted_at` = soft delete; `updated_at` set by the server. |
| `project_versions` | Previous documents (newest 20 per project) | Written by a trigger on every document change; read-only for users. |
| `assets` | Picture metadata | File in Storage bucket `assets` at `<owner>/<project>/<asset>.<ext>`; path must start with the owner id; format/size/dimension checks; optional sha256. |
| `exports` | Export history (metadata only, never the files) | Synced since `20261201090000_library_sync.sql`. Append-only: `owner_id`/`created_at` can't change. Must point at the owner's project. |
| `collections` | Collections | `version` (conditional updates), `name_updated_at` (a trigger keeps the newer name: last writer wins), `deleted_at` (soft delete), `updated_at` set by the server. |
| `collection_projects` | Membership | One row per collection + project with `added_at` / `removed_at`; a trigger keeps the later of each, so removals are tombstones a stale write can't undo. Must point at the owner's collection and project. |
| `academy_progress` | Forge Academy progress | Key `(owner_id, tutorial_id)`; `step`, `completed`, `version`. A trigger keeps the furthest step and `completed` once set. "Reset progress" deletes the owner's rows saved before the reset. |
| `plans`, `user_credits`, `ai_generations` | AI credits (Milestone 6, paused) | Read-only for users; written only by the `ai-design` function. Reviewed in Milestone 10: idempotent and consistent with the new tables, no change needed. |

**Row Level Security** is on for every table. Owner-keyed tables have select/insert/update/delete policies
`auth.uid() = owner_id`; `profiles` uses `auth.uid() = id`; `anon` has no privileges on any of them. Triggers stop a
row from pointing at another user's project and keep `owner_id`/`created_at` from changing.
**Storage**: private bucket `assets` (10 MB per file; PNG, JPEG, WEBP, JSON) with policies allowing each user only the
folder named after their own id. Deleting the auth user cascades to every table; the `delete-account` function removes
Storage files first.
