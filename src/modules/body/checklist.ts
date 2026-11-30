import { bodyExtents } from './glb';
import type { BodyDesign } from './design';

/**
 * What the export contains and what it doesn't, from Roblox's character body specifications
 * (https://create.roblox.com/docs/art/characters/specifications, checked 2026-12-01). Shown in the export sheet.
 */

export interface PartChecklistRow {
  part: string;
  /** Attachments Roblox expects on that part (names as in Studio; Marketplace body files use an `_Att` suffix). */
  attachments: string[];
}

export const R15_ATTACHMENT_CHECKLIST: PartChecklistRow[] = [
  { part: 'Head', attachments: ['FaceCenterAttachment', 'FaceFrontAttachment', 'HatAttachment', 'HairAttachment'] },
  { part: 'UpperTorso', attachments: ['NeckAttachment', 'BodyFrontAttachment', 'BodyBackAttachment', 'LeftCollarAttachment', 'RightCollarAttachment'] },
  { part: 'LowerTorso', attachments: ['RootAttachment (at 0, 0, 0)', 'WaistFrontAttachment', 'WaistBackAttachment', 'WaistCenterAttachment'] },
  { part: 'RightUpperArm', attachments: ['RightShoulderAttachment'] },
  { part: 'RightLowerArm', attachments: [] },
  { part: 'RightHand', attachments: ['RightGripAttachment'] },
  { part: 'LeftUpperArm', attachments: ['LeftShoulderAttachment'] },
  { part: 'LeftLowerArm', attachments: [] },
  { part: 'LeftHand', attachments: ['LeftGripAttachment'] },
  { part: 'RightUpperLeg', attachments: [] },
  { part: 'RightLowerLeg', attachments: [] },
  { part: 'RightFoot', attachments: ['RightFootAttachment'] },
  { part: 'LeftUpperLeg', attachments: [] },
  { part: 'LeftLowerLeg', attachments: [] },
  { part: 'LeftFoot', attachments: ['LeftFootAttachment'] },
];

/** Steps the file leaves to Studio (honest list, shown under "Not in this file"). */
export const NOT_IN_FILE: string[] = [
  'Joints and rig: an R15 character needs the 15 parts joined (Motor6Ds in Studio, or bones with skinning for a mesh rig: one per part plus a root).',
  'Attachments (list above), a Humanoid and a HumanoidRootPart.',
  'For a Marketplace body only: outer cages (`<Part>_OuterCage`), a dynamic head with face animation (FACS), meshes named `<Part>_Geo`, the Avatar Setup tool, Roblox’s triangle limits and Marketplace policy. AvatarForge doesn’t make those.',
  'Add-ons (ears, tail, horns) aren’t in the body file: Roblox bodies can’t include accessories. Make them in the 3D Accessory Studio.',
];

/** Roblox's overall body bounding box (all body scales): width 1–8, height 4–10, depth 0.5–4 studs. */
export const BODY_BOX = { width: [1, 8], height: [4, 10], depth: [0.5, 4] } as const;

export interface SizeCheck {
  label: string;
  value: number;
  range: readonly [number, number];
  ok: boolean;
}

/** The character's overall size against Roblox's body box (informational for game characters). */
export function sizeChecks(design: BodyDesign): SizeCheck[] {
  const e = bodyExtents(design);
  const row = (label: string, value: number, range: readonly [number, number]): SizeCheck => ({ label, value, range, ok: value >= range[0] - 1e-6 && value <= range[1] + 1e-6 });
  return [row('Width', e.width, BODY_BOX.width), row('Height', e.height, BODY_BOX.height), row('Depth', e.depth, BODY_BOX.depth)];
}
