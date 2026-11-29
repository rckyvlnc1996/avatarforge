# API

AvatarForge has no custom server yet. Current external interfaces:

## Supabase Auth (client, when configured)
Used through `src/modules/auth/`. Email + password sign-up (with email verification), sign-in, sign-out,
password reset email, and password update after following a reset link. Only the public anon key is used client-side.

## Planned Edge Functions (server-side, hold secrets)
| Function | Milestone | Purpose |
|---|---|---|
| `ai-design` | 6 | Validates entitlement and credits, calls the configured AI provider, returns structured project operations and/or image assets. Rate-limited. |
| `entitlements` | 10 | Returns the user's plan limits from server-side records. |
| `roblox-*` | 8+ | Only for asset types officially supported by Roblox Open Cloud with OAuth; never passwords or cookies. |

Each function will be documented here with request and response shapes when implemented.
