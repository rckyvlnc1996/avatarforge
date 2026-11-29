# Implementation status

_Last updated: 2026-11-29_

| # | Milestone | Status |
|---|---|---|
| 0 | Repository and architecture | ✅ Done |
| 1 | Application foundation | ✅ Done (accounts need Supabase setup) |
| 2 | Projects and local storage | ✅ Done |
| 3 | Classic clothing editor | ✅ Done |
| 4 | Guided and Quick Edit modes | ⏳ Next |
| 5 | 3D avatar preview | — |
| 6 | AI Design Assistant | — |
| 7 | Export Center | — |
| 8 | Roblox Publishing Assistant | — |
| 9 | Forge Academy and product preparation | — |
| 10 | Cloud sync and production readiness | — |

## Milestone 0 — Repository and architecture
- Vite 8 + React 19 + TypeScript 6 (strict), ESLint flat config, Vitest + jsdom + Testing Library + fake-indexeddb.
- PWA via vite-plugin-pwa: manifest, generated icons (`npm run icons`), service worker precaching the app shell.
- GitHub Actions: CI (`ci.yml`) and GitHub Pages deploy (`deploy.yml`, `BASE_PATH=/avatarforge/`).
- Docs: CLAUDE.md, README, and `docs/*`.
- `.claude/agents/`: 4 vetted role agents from msitarzewski/agency-agents (MIT).
- npm scripts call `node node_modules/...` directly because Android has no `/usr/bin/env`.

## Milestone 1 — Application foundation
- App shell: hash router (`src/modules/shared/router.tsx`), bottom navigation Home · Create · Projects · Profile, lazy-loaded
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

## Next: Milestone 4 — Guided and Quick Edit modes
- Guided creation (type → style → colours → graphics → customise), style/colour presets, Quick Edit, beginner tool set.

## Owner actions pending
- Test the editor on the phone (checklist in `TESTING.md`).
- Optional: Supabase project for accounts (the app works in local mode without it).
