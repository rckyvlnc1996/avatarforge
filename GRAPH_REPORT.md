# Graph Report - avatarforge  (2026-12-02)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 3194 nodes · 9689 edges · 104 communities (91 shown, 13 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 184 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `59135814`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- parts.ts
- render.ts
- sync/library.ts
- presets.ts
- exportGlb.ts
- EditorScreen.tsx
- detailKit.ts
- schema.ts
- AccessoryStudio.tsx
- vitest
- BodyStudio.tsx
- hair.ts
- AvatarPreview.tsx
- ProfileScreen.tsx
- kit.ts
- store.ts
- projects.ts
- thumbnail.ts
- PublishingScreen.tsx
- layers.ts
- body/view.ts
- ProjectDocument
- builders.ts
- Editor
- fail
- rig.ts
- operations.ts
- backup.ts
- Button
- EditorCanvas.tsx
- ExportScreen.tsx
- TemplatesScreen.tsx
- storage.ts
- opSchema.ts
- sync/engine.ts
- package.json
- AvatarScene
- ProjectCard.tsx
- validate.ts
- accessories/paint.ts
- helpers.ts
- accessories/view.ts
- steps
- ProductScreen.tsx
- aura.ts
- react
- steps
- vite.config.ts
- items.ts
- scene.ts
- App.tsx
- MiniContext
- steps
- pwa.ts
- geometry.ts
- templates/library.ts
- steps
- limits.ts
- matching.ts
- AssetCache
- preview.ts
- handler.ts
- steps
- providers.ts
- engine.test.ts
- thumbQueue.ts
- compilerOptions
- delete-account/index.ts
- ref_node_fs
- steps
- a11y.test.ts
- context.ts
- .composite
- gen-icons.mjs
- miniCanvas.ts
- legacy.ts
- compilerOptions
- deploy.yml
- scripts
- bottoms.ts
- shirtPixels.test.ts
- compilerOptions
- palette.ts
- builder
- ProjectsOnly
- .fill
- .pt
- eslint.config.js
- verify-template-geometry.mjs
- starters.ts
- ai-design/index.ts
- runWarmScript
- journey-i-body.spec.ts
- MiniGradient
- Touch
- ScreenLoadBoundary.test.tsx
- journey-e-sets.spec.ts
- journey-l-a11y.spec.ts
- LegalScreen.tsx
- mul
- tsconfig.json
- contentSecurityPolicy
- vite-env.d.ts

## God Nodes (most connected - your core abstractions)
1. `vitest` - 90 edges
2. `Button()` - 87 edges
3. `Editor()` - 70 edges
4. `ProjectDocument` - 63 edges
5. `MiniContext` - 62 edges
6. `getProject()` - 57 edges
7. `react` - 56 edges
8. `navigate()` - 47 edges
9. `useToast()` - 45 edges
10. `Studio()` - 40 edges

## Surprising Connections (you probably didn't know these)
- `runWarmScript()` --calls--> `warmScript()`  [EXTRACTED]
  tests/pwaConfig.test.ts → vite.config.ts
- `PresetResult` --references--> `AccessoryDesign`  [EXTRACTED]
  src/modules/accessories/presets.ts → src/modules/core/schema.ts
- `AvatarPreviewProps` --references--> `ProjectDocument`  [EXTRACTED]
  src/modules/avatar-preview/AvatarPreview.tsx → src/modules/core/schema.ts
- `BackupFile` --references--> `ProjectDocument`  [EXTRACTED]
  src/modules/export/backup.ts → src/modules/core/schema.ts
- `Group` --references--> `Layer`  [EXTRACTED]
  src/modules/templates/detailKit.ts → src/modules/core/schema.ts

## Import Cycles
- None detected.

## Communities (104 total, 13 thin omitted)

### Community 0 - "parts.ts"
Cohesion: 0.04
Nodes (66): addPart(), islandsOverlap(), AURA_ATTACHMENT, AURA_TONE, extremes(), rng(), sliderCombos(), rasterizeCover() (+58 more)

