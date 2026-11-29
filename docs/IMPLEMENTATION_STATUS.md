# Implementation status

_Last updated: 2026-11-29_

| # | Milestone | Status |
|---|---|---|
| 0 | Repository and architecture | ✅ Done |
| 1 | Application foundation | ⏳ Next |
| 2 | Projects and local storage | — |
| 3 | Classic clothing editor | — |
| 4 | Guided and Quick Edit modes | — |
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

## Owner actions pending
- Create an empty GitHub repository `avatarforge`, push, and set Pages source to GitHub Actions (see `DEPLOYMENT.md`).
- Optional: Supabase project for accounts (the app works in local mode without it).
