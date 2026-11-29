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
- jsdom has no 2D canvas: pixel-level logic (flood fill, view math, crop geometry) is tested as pure functions, and the
  editor screen test covers editing, autosave, undo/redo and reopening without drawing pixels.
- `npm run verify:template` (network) re-checks the Shirt/Pants template regions against Roblox's official files.

## Planned
- Browser tests (Playwright) for the acceptance journeys run in GitHub Actions, since a phone can't run a headless browser
  reliably. Next step for the editor (Milestone 4).
- Database policy tests for RLS (Milestone 10).

## Manual checks on Android (owner)
After each deploy, on the phone's Chrome:
1. Open the Pages URL, then "Add to Home screen" / "Install app".
2. Run the journeys in `PRODUCT_SPEC.md` §16 that the current milestone covers (see `IMPLEMENTATION_STATUS.md`).
3. Report anything that feels wrong: touch, layout, slowness, lost data.

### Editor checklist (Milestone 3)
1. Create a Shirt → editor opens with the part outlines. Fill tool → tap the front → only the front changes colour.
2. Pinch to zoom and move with two fingers: the page doesn't scroll and nothing gets drawn by accident.
3. Brush a few strokes, Undo, Redo. Box/Circle: drag to draw. Text: tap, type, then change font in layer options.
4. + Add → Stripes on "Front"; long-press it → change colours/size; Move tool → drag, resize (corner dot), rotate (top dot).
5. + Add → Photo; in layer options, crop and adjust brightness; Undo restores it.
6. Layers → hide/lock/reorder; delete asks first.
7. Close the app fully, reopen → project shows a thumbnail and opens exactly as you left it.