### Community 1 - "render.ts"
Cohesion: 0.05
Nodes (73): BlendMode, GradientStop, ImageAdjust, TEXTURE_KINDS, TextureKind, adaptiveFactor(), adaptiveScale(), colorBeneath() (+65 more)

### Community 2 - "sync/library.ts"
Cohesion: 0.06
Nodes (51): applySyncedProgress(), clearProgressReset(), getProgressForSync(), pendingProgressReset(), CloudSyncRecord, CollectionRecord, ExportRecord, getCloudSync() (+43 more)

### Community 3 - "presets.ts"
Cohesion: 0.05
Nodes (63): PresetChoiceDialog(), ATTACHMENT_LIST, AttachmentInfo, ATTACHMENTS, HEAD_BOX, ItemKindSpec, MAX_TRIANGLES, auraDefaultsFor() (+55 more)

### Community 4 - "exportGlb.ts"
Cohesion: 0.07
Nodes (62): Gltf, ExportPanel(), run(), ATLAS_PADDING, AtlasImage, AtlasLayout, BASE, clamp01() (+54 more)

### Community 5 - "EditorScreen.tsx"
Cohesion: 0.06
Nodes (57): ForgeAiComingSoonSheet(), usedRoles(), ImageLayer, MAX_BLUR, PatternKind, setMode(), FillMode, ImageTask (+49 more)

### Community 6 - "detailKit.ts"
Cohesion: 0.07
Nodes (61): reachesAboveWaist(), clearOf(), locked(), SHADE, SHINE, asShade(), asShine(), bothLimbsBand() (+53 more)

### Community 7 - "schema.ts"
Cohesion: 0.06
Nodes (59): CLASSIC_TEMPLATE_VERSION, ACCESSORY_ATTACHMENTS, BLEND_MODES, clamp01(), clampNum(), CLIP_MODES, ClipMode, CloudSyncStatus (+51 more)

### Community 8 - "AccessoryStudio.tsx"
Cohesion: 0.06
Nodes (48): AuraInfoCard(), AuraSliders(), BodyShapeCard(), Brush, BRUSH_SIZES, ChecksPanel(), downscale(), EditPanel() (+40 more)

### Community 9 - "vitest"
Cohesion: 0.07
Nodes (33): @testing-library/react, vitest, App(), getBody(), CollectionListener, collectionListeners, collectionsWith(), discardUnusedPictures() (+25 more)

### Community 10 - "BodyStudio.tsx"
Cohesion: 0.07
Nodes (51): renderProjectFlat(), GameCharacterNotice(), ADDON_LABELS, downscale(), Slider(), Studio(), back(), clothing() (+43 more)

### Community 11 - "hair.ts"
Cohesion: 0.08
Nodes (48): arcPath(), back(), baseR(), bezier(), blob(), braid(), bun(), C (+40 more)

### Community 12 - "AvatarPreview.tsx"
Cohesion: 0.08
Nodes (42): wearAccessory(), WornAccessory, AvatarPreview(), AvatarPreviewProps, BACKGROUNDS, DEFAULT_PREFS, LIGHTS, loadPrefs() (+34 more)

### Community 13 - "ProfileScreen.tsx"
Cohesion: 0.07
Nodes (36): @supabase/supabase-js@^2.119.2, @supabase/supabase-js, Probe(), AuthForms(), Field(), MIN_PASSWORD, Mode, NewPasswordForm() (+28 more)

### Community 14 - "kit.ts"
Cohesion: 0.15
Nodes (47): Layer, blossom(), bx, frill(), mx, puffSleeves(), ringCollar(), ringCrest() (+39 more)

### Community 15 - "store.ts"
Cohesion: 0.10
Nodes (43): demo, AcademyScreen(), begin(), START_AT, back(), goTo(), handleEvent(), parseProgress() (+35 more)

