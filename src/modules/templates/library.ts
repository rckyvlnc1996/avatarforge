import type { ClothingType } from '../core/clothing';
import { applyPalette, type Palette } from '../core/palette';
import { createProjectDocument, type Layer, type ProjectDocument } from '../core/schema';
import {
  builder,
  classicBase,
  limbBand,
  limbSides,
  outerFace,
  region,
  torsoBand,
  torsoSides,
  type Builder,
} from './builders';

/**
 * Starter template library (spec Module 5). Every template is original, made only of editable layers
 * (colour blocks, patterns, gradients, shapes, text), and placed with the verified Roblox template regions.
 * No brands, logos, characters or Roblox-branded images.
 */

export const TEMPLATE_STYLES = [
  { id: 'streetwear', label: 'Streetwear' },
  { id: 'y2k', label: 'Y2K' },
  { id: 'cute', label: 'Cute' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'futuristic', label: 'Futuristic' },
  { id: 'sportswear', label: 'Sportswear' },
  { id: 'casual', label: 'Casual' },
  { id: 'luxury', label: 'Luxury-inspired' },
  { id: 'anime', label: 'Anime-inspired' },
  { id: 'illusion', label: 'Illusion' },
] as const;
export type TemplateStyle = (typeof TEMPLATE_STYLES)[number]['id'];

export const TEMPLATE_LICENSE = 'Free to use and modify, including for items you sell.';
export const TEMPLATE_CREATOR = 'AvatarForge';

export interface StarterTemplate {
  id: string;
  name: string;
  style: TemplateStyle;
  clothingType: ClothingType;
  description: string;
  creator: string;
  license: string;
  /** Plans are configurable later; every starter is free today and nothing is locked behind a paywall. */
  premium: boolean;
  /** Default colours. The design's layers map to these roles. */
  palette: Palette;
  /** Builds fresh layers (new ids every call) using the given palette. */
  build: (b: Builder) => Layer[];
}

const t = (def: Omit<StarterTemplate, 'creator' | 'license' | 'premium'> & { premium?: boolean }): StarterTemplate => ({
  creator: TEMPLATE_CREATOR,
  license: TEMPLATE_LICENSE,
  premium: false,
  ...def,
});

// Shortcuts for the classic template faces.
const F = region('torso-F');
const B = region('torso-B');
const U = region('torso-U');
const RF = region('right-F');
const LF = region('left-F');
const cuffY = RF.y + RF.h; // bottom edge of the arm/leg side faces (wrist/ankle)
const hemY = F.y + F.h; // bottom edge of the torso side faces (waist)
const neckY = F.y; // top edge of the torso side faces (neck/shoulders)
const cx = (r: { x: number; w: number }) => r.x + r.w / 2;

const cuffs = (b: Builder, color: 'primary' | 'secondary' | 'accent', h: number, name = 'Cuff') => [
  b.fill(limbBand('right', cuffY - h, h), color, `Right ${name.toLowerCase()}`),
  b.fill(limbBand('left', cuffY - h, h), color, `Left ${name.toLowerCase()}`),
];

// ---------- Shirts ----------

