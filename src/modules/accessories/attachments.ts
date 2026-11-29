import type { AccessoryAttachment, Vec3Tuple } from '../core/schema';

/**
 * Where each Roblox attachment sits on AvatarForge's blocky avatar, and the size box Roblox allows for that accessory
 * type. Names and limits are from https://create.roblox.com/docs/art/accessories/specifications (checked 2026-11-30,
 * docs/ROBLOX_REFERENCES.md), using the **Classic** body table (about 4.75 studs tall), the closest match to our avatar.
 *
 * The positions are OUR approximation on the preview avatar (feet at 0, head centre 4.62): Roblox's page doesn't give
 * attachment coordinates. Axes follow the avatar: +x = the avatar's left, +y = up, +z = the front.
 */

export interface AttachmentInfo {
  id: AccessoryAttachment;
  /** Owner-facing name. */
  label: string;
  /** Roblox accessory type whose size row applies. */
  assetType: string;
  /** Position on the preview avatar (studs). */
  position: Vec3Tuple;
  /** Allowed box in studs relative to the attachment: [min, max] per axis. */
  box: { x: [number, number]; y: [number, number]; z: [number, number] };
  /** Box isn't centred on this axis in Roblox's table, and the page's offset wasn't copied: checked as centred. */
  approximate?: string;
  /** Height the camera orbits around while editing. */
  focusY: number;
  /** Hats, hair and face items must touch the visible head (Marketplace policy: no floating attachments). */
  onHead?: boolean;
}

const centred = (x: number, y: number, z: number): AttachmentInfo['box'] => ({ x: [-x / 2, x / 2], y: [-y / 2, y / 2], z: [-z / 2, z / 2] });

const HEAD_TOP = 5.22;

export const ATTACHMENTS: Record<AccessoryAttachment, AttachmentInfo> = {
  HatAttachment: { id: 'HatAttachment', label: 'Hat', assetType: 'Hat', position: [0, HEAD_TOP, 0], box: centred(3, 4, 3), focusY: 4.8, onHead: true },
  HairAttachment: {
    id: 'HairAttachment',
    label: 'Hair',
    assetType: 'Hair',
    position: [0, HEAD_TOP, 0],
    // Classic hair: 2 studs up, 3 down (from the page). Depth is offset too; that offset is checked as centred.
    box: { x: [-1.5, 1.5], y: [-3, 2], z: [-1.75, 1.75] },
    approximate: 'Roblox offsets the hair box front/back; AvatarForge checks it as centred.',
    focusY: 4.8,
    onHead: true,
  },
  FaceFrontAttachment: { id: 'FaceFrontAttachment', label: 'Face front', assetType: 'Face', position: [0, 4.62, 0.6], box: centred(3, 2, 2), focusY: 4.62, onHead: true },
  NeckAttachment: { id: 'NeckAttachment', label: 'Neck', assetType: 'Neck', position: [0, 4.02, 0], box: centred(3, 3, 2), focusY: 4.1 },
  LeftShoulderAttachment: { id: 'LeftShoulderAttachment', label: 'Left shoulder', assetType: 'Shoulder', position: [1.5, 4.02, 0], box: centred(3, 3, 3), focusY: 3.8 },
  RightShoulderAttachment: { id: 'RightShoulderAttachment', label: 'Right shoulder', assetType: 'Shoulder', position: [-1.5, 4.02, 0], box: centred(3, 3, 3), focusY: 3.8 },
  BodyFrontAttachment: { id: 'BodyFrontAttachment', label: 'Front (chest)', assetType: 'Front', position: [0, 3, 0.5], box: centred(3, 3, 3), focusY: 3.2 },
  BodyBackAttachment: {
    id: 'BodyBackAttachment',
    label: 'Back',
    assetType: 'Back',
    position: [0, 3, -0.5],
    box: centred(10, 7, 4.5),
    approximate: 'Roblox offsets the back box’s depth; AvatarForge checks it as centred.',
    focusY: 3,
  },
  WaistFrontAttachment: { id: 'WaistFrontAttachment', label: 'Waist front', assetType: 'Waist', position: [0, 2, 0.5], box: { x: [-2, 2], y: [-2, 1.5], z: [-3.5, 3.5] }, focusY: 2.2 },
  WaistBackAttachment: { id: 'WaistBackAttachment', label: 'Waist back', assetType: 'Waist', position: [0, 2, -0.5], box: { x: [-2, 2], y: [-2, 1.5], z: [-3.5, 3.5] }, focusY: 2.2 },
};

export const ATTACHMENT_LIST: AttachmentInfo[] = Object.values(ATTACHMENTS);

/** The preview avatar's head as a box (studs, world space), for the "not floating" check. */
export const HEAD_BOX = { min: [-0.6, 4.02, -0.6] as Vec3Tuple, max: [0.6, 5.22, 0.6] as Vec3Tuple };
