import type { Palette } from '../core/palette';
import { addNewProject } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { saveThumbnail } from '../editor/operations';
import { instantiateTemplate, type StarterTemplate } from './library';
import { renderVectorDesign } from './preview';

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
