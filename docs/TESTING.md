# Testing

## Automated
| Command | What |
|---|---|
| `npm run typecheck` | TypeScript strict project build (`tsc -b`) |
| `npm run lint` | ESLint (typescript-eslint, react-hooks) |
| `npm test` | Vitest (jsdom) unit and component tests |
| `npm run build` | Production build incl. service worker |
| `npm run check:secrets` | Fails if anything secret-looking is in `dist/` (after a build) |
| `npm run check` | All of the above — required before every commit |

- Tests live next to code as `*.test.ts(x)`; shared setup in `tests/setup.ts`.
- IndexedDB is provided by `fake-indexeddb` in tests, so storage code is tested against a real IndexedDB implementation.
- CI runs the same steps on GitHub Actions (`.github/workflows/ci.yml`).
- jsdom has no 2D canvas: pixel-level logic (flood fill, view math, crop geometry) is tested as pure functions, and the
  editor screen test covers editing, autosave, undo/redo and reopening without drawing pixels.
- The 3D preview's mapping (UV corners, face orientation, net seams, R15 cuts) and texture order are pure functions with
  unit tests; jsdom has no WebGL, so the screen test covers the no-WebGL fallback, errors, pairing and routing.
- Publishing: status transitions, "changed since export", fingerprint stability, checklist persistence, listing checks,
  schema v4 migration (unit) and the Publishing Assistant screen (component).
- Products: schema v5 migration, collections CRUD and the IndexedDB v2→v3 upgrade, colour variations (only colour-role
  layers change), matching-piece planning and creation (type, style, palette reuse, outfit link), outfit sets, product
  pictures kept by copies; Product and Collections screens (component).
- Forge Academy: the step engine (advance only on the real event, route matching, skip/back, resume, progress parsing),
  tutorial definitions, and a full tutorial run with the coach-mark overlay and the Academy list (component).
- Cloud sync engine (`src/modules/sync/engine.test.ts`, in-memory fake cloud with the real conditional-update rules):
  first backup with pictures, conditional updates, pulls, new-phone restore, the conflict matrix and all three
  resolutions, deletions both ways (including "deleted here but changed elsewhere" and "deleted elsewhere but edited
  here"), retry back-off and "Sync now", one failing project not blocking others, resuming an interrupted picture
  upload, oversized designs, offline runs, other accounts' projects untouched, and **Journey D** (offline edit, then
  reconnect: the newer cloud change is not overwritten).
- `delete-account` function logic (auth required, only the caller's files, user kept if files can't be removed, safe errors).
- Cloud backup card, conflict chooser and project-card cloud badge (component).
- **Database policy tests** (`supabase/tests/rls_isolation.test.sql`, pgTAP, **Journey F**): run by
  `.github/workflows/db-tests.yml`, which starts a throwaway Supabase with Docker on GitHub's runner, applies every
  migration and checks that user B can't read, change or delete user A's projects, assets, cloud history, profile or
  Storage files, can't attach rows to A's project, and anonymous visitors can't read projects at all. The output is
  shown on the workflow run's page.
- `npm run verify:template` (network) re-checks the Shirt/Pants template regions against Roblox's official files.

### Templates, Guided and modes checklist (Milestone 4)
1. Home → "Recommended templates" shows previews; tap one → details → Use this template → the editor opens it.
2. Create → Templates: filter Shirts / Pants / T-shirts and styles (incl. Illusion); previews look like the template layout.
3. Create → Guided: Shirt → Streetwear → a colour set → pick a design → it opens in those colours with Colours open.
   Try another set; Undo restores the previous colours.
4. Tap the mode chip (Guided) → switch to Quick Edit (Layers appears) and Advanced (Line, Pencil, Pick colour appear).
5. + Add → Image in a part: tap "Back" on the mini map, choose Fill, pick a photo → it covers only the back. Long-press
   it → Fit whole image / Fill the part / Replace image / Unclip.
6. On a template, long-press a graphic (e.g. the heart) → Replace graphic with a photo.
7. ⋯ → Duplicate design → you're editing a copy; the original is unchanged in Projects.
8. Tips: a 💡 tip shows; ✕ hides it for good.

### 3D preview checklist (Milestone 5)
1. Open a Shirt in the editor → tap **3D**. The avatar wears the design; drag to turn, pinch to zoom; the page doesn't scroll.
2. Tap **Orientation check**: from the front you should read FRONT on the chest, and BACK when you tap **Back**.
   **Left** shows the avatar's left side (its L faces), **Right** its R faces; every label reads upright with ▲ at the top.
