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
  // Curated sets: second colour on main colour is at least 4.5:1 and details on main at least 3:1 (WCAG AA for text / large text).
  { id: 'midnight-neon', name: 'Midnight Neon', colors: { primary: '#0b0420', secondary: '#f0abfc', accent: '#22d3ee' } },
  { id: 'pastel-dream', name: 'Pastel Dream', colors: { primary: '#e9d5ff', secondary: '#6d28d9', accent: '#db2777' } },
  { id: 'woodland-camo', name: 'Woodland Camo', colors: { primary: '#3f4f24', secondary: '#d6d3a8', accent: '#a3b86c' } },
  { id: 'cherry-blossom', name: 'Cherry Blossom', colors: { primary: '#fce7f3', secondary: '#9d174d', accent: '#db2777' } },
  { id: 'arctic', name: 'Arctic', colors: { primary: '#e0f2fe', secondary: '#0c4a6e', accent: '#0284c7' } },
  { id: 'lava', name: 'Lava', colors: { primary: '#1c0a05', secondary: '#fdba74', accent: '#ef4444' } },
  { id: 'deep-sea', name: 'Deep Sea', colors: { primary: '#082f49', secondary: '#bae6fd', accent: '#2dd4bf' } },
  { id: 'retro-arcade', name: 'Retro Arcade', colors: { primary: '#1e1b4b', secondary: '#facc15', accent: '#f472b6' } },
  { id: 'monochrome', name: 'Monochrome', colors: { primary: '#171717', secondary: '#fafafa', accent: '#a3a3a3' } },
  { id: 'royal-gold', name: 'Royal Gold', colors: { primary: '#1e1b4b', secondary: '#fef3c7', accent: '#f59e0b' } },
  { id: 'candy-pop', name: 'Candy Pop', colors: { primary: '#fdf2f8', secondary: '#be185d', accent: '#7c3aed' } },
  { id: 'earth-tones', name: 'Earth Tones', colors: { primary: '#78350f', secondary: '#fef3c7', accent: '#fbbf24' } },
  // Anime-flavoured sets (same AA rules as the curated sets above).
  { id: 'sakura', name: 'Sakura', colors: { primary: '#ffe4e6', secondary: '#4c0519', accent: '#e11d48' } },
  { id: 'neon-tokyo', name: 'Neon Tokyo', colors: { primary: '#0f0a1f', secondary: '#f9a8d4', accent: '#38bdf8' } },
  { id: 'twilight-shrine', name: 'Twilight Shrine', colors: { primary: '#2e1065', secondary: '#fde68a', accent: '#f87171' } },
  { id: 'mecha-steel', name: 'Mecha Steel', colors: { primary: '#334155', secondary: '#f1f5f9', accent: '#fb923c' } },
];

/** WCAG relative-luminance contrast ratio between two #rrggbb colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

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
