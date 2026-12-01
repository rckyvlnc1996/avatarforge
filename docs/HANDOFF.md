# Handoff: read this first in a new session

Keep this file SHORT. It replaces re-reading old conversations. Update "Now" whenever work starts or finishes.

## Now
- Updated: 2026-12-01 16:30 (owner's phone time, UTC+8)
- No worker running. Session hooks added (scripts/session-snapshot.mjs + .claude/settings.json): every finished
  reply and session end write .claude/session-state.md; a new session loads it automatically.
- Just landed: editor title in Sets + card label-in-name (a33315b), PWA offline-after-update (595296f),
  export colours (7e16cd0), Graphify code map on GitHub (5609b3a).
- NEXT: confirm e2e.yml and ci.yml are green on the latest commit (e2e #32 failed on 595296f, maybe fixed by a33315b):
  https://github.com/rckyvlnc1996/avatarforge/actions. Fix anything red before new features.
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