### Community 16 - "projects.ts"
Cohesion: 0.10
Nodes (41): remove(), emitAppEvent(), createBlankSet(), createVariant(), linkOutfit(), addNewProject(), createAccessoryProject(), createBodyProject() (+33 more)

### Community 17 - "thumbnail.ts"
Cohesion: 0.07
Nodes (33): afterFirstInteractionAndIdle(), cleanupTrigger(), trigger(), Deferral, SetAvatarThumb(), SHOWCASE_PLACEHOLDER, ShowcaseAvatar(), ShowcasePicture() (+25 more)

### Community 18 - "PublishingScreen.tsx"
Cohesion: 0.08
Nodes (44): BEFORE_EXPORT, changedSinceExport(), CHECKLIST, checkListingText(), ChecklistItem, checklistProgress(), defaultPublishing(), designHash() (+36 more)

### Community 19 - "layers.ts"
Cohesion: 0.08
Nodes (41): isTextureKind(), NO_ADJUST, NO_CROP, normalizeCrop(), drawSelection(), handles(), deleteLayer(), duplicateSelected() (+33 more)

### Community 20 - "body/view.ts"
Cohesion: 0.08
Nodes (26): clipToPart(), ComposeCtx, composeLegs(), composeUpper(), DEBUG_COLORS, drawHead(), Outfit, TEX_H (+18 more)

### Community 21 - "ProjectDocument"
Cohesion: 0.08
Nodes (22): AutosaveOptions, AutosaveSession, friendlySaveError(), SAVE_FAILED_MESSAGE, SaveError, SaveState, ProjectDocument, VersionRecord (+14 more)

### Community 22 - "builders.ts"
Cohesion: 0.08
Nodes (38): FillLayer, GradientLayer, LayerBase, PatternLayer, ShapeKind, ShapeLayer, TextLayer, wrapCollar() (+30 more)

### Community 23 - "Editor"
Cohesion: 0.08
Nodes (34): AvatarPreview, Editor(), addLayer(), bump(), changePalette(), duplicateDesign(), editSheetLayer(), nextName() (+26 more)

### Community 24 - "fail"
Cohesion: 0.09
Nodes (11): CollectionFields, FakeLibrary, assetPath(), createLibraryRemote(), createSupabaseRemote(), fail(), iso(), rowFields() (+3 more)

### Community 25 - "rig.ts"
Cohesion: 0.08
Nodes (35): bodyPart(), BodyPiece, buildRig(), HEAD_ATTACHMENTS, partFaces(), piece(), r15Cuts(), rigHeight() (+27 more)

### Community 26 - "operations.ts"
Cohesion: 0.09
Nodes (27): canvasToBlob(), decodeBlobWithin(), Entry, saveCanvasAsset(), applyMask(), floodFillMask(), hexToRgba(), Pixels (+19 more)

### Community 27 - "backup.ts"
Cohesion: 0.08
Nodes (38): duplicatePart(), storeProductPictures(), resetPublishing(), CURRENT_SCHEMA_VERSION, emptyProduct(), migrateProject(), newId(), productForCopy() (+30 more)

### Community 28 - "Button"
Cohesion: 0.10
Nodes (28): ForgeAiCard(), CLOTHING_TYPES, CreateScreen(), PRIMARY, TshirtGraphicIllustration(), OPEN_LABEL, Pending, ProjectActionsSheet() (+20 more)

### Community 29 - "EditorCanvas.tsx"
Cohesion: 0.12
Nodes (37): Action, EditorCanvas(), abortSingle(), cancelLongPress(), compose(), draw(), endSingle(), fit() (+29 more)

### Community 30 - "ExportScreen.tsx"
Cohesion: 0.11
Nodes (34): AccessoryStudio(), PreviewScreen(), close(), create(), BodyStudio(), EditorScreen(), ExportHistory(), TYPE_LABEL (+26 more)

### Community 31 - "TemplatesScreen.tsx"
Cohesion: 0.12
Nodes (36): setPartName(), ColorChoice, GUIDED_TYPES, GuidedScreen(), back(), start(), startSet(), ICON (+28 more)

