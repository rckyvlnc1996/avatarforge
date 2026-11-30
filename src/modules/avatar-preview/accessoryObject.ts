import { DataTexture, Group, LinearFilter, Mesh, MeshLambertMaterial, RGBAFormat, SRGBColorSpace } from 'three';
import { bakeAccessory } from '../accessories/exportGlb';
import type { AccessoryDesign } from '../core/schema';
import { attachmentTransform } from './avatarScales';
import type { RigDims } from './rig';

/**
 * A 3D Accessory Studio design as one textured mesh (the same baked mesh and colours the GLB export uses), placed on
 * its attachment. Loaded with the preview chunk only. The caller adds `object` to the scene and calls dispose().
 */
export interface WornAccessory {
  object: Group;
  attachment: AccessoryDesign['attachment'];
  /** Moves/scales it for a body of these sizes. */
  fit(dims: RigDims): void;
  dispose(): void;
}

export function wearAccessory(design: AccessoryDesign): WornAccessory | null {
  const baked = bakeAccessory(design);
  if (!baked) return null;
  const { geometry, image } = baked;
  const texture = new DataTexture(image.pixels, image.size, image.size, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const material = new MeshLambertMaterial({ map: texture });
  const object = new Group();
  object.add(new Mesh(geometry, material));
  return {
    object,
    attachment: design.attachment,
    fit(dims) {
      const t = attachmentTransform(design.attachment, dims);
      object.position.set(...t.position);
      object.scale.set(...t.scale);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
