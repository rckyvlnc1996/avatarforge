# Implementation status

_Last updated: 2026-12-01_

| # | Milestone | Status |
|---|---|---|
| 0 | Repository and architecture | ✅ Done |
| 1 | Application foundation | ✅ Done (accounts need Supabase setup) |
| 2 | Projects and local storage | ✅ Done |
| 3 | Classic clothing editor | ✅ Done |
| 4 | Guided and Quick Edit modes | ✅ Done |
| 5 | 3D avatar preview | ✅ Done (needs a check on the phone) |
| 6 | AI Design Assistant | ⏸️ Paused by owner (shown as “Coming soon”) |
| 7 | Export Center | ✅ Done (needs a check on the phone) |
| 8 | Roblox Publishing Assistant | ✅ Done (needs a check on the phone) |
| 9 | Forge Academy and product preparation | ✅ Done (needs a check on the phone) |
| — | Visual redesign (owner request) | ✅ Done (needs a check on the phone) |
| 10 | Cloud sync and production readiness | ✅ Built (goes live once the owner adds 2 secrets; see below) |
| — | 3D Accessory Studio, phase 1 (owner request) | ✅ Done (needs a check on the phone) |

## Milestone 0 — Repository and architecture
- Vite 8 + React 19 + TypeScript 6 (strict), ESLint flat config, Vitest + jsdom + Testing Library + fake-indexeddb.
- PWA via vite-plugin-pwa: manifest, generated icons (`npm run icons`), service worker precaching the app shell.
- GitHub Actions: CI (`ci.yml`) and GitHub Pages deploy (`deploy.yml`, `BASE_PATH=/avatarforge/`).
- Docs: CLAUDE.md, README, and `docs/*`.
- `.claude/agents/`: 4 vetted role agents from msitarzewski/agency-agents (MIT).
- npm scripts call `node node_modules/...` directly because Android has no `/usr/bin/env`.

## Milestone 1 — Application foundation
- App shell: hash router (`src/modules/shared/router.tsx`), bottom navigation Home · Create · Projects · Profile (five tabs since the redesign: Home · Library · Create · Publish · Profile), lazy-loaded
  screens, not-found page, error boundary, offline banner, "new version ready" prompt (updates never interrupt editing).
- Design system: tokens (`src/styles/tokens.css`), dark default + light theme, System/Dark/Light switch in Profile.
- Shared UI: Button, Card/CardButton, Dialog, BottomSheet, ConfirmDialog, EmptyState, Spinner, ErrorBoundary, Toast.
- Accounts: `AuthProvider` lazily loads supabase-js only when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are set.
  Register (with email confirmation), sign in, sign out, forgot password, and set-new-password after a reset link (PKCE flow).
  Without config the app runs in **local mode** and Profile says plainly that accounts aren't set up. No fake login.
- Profile: account, appearance, device storage usage with "Protect my projects" (persistent storage), About.
- **Not verified yet:** sign-up/sign-in against a real Supabase project (needs owner setup, see DEPLOYMENT.md).
- Phone toolchain fixes: Workbox minifies `sw.js` only on CI; npm scripts set `VSCODROID_PLATFORM_FIX=0` (see CLAUDE.md).

## Milestone 2 — Projects and local storage
- Versioned project JSON (`src/modules/core/schema.ts`, schema v1): canvas, clothing type, template version, typed layers
  (fill, image, paint, text, shape), export settings, metadata (favorite, archived, tags, publish status), sync status,
  version counter. `migrateProject()` validates, fills defaults, drops unknown layers, rejects newer formats; migration
  steps run in order (`runMigrations`).
- IndexedDB wrapper (`src/modules/core/storage.ts`, no dependency): `projects`, `versions`, `assets` stores; friendly
  errors for missing IndexedDB and full storage.
- Project operations (`src/modules/core/projects.ts`): create, save, rename, duplicate (copies images with new IDs),
  delete (project + versions + assets in one transaction), favorite, archive, search/filter, version snapshots (newest 30
  kept), restore (snapshots the current state first, so a restore can be undone).
- Autosave (`src/modules/core/autosave.ts`): edits apply instantly, saves are debounced (0.8 s) and serialised so a slow
  save never overwrites newer edits; flushes when the app is hidden or closed; retries on failure; a history snapshot
  at most every 5 minutes while editing.
- UI: Create (T-shirt creates a project; Shirt/Pants show "Coming soon" and why), Projects (grid, search, filters,
  ⋯ / long-press options sheet, delete confirmation), project screen (`#/projects/<id>`: name, description, background
  colour or transparent, save indicator, version history with restore), Home (Continue editing, Recent projects).
- The drawing editor itself is Milestone 3; the project screen says so plainly.
- Tests: 40 total (schema + migrations, storage/project operations against fake-indexeddb, autosave race and error
  cases, create→edit→restart→reopen journey, list search and confirmed delete, Home).

## Milestone 3 — Classic clothing editor
- **Template geometry** (`src/modules/templates/geometry.ts`): Shirt/Pants 585×559 regions (torso, arms/legs: front,
  back, left, right, up, down) measured from Roblox's official `Template-Shirts-R15.png` / `Template-Pants-R15.png`
  (verified 2026-11-29). `npm run verify:template` re-downloads the official files and checks every region edge
  (needs network; not part of CI). T-shirt is 512×512. AvatarForge draws its own guide overlay; Roblox's branded
  template image is not shipped.
- **Schema v2** (migration from v1): pattern and gradient layers, `regionId` on part colours, image `crop` and
  `adjust`; Shirt/Pants get the template version.
- **Editor** (`#/edit/<id>`, lazy-loaded, full screen): canvas at native template resolution, rendered on
  requestAnimationFrame; pinch zoom + two-finger pan, one finger pans empty space; tap select, drag move, corner
  handle resize, top handle rotate, long-press opens layer options. `touch-action: none` so the page never scrolls.
- **Tools**: Move/select, Brush, Fill (whole template part · connected area · background), Text, Box, Circle, Eraser
  (on drawing layers); "More tools" adds Line, Pencil (pixel-sharp), Pick colour. Tools carry a basic/advanced level
  so Milestone 4 can hide some without a separate format.
- **Add sheet**: photo from gallery / camera (PNG, JPEG, WEBP; validated, large images downscaled, always fitted
  keeping aspect ratio, never stretched), text, colour block, gradient, and original procedural patterns (stripes,
  checks, dots, stars), placed on a chosen template part.