const SHIRTS: StarterTemplate[] = [
  t({
    id: 'shirt-midnight-flames',
    name: 'Midnight Flames',
    style: 'streetwear',
    clothingType: 'shirt',
    description: 'Black oversized-look shirt with a flame hem, flame cuffs and a bold back print.',
    palette: { primary: '#111111', secondary: '#ffffff', accent: '#8b5cf6' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.pattern(torsoBand(hemY - 34, 34), 'zigzag', 'accent', null, 26, 'Flame hem'),
      b.pattern(torsoBand(hemY - 18, 18), 'zigzag', 'secondary', null, 18, 'Flame hem highlight', { opacity: 0.85 }),
      b.pattern(limbBand('right', cuffY - 26, 26), 'zigzag', 'accent', null, 22, 'Right flame cuff'),
      b.pattern(limbBand('left', cuffY - 26, 26), 'zigzag', 'accent', null, 22, 'Left flame cuff'),
      b.fill(limbBand('right', RF.y + 28, 6), 'secondary', 'Right sleeve stripe'),
      b.fill(limbBand('left', LF.y + 28, 6), 'secondary', 'Left sleeve stripe'),
      b.shape('diamond', { x: F.x + 86, y: F.y + 18, w: 22, h: 26 }, 'accent', 'Chest logo', { stroke: 'secondary', strokeWidth: 2 }),
      b.text('NO LIMITS', { x: B.x + 4, y: B.y + 30, w: B.w - 8, h: 30 }, 'secondary', 24, 'Back print', { font: 'display' }),
    ],
  }),
  t({
    id: 'shirt-star-baby',
    name: 'Star Baby',
    style: 'y2k',
    clothingType: 'shirt',
    description: 'Pastel pink top with a star print, baby-blue sleeves and a round collar.',
    palette: { primary: '#fbcfe8', secondary: '#bae6fd', accent: '#d946ef' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'sleeve'),
      b.pattern(torsoSides(), 'stars', 'accent', null, 30, 'Star print', { opacity: 0.55 }),
      b.shape('star', { x: cx(F) - 30, y: F.y + 30, w: 60, h: 58 }, 'accent', 'Big star', { stroke: '#ffffff', strokeWidth: 3 }),
      b.text('STAR BABY', { x: F.x + 8, y: F.y + 98, w: F.w - 16, h: 20 }, 'accent', 15, 'Front text', { font: 'sans', weight: 800 }),
      b.shape('ellipse', { x: cx(F) - 26, y: neckY - 14, w: 52, h: 28 }, '#ffffff', 'Collar', { clip: 'torso-F', stroke: 'accent', strokeWidth: 2 }),
      ...cuffs(b, 'accent', 10),
    ],
  }),
  t({
    id: 'shirt-cozy-hearts',
    name: 'Cozy Hearts',
    style: 'cute',
    clothingType: 'shirt',
    description: 'Lavender top with a big heart, heart-print sleeves and a sweet back message.',
    palette: { primary: '#ddd6fe', secondary: '#ffffff', accent: '#f472b6' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.pattern(limbSides('right'), 'hearts', 'accent', null, 24, 'Right sleeve hearts', { opacity: 0.7 }),
      b.pattern(limbSides('left'), 'hearts', 'accent', null, 24, 'Left sleeve hearts', { opacity: 0.7 }),
      b.shape('heart', { x: cx(F) - 30, y: F.y + 34, w: 60, h: 54 }, 'accent', 'Big heart', { stroke: 'secondary', strokeWidth: 3 }),
      b.shape('ellipse', { x: cx(F) - 44, y: neckY - 12, w: 42, h: 26 }, 'secondary', 'Collar left', { clip: 'torso-F' }),
      b.shape('ellipse', { x: cx(F) + 2, y: neckY - 12, w: 42, h: 26 }, 'secondary', 'Collar right', { clip: 'torso-F' }),
      b.text('so sweet', { x: B.x + 4, y: B.y + 44, w: B.w - 8, h: 34 }, 'accent', 26, 'Back text', { font: 'cursive' }),
      ...cuffs(b, 'secondary', 8),
    ],
  }),
  t({
    id: 'shirt-clean-line',
    name: 'Clean Line',
    style: 'minimalist',
    clothingType: 'shirt',
    description: 'Off-white shirt with a chest pocket, thin chest line and dark trims.',
    palette: { primary: '#f5f5f4', secondary: '#1c1917', accent: '#1c1917' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill(torsoBand(F.y + 52, 3), 'accent', 'Chest line'),
      b.shape('rect', { x: F.x + 84, y: F.y + 22, w: 26, h: 28 }, null, 'Pocket', { stroke: 'secondary', strokeWidth: 2 }),
      b.shape('ellipse', { x: cx(F) - 24, y: neckY - 12, w: 48, h: 24 }, null, 'Collar', { clip: 'torso-F', stroke: 'secondary', strokeWidth: 3 }),
      b.fill(torsoBand(hemY - 6, 6), 'secondary', 'Hem'),
      ...cuffs(b, 'secondary', 8),
    ],
  }),
  t({
    id: 'shirt-neon-grid',
    name: 'Neon Grid Runner',
    style: 'futuristic',
    clothingType: 'shirt',
    description: 'Dark tech jacket with a glowing grid, a centre zip and light-strip sleeves.',
    palette: { primary: '#0f172a', secondary: '#a3e635', accent: '#22d3ee' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.pattern(torsoSides(), 'grid', 'accent', null, 16, 'Grid', { opacity: 0.35 }),
      b.line(cx(F), F.y, cx(F), F.y + F.h, 'secondary', 3, 'Zip'),
      b.shape('diamond', { x: F.x + 18, y: F.y + 22, w: 22, h: 22 }, 'accent', 'Chest light', { stroke: 'secondary', strokeWidth: 2 }),
      b.fill({ x: cx(outerFace('right')) - 4, y: RF.y, w: 8, h: RF.h }, 'accent', 'Right sleeve light'),
      b.fill({ x: cx(outerFace('left')) - 4, y: LF.y, w: 8, h: LF.h }, 'accent', 'Left sleeve light'),
      b.text('RUNNER', { x: B.x + 4, y: B.y + 20, w: B.w - 8, h: 28 }, 'accent', 22, 'Back text', { font: 'mono' }),
      ...cuffs(b, 'secondary', 6),
    ],
  }),
  t({
    id: 'shirt-royal-crest',
    name: 'Royal Crest',
    style: 'luxury',
    clothingType: 'shirt',
    description: 'Deep red jacket with gold trims, gold buttons and an original crest.',
    palette: { primary: '#4c0519', secondary: '#fef3c7', accent: '#eab308' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill(torsoBand(neckY, 6), 'accent', 'Shoulder trim'),
      b.fill(torsoBand(hemY - 12, 12), 'accent', 'Gold hem'),
      b.fill({ x: U.x, y: U.y + U.h - 8, w: U.w, h: 8 }, 'accent', 'Collar trim'),
      b.shape('diamond', { x: F.x + 82, y: F.y + 20, w: 28, h: 36 }, 'accent', 'Crest', { stroke: 'secondary', strokeWidth: 2 }),
      b.shape('star', { x: F.x + 89, y: F.y + 30, w: 14, h: 14 }, 'secondary', 'Crest star'),
      ...[0, 1, 2].map((i) => b.shape('ellipse', { x: cx(F) - 4, y: F.y + 40 + i * 24, w: 8, h: 8 }, 'accent', `Button ${i + 1}`)),
      ...cuffs(b, 'accent', 12, 'Gold cuff'),
    ],
  }),
  t({
    id: 'shirt-hero-jacket',
    name: 'Hero Jacket',
    style: 'anime',
    clothingType: 'shirt',
    description: 'Bright two-tone hero jacket with a starburst back, V collar and striped shoulders.',
    palette: { primary: '#f97316', secondary: '#111827', accent: '#facc15' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'sleeve'),
      b.shape('triangle', { x: cx(F) - 22, y: neckY, w: 44, h: 30 }, 'secondary', 'V collar', { rotation: 180 }),
      b.fill(limbBand('right', RF.y, 10), 'accent', 'Right shoulder stripe'),
      b.fill(limbBand('left', LF.y, 10), 'accent', 'Left shoulder stripe'),
      b.shape('star', { x: cx(B) - 36, y: B.y + 18, w: 72, h: 72 }, 'accent', 'Starburst', { stroke: 'secondary', strokeWidth: 3 }),
      b.text('HERO', { x: B.x + 4, y: B.y + 92, w: B.w - 8, h: 30 }, 'secondary', 26, 'Back text', { font: 'display' }),
      b.fill(torsoBand(hemY - 10, 10), 'secondary', 'Hem'),
      ...cuffs(b, 'accent', 10),
    ],
  }),
];