### Community 32 - "storage.ts"
Cohesion: 0.15
Nodes (36): afterTime(), AvatarThumbRecord, collectionSyncKey(), deleteAssets(), deleteCloudSync(), deleteCollectionIfUnchanged(), deleteCollectionRecord(), deleteProjectRecords() (+28 more)

### Community 33 - "opSchema.ts"
Cohesion: 0.09
Nodes (38): shirt, tee, COLOR_PROPS, PATTERN_KINDS, SHAPE_KINDS, AI_COLOR_PROPS, AI_FACE_IDS, AI_PATTERNS (+30 more)

### Community 34 - "sync/engine.ts"
Cohesion: 0.11
Nodes (29): documentAssetIds(), putSyncState(), ConflictChoice, downloadMissingAssets(), emptySummary(), finishPush(), fromCloud(), markConflict() (+21 more)

### Community 35 - "package.json"
Cohesion: 0.07
Nodes (38): dependencies, react@^19.3.1, react-dom@^19.3.1, three@^0.187.0, devDependencies, eslint@^10.16.0, fake-indexeddb@^6.2.8, jsdom@^31.0.1 (+30 more)

### Community 36 - "AvatarScene"
Cohesion: 0.10
Nodes (8): canvas(), TextureSlot, AvatarScene, makeTexture(), makeCanvas(), renderOutfitPictures(), renderProductThumbnails(), canvas()

### Community 37 - "ProjectCard.tsx"
Cohesion: 0.15
Nodes (31): AvatarThumb(), BodyListScreen(), editPath(), projectTypeLabel(), needsPublishingAttention(), ExportHub(), CreationCard(), HomeScreen() (+23 more)

### Community 38 - "validate.ts"
Cohesion: 0.11
Nodes (28): isClothingType(), blobBytes(), blobHead(), ClothingExport, ExportError, exportFileName(), generateClothingPng(), inspectDesign() (+20 more)

### Community 39 - "accessories/paint.ts"
Cohesion: 0.14
Nodes (32): paintIsland(), blankSide(), BrushColor, brushRgb(), cellPoint(), cellUvs(), clamp01(), compositeTexel() (+24 more)

### Community 40 - "helpers.ts"
Cohesion: 0.18
Nodes (23): @playwright/test, canvasPoint(), canvasText(), centerOf(), createShirt(), designCanvas(), expectSaved(), GltfJson (+15 more)

### Community 41 - "accessories/view.ts"
Cohesion: 0.11
Nodes (28): three, design(), auraPalette(), auraVertexColors(), glowMid(), bake(), centre(), px() (+20 more)

### Community 42 - "steps"
Cohesion: 0.06
Nodes (32): concurrency, cancel-in-progress, group, env, runs-on, steps, timeout-minutes, CI (+24 more)

### Community 43 - "ProductScreen.tsx"
Cohesion: 0.14
Nodes (29): addToCollection(), changeCollection(), cleanName(), createCollection(), deleteCollection(), notifyCollections(), onCollectionsChanged(), outfitMembers() (+21 more)

### Community 44 - "aura.ts"
Cohesion: 0.16
Nodes (27): AURA_BUDGET, AURA_GENERATORS, AuraGen, auraShapeOf(), backFlame(), bodyCentre(), buildAuraGeometry(), clamp() (+19 more)

### Community 45 - "react"
Cohesion: 0.13
Nodes (20): react, Banners(), onProgressChanged(), onProjectsChanged(), SyncStateRecord, onExportRecorded(), CloudCard(), ConflictDialog() (+12 more)

### Community 46 - "steps"
Cohesion: 0.07
Nodes (28): concurrency, cancel-in-progress, group, runs-on, steps, timeout-minutes, env, HAS_PASSWORD (+20 more)

### Community 47 - "vite.config.ts"
Cohesion: 0.12
Nodes (24): vite, bundle, ASSET_CACHE, ASSET_CACHE_MAX_ENTRIES, ASSET_CACHE_PREFIX, ASSET_URL_PATTERN, assetCacheName(), BUILD_ID (+16 more)

