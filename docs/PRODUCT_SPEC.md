# AvatarForge — Product Specification

Condensed from *AvatarForge Complete Product Blueprint & Claude Implementation Master Plan* (owner's PDF).
Where this summary is ambiguous, the PDF wins. Deviations are recorded in `ARCHITECTURE.md`.

## 1. Execution rules (for Claude)
Claude is lead architect, full-stack developer, UI/UX designer, QA and docs writer. The owner works from an Android phone
(VSCodroid / cloud VS Code + GitHub + cloud services), no PC, no Flutter.
- Make sensible decisions without asking; ask only for credentials, legal consent, payments, external service setup, irreversible actions.
- No placeholder buttons, fake data or decorative screens. Don't claim an integration works unless implemented and tested. No critical TODOs.
- Build in milestones, run tests and self-review, fix failures before continuing. Keep docs updated.
- Never expose API keys, service-role keys or private tokens in frontend code. Prefer free/low-cost services. Avoid heavy deps. Work on low-end Android.
- If blocked: state the issue, what was tried, the smallest owner action; continue unrelated work.

## 2. Vision and business
Mobile-first creative studio for Roblox creators: idea → style/prompt → generate/customise → touch edit → 3D preview → save → export → follow Roblox's publishing process.
Two separate businesses: AvatarForge earns from optional subscriptions, AI credits, advanced features and later its own marketplace;
users sell their own items through Roblox's official systems. Never imply AvatarForge takes a cut of users' Roblox sales.

## 3. Users
Beginners (guided flows, presets), growing creators (templates, layers, AI, organisation, fast export), advanced creators
(precise editing, imports, texture positioning, validation, future 3D). One shared project format for all.

## 4. Mobile-first requirements
- Bottom navigation: **Home, Create, Projects, Profile**. Advanced tools appear contextually.
- Touch: pinch zoom, two-finger pan, tap select, drag move, long-press options, undo/redo, clear selection, touch colour picker,
  large buttons, bottom sheets, confirm destructive actions, nothing hover-only.
- Android: file picker, gallery and camera import, download + share exports, installable PWA, restore unfinished projects,
  handle interrupted uploads/network failures, fallbacks for unsupported APIs.
- Low-end: limited memory/storage/CPU, unstable network, tab suspension. Lazy-load, resize images, compressed previews.

## 5. Editor modes (same project data)
- **Guided** (default): clothing type → style → colours → graphics/patterns/decorations → customise → avatar preview → save/export.
  Styles: streetwear, Y2K, cute, minimalist, fantasy, futuristic, sportswear, casual, luxury-inspired, original anime-inspired.
- **Quick Edit**: change colours, replace graphics, move/resize decorations, patterns, text, replace images, duplicate, presets.
- **Advanced**: drawing tools, layers, opacity, selection, position/size, texture mapping, precise colours, import/export controls, settings.

## 6. Modules
1. **Auth & accounts** — Supabase Auth: register, login, logout, email verification, password recovery; profile, settings,
   subscription, AI credits, project ownership. Roblox connection optional.
2. **Home** — Create New Design (most obvious), Continue Editing, Recent Projects, Recommended Templates, AI Assistant, Academy,
   Export & Publishing Center, plan/credits.
3. **Classic Clothing Designer** — T-shirt (square, e.g. 512×512), Shirt and Pants (Roblox template layouts; verify official files,
   never approximate). Knows front/back/sides/top/bottom regions. Tools: brush, pencil, eraser, fill, eyedropper, line, rect,
   circle, text, selection, move, crop, resize, rotate; palette, picker, gradients, patterns, stickers, images, texture overlays,
   transparency, opacity, duplicate, ordering. Layers: add, rename, hide, lock, opacity, duplicate, delete, reorder.
   Never flatten during editing; only exports are flattened.
4. **3D Avatar Preview** — Three.js; rotate/zoom, front/back, avatar colours, background, lighting, screenshots; R6/R15 where
   practical; textures mapped to correct body regions; state that preview ≠ guaranteed Roblox rendering.
5. **Template Library** — categories (shirts, pants, T-shirts, streetwear, casual, cute, fantasy, sportswear, future accessories);
   each has preview, name, category, creator, description, licence, free/premium, duplicate/edit. Original templates only.
6. **Forge AI Design Assistant** — project-aware; modifies the active project through structured operations (e.g. change sleeve
   colour edits that layer/region). Preview → apply/reject, undo, original preserved, clear errors, size limits, usage tracking.
   Provider abstraction, server-side requests, keys never in frontend. Without credentials: rest of app works, AI shows a clear
   configuration message.
7. **Image import** — PNG/JPEG/WEBP; crop, resize, rotate, reposition, colour adjust, background removal (if processor configured),
   transparency, convert to design elements; validate; never silently stretch.
8. **Product Creator** — name, description, category, thumbnail, previews, colour variations, collections; matching sets
   ("Create Matching Pants" reuses colours/style/theme).
9. **Export Center** — preview, validate (type, dimensions, format, transparency, mapping, size, empty/invalid), export PNG,
   download/share, product preview, project backup. Never claim ready unless the file was generated.
10. **Roblox Publishing Assistant** — statuses: Draft, Editing, Ready for Export, Exported, Ready for Submission, Submitted,
    Moderation Pending, Approved, Rejected, Published. Classic: export, metadata, instructions, Creator Dashboard handoff,
    checklist, manual status updates. 3D: only supported Open Cloud APIs with proper auth, server-side credentials; never request
    Roblox password/cookie; no invented upload APIs. Explain Roblox's eligibility, fees, moderation up front.
11. **My Projects** — grid/list, search, filters, categories, recent, favourites, duplicate, rename, delete, archive, export
    history, version history. Persistent unique IDs, autosave, recoverable versions.
12. **Forge Academy** — short interactive tutorials (first shirt, first pants, matching outfit, layers, AI, export, first upload). Teach while creating.
13. **Profile & Settings** — profile, account, theme, i18n-ready, notifications, storage info, subscription, AI credits,
    connected services, privacy, help, terms, privacy policy.

## 7–8. Future (must not delay first release; architecture must allow them)
3D Accessory Studio (GLB/GLTF import, mesh/material/attachment inspection; never call a GLB "Marketplace-ready"),
Body Morph Studio (keep game morphs separate from Marketplace bodies), AvatarForge Marketplace (real payments, rights,
moderation, payouts before launch; no fake payments).

**Owner request (2026-11-29): trending 3D body-changing accessories** (body morph / reshaping UGC). Planned as part of the
3D Accessory Studio and Body Morph Studio, built on the Milestone 5 Three.js viewer, after the first release. Verify at
that time: Roblox UGC creator eligibility; accessory technical requirements (size/triangle/texture limits, attachments,
layered-clothing cages); Marketplace policy on items that alter, imitate or hide body parts. GLB export is not
automatically Marketplace-ready. The first release covers the 2D side with "Illusion" classic-clothing templates
(stylised shading only, age-appropriate, no copies of known paid items).

## 9. Monetisation
Free / Creator / Pro tiers + credit packs, premium templates, marketplace commission. Prices and limits configurable, never
hardcoded; server-side entitlement checks only. Audience may include minors: transparent, age-appropriate, no gambling-style
or manipulative prompts.

## 10. Technical architecture
React + TypeScript + Vite PWA, Canvas 2D editor, Three.js preview, minimal state libs. Supabase Auth/Postgres/Storage/Edge
Functions/RLS. IndexedDB for projects, assets, autosave, temp exports, offline data (no localStorage for big data).
Local-first with cloud backup, manual sync recovery, conflict detection, retries, upload progress, offline indicators.
Browser-side image processing where practical; downscale before sending to AI. GitHub-connected cloud hosting; modular monolith.

## 11. Data model
User (id, email, display name, avatar, created, subscription, AI credits) · Project (id, owner, name, description, project type,
clothing type, thumbnail, created, updated, local sync status, cloud sync status, version) · Design Layer (id, project, name,
type, visible, locked, opacity, position, size, rotation, asset ref, order, editable props) · Design Asset (id, owner, path,
format, dimensions, size, type, created) · Export (id, project, format, type, location, validation, created) · AI Generation
(id, user, project, provider, model, prompt, status, credits, output ref, created) · Subscription (id, user, plan, status,
start, renewal, provider ref). Migrations, constraints, RLS.

## 12. Local-first project format
Structured, versioned JSON with migrations: canvas info, clothing type, template version, layers + transforms, asset refs,
colours, text, patterns, export settings, metadata. Reopening reconstructs editable state.

## 13. Security & privacy
Auth, RLS, file validation, upload limits, server-side secrets, AI rate limits, subscription verification, safe errors,
account deletion, privacy policy, terms. Minimise personal data for minors; no public DMs in first release.

## 14. Workflow
Maintain CLAUDE.md, PRODUCT_SPEC, ARCHITECTURE, IMPLEMENTATION_STATUS, TESTING, DEPLOYMENT. Commit stable milestones.
Cloud builds via GitHub Actions; no PC required; phone-friendly setup.

## 15. Milestones
0 Repository & architecture · 1 App foundation (nav, home, auth, profile, theme, errors, loading/empty) · 2 Projects & local
storage (CRUD, IndexedDB, autosave, restore, version history) · 3 Classic clothing editor · 4 Guided & Quick Edit ·
5 3D preview · 6 AI assistant · 7 Export Center · 8 Publishing assistant · 9 Academy & product prep ·
10 Cloud sync & production readiness.

## 16. Acceptance journeys
A first design (create shirt → colours → graphic → save → reopen unchanged) · B mobile editing (pinch, move, layer, undo/redo,
no accidental scroll) · C export (validated PNG with correct size/transparency, opens on device) · D offline editing (no
silent overwrite on reconnect) · E AI modification (targeted, undoable) · F account isolation (RLS).

## 17. First release = 
Installable PWA, accounts + home, project management with local-first saving, T-shirt/Shirt/Pants editor, touch editing +
layers + undo/redo, Guided + Quick Edit, 3D preview, AI when configured, Export Center + publishing help, Academy basics,
cloud sync + security policies, automated tests + deployment docs.

## 18. Design principles
Obvious next action; simple for beginners; advanced reachable; few menus; visual controls; immediate feedback; never silently
destroy work; understandable errors; autosave; enjoyable and professional; one consistent design system.

## Official references (re-check during implementation)
Roblox Creator Docs: classic clothing creation/upload, Open Cloud assets API, publishing avatar items, Marketplace creator
requirements/policy, avatar & 3D asset requirements.