// ---------- Pants ----------

const PANTS: StarterTemplate[] = [
  t({
    id: 'pants-track-stripes',
    name: 'Track Stripes',
    style: 'sportswear',
    clothingType: 'pants',
    description: 'Black track pants with double side stripes, a waistband and cuffs.',
    palette: { primary: '#111827', secondary: '#ffffff', accent: '#ef4444' },
    build: (b) => {
      const ro = outerFace('right');
      const lo = outerFace('left');
      return [
        ...classicBase(b, 'primary', 'primary', 'leg'),
        b.fill({ x: cx(ro) - 9, y: ro.y, w: 8, h: ro.h }, 'secondary', 'Right side stripe'),
        b.fill({ x: cx(ro) + 3, y: ro.y, w: 4, h: ro.h }, 'accent', 'Right thin stripe'),
        b.fill({ x: cx(lo) + 1, y: lo.y, w: 8, h: lo.h }, 'secondary', 'Left side stripe'),
        b.fill({ x: cx(lo) - 7, y: lo.y, w: 4, h: lo.h }, 'accent', 'Left thin stripe'),
        b.fill(torsoBand(neckY, 12), 'accent', 'Waistband'),
        b.line(cx(F) - 8, neckY + 12, cx(F) - 8, neckY + 32, 'secondary', 2, 'Drawstring left'),
        b.line(cx(F) + 8, neckY + 12, cx(F) + 8, neckY + 32, 'secondary', 2, 'Drawstring right'),
        ...cuffs(b, 'secondary', 10),
      ];
    },
  }),
  t({
    id: 'pants-everyday-denim',
    name: 'Everyday Denim',
    style: 'casual',
    clothingType: 'pants',
    description: 'Blue jeans with a soft fade, pockets, a belt and rolled cuffs.',
    palette: { primary: '#2563eb', secondary: '#1e3a8a', accent: '#fbbf24' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      b.gradient(limbSides('right'), 'primary', 'secondary', 'Right leg fade', { opacity: 0.8 }),
      b.gradient(limbSides('left'), 'primary', 'secondary', 'Left leg fade', { opacity: 0.8 }),
      b.line(cx(outerFace('right')), RF.y, cx(outerFace('right')), cuffY, 'accent', 1.5, 'Right seam'),
      b.line(cx(outerFace('left')), LF.y, cx(outerFace('left')), cuffY, 'accent', 1.5, 'Left seam'),
      b.fill(torsoBand(neckY, 10), 'secondary', 'Belt'),
      b.shape('rect', { x: cx(F) - 9, y: neckY - 1, w: 18, h: 12 }, null, 'Buckle', { stroke: 'accent', strokeWidth: 2 }),
      b.shape('rect', { x: F.x + 10, y: F.y + 18, w: 30, h: 24 }, null, 'Front pocket left', { stroke: 'accent', strokeWidth: 1.5 }),
      b.shape('rect', { x: F.x + F.w - 40, y: F.y + 18, w: 30, h: 24 }, null, 'Front pocket right', { stroke: 'accent', strokeWidth: 1.5 }),
      b.shape('rect', { x: B.x + 14, y: B.y + 26, w: 38, h: 40 }, null, 'Back pocket left', { stroke: 'accent', strokeWidth: 1.5 }),
      b.shape('rect', { x: B.x + B.w - 52, y: B.y + 26, w: 38, h: 40 }, null, 'Back pocket right', { stroke: 'accent', strokeWidth: 1.5 }),
      ...cuffs(b, 'secondary', 16, 'Rolled cuff'),
    ],
  }),
  t({
    id: 'pants-cargo-street',
    name: 'Cargo Street',
    style: 'streetwear',
    clothingType: 'pants',
    description: 'Olive cargo pants with side pockets, a dark belt and ankle cuffs.',
    palette: { primary: '#4d7c0f', secondary: '#1c1917', accent: '#d9f99d' },
    build: (b) => {
      const ro = outerFace('right');
      const lo = outerFace('left');
      const pocket = (r: typeof ro) => ({ x: r.x + 7, y: r.y + 46, w: r.w - 14, h: 44 });
      return [
        ...classicBase(b, 'primary', 'primary', 'leg'),
        b.shape('rect', pocket(ro), 'primary', 'Right cargo pocket', { stroke: 'secondary', strokeWidth: 2 }),
        b.fill({ ...pocket(ro), h: 10 }, 'secondary', 'Right pocket flap'),
        b.shape('rect', pocket(lo), 'primary', 'Left cargo pocket', { stroke: 'secondary', strokeWidth: 2 }),
        b.fill({ ...pocket(lo), h: 10 }, 'secondary', 'Left pocket flap'),
        b.fill(torsoBand(neckY, 12), 'secondary', 'Belt'),
        b.shape('rect', { x: cx(F) - 8, y: neckY, w: 16, h: 12 }, 'accent', 'Buckle'),
        ...cuffs(b, 'secondary', 14, 'Ankle cuff'),
      ];
    },
  }),
  t({
    id: 'pants-starlight',
    name: 'Starlight Dream',
    style: 'fantasy',
    clothingType: 'pants',
    description: 'Night-sky pants that fade to lilac, scattered with golden stars.',
    palette: { primary: '#312e81', secondary: '#c4b5fd', accent: '#fde68a' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      b.gradient(limbSides('right'), 'primary', 'secondary', 'Right leg sky'),
      b.gradient(limbSides('left'), 'primary', 'secondary', 'Left leg sky'),
      b.pattern(limbSides('right'), 'stars', 'accent', null, 28, 'Right leg stars', { opacity: 0.85 }),
      b.pattern(limbSides('left'), 'stars', 'accent', null, 28, 'Left leg stars', { opacity: 0.85 }),
      b.fill(torsoBand(neckY, 10), 'secondary', 'Waistband'),
      b.shape('star', { x: cx(F) - 10, y: neckY + 16, w: 20, h: 20 }, 'accent', 'Front star'),
    ],
  }),
];

