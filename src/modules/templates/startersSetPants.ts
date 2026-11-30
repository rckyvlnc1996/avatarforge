import { bothLimbs, classicBase, limbBand, limbSides, outerFace, region, torsoBand, type Builder } from './builders';
import { PANTS_WAIST_Y } from './geometry';
import { cuffs, cuffY, cx, F, RF, tNew, type StarterTemplate } from './kit';

/**
 * Partner pants for shirt styles that had no pants of their own (Y2K, Cute, Minimalist), each the exact other half of
 * one shirt (same style and colours). Bottoms only: the torso is just the waist & belt band (see bottoms.ts).
 */

const W = PANTS_WAIST_Y;

const belt = (b: Builder, color: Parameters<Builder['fill']>[1], h: number, name = 'Belt') => b.fill(torsoBand(W, h), color, name);

export const SET_PANTS: StarterTemplate[] = [
  tNew({
    id: 'pants-starry-flares',
    name: 'Starry Flares',
    style: 'y2k',
    clothingType: 'pants',
    description: 'Baby-blue low-rise flares with a star print fading in at the hems and a glossy pink belt.',
    palette: { primary: '#fbcfe8', secondary: '#bae6fd', accent: '#d946ef' },
    tags: ['flares', 'jeans', 'stars', 'low-rise'],
    matches: 'shirt-star-baby',
    build: (b) => [
      ...classicBase(b, 'secondary', 'secondary', 'leg'),
      ...bothLimbs((limb, name) => [
        b.gradient(limbBand(limb, cuffY - 56, 56), 'secondary', 'primary', `${name} flare fade`, { opacity: 0.85 }),
        b.pattern(limbBand(limb, cuffY - 64, 64), 'stars', 'accent', null, 22, `${name} hem stars`, { opacity: 0.6 }),
      ]),
      belt(b, 'accent', 8),
      b.shape('star', { x: cx(F) - 8, y: W + 1, w: 16, h: 14 }, 'primary', 'Star buckle', { stroke: '#ffffff', strokeWidth: 1.5 }),
      b.line(cx(outerFace('right')), RF.y, cx(outerFace('right')), cuffY, 'primary', 2, 'Right side seam', { opacity: 0.7 }),
      b.line(cx(outerFace('left')), RF.y, cx(outerFace('left')), cuffY, 'primary', 2, 'Left side seam', { opacity: 0.7 }),
    ],
  }),
  tNew({
    id: 'pants-bow-pleat-skirt',
    name: 'Bow Pleat Skirt',
    style: 'cute',
    clothingType: 'pants',
    description: 'A lavender pleated skirt with a frilled hem, a big pink bow at the waist and heart-print tights.',
    palette: { primary: '#ddd6fe', secondary: '#ffffff', accent: '#f472b6' },
    tags: ['skirt', 'pleats', 'bow', 'hearts'],
    matches: 'shirt-cozy-hearts',
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      // Skirt part on the upper legs; tights below.
      ...bothLimbs((limb, name) => [
        b.fill(limbBand(limb, RF.y + 52, cuffY - (RF.y + 52)), 'secondary', `${name} tights`),
        b.pattern(limbBand(limb, RF.y + 52, cuffY - (RF.y + 52)), 'hearts', 'accent', null, 18, `${name} tights hearts`, { opacity: 0.55 }),
        b.pattern(limbBand(limb, RF.y + 44, 10), 'zigzag', 'secondary', null, 10, `${name} skirt frill`, { angle: 180 }),
      ]),
      b.pattern(torsoBand(W, region('torso-F').y + region('torso-F').h - W), 'stripes', 'secondary', null, 10, 'Hip pleats', { angle: 90, opacity: 0.25 }),
      b.pattern(limbSides('right'), 'stripes', 'secondary', null, 10, 'Right skirt pleats', { angle: 90, opacity: 0.2 }),
      b.pattern(limbSides('left'), 'stripes', 'secondary', null, 10, 'Left skirt pleats', { angle: 90, opacity: 0.2 }),
      belt(b, 'accent', 8, 'Waistband'),
      b.shape('triangle', { x: cx(F) - 18, y: W + 1, w: 16, h: 14 }, 'accent', 'Bow left', { rotation: 90, stroke: '#ffffff', strokeWidth: 1 }),
      b.shape('triangle', { x: cx(F) + 2, y: W + 1, w: 16, h: 14 }, 'accent', 'Bow right', { rotation: -90, stroke: '#ffffff', strokeWidth: 1 }),
      b.shape('ellipse', { x: cx(F) - 4, y: W + 4, w: 8, h: 8 }, 'secondary', 'Bow knot'),
    ],
  }),
  tNew({
    id: 'pants-clean-chinos',
    name: 'Clean Chinos',
    style: 'minimalist',
    clothingType: 'pants',
    description: 'Off-white chinos with a thin dark belt, pressed creases and neat rolled cuffs.',
    palette: { primary: '#f5f5f4', secondary: '#1c1917', accent: '#1c1917' },
    tags: ['chinos', 'trousers', 'clean', 'neutral'],
    matches: 'shirt-clean-line',
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      belt(b, 'secondary', 6),
      b.shape('rect', { x: cx(F) - 7, y: W + 1, w: 14, h: 6 }, null, 'Buckle', { stroke: 'primary', strokeWidth: 1.5 }),
      b.line(F.x + 14, W + 8, F.x + 30, W + 30, 'accent', 1.5, 'Front pocket left', { opacity: 0.6 }),
      b.line(F.x + F.w - 14, W + 8, F.x + F.w - 30, W + 30, 'accent', 1.5, 'Front pocket right', { opacity: 0.6 }),
      ...bothLimbs((limb, name) => {
        const front = region(`${limb}-F`);
        return [b.line(cx(front), front.y + 4, cx(front), cuffY - 14, 'accent', 1.5, `${name} crease`, { opacity: 0.35 })];
      }),
      ...cuffs(b, 'primary', 12, 'Rolled cuff'),
      ...bothLimbs((limb, name) => [b.fill(limbBand(limb, cuffY - 12, 2), 'accent', `${name} cuff line`, { opacity: 0.35 })]),
    ],
  }),
];