### Community 48 - "items.ts"
Cohesion: 0.09
Nodes (20): at(), bounds(), bowPieces(), box(), BUILD, buildItemPieces(), clamp01(), ellipsoid() (+12 more)

### Community 49 - "scene.ts"
Cohesion: 0.07
Nodes (12): HEAD_TEXTURE_SIZE, AvatarSceneOptions, DeviceHints, LightingPreset, previewPixelRatio(), TARGET, FakeControls, FakeRenderer (+4 more)

### Community 50 - "App.tsx"
Cohesion: 0.14
Nodes (25): AcademyScreen, AccessoryStudio, BodyListScreen, BodyStudio, CollectionsScreen, CreateScreen, EditorScreen, ExportHub (+17 more)

### Community 52 - "steps"
Cohesion: 0.08
Nodes (24): concurrency, cancel-in-progress, group, GRAPHIFY_BACKEND, GRAPHIFY_QUERY_LOG_DISABLE, runs-on, steps, timeout-minutes (+16 more)

### Community 53 - "pwa.ts"
Cohesion: 0.12
Nodes (16): root, applyPwaUpdate(), dismissPwaNotice(), emit(), getSnapshot(), listeners, markNeedRefresh(), markOfflineReady() (+8 more)

### Community 54 - "geometry.ts"
Cohesion: 0.15
Nodes (20): FitMode, onFillTap(), faceLimit(), PartImageSheet(), abovePantsWaist(), CANVAS_REGION_ID, CLASSIC_TEMPLATE, clipTargets() (+12 more)

### Community 55 - "templates/library.ts"
Cohesion: 0.12
Nodes (18): CLOTHING_TYPE_LIST, ClothingType, ClothingTypeInfo, TSHIRT_TEMPLATE_VERSION, templateDoc(), COLOR_ROLES, bottomsOnly(), PANTS (+10 more)

### Community 56 - "steps"
Cohesion: 0.09
Nodes (23): runs-on, steps, environment, needs, runs-on, steps, BASE_PATH, VITE_SUPABASE_ANON_KEY (+15 more)

### Community 57 - "limits.ts"
Cohesion: 0.11
Nodes (19): BLOCKS, CoverMask, coverShare(), SILHOUETTE, SILHOUETTE_CELLS, EMISSIVE_STRENGTH_RANGE, HANDLE, AXES (+11 more)

### Community 58 - "matching.ts"
Cohesion: 0.25
Nodes (19): currentPalette(), createMatchingProject(), detectStyle(), isStyle(), matchingLabel(), matchingType(), pickMatchingTemplate(), planMatching() (+11 more)

### Community 59 - "AssetCache"
Cohesion: 0.13
Nodes (8): AssetCache, decodeBlob(), PaintTarget, insertLayer(), makePaint(), commitPaint(), PaintCommitDeps, setup()

### Community 60 - "preview.ts"
Cohesion: 0.18
Nodes (17): TEMPLATE_LIBRARY_VERSION, canvasToBlob(), inFlight, loadTemplatePreview(), paletteHash(), peekTemplatePreview(), PREVIEW_VERSION, previewCacheKey() (+9 more)

### Community 61 - "handler.ts"
Cohesion: 0.16
Nodes (13): bearer(), CREDITS_PER_REQUEST, err(), ErrorCode, handleAiRequest(), HandlerDeps, HandlerResponse, isObj() (+5 more)

### Community 62 - "steps"
Cohesion: 0.10
Nodes (20): jobs, rls, name, on, pull_request, push, workflow_dispatch, paths (+12 more)

### Community 63 - "providers.ts"
Cohesion: 0.17
Nodes (16): ctx, request, AI_PART_IDS, PLAN_JSON_SCHEMA, buildAnthropicRequest(), buildOpenAiRequest(), callProvider(), DEFAULT_ANTHROPIC_MODEL (+8 more)

