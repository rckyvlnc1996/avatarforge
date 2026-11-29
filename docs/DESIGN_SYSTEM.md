# Design system

One visual language for every module. Tokens live in `src/styles/tokens.css` as CSS custom properties;
components in `src/modules/shared/ui/`.

## Principles
Obvious next action · large touch targets · bottom sheets over menus · immediate feedback · friendly, not technical.

## Tokens
| Group | Tokens |
|---|---|
| Colour (dark default, `[data-theme="light"]` override) | `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--primary` (violet), `--primary-text`, `--accent` (sky), `--success`, `--warning`, `--danger`, `--focus` |
| Spacing (4px scale) | `--space-1`…`--space-8` = 4, 8, 12, 16, 20, 24, 32, 40px |
| Radius | `--radius-sm` 8px, `--radius-md` 12px, `--radius-lg` 20px, `--radius-pill` |
| Type | system UI stack; `--text-sm` 14px, `--text-md` 16px (body minimum), `--text-lg` 18px, `--text-xl` 22px, `--text-2xl` 28px |
| Touch | `--touch` 48px (minimum 44px for any interactive element) |
| Layout | `--nav-h` 64px bottom nav, safe-area insets respected |
| Motion | `--ease`, 150–250ms; disabled under `prefers-reduced-motion` |

Theme follows the user's choice (Profile → Appearance: System / Dark / Light), stored in localStorage (`af-theme`).

## Components (`src/modules/shared/ui`)
| Component | Use |
|---|---|
| `Button` | variants `primary`, `secondary`, `ghost`, `danger`; `block` for full width; min height 48px |
| `Card` | grouped content; clickable cards are real `<button>`s |
| `BottomSheet` | secondary tools and options on mobile |
| `Dialog` / `ConfirmDialog` | centred modal; ConfirmDialog is required before destructive actions |
| `EmptyState` | empty lists, with one clear next action |
| `Spinner` | loading states with an accessible label |
| `ErrorBoundary` | catches render errors and offers Reload, never a blank screen |
| `Toast` (`useToast`) | short feedback ("Saved", "Project duplicated") |
| `BottomNav` | Home · Create · Projects · Profile |

## Accessibility
WCAG AA contrast on both themes, visible `:focus-visible` rings, labelled controls, dialogs trap focus and close on Escape,
no hover-only functionality.
