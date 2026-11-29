import { currentPalette, PALETTE_PRESETS, ROLE_LABELS, usedRoles, type Palette } from '../core/palette';
import type { Layer } from '../core/schema';
import { BottomSheet } from '../shared/ui';
import { ColorField } from './panels';

/**
 * "Colours": recolours the design's colour groups (template roles) in one go. Only layers that belong to a group
 * change; the user's own drawings, photos and other layers are left alone.
 */
export function PaletteSheet(props: {
  open: boolean;
  onClose: () => void;
  layers: Layer[];
  onChange: (palette: Partial<Palette>) => void;
  intro?: string;
}) {
  const roles = usedRoles(props.layers);
  const now = currentPalette(props.layers);
  const matches = (p: Palette) => roles.every((r) => now[r]?.toLowerCase() === p[r].toLowerCase());
  return (
    <BottomSheet open={props.open} onClose={props.onClose} title="Colours">
      {roles.length === 0 ? (
        <p className="muted">
          This design has no colour groups to change together. Use 🪣 Fill to colour parts, or start from a template to get
          ready-made colour groups.
        </p>
      ) : (
        <div className="stack">
          {props.intro && <p style={{ margin: 0 }}>{props.intro}</p>}
          <div className="af-preset-grid" role="group" aria-label="Colour sets">
            {PALETTE_PRESETS.map((p) => (
              <button key={p.id} type="button" className="af-preset" aria-pressed={matches(p.colors)} onClick={() => props.onChange(p.colors)}>
                <span className="af-preset-dots" aria-hidden="true">
                  {roles.map((r) => (
                    <span key={r} style={{ background: p.colors[r] }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
          {roles.map((r) => (
            <ColorField key={r} label={ROLE_LABELS[r]} value={now[r] ?? '#000000'} onChange={(c) => c && props.onChange({ [r]: c })} />
          ))}
        </div>
      )}
    </BottomSheet>
  );
}
