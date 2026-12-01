# Handoff: read this first in a new session

Keep this file SHORT. It replaces re-reading old conversations. Update "Now" whenever work starts or finishes.

## Now
- Updated: 2026-12-02 (owner phone time, UTC+8)
- No worker running. Texture patterns (schema v12) DONE: 006dabf (+ schema part landed in 22e9da6 by mistake). Phone checklist in IMPLEMENTATION_STATUS.
- Offline e2e root cause: warm-up skipped downloads on a "slow" connection (CI headless) yet counted as done. Fixed in 7c65aa9 (+ force flag). NEXT: confirm E2E green on 7c65aa9, then next roadmap milestone.
- Owner: human-input items wait; focus on milestones.
- Earlier:  Owner: human-input items wait; focus on milestones.
- Earlier: On 76f5b63 E2E journeys A–L pass; only offline-update failed (warm-up never complete within 30s).
  All 48 sw-warm.json files exist in dist (404 fix works). Fix: the test re-sends AF_WARM on each poll, as an app start does.
- 76f5b63: journeys A–L green; only offline-update failed (warm-up never completed in 30s; all 48 sw-warm.json files exist in dist).
  21374da: test re-posts AF_WARM on each poll (like each app start). NEXT: confirm E2E + CI green on 21374da, then new features.
- Owner prefers LEAN mode when usage is tight: 1–2 workers, small tasks.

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
