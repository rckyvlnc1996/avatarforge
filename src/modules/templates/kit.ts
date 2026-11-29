import type { ClothingType } from '../core/clothing';
import type { Palette } from '../core/palette';
import type { Layer } from '../core/schema';
import { limbBand, region, type Builder } from './builders';
import type { DetailSpec } from './detailKit';

/** Shared types and shortcuts for writing starter templates (see library.ts and the starters-*.ts files). */

export const TEMPLATE_STYLES = [
  { id: 'streetwear', label: 'Streetwear' },
  { id: 'y2k', label: 'Y2K' },
  { id: 'cute', label: 'Cute' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'futuristic', label: 'Futuristic' },
  { id: 'sportswear', label: 'Sportswear' },
  { id: 'casual', label: 'Casual' },
  { id: 'luxury', label: 'Luxury-inspired' },
  { id: 'anime', label: 'Anime-inspired' },
  { id: 'illusion', label: 'Illusion' },
] as const;
export type TemplateStyle = (typeof TEMPLATE_STYLES)[number]['id'];

export const TEMPLATE_LICENSE = 'Free to use and modify, including for items you sell.';
export const TEMPLATE_CREATOR = 'AvatarForge';

/**
 * Bump when existing templates change how they look, so cached previews are rebuilt. A template can also carry its
 * own `version` for a one-off change.
 */
export const TEMPLATE_LIBRARY_VERSION = 4;

export interface StarterTemplate {
  id: string;
  name: string;
  style: TemplateStyle;
  clothingType: ClothingType;
  description: string;
  creator: string;
  license: string;
  /** Plans are configurable later; every starter is free today and nothing is locked behind a paywall. */
  premium: boolean;
  /** Default colours. The design's layers map to these roles. */
  palette: Palette;
  /** Builds fresh layers (new ids every call) using the given palette. */
  build: (b: Builder) => Layer[];
  /** Extra search words (garment kind, motif). Lower-case. */
  tags?: string[];
  /** Shown with a "New" badge in the library. */
  isNew?: boolean;
  /** Id of the other half of an outfit set (same style and colours). */
  matches?: string;
  /** Overrides the fabric / cut / shading strength guessed from the id and tags (see detailKit.ts). */
  detail?: Partial<DetailSpec>;
  /** Per-template look version (part of the preview cache key). */
  version?: number;
}

export const t = (def: Omit<StarterTemplate, 'creator' | 'license' | 'premium'> & { premium?: boolean }): StarterTemplate => ({
  creator: TEMPLATE_CREATOR,
  license: TEMPLATE_LICENSE,
  premium: false,
  ...def,
});

/** Same as `t`, flagged as newly added. */
export const tNew = (def: Parameters<typeof t>[0]): StarterTemplate => t({ isNew: true, ...def });

// Shortcuts for the classic template faces.
export const F = region('torso-F');
export const B = region('torso-B');
export const U = region('torso-U');
export const RF = region('right-F');
export const LF = region('left-F');
export const cuffY = RF.y + RF.h; // bottom edge of the arm/leg side faces (wrist/ankle)
export const hemY = F.y + F.h; // bottom edge of the torso side faces (waist)
export const neckY = F.y; // top edge of the torso side faces (neck/shoulders)
export const cx = (r: { x: number; w: number }) => r.x + r.w / 2;

export const cuffs = (b: Builder, color: 'primary' | 'secondary' | 'accent', h: number, name = 'Cuff') => [
  b.fill(limbBand('right', cuffY - h, h), color, `Right ${name.toLowerCase()}`),
  b.fill(limbBand('left', cuffY - h, h), color, `Left ${name.toLowerCase()}`),
];

export const sideFaces = (limb: 'right' | 'left') => (['L', 'B', 'R', 'F'] as const).map((f) => region(`${limb}-${f}`));