// ---------- T-shirts (512 × 512, transparent background: shown on the torso front) ----------

const TSHIRTS: StarterTemplate[] = [
  t({
    id: 'tshirt-good-vibes',
    name: 'Good Vibes Sunset',
    style: 'casual',
    clothingType: 'tshirt',
    description: 'A warm sunset badge with a simple message.',
    palette: { primary: '#f97316', secondary: '#fde68a', accent: '#7c2d12' },
    build: (b) => [
      b.shape('ellipse', { x: 116, y: 60, w: 280, h: 280 }, 'primary', 'Sun'),
      b.shape('ellipse', { x: 176, y: 120, w: 160, h: 160 }, 'secondary', 'Inner sun'),
      b.fill({ x: 96, y: 300, w: 320, h: 14 }, 'accent', 'Horizon'),
      b.text('GOOD VIBES', { x: 32, y: 340, w: 448, h: 76 }, 'accent', 64, 'Message', { font: 'display' }),
    ],
  }),
  t({
    id: 'tshirt-cyber-heart',
    name: 'Cyber Heart',
    style: 'y2k',
    clothingType: 'tshirt',
    description: 'A glossy outlined heart with sparkles and a techy caption.',
    palette: { primary: '#d946ef', secondary: '#22d3ee', accent: '#ffffff' },
    build: (b) => [
      b.shape('heart', { x: 126, y: 96, w: 260, h: 236 }, 'primary', 'Heart', { stroke: 'secondary', strokeWidth: 10 }),
      b.shape('star', { x: 92, y: 70, w: 44, h: 44 }, 'accent', 'Sparkle 1'),
      b.shape('star', { x: 380, y: 110, w: 34, h: 34 }, 'accent', 'Sparkle 2'),
      b.shape('star', { x: 360, y: 300, w: 26, h: 26 }, 'secondary', 'Sparkle 3'),
      b.text('LOVE.EXE', { x: 56, y: 360, w: 400, h: 70 }, 'secondary', 56, 'Caption', { font: 'mono' }),
    ],
  }),
  t({
    id: 'tshirt-power-burst',
    name: 'Power Burst',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'An action starburst with speed lines and a level-up shout.',
    palette: { primary: '#facc15', secondary: '#f97316', accent: '#111827' },
    build: (b) => [
      ...[-60, -30, 0, 30, 60, 90].map((deg, i) => {
        const r = (deg * Math.PI) / 180;
        const [x1, y1] = [256 + Math.cos(r) * 150, 230 + Math.sin(r) * 150];
        const [x2, y2] = [256 + Math.cos(r) * 240, 230 + Math.sin(r) * 240];
        return i % 2 === 0
          ? b.line(x1, y1, x2, y2, 'accent', 8, `Speed line ${i + 1}`)
          : b.line(512 - x1, y1, 512 - x2, y2, 'accent', 8, `Speed line ${i + 1}`);
      }),
      b.shape('star', { x: 106, y: 70, w: 300, h: 300 }, 'primary', 'Burst', { stroke: 'accent', strokeWidth: 8 }),
      b.text('LEVEL UP!', { x: 32, y: 384, w: 448, h: 80 }, 'secondary', 68, 'Shout', { font: 'display' }),
    ],
  }),
  t({
    id: 'tshirt-team-07',
    name: 'Team 07',
    style: 'sportswear',
    clothingType: 'tshirt',
    description: 'A jersey-style number panel. Change the number to yours.',
    palette: { primary: '#2563eb', secondary: '#ffffff', accent: '#111827' },
    build: (b) => [
      b.shape('rect', { x: 96, y: 56, w: 320, h: 400 }, 'primary', 'Panel', { stroke: 'secondary', strokeWidth: 10 }),
      b.text('TEAM', { x: 106, y: 86, w: 300, h: 70 }, 'secondary', 58, 'Team name', { font: 'display' }),
      b.text('07', { x: 106, y: 170, w: 300, h: 230 }, 'secondary', 190, 'Number', { font: 'display' }),
    ],
  }),
  t({
    id: 'tshirt-less-is-more',
    name: 'Less Is More',
    style: 'minimalist',
    clothingType: 'tshirt',
    description: 'Quiet serif words over a single thin line.',
    palette: { primary: '#111827', secondary: '#9ca3af', accent: '#111827' },
    build: (b) => [
      b.text('less is more', { x: 56, y: 206, w: 400, h: 60 }, 'primary', 48, 'Words', { font: 'serif', weight: 400 }),
      b.line(156, 290, 356, 290, 'secondary', 3, 'Line'),
    ],
  }),
];

