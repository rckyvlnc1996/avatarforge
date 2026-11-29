/**
 * Roblox classic clothing types.
 *
 * - Classic T-shirt: a single square image applied to the torso front. 512×512 is used as the canvas.
 * - Classic Shirt / Pants: a 585×559 template image. The region layout (torso, arms, legs, each face)
 *   MUST come from Roblox's official template file. It is not defined here yet, so the Shirt and Pants
 *   editors stay unavailable until the geometry is verified (Milestone 3). We never guess these regions.
 */
export type ClothingType = 'tshirt' | 'shirt' | 'pants';

export interface ClothingTypeInfo {
  type: ClothingType;
  label: string;
  description: string;
  width: number;
  height: number;
  /** False until the official template geometry is wired into the editor. */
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
    editorAvailable: true,
  },
  shirt: {
    type: 'shirt',
    label: 'Classic Shirt',
    description: 'Covers the torso and both arms using Roblox’s shirt template.',
    width: 585,
    height: 559,
    editorAvailable: false,
    unavailableReason: 'The Shirt editor is being built on Roblox’s official template and isn’t ready yet.',
  },
  pants: {
    type: 'pants',
    label: 'Classic Pants',
    description: 'Covers the legs and lower torso using Roblox’s pants template.',
    width: 585,
    height: 559,
    editorAvailable: false,
    unavailableReason: 'The Pants editor is being built on Roblox’s official template and isn’t ready yet.',
  },
};

export const CLOTHING_TYPE_LIST: ClothingTypeInfo[] = [CLOTHING_TYPES.tshirt, CLOTHING_TYPES.shirt, CLOTHING_TYPES.pants];

export function isClothingType(v: unknown): v is ClothingType {
  return v === 'tshirt' || v === 'shirt' || v === 'pants';
}