3. Turn the check off. Text written on the front of the shirt reads left-to-right from the front, and back text from behind.
4. **Wear with** → pick a Pants project → legs and lower torso show the pants, shirt on top.
5. Try **Jointed (R15)**, skin and background colours, and the lighting options.
6. **Save screenshot** → the share sheet (or a download) gives a PNG of the current view.
7. From Projects → a project → **View on 3D avatar** opens the same preview of the saved design.

### Export checklist (Milestone 7)
1. Home → **Export & publish** → pick a Shirt. The final image matches the design; checks show ✓ / ! / ✕.
2. Toggle **Clear outside the parts**: the preview loses anything outside the template parts.
3. **Create PNG file** → "Ready: …585 × 559 px". **Save to phone** → the file appears in Downloads; open it in Gallery
   or Files and check it looks right and transparent areas stay transparent.
4. **Share** → the Android share sheet opens with the PNG; closing it shows no error.
5. An empty project shows "The design is empty" and **Create PNG file** stays disabled.
6. **Make product pictures** (with back view) → two square pictures of the avatar; save or share one.
7. **Create backup file** → save it. Then Export & publish → **Restore a backup** → pick that file → a new project
   "… (restored)" opens with all layers editable; the original is unchanged.
8. The project screen shows **Export history** with the files you made.
9. Editor ⋯ → **Export PNG** and Projects → a project → **Export & download** open the same screen.

### Publishing checklist (Milestone 8)
1. Export a Shirt (Export screen) → the project card and project screen show **Exported**; the Export screen offers
   **Publishing checklist →**.
2. Projects → a project → **Publish on Roblox**: the "Before you start" facts link to Roblox's pages.
3. **Use the project’s name and description**, edit them, tap **Copy** on each and paste into another app.
4. Type "free robux" or a link in the description → a warning appears.
5. Tick checklist items, leave and reopen: ticks are kept. **Mark as ready for submission** works once exported and
   named.
6. **Open Roblox Creator Dashboard** opens Roblox's site in the browser (sign in there; AvatarForge never asks for it).
7. Change the design in the editor, come back: "The design changed after your last export" and status **Editing**.
8. Set **Rejected** with a note → it appears at the top of History as "You updated this".
9. Projects → **Publishing status** filter; Home shows a **Publishing** section for exported/submitted items.

### Products and Academy checklist (Milestone 9)
1. Projects → ⋯ on a template-made Shirt → **Product page**. Type an item name; open the Publishing Assistant: the
   same name is there.
2. **Make 3D product pictures** → front and back pictures appear and stay after reopening.
3. **+ Make a colour variation** → Ocean → a new “… – Ocean” design appears in the list; the original is unchanged.
4. **+ Create matching pants** → new pants in the same colours; **Wear together** opens the 3D avatar wearing both.
5. Add the design to a new collection; Projects → **Collections** shows it; remove it; delete the collection
   (asks first; the designs stay).
6. Home → **Forge Academy** → **Your first shirt**: the ring points at Create, then Classic Shirt, Fill, + Add and 3D;
   each step moves on only after you do it. Try Back, Skip step and Exit, then Resume.
7. The coach card never covers the highlighted button (it moves to the top when the target or a sheet is low).

## Browser tests (Playwright, GitHub Actions only)
A phone can't run a headless browser, so these run only in `.github/workflows/e2e.yml` (every push to `main` and every
PR). The workflow builds the app with `CI=1` (base `/`), serves `dist/` with `vite preview` and runs Chromium with the
**Pixel 7** profile (mobile viewport, touch). `npm test` never runs them. On failure the run uploads
`playwright-report` (HTML report) and `playwright-traces` (traces, screenshots, videos; open a trace with
`npx playwright show-trace trace.zip` on a computer).

