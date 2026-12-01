# AvatarForge — permanent instructions for Claude

AvatarForge is a mobile-first PWA for designing Roblox classic clothing (T-shirts, Shirts, Pants) on an Android phone.
The full product specification is `docs/PRODUCT_SPEC.md` (condensed from the owner's blueprint PDF). It is the source of truth.

## Before each work session
0. A SessionStart hook loads docs/HANDOFF.md's "Now" section and the last git snapshot (.claude/session-state.md).
   Start NEW sessions instead of resuming long ones; that context is enough to continue.
   Keep docs/HANDOFF.md "Now" current: update it whenever a worker starts, finishes, fails or is interrupted
   (usage limit, network error, VSCodroid killed), and before ending a turn with work in flight.
1. Read this file and `docs/IMPLEMENTATION_STATUS.md`.
2. Check `git status` / `git log --oneline -10`.
3. Continue from the last completed milestone. Do not rebuild working modules.
4. For orientation, read the Graphify code map instead of grepping broadly:
   `git fetch -q origin graph && git show origin/graph:GRAPH_REPORT.md` (god nodes, communities, surprising links).
   Built on GitHub by `.github/workflows/graphify.yml` (Graphify can't install on the phone: no C compiler).
   The raw graph is `git show origin/graph:graph.json`; the browsable map is https://rckyvlnc1996.github.io/avatarforge/graph/.

## Non-negotiable rules
- Real functionality only. No placeholder buttons, fake data, fake logins, fake AI output or fake success states.
  If something cannot work yet (missing credentials, unverified Roblox geometry), the UI must say so plainly.
- Never put secrets in frontend code. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public) may be bundled.
  Service-role keys and AI provider keys live in Supabase Edge Function secrets.
- Never ask for or store Roblox passwords or `.ROBLOSECURITY` cookies.
- Do not invent Roblox template geometry. Shirt/Pants layouts must come from official Roblox reference files.
- Projects are structured, versioned JSON (`src/modules/core/schema.ts`), never a flattened image. Add a migration when the schema changes.
- IndexedDB for projects/assets/versions. Never localStorage for project documents or images (small UI prefs only).
- Keep it light: lazy-load heavy modules (editor tools, Three.js, Supabase). Avoid new dependencies unless clearly needed.
- Touch-first: 44px minimum targets, no hover-only functions, confirm destructive actions.
- Keep docs updated when behaviour changes. Update `docs/IMPLEMENTATION_STATUS.md` at the end of each milestone.
- Commit stable milestones (`feat: ...`). Never commit `.env*` files (except `.env.example`).

## Commands
```
npm install          # once
npm run dev          # dev server (http://localhost:5173)
npm run check        # typecheck + lint + tests + production build — run before every commit
npm run typecheck | lint | test | build
npm run icons        # regenerate PWA icons (public/icons)
```
Scripts call `node node_modules/...` directly because Android has no `/usr/bin/env`, so `node_modules/.bin/*` shims fail on the phone.
If a command runs out of memory: `NODE_OPTIONS=--max-old-space-size=512 npm run check`.

## Phone shell quirks (VSCodroid on Android)
- `grep` and `find` are broken in this shell (ugrep/bfs config errors). Use the Read tool, bash globs (`for f in src/**/*.ts`), `awk`, or `node -e`.
- `curl` is not installed. Use `git clone` or WebFetch.
- `npx`/`.bin` shims fail (see above). Use `npm run <script>` or `node node_modules/<pkg>/<bin>`.
- RAM is tight (often <400 MB free). Run checks one at a time.
- Workbox's terser worker threads hang forever on Android, so `vite.config.ts` builds `sw.js` unminified unless `CI` is set.
  If a build ever stalls after "✓ built", suspect worker threads first.
- VSCodroid's `npm` shell function sets `VSCODROID_PLATFORM_FIX=1`, which makes child Node processes report `linux`
  instead of `android`, so Rolldown (Vite/Vitest) can't find its native binding. Every npm script therefore runs
  `VSCODROID_PLATFORM_FIX=0 node …`. Keep that prefix on new scripts; it's harmless on CI.
- Long commands may get backgrounded; write output to a log file in the scratchpad and read it afterwards.

## Architecture (short)
- Single Vite + React + TypeScript app (deliberate deviation from the spec's monorepo — see `docs/ARCHITECTURE.md`).
- `src/modules/<module>/` — module boundaries: `core` (schema, storage, project ops), `shared` (UI kit, router, hooks),
  `auth`, `projects`, `editor`, `templates`, `avatar-preview`, `ai`, `export`, `publishing`, `academy`, `profile`, `home`, `create`.
- Modules import from `core` and `shared`; feature modules don't import each other's internals.
- Custom hash router (`src/modules/shared/router.tsx`); no react-router.
- Supabase is optional at runtime: with no env vars the app runs in local mode.

## Conventions
- TypeScript strict, `noUncheckedIndexedAccess`. Named exports. Function components + hooks.
- CSS: plain CSS with design tokens in `src/styles/tokens.css` (see `docs/DESIGN_SYSTEM.md`). Class names are `af-` prefixed for shared UI.
- Tests: Vitest + Testing Library + fake-indexeddb, colocated as `*.test.ts(x)`.
- IDs: `crypto.randomUUID()`. Dates: ISO strings.

## Project agents
`.claude/agents/` holds 4 vetted role agents from github.com/msitarzewski/agency-agents (MIT, see `LICENSE-agency-agents`):
`frontend-developer`, `ui-designer`, `accessibility-auditor`, `test-automation-engineer`. Names were normalised; the frontend
agent's unrelated "Editor Integration" section was removed. Ignore advice in them that conflicts with this file (e.g. Tailwind).
