# Implementation status

_Last updated: 2026-11-29_

| # | Milestone | Status |
|---|---|---|
| 0 | Repository and architecture | ✅ Done |
| 1 | Application foundation | ✅ Done (accounts need Supabase setup) |
| 2 | Projects and local storage | ⏳ Next |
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

## Owner actions pending
- Create an empty GitHub repository `avatarforge`, push, and set Pages source to GitHub Actions (see `DEPLOYMENT.md`).
- Optional: Supabase project for accounts (the app works in local mode without it).