| File (`tests/e2e/`) | What |
|---|---|
| `journey-a-first-design.spec.ts` | Journey A: Create → Shirt, Fill → Whole part on front and back, + Add → Text, Saved, reload, reopen from Library: same layers |
| `journey-b-mobile-editing.spec.ts` | Journey B: real touch (CDP) drag of a colour block, Undo/Redo, two-finger pinch zoom; the page never scrolls or zooms; the move survives a reload |
| `journey-c-export.spec.ts` | Journey C: Library → editor → Export PNG, checks show, Create PNG file, Save to phone: PNG signature, IHDR 585 × 559, RGBA |
| `journey-d-offline.spec.ts` | Journey D (device side): service worker serves the app offline; edits made offline survive an offline reload and reconnecting; Templates (a lazy screen outside the lean precache), visited once online, opens offline |
| `journey-e-sets.spec.ts` | Journey E: Templates → Sets → Use this set: shirt + pants linked by one `outfitId`, editor opens the shirt, Switch to pants, reload, both in Library |
| `journey-f-create.spec.ts` | Journey F: Create offers Shirt, Pants, Set, T-shirt graphic; an empty T-shirt draws the chest guide hint; Pants draw the “Waist & belt area” label |
| `journey-g-hair.spec.ts` | Journey G: 3D Accessory → Hair preset → hair colour swatch persists over a reload; GLB: one mesh “Handle”, base-colour texture, no `COLOR_0` |
| `journey-h-aura.spec.ts` | Journey H: glowing Aura preset → Checks show the 500 Robux emissive note; GLB material has an `emissiveTexture` |
| `journey-i-body.spec.ts` | Journey I: Body Morph Studio → Tank → slider to max, autosaved; Library “Game characters” filter → reopen keeps it; GLB has the 15 R15 meshes |
| `journey-j-body-scale.spec.ts` | Journey J: editor 3D preview → R15 → Shape → Tall sets Height/Width/Head sliders; on R6 the sliders are disabled with the note |
| `journey-k-advanced-layers.spec.ts` | Journey K: Advanced mode → Layers → Edit → Blend Multiply + “Show only on: the layer below”; both persist after a reload |
| `journey-l-a11y.spec.ts` | Journey L: axe-core (`@axe-core/playwright`, WCAG 2.0–2.2 A/AA tags) on Home, Templates, Library, Create, Profile; fails on serious/critical |
| `smoke.spec.ts` | Every bottom-nav tab loads with no console errors; 3D Accessory → preset → Download GLB has the glTF header |

- Selectors are roles and labels (what a screen reader sees); assertions are web-first or `expect.poll`; no fixed sleeps.
- Each test gets a fresh browser context, so it owns its IndexedDB data. Tests read the app's IndexedDB
  (`tests/e2e/helpers.ts`, `storedProjects`) to check what a reload would load; nothing in the app is mocked.
- Canvas taps use the editor's fit view (16 px margin) to turn template coordinates into screen points; tests tap
  ⋯ → Fit design to screen first when the canvas area changed size (the editor keeps its view on resize).
- Service workers are blocked except in Journey D, so the one-time "works offline" banner can't shift the editor mid-test.
- Bug found by these tests and fixed: app banners (offline, update, "works offline") covered the full-screen editor's
  header, so Save / Close / ⋯ couldn't be tapped (`editor.css` now lays the editor out below the banners).
- Canvas-drawn text (template guide labels) isn’t in the accessibility tree: `recordCanvasText` (helpers) wraps
  `CanvasRenderingContext2D.fillText` in an init script and the test reads what was actually drawn.
- GLB files are checked by parsing the JSON chunk (`parseGlb`): mesh names, materials, attributes.
- Range sliders are moved with the keyboard (focus, `End`), which fires real input events React sees.
- A11y: axe excludes `<canvas>` (WebGL avatar renders and the drawing surface carry an aria-label; axe can’t see
  inside them and can’t compute contrast behind them). Each run attaches `axe-violations.json` with every finding,
  including minor/moderate ones that don’t fail the test.
- App bugs a journey exposes are written as `test.fixme` with a precise description until the app is fixed.
  Open ones: none. Fixed: (1) `journey-e-sets.spec.ts`: in a set’s editor on a 412 px phone the “Switch to pants”
  chip squeezed `.af-editor-title` to zero width, hiding the project name and Saved status. The title now keeps a
  minimum width with ellipsis; at ≤ 480 px the chip shows “👖 Pants” (name “Switch to pants”), header buttons are 44 px
  and a set’s mode chip moves into ⋯; below 380 px the switch and mode chips live only in ⋯ (the test also checks
  360 px). (2) `journey-l-a11y.spec.ts`: template and set cards’ aria-label (“Star Baby, Y2K Classic Shirt”) didn’t
  contain their visible text (“Y2K · Shirt”), axe `label-content-name-mismatch`, WCAG 2.5.3. Cards now take their
  name from the visible text (set details follow in visually hidden text); the rule runs on every screen again.