// ---------- Illusion (stylised 2D shading that changes how the body shape reads on a normal Shirt/Pants) ----------
// Fabric shading only: simple shapes and gradients, no skin or body detail. Colour roles: primary = garment,
// secondary = shadow tone, accent = highlight / second garment.

const sideFaces = (limb: 'right' | 'left') => (['L', 'B', 'R', 'F'] as const).map((f) => region(`${limb}-${f}`));

const ILLUSION: StarterTemplate[] = [
  t({
    id: 'illusion-slim-waist',
    name: 'Slim Waist Shade',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'Curved side shading and darker torso sides make the waist look narrower from the front and back.',
    palette: { primary: '#f8fafc', secondary: '#334155', accent: '#94a3b8' },
    build: (b) => {
      const waistShadow = (face: { x: number; y: number; w: number; h: number }, side: 'left' | 'right', clip: string) =>
        b.shape('ellipse', { x: side === 'left' ? face.x - 22 : face.x + face.w - 22, y: face.y + 38, w: 44, h: 96 }, 'secondary', `Waist shadow ${side}`, {
          opacity: 0.45,
          clip,
        });
      return [
        ...classicBase(b, 'primary', 'primary', 'sleeve'),
        b.fill(region('torso-R'), 'secondary', 'Right side shade', { opacity: 0.4 }),
        b.fill(region('torso-L'), 'secondary', 'Left side shade', { opacity: 0.4 }),
        waistShadow(F, 'left', 'torso-F'),
        waistShadow(F, 'right', 'torso-F'),
        waistShadow(B, 'left', 'torso-B'),
        waistShadow(B, 'right', 'torso-B'),
        b.gradient({ x: F.x + 44, y: F.y, w: 40, h: F.h }, 'accent', 'primary', 'Centre highlight', { angle: 0, opacity: 0.35 }),
      ];
    },
  }),
  t({
    id: 'illusion-athletic-shade',
    name: 'Athletic Shade',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'A fitted tee with simple shading that suggests a strong, athletic build. Stylised, no skin detail.',
    palette: { primary: '#e5e7eb', secondary: '#4b5563', accent: '#ffffff' },
    build: (b) => {
      const mx = cx(F);
      const blocks = [0, 1, 2].flatMap((row) =>
        (['left', 'right'] as const).map((side) =>
          b.shape('ellipse', { x: side === 'left' ? mx - 30 : mx + 4, y: F.y + 58 + row * 22, w: 26, h: 18 }, 'secondary', `Core shade ${row + 1} ${side}`, { opacity: 0.3 }),
        ),
      );
      return [
        ...classicBase(b, 'primary', 'primary', 'sleeve'),
        b.shape('ellipse', { x: mx - 56, y: F.y + 14, w: 54, h: 34 }, 'secondary', 'Chest shade left', { opacity: 0.3 }),
        b.shape('ellipse', { x: mx + 2, y: F.y + 14, w: 54, h: 34 }, 'secondary', 'Chest shade right', { opacity: 0.3 }),
        b.line(mx, F.y + 54, mx, F.y + 124, 'secondary', 2, 'Centre line', { opacity: 0.4 }),
        ...blocks,
        b.gradient(limbBand('right', RF.y, 40), 'secondary', 'primary', 'Right shoulder shade', { opacity: 0.35 }),
        b.gradient(limbBand('left', LF.y, 40), 'secondary', 'primary', 'Left shoulder shade', { opacity: 0.35 }),
        b.shape('ellipse', { x: B.x + 20, y: B.y + 20, w: 88, h: 40 }, 'accent', 'Back highlight', { opacity: 0.25 }),
      ];
    },
  }),
  t({
    id: 'illusion-cropped-layer',
    name: 'Cropped Layer Look',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'Looks like a cropped top worn over a longer undershirt, with a soft shadow under the crop line.',
    palette: { primary: '#ec4899', secondary: '#111827', accent: '#f9fafb' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill(torsoBand(F.y + 82, hemY - (F.y + 82)), 'accent', 'Undershirt'),
      b.gradient(torsoBand(F.y + 82, 10), 'secondary', 'accent', 'Crop shadow', { opacity: 0.45 }),
      b.pattern(torsoBand(F.y + 74, 8), 'zigzag', 'primary', null, 8, 'Crop edge'),
      ...cuffs(b, 'accent', 10, 'Undershirt cuff'),
    ],
  }),
  t({
    id: 'illusion-shaded-sleeves',
    name: 'Shaded Sleeves',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'Every sleeve side gets a soft light-to-shadow fade, so the arms look rounder and more 3D.',
    palette: { primary: '#2563eb', secondary: '#0f172a', accent: '#93c5fd' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...(['right', 'left'] as const).flatMap((limb) =>
        sideFaces(limb).map((face, i) =>
          b.gradient(face, i % 2 === 0 ? 'accent' : 'primary', 'secondary', `${limb === 'right' ? 'Right' : 'Left'} sleeve shade ${i + 1}`, { angle: 0, opacity: 0.55 }),
        ),
      ),
      b.gradient(torsoBand(hemY - 30, 30), 'primary', 'secondary', 'Hem shade', { opacity: 0.4 }),
    ],
  }),
  t({
    id: 'illusion-slim-legs',
    name: 'Slim Leg Illusion',
    style: 'illusion',
    clothingType: 'pants',
    description: 'Dark leg sides and edge shading with a light centre crease make the legs read slimmer.',
    palette: { primary: '#1f2937', secondary: '#030712', accent: '#9ca3af' },
    build: (b) =>
      [
        ...classicBase(b, 'primary', 'primary', 'leg'),
        ...(['right', 'left'] as const).flatMap((limb) => {
          const Lname = limb === 'right' ? 'Right' : 'Left';
          const front = region(`${limb}-F`);
          const back = region(`${limb}-B`);
          const edges = (face: typeof front, label: string) => [
            b.fill({ x: face.x, y: face.y, w: 14, h: face.h }, 'secondary', `${Lname} ${label} edge 1`, { opacity: 0.55 }),
            b.fill({ x: face.x + face.w - 14, y: face.y, w: 14, h: face.h }, 'secondary', `${Lname} ${label} edge 2`, { opacity: 0.55 }),
          ];
          return [
            b.fill(region(`${limb}-L`), 'secondary', `${Lname} leg side shade A`, { opacity: 0.45 }),
            b.fill(region(`${limb}-R`), 'secondary', `${Lname} leg side shade B`, { opacity: 0.45 }),
            ...edges(front, 'front'),
            ...edges(back, 'back'),
            b.line(cx(front), front.y, cx(front), front.y + front.h, 'accent', 1.5, `${Lname} crease`, { opacity: 0.6 }),
          ];
        }),
      ],
  }),
];

