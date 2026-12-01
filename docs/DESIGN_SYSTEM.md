# Design system: "violet creator studio"

One visual language for every module, based on the owner's reference mockup (dark violet, glowing gradient buttons,
rounded cards, the user's avatar as the hero). Tokens live in `src/styles/tokens.css` as CSS custom properties.
Shared components are in `src/modules/shared/ui/` and `src/styles/ui.css`; module CSS (`home.css`, `editor.css`, …)
uses the same tokens and never adds new colours.

## Principles
- The next action is obvious: one glowing primary action per screen.
- The user's own work is the art. Cards and the Home hero show **their designs worn by the 3D avatar**.
  We never use Roblox logos, branding or copied characters.
- Honest UI: no Store, prices, earnings, followers or levels, and no fake "uploaded" states. Publishing stays a guided
  handoff to Roblox's Creator Dashboard.
- Touch first: 44px minimum targets (48px default), bottom sheets over menus, no hover-only functions.
- Cheap glow: static `box-shadow`s and gradients only. No `filter: blur` on large areas, no animated shadows.

## Theme
**Dark only.** The owner's reference is dark, and a single theme halves the contrast and QA work. The old
System/Dark/Light setting was removed. `applyTheme()` sets the status-bar colour (`#0e0a1f`) and clears the old
`af-theme` preference.

## Tokens
| Group | Tokens |
|---|---|
| Surfaces | `--bg` #0e0a1f, `--bg-2` #160f2e, `--surface` #1b1438, `--surface-2` #251b4a, `--surface-3` #30245e, `--border` #3a2d6e (decorative), `--border-strong` #7a6bb0 (form controls, ≥ 3:1), `--border-soft` (violet 16%) |
| Text | `--text` #f6f3ff, `--text-muted` #bdb3e0, `--text-faint` #9a8fc4 (all AA on every surface) |
| Brand | `--primary` #7c3aed, `--primary-2` #a855f7, `--primary-strong`, `--primary-soft` (22% tint), `--gradient` (#7c3aed → #6d28d9), `--gradient-hero` (… → #7e22ce), `--gradient-card`. Every stop under white text is ≥ 4.5:1 (`src/styles/a11y.test.ts` checks the tokens) |
| Status | `--accent` #c4b5fd (links), `--success`, `--warning`, `--danger`, `--danger-strong`, `--focus` #fde68a |
| Effects | `--glow`, `--glow-sm` (violet shadows), `--shadow`, `--overlay` |
| Spacing (4px scale) | `--space-1`…`--space-8` = 4, 8, 12, 16, 20, 24, 32, 40px |
| Radius | `--radius-sm` 10, `--radius-md` 14, `--radius-lg` 20, `--radius-xl` 26, `--radius-pill` |
| Type | **Outfit** (variable, SIL OFL, latin subset bundled in `src/styles/fonts/`, works offline), system fallback. Sizes `--text-xs` 12 … `--text-3xl` 34; body minimum 16px |
| Touch / layout | `--touch` 48px, `--nav-h` 68px, safe-area insets respected |
| Motion | `--ease`, 120–250ms, only in response to a tap; disabled under `prefers-reduced-motion` |

The page background is a fixed `body::before` layer of three static radial violet glows over a vertical gradient.

## Navigation
Five tabs, a deliberate **owner-requested deviation** from the spec's four (it matches the reference design):

| Tab | Route | Notes |
|---|---|---|
| Home | `#/` | hero, Guided/Templates tiles, Your creations carousel, publishing, more tools |
| Library | `#/projects` | the projects list ("My Library"); Collections and Product pages also highlight it |
| **Create** | `#/create` | centre button, raised, gradient with glow |
| Publish | `#/export` | Export & publish hub; export and Publishing Assistant screens highlight it |
| Profile | `#/profile` | avatar, real counts from this phone, account, academy, storage, about |

Full-screen views (editor, 3D preview) hide the nav.

## Components
| Component / class | Use |
|---|---|
| `Button` (`af-btn`) | pill shaped. `primary` = violet gradient with glow; `secondary` = surface with border; `ghost`; `danger`. `size="lg"` 58px |
| `Card` / `CardButton` (`af-card`) | gradient card with a faint violet border; links/buttons press in |
| `af-list-card` + `af-list-icon` | icon tile + title + one line, for menus of destinations |
| `af-hero` | Home banner: hero gradient, faint grid, white CTA, avatar art on the right |
| `af-tile` | 2-up action tiles; `af-tile--primary` is the gradient one |
| `af-carousel` + `af-creation` | horizontal snap-scrolling cards of designs |
| `AvatarThumb` (`af-avatar-thumb`) | the design on the 3D avatar (cached), flat thumbnail fallback |
| `af-segmented` / `af-chip` | pill tabs and filter chips; selected = gradient |
| `BottomSheet` / `Dialog` / `ConfirmDialog` | rounded 26px, bordered surface; ConfirmDialog before destructive actions |
| `EmptyState` | icon tile, title (h2 by default; `headingLevel` 1 when it is the whole page), one next action |
| `Toast` | raised surface with a close button; never takes focus. Info: polite `status` region, closes after 6 s, paused while touched/hovered/focused. Errors: `alert`, stay until dismissed |
| `BottomNav` | five tabs, Create raised in the middle |

## Avatar pictures
`src/modules/avatar-preview/avatarThumbs.ts` renders each design on the blocky avatar (three-quarter "hero" view,
transparent background), **one at a time** (a single WebGL context), and caches the PNG in IndexedDB store
`avatarThumbs` (DB v4) keyed by project id with the design hash. It re-renders only when the design changes, not on
renames. Cards only request a picture when they scroll into view (IntersectionObserver). Without WebGL nothing is
rendered and the flat template thumbnail is shown. With no projects yet, Home shows a showcase outfit made from our
own starter templates (streetwear shirt + pants). The cache is deleted with its project and is never part of
backups, duplicates or unused-image clean-up.

## Editor layout
Header: back · name + save state · mode chip · 3D · ⋯ · **Save** (flushes the autosave; it already saves on its own).
Left: vertical tool rail (the selected tool is a gradient tile). Centre: the design on a dark studio grid, with undo/redo
floating bottom-right. Bottom: tool options, then pill tabs **Colours · Layers · + Add**.

## Accessibility
AA contrast for all text on its surface, visible `:focus-visible` rings (`--focus`), labelled controls,
dialogs trap focus and close on Escape, 44px targets, reduced motion respected, no hover-only functions.