### Community 64 - "engine.test.ts"
Cohesion: 0.23
Nodes (8): ProjectRow, RemoteAssetMeta, RemoteProject, RemoteProjectMeta, addPicture(), FakeCloud, makeConflict(), sync()

### Community 65 - "thumbQueue.ts"
Cohesion: 0.12
Nodes (6): AbortedError, Entry, IdleFn, IdleQueue, ObjectUrlLru, manualIdle()

### Community 66 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+11 more)

### Community 67 - "delete-account/index.ts"
Cohesion: 0.17
Nodes (7): cors, deps, supabase, collectFiles(), DeleteAccountDeps, DeleteAccountResult, handleDeleteAccount()

### Community 68 - "ref_node_fs"
Cohesion: 0.14
Nodes (7): files(), PATTERNS, problems, git(), handoffPath, snapshot(), statePath

### Community 69 - "steps"
Cohesion: 0.12
Nodes (15): runs-on, steps, jobs, check, name, on, pull_request, push (+7 more)

### Community 70 - "a11y.test.ts"
Cohesion: 0.14
Nodes (11): baseCss, contrast(), editorCss, luminance(), NodeFs, nodeFs, px(), SURFACES (+3 more)

### Community 71 - "context.ts"
Cohesion: 0.17
Nodes (15): AiDesignContext, AiLayerSummary, cleanPrompt(), CONTEXT_LIMITS, isObj(), Obj, parseContext(), short() (+7 more)

### Community 73 - "gen-icons.mjs"
Cohesion: 0.18
Nodes (14): BOTTOM, chunk(), crc32(), CRC_TABLE, encodePng(), inPoly(), inRoundedRect(), outDir (+6 more)

### Community 74 - "miniCanvas.ts"
Cohesion: 0.14
Nodes (11): contexts, Cover, installMiniCanvas(), invert(), M, MiniPattern, Paint, Pt (+3 more)

### Community 75 - "legacy.ts"
Cohesion: 0.24
Nodes (10): deleteLegacyDb(), LEGACY_BODY_DB_NAME, LegacyBodyRecord, legacyDbExists(), legacyToProject(), migrateLegacyBodies(), readAll(), run() (+2 more)

### Community 76 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, lib, module, moduleResolution, noEmit, noUncheckedIndexedAccess, skipLibCheck, strict (+5 more)

### Community 77 - "deploy.yml"
Cohesion: 0.15
Nodes (12): concurrency, cancel-in-progress, group, name, on, push, workflow_dispatch, permissions (+4 more)

### Community 78 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, check, check:secrets, dev, icons, lint, preview (+5 more)

### Community 79 - "bottoms.ts"
Cohesion: 0.21
Nodes (11): box(), fitLayer(), isRectLike(), PANTS_TORSO_ALLOWED, PANTS_TORSO_FORBIDDEN, setY(), SIDES, SIDES_X0 (+3 more)

### Community 80 - "shirtPixels.test.ts"
Cohesion: 0.22
Nodes (9): renderTemplateThumbCanvas(), renderVectorDesign(), THUMB_MAX_SIDE, isBase(), isDetail(), isGraphic(), render(), SHIRTS (+1 more)

### Community 81 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, lib, module, moduleResolution, noEmit, skipLibCheck, strict, target (+4 more)

### Community 82 - "palette.ts"
Cohesion: 0.23
Nodes (9): applyPalette(), contrastRatio(), hasProp(), Palette, PALETTE_PRESETS, PalettePreset, ROLE_LABELS, base (+1 more)

### Community 83 - "builder"
Cohesion: 0.53
Nodes (5): builder(), base(), resolve(), roles(), isRole()

### Community 85 - ".fill"
Cohesion: 0.33
Nodes (9): bodyBand(), sash(), torsoBand(), waistband(), beltLoops(), waistband(), belt(), bodyBand() (+1 more)

