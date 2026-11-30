import { getTemplate, matchingTemplateFor, STARTER_TEMPLATES, type StarterTemplate, type TemplateStyle } from './library';

/**
 * Outfit sets: every Shirt starter with its partner Pants. Exact partners (`matches`, same style and colours) come
 * first; shirts without one are paired here with a compatible pants starter of the same style (worn in the shirt's
 * colours). A set is used as two independent projects with the same palette, linked as one outfit.
 */
export const SET_PARTNERS: Readonly<Record<string, string>> = {
  // Streetwear
  'shirt-midnight-flames': 'pants-cargo-street',
  'shirt-campus-varsity': 'pants-kickflip-skate-shorts',
  'shirt-snow-puffer': 'pants-cargo-street',
  'shirt-blue-denim-jacket': 'pants-wide-leg-baggy',
  // Y2K / Cute (partners made for Star Baby and Cozy Hearts)
  'shirt-butterfly-crop': 'pants-starry-flares',
  'shirt-block-party': 'pants-starry-flares',
  'shirt-ribbon-sweetie': 'pants-bow-pleat-skirt',
  'shirt-heart-cardigan': 'pants-bow-pleat-skirt',
  'shirt-bunny-hood': 'pants-bow-pleat-skirt',
  'shirt-meadow-cottage-blouse': 'pants-bow-pleat-skirt',
  // Futuristic
  'shirt-neon-grid': 'pants-neon-tech',
  'shirt-cyber-shell': 'pants-neon-tech',
  'shirt-holo-shimmer': 'pants-neon-tech',
  // Luxury
  'shirt-royal-crest': 'pants-tailored-trousers',
  'shirt-waistcoat-classic': 'pants-tailored-trousers',
  'shirt-gala-tuxedo': 'pants-tailored-trousers',
  // Anime
  'shirt-hero-jacket': 'pants-sky-club-track',
  'shirt-gakuran-gold': 'pants-shadow-step',
  'shirt-indigo-check-haori': 'pants-ronin-hakama',
  'shirt-ripple-tide-haori': 'pants-shrine-hakama',
  'shirt-lantern-fox-yukata': 'pants-shrine-hakama',
  'shirt-mochi-pup-hoodie': 'pants-field-day-pe',
  // Fantasy
  'shirt-starfall-mage': 'pants-starlight',
  'shirt-leafwalker': 'pants-armor-greaves',
  'shirt-velvet-gothic-lace': 'pants-starlight',
  // Casual
  'shirt-weekend-flannel': 'pants-everyday-denim',
  'shirt-harbour-stripe-tee': 'pants-distressed-denim',
  'shirt-layer-up-tee': 'pants-everyday-denim',
  'shirt-preppy-argyle-vest': 'pants-everyday-denim',
  'shirt-palm-breeze-resort': 'pants-everyday-denim',
  'shirt-snowfall-fair-isle': 'pants-distressed-denim',
  // Sportswear
  'shirt-fast-break-jersey': 'pants-track-stripes',
  'shirt-apex-racing-jacket': 'pants-track-stripes',
  // Illusion: shading shirts with shading pants
  'illusion-slim-waist': 'illusion-slim-legs',
  'illusion-athletic-shade': 'illusion-knee-pads-boots',
  'illusion-cropped-layer': 'illusion-slim-legs',
  'illusion-shaded-sleeves': 'illusion-slim-legs',
  'illusion-hoodie-over-shirt': 'illusion-knee-pads-boots',
  'illusion-layered-jacket': 'illusion-slim-legs',
  'illusion-belt-tuck': 'illusion-knee-pads-boots',
};

export interface OutfitSet {
  id: string;
  name: string;
  style: TemplateStyle;
  shirtId: string;
  pantsId: string;
  /** True when the pants were designed as this shirt's exact other half (`matches`). */
  exact: boolean;
  isNew?: boolean;
}

/** The partner Pants for a Shirt starter (exact set partner first), if any. */
export function partnerPantsFor(shirt: StarterTemplate, library: StarterTemplate[] = STARTER_TEMPLATES): StarterTemplate | undefined {
  const exact = matchingTemplateFor(shirt, library);
  if (exact?.clothingType === 'pants') return exact;
  const id = SET_PARTNERS[shirt.id];
  const paired = id ? library.find((t) => t.id === id) : undefined;
  return paired?.clothingType === 'pants' ? paired : undefined;
}

export function deriveSets(library: StarterTemplate[] = STARTER_TEMPLATES): OutfitSet[] {
  return library
    .filter((t) => t.clothingType === 'shirt')
    .flatMap((shirt) => {
      const pants = partnerPantsFor(shirt, library);
      if (!pants) return [];
      const exact = matchingTemplateFor(shirt, library) === pants;
      const set: OutfitSet = { id: `set-${shirt.id}`, name: `${shirt.name} set`, style: shirt.style, shirtId: shirt.id, pantsId: pants.id, exact };
      if (shirt.isNew || pants.isNew) set.isNew = true;
      return [set];
    });
}

/** Every Shirt starter with its partner Pants. */
export const SETS: OutfitSet[] = deriveSets();

export function getSet(id: string): OutfitSet | undefined {
  return SETS.find((s) => s.id === id);
}

/** The two starters of a set (undefined only if the library changed under it). */
export function setTemplates(set: OutfitSet): { shirt: StarterTemplate; pants: StarterTemplate } | undefined {
  const shirt = getTemplate(set.shirtId);
  const pants = getTemplate(set.pantsId);
  return shirt && pants ? { shirt, pants } : undefined;
}

export function filterSets(list: OutfitSet[], style: TemplateStyle | 'all' | 'new'): OutfitSet[] {
  return list.filter((s) => style === 'all' || (style === 'new' ? s.isNew === true : s.style === style));
}
