/**
 * Roblox classic clothing types.
 *
 * - Classic T-shirt: a single square image applied to the torso front. 512×512 is used as the canvas.
 * - Classic Shirt / Pants: a 585×559 template image. The region layout (torso, arms/legs, each face) comes from
 *   Roblox's official template files and lives in `src/modules/templates/geometry.ts` (verified 2026-11-29).
 */
export type ClothingType = 'tshirt' | 'shirt' | 'pants';

/** Identifies the verified official Shirt/Pants template layout a project was made with. */
export const CLASSIC_TEMPLATE_VERSION = 'roblox-classic-585x559-v1';
export const TSHIRT_TEMPLATE_VERSION = 'tshirt-square-v1';

export interface ClothingTypeInfo {
  type: ClothingType;
  label: string;
  description: string;
  width: number;
  height: number;
  templateVersion: string;
  /** False would hide the editor for this type (kept so future types can ship gradually). */
  editorAvailable: boolean;
  /** Shown to users when the editor is not yet available. */
  unavailableReason?: string;
}

export const CLOTHING_TYPES: Record<ClothingType, ClothingTypeInfo> = {
  tshirt: {
    type: 'tshirt',
    label: 'Classic T-shirt',
    description: 'One square picture shown on the front of the avatar’s torso.',
    width: 512,
    height: 512,
    templateVersion: TSHIRT_TEMPLATE_VERSION,
    editorAvailable: true,
  },
  shirt: {
    type: 'shirt',
    label: 'Classic Shirt',
    description: 'Covers the torso and both arms using Roblox’s shirt template.',
    width: 585,
    height: 559,
    templateVersion: CLASSIC_TEMPLATE_VERSION,
    editorAvailable: true,
  },
  pants: {
    type: 'pants',
    label: 'Classic Pants',
    description: 'Covers the legs and lower torso using Roblox’s pants template.',
    width: 585,
    height: 559,
    templateVersion: CLASSIC_TEMPLATE_VERSION,
    editorAvailable: true,
  },
};

export const CLOTHING_TYPE_LIST: ClothingTypeInfo[] = [CLOTHING_TYPES.tshirt, CLOTHING_TYPES.shirt, CLOTHING_TYPES.pants];

export function isClothingType(v: unknown): v is ClothingType {
  return v === 'tshirt' || v === 'shirt' || v === 'pants';
}
