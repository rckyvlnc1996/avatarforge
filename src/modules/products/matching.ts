import type { ClothingType } from '../core/clothing';
import { emitAppEvent } from '../core/events';
import { currentPalette, type Palette } from '../core/palette';
import { linkOutfit } from '../core/product';
import { getProject, updateProject } from '../core/projects';
import { COLOR_ROLES, type ProjectDocument } from '../core/schema';
import { getTemplate, matchingTemplateFor, STARTER_TEMPLATES, TEMPLATE_STYLES, type StarterTemplate, type TemplateStyle } from '../templates/library';
import { partnerPantsFor } from '../templates/sets';
import { createProjectFromTemplate } from '../templates/useTemplate';

/** What goes with what: a top gets pants, pants get a shirt. */
export function matchingType(type: ClothingType): ClothingType {
  return type === 'pants' ? 'shirt' : 'pants';
}

export function matchingLabel(type: ClothingType): string {
  return matchingType(type) === 'pants' ? 'matching pants' : 'a matching shirt';
}

const isStyle = (v: string | null | undefined): v is TemplateStyle => TEMPLATE_STYLES.some((s) => s.id === v);

/** The design's style: from the template it was made from, a style tag, or its product category. */
export function detectStyle(doc: ProjectDocument): TemplateStyle | null {
  for (const tag of doc.metadata.tags) {
    if (tag.startsWith('template:')) {
      const tpl = getTemplate(tag.slice('template:'.length));
      if (tpl) return tpl.style;
    }
  }
  const tagged = doc.metadata.tags.find((t) => isStyle(t));
  if (tagged && isStyle(tagged)) return tagged;
  return isStyle(doc.product.category) ? doc.product.category : null;
}

/**
 * Best starter for the matching piece: same style and clothing type; otherwise a plain everyday design of that type.
 * Illusion shading is only picked when the source itself is an illusion design.
 */
export function pickMatchingTemplate(style: TemplateStyle | null, type: ClothingType, library: StarterTemplate[] = STARTER_TEMPLATES): StarterTemplate {
  const ofType = library.filter((t) => t.clothingType === type);
  const sameStyle = style ? ofType.find((t) => t.style === style) : undefined;
  if (sameStyle) return sameStyle;
  const plain = ofType.filter((t) => t.style !== 'illusion');
  const fallback = plain.find((t) => t.style === 'casual') ?? plain.find((t) => t.style === 'minimalist') ?? plain[0] ?? ofType[0];
  if (!fallback) throw new Error(`No starter design exists for ${type}.`);
  return fallback;
}

/** The source's colours by role, completed from its template's defaults and, last, its background colour. */
export function sourcePalette(doc: ProjectDocument): Partial<Palette> {
  const palette: Partial<Palette> = { ...currentPalette(doc.layers) };
  const tplTag = doc.metadata.tags.find((t) => t.startsWith('template:'));
  const tpl = tplTag ? getTemplate(tplTag.slice('template:'.length)) : undefined;
  for (const role of COLOR_ROLES) {
    if (!palette[role] && tpl) palette[role] = tpl.palette[role];
  }
  if (!palette.primary && doc.canvas.background) palette.primary = doc.canvas.background;
  return palette;
}

/** Plan for the matching piece (pure, so it can be tested and previewed). */
export function planMatching(source: ProjectDocument): { template: StarterTemplate; palette: Partial<Palette>; name: string; type: ClothingType } {
  const type = matchingType(source.clothingType);
  // A starter built as half of an outfit set has an exact partner; otherwise pick by style.
  const tplTag = source.metadata.tags.find((t) => t.startsWith('template:'));
  const sourceTpl = tplTag ? getTemplate(tplTag.slice('template:'.length)) : undefined;
  // Shirts also have a set partner (see templates/sets.ts) when no exact one exists.
  const partner = sourceTpl ? (type === 'pants' ? partnerPantsFor(sourceTpl) : matchingTemplateFor(sourceTpl)) : undefined;
  const template = partner && partner.clothingType === type ? partner : pickMatchingTemplate(detectStyle(source), type);
  const suffix = type === 'pants' ? 'pants' : 'shirt';
  return { template, palette: sourcePalette(source), name: `${source.name} – matching ${suffix}`.slice(0, 80), type };
}

/**
 * Creates the matching piece as a new editable project in the source's colours, links both as one outfit set and
 * copies the product category. Returns the new project.
 */
export async function createMatchingProject(sourceId: string): Promise<ProjectDocument> {
  const source = await getProject(sourceId);
  if (!source) throw new Error('That project no longer exists on this device.');
  const plan = planMatching(source);
  const created = await createProjectFromTemplate(plan.template, plan.palette, plan.name);
  await linkOutfit(source.id, created.id);
  const result = await updateProject(created.id, (d) => ({ ...d, product: { ...d.product, category: source.product.category } }));
  emitAppEvent({ type: 'matching-created' });
  return result;
}