- **Layer options**: name, opacity, colours, pattern size/angle, gradient type/direction, font/alignment/bold, shape
  fill/outline, image crop and colour adjustment (brightness, contrast, colour strength; non-destructive), exact
  X/Y/size/rotation (More tools), hide, lock, bring forward/send back, duplicate, delete (confirmed, undoable).
- **Layers sheet**: list, select, hide/lock, reorder, canvas background (colour or transparent).
- **Undo/redo**: snapshot history of the artwork (memory-bounded); drags record one step.
- **Saving**: autosave as before; drawings saved as PNG assets in IndexedDB; unused assets pruned on close;
  project thumbnails generated for the project list and Home. Template guide and flattened Preview toggles.
- **Known limits**: canvas colour adjustments need `ctx.filter` (Chrome on Android has it; other browsers show the
  image unadjusted). Eraser works on drawing layers only (other layers are edited or deleted). No free-form
  selection/lasso yet. Browser tests (Playwright) are still planned.
- Tests: 86 total (adds geometry, flood fill, history, layer ops, view math, image fit, crop/adjust, editor screen
  add→autosave→undo/redo→restart).

## Milestone 4 — Guided and Quick Edit modes (+ Template Library) ✅
- **Schema v3** (migration from v2, no data changes): optional layer `colorRoles` (primary / secondary / accent mapped to
  colour properties), `clipRegionId` (layer drawn only inside a template part; `canvas` for a T-shirt) and `fitMode`;
  star, heart, triangle and diamond shapes; zigzag, hearts and grid patterns. Patterns now anchor at the layer's
  top-left corner (bands one cell tall show one clean row).
