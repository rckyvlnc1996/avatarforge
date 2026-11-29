# Testing

## Automated
| Command | What |
|---|---|
| `npm run typecheck` | TypeScript strict project build (`tsc -b`) |
| `npm run lint` | ESLint (typescript-eslint, react-hooks) |
| `npm test` | Vitest (jsdom) unit and component tests |
| `npm run build` | Production build incl. service worker |
| `npm run check` | All of the above — required before every commit |

- Tests live next to code as `*.test.ts(x)`; shared setup in `tests/setup.ts`.
- IndexedDB is provided by `fake-indexeddb` in tests, so storage code is tested against a real IndexedDB implementation.
- CI runs the same steps on GitHub Actions (`.github/workflows/ci.yml`).

## Planned
- Browser tests (Playwright) for the acceptance journeys run in GitHub Actions, since a phone can't run a headless browser
  reliably. Added once the editor exists (Milestone 3+).
- Database policy tests for RLS (Milestone 10).

## Manual checks on Android (owner)
After each deploy, on the phone's Chrome:
1. Open the Pages URL, then "Add to Home screen" / "Install app".
2. Run the journeys in `PRODUCT_SPEC.md` §16 that the current milestone covers (see `IMPLEMENTATION_STATUS.md`).
3. Report anything that feels wrong: touch, layout, slowness, lost data.
