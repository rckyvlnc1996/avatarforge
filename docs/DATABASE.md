# Data storage

## Local (IndexedDB, implemented in Milestone 2)
Database `avatarforge`, see `src/modules/core/storage.ts`.

| Store | Key | Indexes | Contents |
|---|---|---|---|
| `projects` | `id` | `updatedAt` | Full project documents (`ProjectDocument`, versioned JSON) |
| `versions` | `id` | `projectId` | Snapshots `{ id, projectId, createdAt, reason, document }` for version history |
| `assets` | `id` | `projectId` | Imported images as Blobs with format, dimensions, size |
| `exports` | `id` | `projectId` | Export history `{ exportType, format, fileName, width, height, size, validation, createdAt }` (no file contents; added in DB version 2, Milestone 7) |
| `collections` | `id` | — | Collections `{ id, name, projectIds, createdAt, updatedAt }` (added in DB version 3, Milestone 9) |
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

## Cloud (Supabase Postgres, Milestone 10)
Planned tables mirror spec §11: `profiles`, `projects`, `design_layers` (kept inside the project JSON document as the
single source; may be denormalised later), `design_assets`, `exports`, `ai_generations`, `subscriptions`, `plans`.
All with `owner_id`/`user_id` foreign keys to `auth.users`, RLS `using (auth.uid() = owner_id)`, and migrations in
`supabase/migrations/`. Plan prices and limits live in the `plans` table, never in code.