- On a computer: `npm run build && npx playwright install chromium && npm run test:e2e`.
- Typechecked by `tsconfig.e2e.json` (part of `npm run typecheck`), linted by `npm run lint`.

## Manual checks on Android (owner)
After each deploy, on the phone's Chrome:
1. Open the Pages URL, then "Add to Home screen" / "Install app".
2. Run the journeys in `PRODUCT_SPEC.md` §16 that the current milestone covers (see `IMPLEMENTATION_STATUS.md`).
3. Report anything that feels wrong: touch, layout, slowness, lost data.

### Editor checklist (Milestone 3)
1. Create a Shirt → editor opens with the part outlines. Fill tool → tap the front → only the front changes colour.
2. Pinch to zoom and move with two fingers: the page doesn't scroll and nothing gets drawn by accident.
3. Brush a few strokes, Undo, Redo. Box/Circle: drag to draw. Text: tap, type, then change font in layer options.
4. + Add → Stripes on "Front"; long-press it → change colours/size; Move tool → drag, resize (corner dot), rotate (top dot).
5. + Add → Photo; in layer options, crop and adjust brightness; Undo restores it.
6. Layers → hide/lock/reorder; delete asks first.
7. Close the app fully, reopen → project shows a thumbnail and opens exactly as you left it.

## Phone checklist: visual redesign
1. Bottom nav shows Home · Library · Create (raised, glowing) · Publish · Profile; the active tab is highlighted.
2. Home: the hero shows your newest design on the avatar (or the showcase outfit with no designs); Your creations
   scrolls sideways and the first card says "Continue".
3. Library: cards show each design on the avatar after a moment; with no WebGL the flat template picture stays.
4. Edit a design, go back: its avatar picture updates. Rename it: the picture is not redrawn.
5. Editor: tools on the left rail, undo/redo bottom-right over the grid, Colours / Layers / + Add tabs, Save shows "Saved on this phone".
6. Profile: avatar header with Designs / Exported / Published counts.
7. Text is readable everywhere; buttons are easy to hit; nothing scrolls sideways by accident.

## Phone checklist: cloud backup (Milestone 10)
Needs the database deployed (see DEPLOYMENT.md → "Deploy the database").
1. Profile → sign in. The **Cloud backup** card appears and soon says "Up to date". Library cards show "☁ Backed up".
2. Edit a design; within a few seconds its card shows "Backing up…" then "Backed up".
3. Turn on airplane mode, edit, reopen the app: the edit is there and the banner says it will back up later. Turn
   airplane mode off: it backs up.
4. Second device (or a private browser tab): sign in, tap **Restore from cloud**: your designs appear with their pictures.
5. Conflict: edit the same design on both devices while one is offline, then reconnect. A banner asks you to choose;
   try **Keep both** — you get two designs, nothing lost.
6. Delete a design on one device; after a sync it disappears on the other.
7. Profile → **Privacy policy** / **Terms of use** open and read well.
8. Optional, only on a test account: **Delete account** (type DELETE). Designs stay on the phone.

## Phone checklist: 3D Accessory Studio (phase 1)
1. Create → **3D Accessory** → name it → Create. The studio opens with the avatar; the yellow dot marks the attachment.
2. Add **Cap**, then **Crown**: they sit on the head. Drag on the view to orbit; pinch to zoom.
3. Select a part → **Move** / **Rotate** / **Resize** chips, then drag on the view: the part follows, the view stays put.
4. Edit tab: every slider changes the shape live; colour role and material chips work; **Undo/Redo** step back cleanly.
5. Make a part huge: the top-right badge and Checks tab show "Fix" with a plain reason; the violet box shows the limit.
6. Add a **Halo** with Glow: Checks show the 500 Robux emissive warning.
7. Export → **Download GLB** (lands in Downloads) and **Share GLB**; the starting-point note is shown. Open the file in a
   GLB viewer to confirm one mesh with colours.
8. Back to Library: the card shows the avatar wearing the accessory (after ~3 s in the studio); filter "3D Accessories".
9. Lock the phone / switch apps in the studio and come back: edits are kept; the view resumes.
10. Low-end phone: scrolling the panels stays smooth; leaving the studio frees memory (open/close it 5 times).
