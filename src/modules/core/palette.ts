import { COLOR_PROPS, type ColorProp, type ColorRole, type Layer } from './schema';

/**
 * Colour palettes drive the colour roles that template layers declare (`layer.colorRoles`).
 * Recolouring edits only the properties a layer maps to a role, so the design keeps its editable structure.
 */
export type Palette = Record<ColorRole, string>;

export interface PalettePreset {
  id: string;
  name: string;
  colors: Palette;
}

/** Ready-made colour combinations for Guided and Quick Edit. Names avoid jargon. */
export const PALETTE_PRESETS: PalettePreset[] = [
  { id: 'midnight', name: 'Midnight', colors: { primary: '#111827', secondary: '#f9fafb', accent: '#8b5cf6' } },
  { id: 'fire', name: 'Fire', colors: { primary: '#1c1917', secondary: '#fde047', accent: '#f97316' } },
  { id: 'ocean', name: 'Ocean', colors: { primary: '#1e3a8a', secondary: '#e0f2fe', accent: '#06b6d4' } },
  { id: 'bubblegum', name: 'Bubblegum', colors: { primary: '#fbcfe8', secondary: '#bae6fd', accent: '#d946ef' } },
  { id: 'mint', name: 'Mint', colors: { primary: '#d1fae5', secondary: '#065f46', accent: '#34d399' } },
  { id: 'forest', name: 'Forest', colors: { primary: '#14532d', secondary: '#fef3c7', accent: '#84cc16' } },
  { id: 'royal', name: 'Royal', colors: { primary: '#581c87', secondary: '#fef9c3', accent: '#eab308' } },
  { id: 'snow', name: 'Snow', colors: { primary: '#ffffff', secondary: '#111827', accent: '#ef4444' } },
  { id: 'sunset', name: 'Sunset', colors: { primary: '#7c2d12', secondary: '#fed7aa', accent: '#f43f5e' } },
  { id: 'neon', name: 'Neon', colors: { primary: '#0f172a', secondary: '#a3e635', accent: '#22d3ee' } },
];

export const ROLE_LABELS: Record<ColorRole, string> = {
  primary: 'Main colour',
  secondary: 'Second colour',
  accent: 'Details colour',
};

function hasProp(layer: Layer, prop: ColorProp): boolean {
  return prop in layer;
}

/** The colour each role currently has in a design (first layer that uses the role wins). */
export function currentPalette(layers: Layer[]): Partial<Palette> {
  const out: Partial<Palette> = {};
  for (const l of layers) {
    if (!l.colorRoles) continue;
    for (const prop of COLOR_PROPS) {
      const role = l.colorRoles[prop];
      if (!role || out[role] || !hasProp(l, prop)) continue;
      const value = (l as unknown as Record<string, unknown>)[prop];
      if (typeof value === 'string') out[role] = value;
    }
  }
  return out;
}

/** Roles used by at least one layer, in display order. */
export function usedRoles(layers: Layer[]): ColorRole[] {
  const found = new Set<ColorRole>();
  for (const l of layers) for (const role of Object.values(l.colorRoles ?? {})) if (role) found.add(role);
  return (['primary', 'secondary', 'accent'] as const).filter((r) => found.has(r));
}

/**
 * Applies colours to every layer property mapped to a role. Layers without roles (the user's own drawings,
 * photos, etc.) are returned unchanged — the same object, so undo history stays small.
 */
export function applyPalette(layers: Layer[], palette: Partial<Palette>): Layer[] {
  return layers.map((l) => {
    if (!l.colorRoles) return l;
    let next: Layer | null = null;
    for (const prop of COLOR_PROPS) {
      const role = l.colorRoles[prop];
      const color = role ? palette[role] : undefined;
      if (!color || !hasProp(l, prop)) continue;
      const current = (l as unknown as Record<string, unknown>)[prop];
      if (current === color) continue;
      next = { ...(next ?? l), [prop]: color } as Layer;
    }
    return next ?? l;
  });
}