### Community 87 - "eslint.config.js"
Cohesion: 0.22
Nodes (8): @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, globals@^17.14.0, typescript-eslint@^8.74.0, @eslint/js, eslint-plugin-react-hooks, globals, typescript-eslint

### Community 88 - "verify-template-geometry.mjs"
Cohesion: 0.28
Nodes (5): checkRegion(), regions, same(), saturated(), SOURCES

### Community 89 - "starters.ts"
Cohesion: 0.22
Nodes (8): ANIME_SHIRTS, ANIME_PANTS, ANIME_TSHIRTS, MORE_ILLUSION, MORE_TSHIRTS, MORE_PANTS, MORE_SHIRTS, VARIETY_TEMPLATES

### Community 90 - "ai-design/index.ts"
Cohesion: 0.22
Nodes (4): allowedOrigins, deps, supabase, CreditStatus

### Community 92 - "journey-i-body.spec.ts"
Cohesion: 0.32
Nodes (5): createAccessory(), createFromCard(), headerSaveStatus(), parseGlb(), R15

### Community 96 - "journey-e-sets.spec.ts"
Cohesion: 0.33
Nodes (3): literal(), storedProjects(), TABS

### Community 97 - "journey-l-a11y.spec.ts"
Cohesion: 0.40
Nodes (4): @axe-core/playwright@^4.14.1, @axe-core/playwright, SCREENS, WCAG_TAGS

### Community 98 - "LegalScreen.tsx"
Cohesion: 0.80
Nodes (4): LegalScreen(), Privacy(), TemplateNote(), Terms()

## Knowledge Gaps
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `parts.ts`, `render.ts`, `sync/library.ts`, `presets.ts`, `exportGlb.ts`, `EditorScreen.tsx`, `detailKit.ts`, `schema.ts`, `BodyStudio.tsx`, `AvatarPreview.tsx`, `ProfileScreen.tsx`, `store.ts`, `projects.ts`, `thumbnail.ts`, `PublishingScreen.tsx`, `layers.ts`, `body/view.ts`, `ProjectDocument`, `Editor`, `rig.ts`, `operations.ts`, `backup.ts`, `EditorCanvas.tsx`, `storage.ts`, `opSchema.ts`, `package.json`, `validate.ts`, `accessories/paint.ts`, `accessories/view.ts`, `react`, `vite.config.ts`, `scene.ts`, `pwa.ts`, `geometry.ts`, `templates/library.ts`, `matching.ts`, `AssetCache`, `preview.ts`, `providers.ts`, `engine.test.ts`, `thumbQueue.ts`, `delete-account/index.ts`, `a11y.test.ts`, `miniCanvas.ts`, `legacy.ts`, `shirtPixels.test.ts`, `palette.ts`, `ScreenLoadBoundary.test.tsx`?**
  _High betweenness centrality (0.222) - this node is a cross-community bridge._
- **Should `parts.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.044409613375130615 - nodes in this community are weakly interconnected._
- **Why does `@playwright/test` connect `helpers.ts` to `journey-e-sets.spec.ts`, `journey-l-a11y.spec.ts`, `package.json`, `offline-update.spec.ts`, `journey-i-body.spec.ts`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `render.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.04789915966386555 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `presets.ts`, `EditorScreen.tsx`, `AccessoryStudio.tsx`, `vitest`, `BodyStudio.tsx`, `AvatarPreview.tsx`, `ProfileScreen.tsx`, `store.ts`, `thumbnail.ts`, `PublishingScreen.tsx`, `ProjectDocument`, `Button`, `EditorCanvas.tsx`, `ExportScreen.tsx`, `TemplatesScreen.tsx`, `package.json`, `ProjectCard.tsx`, `accessories/view.ts`, `ProductScreen.tsx`, `App.tsx`, `pwa.ts`, `ScreenLoadBoundary.test.tsx`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `sync/library.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06134371957156767 - nodes in this community are weakly interconnected._
- **Should `presets.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.049473684210526316 - nodes in this community are weakly interconnected._