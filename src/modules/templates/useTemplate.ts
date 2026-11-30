import type { Palette } from '../core/palette';
import { linkOutfit, setPartName } from '../core/product';
import { addNewProject } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { saveThumbnail } from '../editor/operations';
import { instantiateTemplate, type StarterTemplate } from './library';
import { renderVectorDesign } from './preview';
import { setTemplates, type OutfitSet } from './sets';

/** Creates and stores a new project from a template (optionally recoloured), with a thumbnail when possible. */
export async function createProjectFromTemplate(tpl: StarterTemplate, palette?: Partial<Palette>, name?: string): Promise<ProjectDocument> {
  let doc = instantiateTemplate(tpl, palette, name);
  const pixels = renderVectorDesign(doc);
  if (pixels) {
    try {
      const asset = await saveThumbnail(doc.id, pixels);
      doc = { ...doc, thumbnailAssetId: asset.id };
    } catch {
      // A missing thumbnail is cosmetic; the editor makes one on the first save.
    }
  }
  return addNewProject(doc);
}

/**
 * "Use this set": the shirt and its partner pants as two independent projects in the same colours (the shirt's, or
 * `palette`), linked as one outfit. Returns both; the caller opens the shirt.
 */
export async function createProjectsFromSet(set: OutfitSet, palette?: Partial<Palette>): Promise<{ shirt: ProjectDocument; pants: ProjectDocument }> {
  const parts = setTemplates(set);
  if (!parts) throw new Error('This set is no longer in the library.');
  const colours: Partial<Palette> = { ...parts.shirt.palette, ...palette };
  const shirt = await createProjectFromTemplate(parts.shirt, colours, setPartName(parts.shirt.name, 'shirt'));
  const pants = await createProjectFromTemplate(parts.pants, colours, setPartName(parts.shirt.name, 'pants'));
  const outfitId = await linkOutfit(shirt.id, pants.id);
  return { shirt: { ...shirt, product: { ...shirt.product, outfitId } }, pants: { ...pants, product: { ...pants.product, outfitId } } };
}