- **Template Library** (`#/templates`, spec Module 5): 21 original starter designs built only from editable layers on
  the verified regions — 7 Shirts, 4 Pants, 5 T-shirts across streetwear, Y2K, cute, minimalist, fantasy, futuristic,
  sportswear, casual, luxury-inspired and anime-inspired, plus 5 **Illusion** templates (stylised fabric shading on a
  normal Shirt/Pants: Slim Waist Shade, Athletic Shade, Cropped Layer Look, Shaded Sleeves, Slim Leg Illusion; no skin
  or body detail). Each has name, style, type, creator (AvatarForge), description, licence ("Free to use and modify,
  including for items you sell"), free/premium flag (all free; no paywall) and a preview rendered on the phone from the
  template data (cached). Type and style filter chips, detail sheet, **Use this template** (independent copy with new
  ids, thumbnail saved). Reached from Create ("Start from a template") and Home ("Recommended templates", lazy-loaded).
- **Guided creation** (`#/guided`, first option on Create): clothing type → style → colour set (10 presets, the
  design's own colours, or custom) → starter design previewed in those colours → opens the editor in Guided mode with
  the Colours panel open for fine-tuning.
- **Editor modes** (switch from the chip in the editor header or ⋯; remembered per device; new users start in Guided):
  Guided = Move, Brush, Fill, Text + Colours; Quick Edit adds Box, Circle, Eraser and the Layers button; Advanced adds
  Line, Pencil, Pick colour and exact numbers. Modes only change what's shown; all edit the same project.
- **Colours panel**: recolours the design's colour groups (template roles) with a preset or one colour per role; only
  role layers change, the user's own drawings/photos don't; one undo step per opening.
- **Quick Edit actions**: change colours by role, swap pattern (layer options), replace graphic/image, move/resize,
  add text, Duplicate design (⋯ menu), apply presets.
- **Image in a part** (+ Add → Image in a part): tap a part on a mini map of the template (or choose from a list; a
  T-shirt uses the whole canvas), choose **Fit** (whole image visible) or **Fill** (covers the part), pick or take a
  photo. Placed without stretching and clipped to that part in the editor, preview, thumbnails and export. Layer
  options add Replace image / Replace graphic with a photo (keeps part and fit mode), Fit/Fill re-fit and Unclip.
- **Tips**: one short dismissible beginner tip at a time in Guided/Quick Edit (dismissals remembered).
- Tests: 173 total (adds schema v3 migration, colour roles, every template's validity/bounds/roles, independent
  copies, recolour-by-role, Templates screen, Guided flow, modes and tips, Guided recolour + undo + mode switch,
  fit/fill math per region, clip round-trip).

## Milestone 5 — 3D avatar preview ✅
- **Module** `src/modules/avatar-preview/`, loaded only when opened. Three.js (core + OrbitControls) sits in its own
  chunk (~138 KB gzipped); the startup bundle doesn't include it.
- **Avatar** (`rig.ts`, `uv.ts`): blocky R6 body (torso 2×2×1, arms/legs 1×2×1 studs, head with a simple original face).
  Every box face samples its verified template region. Faces are mapped "as seen from outside", following how the
  official template net folds: FRONT reads correctly from the front, BACK from behind, R/L are the avatar's right/left,
  and the right-arm/leg group is the left half of the image. Unit tests check every seam of the net.
- **R15** ("Jointed"): torso and limbs split at the official dotted R15 lines (torso y=170; limbs y=407 and y=446),
  so each segment shows the matching rows of its faces. This is an approximation: real R15 bodies are meshes with
  their own proportions and UVs, and Roblox's exact R15 clothing mapping isn't published as geometry.
- **Clothing** (`compose.ts`): torso/arm texture = skin → pants torso → shirt → T-shirt on the torso front; legs =
  skin → pants. Transparent pixels show skin; a solid design background covers the part (as on Roblox, and the
  preview says so). "Wear with" pairs the project with another clothing type (e.g. shirt + pants).
- **Controls**: drag to turn, pinch to zoom, Front/Back/Left/Right/Reset, R6/R15, skin colours, background colours,
  Soft/Studio/Dramatic lighting, "Save screenshot" (share sheet, or download if sharing files isn't supported),
  "Orientation check" (each template face drawn in colour with its name and a ▲ top marker).
- **Performance**: renders only when the camera moves or a setting changes; pauses while the app is hidden; pixel ratio
  capped at 2; no mipmaps; all GPU resources released on close.
- **Entry points**: editor header **3D** button (shows the live design, unsaved strokes included) and **View on 3D
  avatar** on the project screen (`#/preview/<id>`, renders the saved project with its images).
- **No WebGL**: a clear message instead of the avatar. Disclaimer always shown: "Preview only — Roblox may render
  clothing slightly differently."
- Tests: 22 (UV corners, face winding/orientation, seams, R15 cuts, rig sizes, texture order, no-WebGL fallback,
  design error, pairing list, route).

## Milestone 6 — AI Design Assistant (paused by owner)
- **Paused by owner on 2026-11-29**: AI will be added later. In the app it is shown as **Forge AI — Coming soon**
  (Home card and editor ⋯ menu). There is no prompt box and nothing is sent anywhere.
- On `main`: the design-operation schema, provider adapters (Anthropic + OpenAI-compatible, e.g. GitHub Models or
  Cloudflare Workers AI), the `ai-design` Edge Function (`supabase/functions/`) and the credits migration, with tests.
- On branch `wip/ai-assistant`: the unfinished client, project-context builder and applier.
- To resume: configure Supabase + a provider key as Edge Function secrets, merge the WIP branch, build the Forge AI sheet
  (prompt → preview → apply/undo), and replace the coming-soon sheet.

## Milestone 7 — Export Center
- **Export & publish hub** (`#/export`, Home card): pick a design to export, or **restore a backup** file.
- **Export screen** (`#/export/<id>`, editor ⋯ → Export PNG, project screen → Export & download):
  1. Final image exactly as it will be exported (checkerboard shows transparency). Shirts/Pants: **Clear outside the
     parts** (on by default; Roblox ignores those areas).
  2. **Checks** (pass/warn/fail): clothing type; exact size (T-shirt 512 × 512, Shirt/Pants 585 × 559); PNG format;
     template version; empty design (fail); see-through parts on Shirts/Pants (warn: skin shows); content outside the
     parts; file size. Any ✕ disables export.
  3. **Create PNG file**: pixel-exact (`putImageData`, no scaling), then the PNG header of the generated file is read
     back to confirm format and size before showing "Ready". **Save to phone** (download) and **Share** (Android share
     sheet; cancelling is not an error). A successful export moves the publishing status from Draft/Editing to **Exported**.
- **Product pictures**: 420 × 420 PNGs of the design on the 3D avatar (front, optional back), rendered offscreen with
  Three.js loaded on demand. Without WebGL a clear message is shown instead.
- **Project backup**: `.avatarforge.json` with the editable design and its pictures (base64). Restoring validates and
  upgrades the format and always creates a new project. 60 MB limit.
- **Export history**: IndexedDB `exports` store (DB version 2), shown on the Export and project screens; removed with
  the project. Generated files themselves are not kept.
- Official facts (create.roblox.com/docs/art/classic-clothing, checked 2026-11-29): T-shirt is "a square image, such as
  512x512"; export .png or .jpg; no file size limit is published (we warn above 4 MB as our own guard); the upload fee
  is described as "currently" with a link, never hardcoded as permanent.
- Tests: 24 (validation rules, masks, clear-outside, PNG header checks, file names, backup round-trip/migration/
  import-as-copy/rejections, export history, Export screen flow with canvas stand-ins, hub restore).
- Known limits: real encoding, downloads, sharing and the 3D pictures need checking on the phone (jsdom has no canvas
  or WebGL). JPG export isn't offered (PNG keeps transparency).

## Milestone 8 — Roblox Publishing Assistant
- **Roblox facts re-verified on 2026-11-29** (`docs/ROBLOX_REFERENCES.md`, `publishing/robloxFacts.ts`): upload in a
  browser via Creator Dashboard → Avatar Items → Classics; fee currently "80 Robux per submission"; uploading needs ID
  verification or a linked parent account; selling needs more (membership etc.); no published name/description limits;
  Open Cloud Assets API does **not** list classic clothing for upload.
- **Schema v4** (migration from v3): `publishing` = status history, checklist, listing text, last-export fingerprint.
- **Statuses**: AvatarForge sets only what it knows (verified export → Exported; design changed after export and not
  yet submitted → Editing, with a "changed since export" warning). Everything on Roblox's side (Submitted, Moderation
  pending, Approved, Rejected, Published) is set by the user, logged with time, optional note and "You updated this".
- **Publishing Assistant** (`#/publish/<id>`, from the project screen, the Export screen after a file is made, and
  Home): status + export prompt; "Before you start" (Roblox controls eligibility, fees, moderation and sales;
  AvatarForge doesn't upload or take a cut, never asks for passwords/cookies); name/description/price notes with
  counters (AvatarForge suggestions), a small local check for scams/links/contact details/swearing (Roblox moderation
  decides) and Copy buttons; persisted submission checklist; **Mark as ready for submission** (needs an up-to-date
  export and a name); Creator Dashboard button + steps; status updater and history; honest Open Cloud note.
- Projects: status badge on cards (after Editing) and a **Publishing status** filter. Home: **Publishing** section.
- Duplicates/restored backups start fresh (prepared text kept). Export screen's next-step text corrected to Creator
  Dashboard (not Studio).
- Secure Roblox OAuth architecture documented for later in `ARCHITECTURE.md`; nothing built.
- Tests: 268 total (adds 13 publishing unit tests incl. fingerprint stability and v4 migration, 6 screen/filter tests).

## Milestone 10 — Cloud sync and production readiness
- **Database** (`supabase/migrations/20261130090000_cloud_sync.sql`): `profiles` (auto-created on sign-up),
  `projects` (document JSON + cloud `version` + soft delete), `project_versions` (last 20 per project, by trigger),
  `assets`, `exports`, `collections` + `collection_projects`; constraints, indexes, owner-only RLS on every table
  (anon revoked), triggers that stop cross-account links; private Storage bucket `assets` (10 MB, PNG/JPEG/WEBP/JSON,
  each user only in their own folder). The Milestone 6 AI-credits migration was reviewed: idempotent, consistent, unchanged.
- **Deploying from a phone**: `supabase-migrate.yml` applies migrations and deploys the Edge Functions on push (or
  manually) once the `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` secrets exist; without them it skips with a
  notice. **Not deployed yet**: the live project has no tables until the owner adds the secrets (DEPLOYMENT.md).
- **Policy tests** (Journey F): `supabase/tests/rls_isolation.test.sql` run by `db-tests.yml` on a throwaway Supabase.
- **Sync engine** (`src/modules/sync/`): local-first; claims local-only projects on sign-in, pushes edits (pictures
  first, resumable), pulls other devices' changes, new-phone restore, deletions both ways with tombstones; version-based
  conflict detection with conditional writes on both sides; keep mine / use the other device's / keep both; per-project
  errors with back-off; runs at start, on reconnect, on foreground, after edits, every 3 min.
- **UI**: cloud badge on every Library card (Backed up / Waiting / Backing up… / Backup failed / Choose a version), a
  conflict banner, Profile → **Cloud backup** (status, progress, Sync now, Restore from cloud, conflict chooser), offline
  banner mentions backing up later, **Delete account** with typed confirmation (`delete-account` Edge Function), and
  plain-language **Privacy policy** and **Terms** pages (drafts for the owner to have reviewed).
- **Production readiness**: Content Security Policy (meta tag, production only); `npm run check:secrets` in CI and
  deploy; safe error messages; upload limits enforced on the phone, in Storage and in table constraints; the only
  chunk over 500 kB is the lazy Three.js chunk (startup JS ≈ 96 kB gzipped). Accessibility spot-check of the new UI:
  every control has a visible text label, status text uses `role="status"`/`aria-live`, badges use icon + words (not
  colour alone), dialogs reuse the shared accessible Dialog.
- **Library sync** (`src/modules/sync/library.ts`, `merge.ts`; migration `20261201090000_library_sync.sql`): collections
  with membership, export history (metadata only, never the PNG/JSON files) and Forge Academy progress now sync in the
  same run, after projects. Collections: dirty tracking via `updatedAt`, conditional cloud updates on `version`, soft
  delete with local tombstones (a collection changed elsewhere after the deletion is kept, with a notice); name = last
  writer wins on `name_updated_at`; membership = union with per-project add/remove times (removals are tombstone rows);
  memberships of designs not yet in the cloud follow on a later run. Exports: append-only, pushed once, other devices'
  records pulled for designs on this phone. Academy: furthest step, completed if completed anywhere; "reset progress"
  clears the cloud's older rows. The database triggers apply the same merge rules, so a stale write can't undo a newer
  change. Per-item errors with back-off (bookkeeping in the new IndexedDB store `cloudSync`, DB version 6).
- Google sign-in deferred by the owner.
- Tests: sync engine (19, incl. Journey D), library sync (14) and merge rules (7), delete-account logic (3), cloud UI (7).
  Database policy tests (45 pgTAP checks, Journey F, incl. collections, exports and Academy progress isolation and
  server-side merge rules; 19 before library sync) pass on GitHub Actions; CI, Pages deploy and the database-deploy workflow
  (skipping until the secrets exist) are green as of commit d3565e7.

## First release checklist (spec §17)
| Requirement | Status |
|---|---|
| Mobile-first installable PWA | ✅ |
| User accounts and home dashboard | ✅ (email accounts; custom SMTP needed before inviting others) |
| Project management and local-first saving | ✅ |
| Classic T-shirt, Shirt and Pants editor | ✅ |
| Touch-friendly editing, layers, undo/redo | ✅ |
| Guided Mode and Quick Edit Mode | ✅ |
| 3D clothing preview | ✅ |
| AI integration when credentials are configured | ⏸️ Paused by owner ("Coming soon"); server side built |
| Export Center and Roblox publishing assistance | ✅ |
| Forge Academy basics | ✅ |
| Cloud synchronization and security policies | ✅ built and tested; ⚠️ live only after the owner adds the 2 deploy secrets |
| Automated tests and deployment documentation | ✅ (browser tests with Playwright still planned) |

## Roadmap after the first release
- **3D Accessory Studio phase 1 is built** (see its section below). **Body Morph Studio phase 1 is built** (game
  characters + body-scale preview, see its section below). Still planned: Marketplace body-shape items (not built, no
  fake morphs; the accessory studio shows an honest info card), layered clothing (cages), real UV unwrapping (box-projected
  patterns and freehand painting are built, see "Texture patterns" and "Freehand texture painting" under the 3D
  Accessory Studio), Rthro-scale limits. Verified facts: docs/ROBLOX_REFERENCES.md → 3D accessories. Originally to verify (Roblox rules change): UGC creator eligibility and upload fees; accessory
  technical requirements (size bounds, triangle and texture limits, attachment points, layered-clothing cages); and
  Marketplace policy on items that alter, imitate or hide body parts. A GLB export is never automatically
  Marketplace-ready. Meanwhile, the 2D **Illusion** templates cover the classic-clothing version of this idea.

## Owner actions pending
- Test templates, Guided creation, modes and image-in-a-part on the phone (checklists in `TESTING.md`).
- Test the 3D preview on the phone, especially the **Orientation check** (checklist in `TESTING.md`).
- Test exporting on the phone: PNG download/share, product pictures, backup and restore (checklist in `TESTING.md`).
- Test the Publishing Assistant on the phone (checklist in `TESTING.md`).
- **Add the two GitHub secrets and run "Deploy database and server functions"** (DEPLOYMENT.md) so cloud backup and
  account deletion work. Until then, signed-in users see "Cloud backup isn’t set up on the server yet".
- Test cloud backup on the phone (checklist in `TESTING.md`).
- Have the Privacy policy and Terms reviewed before public launch; connect a free SMTP provider before inviting others.

## Milestone 9 — Forge Academy and product preparation
- **Schema v5** (migration from v4): `product` = category, `variantOf`/`variantName`, `outfitId`, `pictureAssetIds`. The item
  name and description stay in `publishing.listing` (shared with the Publishing Assistant, not duplicated).
- **IndexedDB v3**: `collections` store; deleting a project removes it from collections. New asset type `product`.
- **Product page** (`#/product/<id>`, from the project screen and the ⋯ sheet): 3D product pictures (front + back,
  saved with the design), item name/description, category, colour variations, outfit set, collections.
- **Colour variations**: an independent copy recoloured through colour roles (only role layers change), linked to the
  original. Designs without colour roles get a clear explanation instead.
- **Matching pants/shirt**: picks a starter of the same style (or an everyday one; never illusion by accident), uses
  the source's colours by role, copies the category and links both as an outfit set. **Wear together** opens the 3D
  preview with both (`#/preview/<id>?with=<other>`).
- **Collections** (`#/collections`, from Projects and Home): create, rename, delete (confirmed; designs stay), add and
  remove designs, outfit sets grouped with Wear together.
- **Forge Academy** (`#/academy`, from Home and Profile): Your first shirt, Your first pants, A matching outfit, Layers,
  Export for Roblox, Your first upload, and Forge AI (locked, coming soon). Coach marks highlight the real control and
  each step finishes only when the user really does it (app events/routes). Back, Skip step, Exit; progress and resume
  saved on the device.
- Tests: products (core, matching, screens) and Academy (engine, definitions, overlay run, list).
- Known limits: product pictures need WebGL (a clear message otherwise); the coach ring needs the target on screen (a
  hint is shown when it isn't); jsdom can't test real layout, so the ring placement needs a phone check.

## Visual redesign — "violet creator studio" (owner request, 2026-11-29) ✅
- Matches the owner's reference mockup: dark violet background with static glows, gradient pill buttons with glow,
  rounded violet cards, Outfit font (bundled, offline). **Dark is now the only theme**; the appearance setting was removed.
- **Five-tab navigation** (owner request; deviation from the spec's four): Home · Library · Create (raised centre) ·
  Publish · Profile. Tutorials now say "Library" and point Export at the Publish tab.
- **Avatar pictures**: cards, the Home hero and Profile show each design worn by the 3D avatar. Rendered one at a time,
  cached in IndexedDB store `avatarThumbs` (**DB v4**) by design hash, only when the card is on screen; flat thumbnail
  without WebGL. Home without designs shows a showcase outfit made from our own starter templates.
- **Home**: hero banner with Create New Design, Guided/Templates tiles, Your creations carousel (first card =
  continue editing), publishing, more tools, recommended templates.
- **Editor**: left tool rail, dark studio grid canvas, floating undo/redo, pill tabs (Colours · Layers · + Add), and a
  **Save** button that flushes the autosave.
- **Profile**: avatar header with real counts from this phone (designs, exported, published); no social stats.
- No Store, prices, earnings, followers/levels or Roblox branding were added; publishing stays an honest handoff.
- Details: `docs/DESIGN_SYSTEM.md`. Tests: five-tab nav and active tab, avatar thumbnail cache (render once, re-render
  only on design change, shared in-flight render, no cache without WebGL, removal with the project).
- Known limits: avatar pictures and the look itself need a phone check (jsdom has no WebGL or real layout).

## 3D Accessory Studio — phase 1 (owner request, 2026-11-30)
- **Verified first** (docs/ROBLOX_REFERENCES.md → "3D accessories", checked 2026-11-30): 4,000-triangle limit, single
  mesh, watertight, Classic-body size boxes, 2048×2048 Marketplace texture limit, exact attachment names, the
  Marketplace body/obscuring policy, fees (80 / 500 Robux for emissive). Unknowns are marked there (GLB import support,
  attachment coordinates, Rthro scale, rules on "body-shape" accessories).
- **Schema v6** (migration 5 → 6): `projectType: 'accessory'` and `accessory` (attachment, palette by colour role, up to 12
  parts with shape sliders, position/rotation/scale, colour role, material). Accessory documents keep
  `clothingType: 'tshirt'` as an unused local placeholder so clothing-only code paths (editor, export, templates,
  products, thumbnails, Library filters) never see a missing value; always check `projectType` first. The placeholder is
  never sent to the cloud: sync writes `project_type` from the document and `clothing_type` NULL for non-clothing rows
  (migration 20261202090000 makes `clothing_type` required only for `classic-clothing` and fixes accessory rows synced
  earlier). Pulls read the document, so old and new rows both restore correctly. Plain JSON, synced like any project. `editPath()`/`projectTypeLabel()` in
  core/projects route and label it; Library has a "3D Accessories" filter; cards show the studio's saved picture.
- **Studio** (`#/accessory/<id>`, lazy, src/modules/accessories): reuses the avatar-preview `AvatarScene` (new small
  helpers: addObject/removeObject/requestRender/setOrbitEnabled/viewCamera/focusHeight). 12 original parametric parts
  (cap, beanie, crown, horns, halo, cat ears, visor, mask, wings, backpack, tail, shoulder pad), attachment picker with
  the Roblox names, violet size-limit box, drag modes (turn view / move / rotate / resize) plus sliders, palette roles
  and presets, matte/gloss/metal/glow materials, undo/redo (merged per slider drag), autosave via `useProjectSession`.
  Pixel ratio capped at 1.5, rendering pauses off screen and when hidden, all GPU data disposed on close.
- **Live checks**: triangles, size vs the attachment's box, head contact (hat/hair/face), single mesh, texture, emissive
  fee warning. Pass / warn / fail with plain explanations.
- **Export**: GLB (GLTFExporter, lazy), all visible parts merged into one mesh, origin at the attachment, 1 unit =
  1 stud, vertex colours; Download or Share. Shows: "This file is a starting point — Roblox requires extra steps (e.g. in
  Roblox Studio) and moderation before it can be sold. It is not automatically Marketplace-ready." No upload.
- Entry points: Create → "3D Accessory", Home → More tools → "3D Accessory".
- **Preset library** (src/modules/accessories/presets.ts): 23 original presets (crowns, halos, horns, ears, headphones,
  masks, visor, helmet, wizard hat, backpacks, jetpack, wings, tails, shoulder pads, flower crown, cap) built only from the
  existing part kinds, palette roles and materials, on verified attachment names. A new (empty) accessory opens a "Start
  from a preset" sheet (or "Start empty"); Parts → "Add preset" asks Add (merge, keeps attachment/colours, moves parts to
  stay in place, max 12 parts) or Replace. Copies get new part ids; undo works. Category chips; thumbnails rendered on the
  phone with the studio's AccessoryView on one off-screen canvas (lazy, cached by preset id + version, flat card without
  WebGL). Glow presets show the 500-Robux emissive note. Tests: every preset normalises unchanged, passes the checks
  (only the glow warning), deep copy, merge vs replace.
- Tests: schema v6 migration/normalisation, generators (triangles, bounds), limit checks, GLB header + single mesh,
  undo stack, studio journey (create → parts → undo/redo → checks → export note).
- Known limits: attachment positions on our blocky avatar are approximations; materials are preview-only; the 3D view and
  gestures need a phone check (jsdom has no WebGL). Old `#/edit/<id>` links to an accessory redirect to `#/accessory/<id>` (and the reverse).
- **Hair (schema v7, migration 6 → 7)**: 24 original procedural hair kinds in src/modules/accessories/hair.ts — a scalp
  base plus style modules (buzz, short crop, spikes, side fringe, curtain bangs, undercut, mohawk, side shave, wolf cut,
  wavy medium, bob, hime cut, long straight, long wavy, high/low ponytail, twin tails, space buns, bun, braid, twin braids,
  curly volume, locs) on HairAttachment. Parts carry a `hair` shape (length, volume, fringe side, part side, curl, tilt;
  strand count = `count`); designs carry `hairColor` (root, optional two-tone tip, optional highlights), applied as
  vertex colours in the preview and the GLB. Closed, smooth-shaded solids sized for our blocky head; segment counts
  adapt to the strand count (each style ≤ 2,600 triangles at max sliders) and every vertex stays inside the verified
  Classic hair box (3 × 5 × 3.5, 2 up / 3 down). New "Soft sheen" material (preview only). 26 hair presets (13 typically
  worn by women, 13 by men) under a "Hair" category with neutral chips (Long, Medium, Short, Updos, Textured, Anime) plus
  "Women’s picks"/"Men’s picks" (nothing is gated). Studio: "Add hair" grid, hair style sliders, a Hair colour row under
  the 3D view (natural + fantasy swatches, custom, two-tone, highlights); the camera frames the head when hair is edited.
- Fix: saving no longer turns part `count` 0 into 1 (beanie without pompom, backpack without pockets, bob without
  ridges); per-kind minimum `minPartCount` in schema.ts.
- Hair still needs a phone check: look of each style on the avatar, framing, colour row scrolling.
- **Auras (schema v8, migration 7 → 8)**: 10 original procedural aura kinds in src/modules/accessories/aura.ts — flame
  ring, energy spikes, back flame, orbit rings, floating crystals, lightning, sparkle stars, smoke wisps (twisted ribbons),
  wing aura (three overlapping feather rows, 7/9/11 by default, mirrored) and crescent halo. Parts carry an `aura` shape
  (spread, height, twist, taper; plus size/count/thickness); designs carry `glowColor` (core → optional edge), written as
  vertex colours in the preview and the GLB. Closed solids (smooth tongues/ribbons/tori, hard-edged crystals, stars,
  spikes and bolts), default material Glow. Adaptive segments keep each kind ≤ 2,400 triangles at max sliders; the
  shape is scaled uniformly to fit the verified Classic box of its attachment (BodyBackAttachment, Waist back/front).
  Back and hair boxes now use the page's depth offsets (back 1.5 front / 3 behind, hair 1.5 front / 2 behind).
  New check "Covers too much of the avatar": the avatar's front/back silhouette is sampled on a 0.1-stud grid and the
  accessory's triangles projected onto it; warns above 50% front / 80% back — an AvatarForge estimate (the policy says
  "majority" without a number). 12 "Aura" presets (Inferno, Frost, Void, Thunder, Celestial, Sakura Petals, Toxic, Shadow
  Wisps, Solar Ring, Crystal Orbit, Storm Wings, Moonlit), each warning only with the 500-Robux glow note. Studio: "Add
  aura" grid, aura shape sliders, a Glow colour row (sets, custom core, two-tone edge), an info card (particles and
  animation can't be sold; ID verification), and the camera frames the whole avatar when an aura is added. No
  particles, animation or post-processing in the preview; the glow is a static emissive tint.
- Auras still need a phone check: look of each kind and preset, camera framing, glow row, frame rate on a low-end phone.
- **Roblox-ready export + fuller hair** (no schema change): the export (exportGlb.ts, own glTF writer gltf.ts, PNG
  encoder png.ts) writes ONE node and mesh named "Handle" (POSITION/NORMAL/TEXCOORD_0, triangles, origin at the
  attachment, Y up, +Z front, 1 unit = 1 stud), as .glb and a self-contained .gltf (the format the 3D Importer lists).
  Every piece is welded (merge by distance 0.001 studs, mesh.ts) into a closed shell; new "Closed mesh" check counts open
  and non-manifold edges and fails only on open edges (0 for every part kind and all 61 presets, tested). Colours are
  baked into a texture atlas (atlas.ts: one island per part on a 4 px grid with 16 px padding and 8 px edge dilation so islands stay apart down to mip level 2, sRGB-encoded, 256–1024 px; hair: roots → tips and a light
  band across each clump, streaks in their own half; auras: core → edge); no vertex colours. Glow parts add a greyscale
  emissive mask; the note gives EmissiveStrength 0–40 and the 80/500 Robux fees and points to the Accessory Fitting
  Tool. Hair: the scalp is a superellipsoid (exp 10) that hugs the blocky head; locks are lofted lens-shaped clumps
  (smooth, tapered to a soft point, even lengths with ±2.5% variation); long/wavy styles use 2–3 staggered rows (crown,
  mid, under-layer); spikes are chunky lens spikes. Preset versions bumped to 2 (thumbnails re-render). An empty
  accessory shows a neutral "Add a part to start" badge. Phone check needed: hair look, .gltf import in Studio.
- **Phase 2 rigid items (schema v10, migration 9 → 10)**: 24 original parametric kinds in src/modules/accessories/items.ts —
  round/square glasses, visor shades, eye patch, earrings/ear cuffs, headphones, bow, ribbon tie, tie, chain with pendant
  (coin/gem/heart), rigid scarf, bandana, back sword (sheath + hilt), back shield (round/heater/hex), back guitar (original
  offset body), quiver with arrows, top hat, ranch hat, beret, bucket hat, rigid hood shell, orbit crown and hair clips
  (barrettes, flower clips). Closed solids only (capped lathes, closed/capped tubes, boxes, extrusions, ellipsoids); size
  and thickness sliders are relative and mapped per item, and the shape is scaled to stay inside the verified box of its
  suggested attachment (Face, Neck, Back, Hat, Hair) at any slider value — tested at every slider corner (0 open edges,
  ≤ 2,400 triangles). Crisp items use the hard-edge normals. The "Add a part" picker is grouped (Headwear, Face, Neck,
  Back, Hair clips, Body). 30 new presets (Scholar glasses, Cyber shades, Pearl earrings, Knight's back shield, Rockstar
  back guitar, Archer quiver, Cozy scarf, Bunny bow, Golden chain…) in new Neck and Hair clips categories; preset
  thumbnail cache version 2. Phone check needed: look and fit of each item on the avatar.

### Texture patterns (schema v12, 2026-12-01)
- Every solid part (not hair/auras) can have a surface **Pattern** in Edit → Pattern: Flat (default), Stripes, Checker,
  Dots, Gradient, Scales, Weave — original parametric designs (src/modules/accessories/pattern.ts). First colour = the
  part's colour role, second colour = its own picker; Repeats (1–16, hidden for Gradient) and Pattern rotation sliders.
- Mapping: automatic box projection in the part's own space (each vertex uses the side its normal faces most, scaled by
  the part's largest side). Honest limit: the pattern jumps where two projection sides meet; no UV unwrapping.
- Preview: a 128 px sRGB DataTexture per patterned part on the studio mesh. Export: a 128 × 128 'pattern' atlas island
  (atlas.ts) painted by the same function, with the usual 4 px grid, 16 px padding and 8 px edge dilation, so islands
  stay apart at mip level 2. Flat parts keep the 16 px solid island.
- Schema 11 → 12: optional `pattern` on accessory parts; absent = flat colour, so old projects look the same.
- Freehand painting: built on the same projection in schema v13, see "Freehand texture painting" below.
- Phone checklist: pick a hat part → Edit → Pattern → each pattern shows on the 3D view; change second colour, repeats
  and rotation live; Undo works; Flat removes it; export GLB and open it in a glTF viewer / Roblox Studio — the pattern
  matches the preview and neighbouring parts don't bleed colour at a distance; reopen the project — pattern kept.

### Freehand texture painting (schema v13, 2026-12-02)
- Solid parts (not hair/auras): Edit → Paint → "Paint on the 3D view" (or the Paint mode button under the view). One
  finger paints the selected part; orbiting needs Turn view (paint mode disables orbit). Brush colour, size
  (Fine/Small/Medium/Large), Eraser, Clear paint (confirmed). A brush bar (colour, eraser) shows under the view while
  painting. One stroke = one Undo step (existing undo stack).
- Layout (src/modules/accessories/paint.ts): the pattern's box projection with the six sides kept apart (+X +Y +Z −X −Y
  −Z); every triangle uses the side its summed vertex normal faces most (painted parts are split per triangle; the
  welded closed-mesh check is unchanged). Each side has a 64 × 64 px layer drawn over the flat/pattern colour.
  Touch → raycast on the selected part → triangle's side → part-space point → pixel; strokes interpolate between
  touches on the same side.