export const STARTER_TEMPLATES: StarterTemplate[] = [...SHIRTS, ...PANTS, ...TSHIRTS, ...ILLUSION];

export function getTemplate(id: string): StarterTemplate | undefined {
  return STARTER_TEMPLATES.find((tpl) => tpl.id === id);
}

export function filterTemplates(list: StarterTemplate[], type: ClothingType | 'all', style: TemplateStyle | 'all'): StarterTemplate[] {
  return list.filter((tpl) => (type === 'all' || tpl.clothingType === type) && (style === 'all' || tpl.style === style));
}

export function styleLabel(style: TemplateStyle): string {
  return TEMPLATE_STYLES.find((s) => s.id === style)?.label ?? style;
}

/** The template's layers built with its own default colours (fresh ids). */
export function templateLayers(tpl: StarterTemplate): Layer[] {
  return tpl.build(builder(tpl.palette));
}

/**
 * A new, independent project made from a template: fresh project and layer ids, optionally recoloured.
 * Nothing links back to the template, so editing the project never changes the library.
 */
export function instantiateTemplate(tpl: StarterTemplate, palette?: Partial<Palette>, name?: string): ProjectDocument {
  const doc = createProjectDocument(tpl.clothingType, name ?? tpl.name);
  const layers = palette ? applyPalette(templateLayers(tpl), palette) : templateLayers(tpl);
  return {
    ...doc,
    description: tpl.description,
    // T-shirts stay transparent; Shirts/Pants are fully covered by their base colour layers.
    canvas: { ...doc.canvas, background: tpl.clothingType === 'tshirt' ? null : doc.canvas.background },
    layers,
    metadata: { ...doc.metadata, tags: [`template:${tpl.id}`, tpl.style] },
  };
}

