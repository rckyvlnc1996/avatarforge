# Handoff: read this first in a new session

Keep this file SHORT. It replaces re-reading old conversations. Update "Now" whenever work starts or finishes.

## Now
- Updated: 2026-12-02 (UTC+8). No worker running.
- Freehand texture painting (schema v13) built: Edit → Paint on solid accessory parts, 6 box-side 64 px layers
  (accessories/paint.ts), preview + export atlas 'paint' island. NEXT: owner phone checklist in IMPLEMENTATION_STATUS
  ("Freehand texture painting"); CI e2e green.
- ae3547a status showed the warm-up DONE (48/48, 0 failed) yet 11 page-loaded shared chunks "missing": likely Vary mismatch
  (module requests carry Origin). Fix: all cache lookups use ignoreVary. NEXT: confirm E2E green.
- Deploy now keeps the live version's assets (scripts/keep-previous-assets.mjs) so old open tabs never 404.
- Owner hit "This screen couldn't load" on Profile after a deploy: old shell (prompt update) asks for deleted chunks.
  Retry now activates a waiting update (SKIP_WAITING) before reloading (retryScreenLoad in shared/pwa.ts).
- Owner prefers LEAN mode when usage is tight. Human-input items wait; focus on milestones.

## Waiting on the owner
- Cloud sync is built but OFF until the owner adds GitHub secrets SUPABASE_ACCESS_TOKEN and SUPABASE_DB_PASSWORD, then runs
  the "supabase-migrate" workflow (steps: docs/DEPLOYMENT.md).
- A Roblox Studio import test of an exported .glb/.gltf (needs a computer).
- Later: SMTP for sign-up emails, a Gemini/AI key (AI is "Coming soon" by owner choice), Google login (deferred).

## Where things are
- Features and status: docs/IMPLEMENTATION_STATUS.md. Rules and phone quirks: CLAUDE.md.
- Code map: `git fetch -q origin graph && git show origin/graph:GRAPH_REPORT.md`.
- Live app: https://rckyvlnc1996.github.io/avatarforge/ (code map at /avatarforge/graph/).
- Checks: ci.yml (lint/typecheck/unit/build), e2e.yml (Playwright journeys A–L + offline-update), db-tests.yml (RLS), graphify.yml.

## Working rules that save tokens
- Start a NEW session instead of resuming a long one. This file + .claude/session-state.md give the context.
- Before starting a worker: `ps -ef | awk '/native-binary\/claude/'` and file mtimes, so you never run two writers on the same files.
- Run long test output into a log file and read only the summary lines.
- E2E failure details (screenshots + page snapshots): `git fetch -q origin e2e-results && git show origin/e2e-results:RUN.txt`
  then `git ls-tree -r --name-only origin/e2e-results`. Written by e2e.yml on every failed run on main.