- Honest limits: seams where box sides meet (a stroke stops at a side's edge; opposite sides are separate layers);
  64 px per side is coarse on large parts; no soft brush; no UV unwrapping.
- Storage: `paint.sides` = 6 strings, '' or a palette + base64url run-length code (typically < 2 KB per side).
  Schema 12 → 13: optional `paint`; absent = unchanged look. Malformed sides are dropped on load.
- Preview: 3 × 2 cells of 128 px DataTexture (no mipmaps, so cells don't blend). Export: a 192 × 128 'paint' atlas
  island (3 × 2 cells of 64 px) composited by the same function, with the usual 16 px padding and 8 px dilation.
- Phone checklist: select a hat part → Edit → Paint → Paint on the 3D view → draw on front and top; change colour and
  size; Eraser removes; Undo/Redo a stroke; Turn view orbits again; Clear paint asks first; paint over a pattern;
  reopen the project — paint kept; export GLB and check the paint matches the preview (seams expected at box edges).

## Anime-inspired template collection ✅
- 43 more original starters (library now 100): 17 anime-inspired Shirts (gakuran, haori, shrine-maiden-inspired wrap top,
  magical-girl, mecha pilot, idol, ninja/samurai-inspired with original marks, cyberpunk, cafe uniform, yukata, club track,
  training gi, villain coat, PE shirt, kawaii hoodie), 12 anime Pants/skirts/hakama (all exact outfit-set partners via
  `matches`), 6 anime T-shirt graphics, plus 8 variety looks (gothic, cottagecore, skater, preppy, beach, winter, racing,
  original rock band). Files: `templates/animeKit.ts`, `startersAnime.ts`, `startersAnimeBottoms.ts`, `startersVariety.ts`.
  Genre tropes only, no franchise outfits/crests/symbols. Palettes: Sakura, Neon Tokyo, Twilight Shrine, Mecha Steel.
  Preview cache version bumped to 3.

## Template depth and fabric detail (owner request: "no depth") ✅ phase 1
- `templates/detailKit.ts` adds a detail pass on top of every Shirt/Pants starter (in `templateLayers`), built only
  from existing layer types: per-face shading that follows the verified regions (torso R/L sides darker towards the
  back, back slightly darker, limbs darkest on the inner face, Up faces lit, Down faces dark), hem / sleeve-end /
  under-collar shadows, chest and shoulder top-light, tapered folds with a highlight above (chest V folds, elbows, waist,
  crotch, knees with knee highlight, ankles), dashed stitched seams (side seams, underarm/inseams, outer leg seams, hems,
  cuffs, shoulders, armholes, waistband, fly), soft shadows under pockets/flaps/belts/collars/hoods and inside cuffs
  (derived from each template's own layers), and low-opacity fabric textures guessed from tags (denim twill + fade,
  knit ribs + V stitches, fleece heather, quilt diamond seams + puff, leather/satin/metal sheen, flannel twill).
- Shading uses a hue-shifted near-black and a warm white fading to alpha 0 (no roles), so recolouring keeps the depth;
  strength follows the default base colour's brightness. All detail layers are locked and named "Shading · …",
  "Highlight · …", "Fold · …", "Stitching · …", "Fabric · …". Groups are priority-ordered and trimmed so every
  template stays ≤ 44 layers (`MAX_TEMPLATE_LAYERS`); the two largest templates were slimmed. Zips get teeth, split,
  pull shine; buttons get a rim and shine; drawstrings get aglets and a shadow; hoods a drop shadow.
- T-shirts get no shading: they are transparent decals, so a shade layer would tint the shirt instead of the graphic.
- Preview cache version bumped to 4. Needs a phone check of the look at avatar scale.

### Phase 2: renderer detail features (done, schema v9)
All optional layer fields; absent = the old behaviour, so v8 projects render exactly as before (migration 8 → 9 is a
no-op bump). One renderer (`editor/render.ts`) draws the editor, export PNG, 3D preview textures and thumbnails.
1. Blend modes `blend`: normal, multiply, screen, overlay, soft-light, darken, lighten (globalCompositeOperation).
2. Clipping `clip`: 'layer' (nearest unclipped layer below, like a clipping mask) or 'design' (everything below, not
   the background; normal blend uses one `source-atop` draw, other blends a bounds-limited scratch + destination-in).
   Designs with 'design' clips draw the background last (destination-over).
3. Gradients: extra `stops` (up to 6, hex only) and the 'elliptical' kind (radial stretched to the box).
4. Soft edge `blur` (≤ 16 px): vector layers are rasterised once (ctx.filter, or a downscale/upscale fallback where
   unsupported) and cached by layer object in a 6 MP LRU; images/paint use ctx.filter where supported.
5. Shape `dash` {on, off} for stitching (butt caps).
6. Seeded fabric textures (pattern kinds noise, twill, rib, weave, grain, `seed`): deterministic, seamless alpha tiles
   (`editor/textures.ts`), generated once per kind/size/seed and cached; added at 18% opacity.
7. Layer `group` {id, name}: consecutive members collapse into one row in the layers panel (hide/lock as one).
8. `adaptive`: opacity × 0.72 (white) … 1.44 (black) from the colour structurally under the layer (`editor/layerFx.ts`).
Advanced mode → layer sheet → "Blend and effects", plus gradient middle colours, dashed lines and texture seed.
The detail kit now uses clipped adaptive Multiply shading / Screen highlights, blurred folds, real dashed stitching
and texture fabrics, all in one "Shading & details" group (template preview cache v5).
Not done: polyline/path shape, texture offset/phase.

### Shirts, Pants and Sets (done)
- Owner feedback "shirt has no pattern" = an empty T-shirt (square decal) looked like a broken shirt. Create and
  Guided now offer Shirt / Pants / Set (Shirt + Pants) first; the T-shirt is a secondary "T-shirt graphic" with a mini
  illustration, and its editor shows a faint torso silhouette + "This square is shown on the front of the torso".
- Renderer checked with real pixels (`tests/miniCanvas.ts`, a tiny software 2D canvas): every Shirt template's patterns
  and graphics are visible in the editor/export/preview renderer and on the 3D texture (`shirtPixels.test.ts`).
  Only bug found: Cropped Layer Look's crop edge was body colour on body colour (fixed).
- Pants are bottoms only (`templates/bottoms.ts`): torso limited to the waist & belt band (lower 32% of the side faces,
  `PANTS_WAIST_Y`) + Down face; above is transparent (pants have no background). The pants guide hatches the torso
  above the waistline; Fill > Whole part fills only up to it unless "Whole face" is on.
- Templates tabs: Shirts, Pants, Sets, T-shirt graphics (style chips within each). `templates/sets.ts` derives SETS
  (every shirt + exact `matches` partner, else a same-style pants from `SET_PARTNERS`); 3 new partner pants (Starry
  Flares, Bow Pleat Skirt, Clean Chinos). Set cards show the avatar wearing both (flat pair fallback); "Use this set"
  creates both projects in the shirt's colours, links them and opens the shirt; the editor header has "Switch to
  pants/shirt". Home recommends 2 sets. Preview cache v7.

### Body Morph Studio, phase 1 (done, 2026-12-01)
Facts verified first: docs/ROBLOX_REFERENCES.md → Avatar bodies and body scales. Game characters and Marketplace bodies
are kept apart everywhere (spec §7).
- **Body shape in the 3D preview** (`avatar-preview/avatarScales.ts`, `BodyScalePanel.tsx`): Body → "Shape" opens
  Roblox's Height 90–105 %, Width 70–100 %, Head 95–100 %, Proportions and Body Type 0–100 % (1 % steps, from
  avatar-rules) with presets Default, Slim, Wide, Tall, Small/Mini, Rthro-ish, Rthro narrow. R6 says it ignores all
  five (sliders disabled, "Switch to R15"). Body Type/Proportions are a labelled blocky approximation (about 6 studs at
  100 %). Clothing keeps its template rect on every part (stretched). Up to 3 Accessory Studio projects can be worn;
  they follow their attachment (head items scale with the head, others with the torso). Scales are a UI pref.
- **Rig** (`rig.ts`): `RigDims` sizes per part + shoulders/hips; `attachmentPoints()` reproduces the accessory
  studio's positions for the default body. `uv.ts` `buildBevelBox`: rounded (chamfered) edges where each face keeps its
  whole clothing rect and bevels repeat edge pixels.
- **Body Morph Studio** (`src/modules/body/`, `#/body`, `#/body/<id>`, Create → "Game character"): presets Classic,
  Chibi, Hero, Tank, Lanky, Robot, Animal (ears + tail from accessory parts); sliders for head w/h/d, torso w/h/d,
  arm/leg length and thickness (left/right when symmetry is off), shoulders, hips, rounded edges; skin; add-ons; Wear
  shirt/pants/T-shirt projects. Part limits = Roblox's per-part body boxes. Since schema v11 every character is a
  **project of type 'body'** (design in the `body` field, `core/body.ts`): autosave and version history through the
  shared project session, Library filter "Game characters" with 3D card pictures (the studio saves its view as the
  thumbnail, like the Accessory Studio), rename/duplicate/favorite/archive/delete, and cloud sync (`project_type`
  'body', `clothing_type` null; pgTAP covers it). Phase 1 characters in the old `avatarforge-body` database are moved
  into projects once on start (`body/legacy.ts`, idempotent; the old database is deleted only after every character
  was stored). GLB downloads are not added to export history (it records PNG/JSON files only). Export: GLB with 15 meshes/nodes named Head, UpperTorso, …
  LeftFoot at their places, clothing as up to 3 textures (glTF V flipped), plus the note "For use in your own games …
  Not a Marketplace body …", a size check against Roblox's body box, the R15 part/attachment checklist and "Not in
  this file" (rig, attachments, Humanoid, cages, dynamic head, add-ons).
- Full-screen views: shared `.af-fullscreen` (styles/ui.css) so app banners never cover headers (preview route, Body
  Morph Studio; Accessory Studio via its own rule; coach marks move below banners). Playwright:
  `tests/e2e/fullscreen-banners.spec.ts`.
- Phone checklist: Create → Game character → New (Tank) → drag sliders (smooth?), symmetry off, rounded edges, Wear a
  shirt + pants (template lines up on arms/legs?), Export → Download GLB opens in a glTF viewer with 15 named parts;
  any project → 3D preview → R15 → Shape → presets/sliders, wear a hat + hair accessory and try Tall/Mini/Rthro (stays
  on the head?); go offline: banner must not cover the preview's ← button.
