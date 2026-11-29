import type { Layer } from '../core/schema';
import { bothLimbs, classicBase, limbBand, limbSides, outerFace, region, ribbing, torsoBand, torsoSides, type Builder, type Paint } from './builders';
import { frill, mx, sparkle } from './animeKit';
import { B, cuffY, F, hemY, neckY, RF, tNew, type StarterTemplate } from './kit';

/**
 * Anime-inspired Pants starters (skirts, hakama, suits) and T-shirt graphics. On Pants the torso faces are the hips
 * (top edge = waist) and the limb faces are the legs (top = hip, bottom = ankle, D = sole). Most are the exact other
 * half of an ANIME_SHIRTS set: same style and the same palette.
 */

const waistband = (b: Builder, color: Paint, h: number, name = 'Waistband'): Layer => b.fill(torsoBand(neckY, h), color, name);

/** Shoes: a band at the ankle plus the sole face. */
const shoes = (b: Builder, color: Paint, h = 12, name = 'Shoe'): Layer[] =>
  bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - h, h), color, `${n} ${name.toLowerCase()}`), b.fill(region(`${limb}-D`), color, `${n} sole`)]);

/** Soft vertical pleats over a rectangle. */
const pleats = (b: Builder, rect: { x: number; y: number; w: number; h: number }, name: string, size = 16, opacity = 0.2): Layer =>
  b.pattern(rect, 'stripes', '#000000', null, size, name, { angle: 90, opacity });

/** Skirt over the hips and the top of both legs (dy = how far down the legs it reaches). */
const skirt = (b: Builder, color: Paint, dy: number, name = 'Skirt'): Layer[] => [
  b.fill(torsoSides(), color, `${name} hips`),
  pleats(b, torsoSides(), `${name} hip pleats`),
  ...bothLimbs((limb, n) => [b.fill(limbBand(limb, RF.y, dy), color, `${n} ${name.toLowerCase()}`), pleats(b, limbBand(limb, RF.y, dy), `${n} ${name.toLowerCase()} pleats`)]),
];

export const ANIME_PANTS: StarterTemplate[] = [
  tNew({
    id: 'pants-shrine-hakama',
    name: 'Shrine Hakama',
    style: 'anime',
    clothingType: 'pants',
    description: 'Teal pleated hakama with white crossing waist ties and white split-toe socks. Pairs with Shrine Kosode Top.',
    tags: ['hakama', 'shrine', 'pleats', 'traditional', 'wide leg'],
    matches: 'shirt-shrine-kosode',
    palette: { primary: '#ffffff', secondary: '#0f766e', accent: '#f59e0b' },
    build: (b) => [
      ...classicBase(b, 'secondary', 'secondary', 'leg'),
      pleats(b, torsoSides(), 'Hip pleats', 18, 0.22),
      ...bothLimbs((limb, n) => [pleats(b, limbSides(limb), `${n} leg pleats`, 18, 0.22)]),
      waistband(b, 'secondary', 14),
      b.line(F.x + 4, neckY + 4, mx + 30, neckY + 30, 'primary', 4, 'Waist tie left'),
      b.line(F.x + F.w - 4, neckY + 4, mx - 30, neckY + 30, 'primary', 4, 'Waist tie right'),
      b.fill(torsoBand(neckY + 4, 4), 'primary', 'Waist tie band'),
      b.shape('rect', { x: B.x + 34, y: B.y + 8, w: 60, h: 22 }, 'secondary', 'Back board', { stroke: 'primary', strokeWidth: 2 }),
      ...shoes(b, 'primary', 14, 'Tabi sock'),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - 18, 4), 'accent', `${n} sandal strap`)]),
    ],
  }),
  tNew({
    id: 'pants-star-heart-frill-skirt',
    name: 'Star Heart Frill Skirt',
    style: 'anime',
    clothingType: 'pants',
    description: 'Layered pink frill skirt with white tights and star-buckle boots. Pairs with Star Heart Cadet.',
    tags: ['magical girl', 'skirt', 'frills', 'stars', 'boots'],
    matches: 'shirt-star-heart-cadet',
    palette: { primary: '#f9a8d4', secondary: '#ffffff', accent: '#facc15' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'leg'),
      ...skirt(b, 'primary', 40),
      ...bothLimbs((limb, n) => [
        ...frill(b, limbBand(limb, RF.y + 34, 16), 'secondary', `${n} under frill`),
        b.fill(limbBand(limb, RF.y + 30, 4), 'accent', `${n} skirt trim`),
      ]),
      b.pattern(torsoSides(), 'hearts', 'secondary', null, 26, 'Heart print', { opacity: 0.5 }),
      waistband(b, 'secondary', 10),
      ...sparkle(b, mx, neckY + 5, 14, 'accent', 'Waist sparkle'),
      ...shoes(b, 'primary', 40, 'Boot'),
      ...bothLimbs((limb, n) => [b.shape('star', { x: region(`${limb}-F`).x + 22, y: cuffY - 36, w: 20, h: 20 }, 'accent', `${n} boot star`)]),
    ],
  }),
  tNew({
    id: 'pants-steel-pilot-suit',
    name: 'Steel Pilot Leggings',
    style: 'anime',
    clothingType: 'pants',
    description: 'Pilot-suit legs with dark side panels, orange knee plates, a utility belt and armoured boots. Pairs with Steel Pilot Suit.',
    tags: ['mecha', 'pilot', 'suit', 'armor', 'boots'],
    matches: 'shirt-steel-pilot-suit',
    palette: { primary: '#475569', secondary: '#0f172a', accent: '#fb923c' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'secondary', 14, 'Utility belt'),
      b.shape('rect', { x: mx - 12, y: neckY + 1, w: 24, h: 12 }, 'accent', 'Belt lock'),
      b.fill(region('torso-R'), 'secondary', 'Hip panel right'),
      b.fill(region('torso-L'), 'secondary', 'Hip panel left'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        const f = region(`${limb}-F`);
        return [
          b.fill({ x: o.x + 10, y: o.y, w: o.w - 20, h: o.h }, 'secondary', `${n} side panel`),
          b.shape('rect', { x: f.x + 10, y: f.y + 50, w: f.w - 20, h: 28 }, 'accent', `${n} knee plate`, { stroke: 'secondary', strokeWidth: 2 }),
          b.fill(limbBand(limb, f.y + 30, 3), 'secondary', `${n} thigh seam`),
        ];
      }),
      ...shoes(b, 'secondary', 30, 'Armoured boot'),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - 26, 3), 'accent', `${n} boot line`)]),
    ],
  }),
  tNew({
    id: 'pants-spotlight-idol-skirt',
    name: 'Spotlight Idol Skirt',
    style: 'anime',
    clothingType: 'pants',
    description: 'Two-tier stage skirt in pink and white with gold trim, sequin stars and pink boots. Pairs with Spotlight Idol Jacket.',
    tags: ['idol', 'stage', 'skirt', 'tiered', 'boots'],
    matches: 'shirt-spotlight-idol',
    palette: { primary: '#ffffff', secondary: '#ec4899', accent: '#eab308' },
    build: (b) => [
      ...classicBase(b, 'primary', '#fce7f3', 'leg'),
      ...skirt(b, 'secondary', 30),
      b.pattern(torsoSides(), 'stars', 'accent', null, 26, 'Sequin stars', { opacity: 0.5 }),
      ...bothLimbs((limb, n) => [
        ...frill(b, limbBand(limb, RF.y + 28, 20), 'primary', `${n} lower tier`),
        b.fill(limbBand(limb, RF.y + 28, 3), 'accent', `${n} tier trim`),
      ]),
      waistband(b, 'accent', 8, 'Gold waistband'),
      ...shoes(b, 'secondary', 44, 'Stage boot'),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - 44, 4), 'accent', `${n} boot trim`)]),
    ],
  }),
  tNew({
    id: 'pants-shadow-step',
    name: 'Shadow Step Pants',
    style: 'anime',
    clothingType: 'pants',
    description: 'Ninja-inspired charcoal pants with wrapped shins, a hanging sash tie and split-toe boots. Pairs with Shadow Step Gi.',
    tags: ['ninja', 'wraps', 'stealth', 'boots'],
    matches: 'shirt-shadow-step-gi',
    palette: { primary: '#1f2937', secondary: '#4b5563', accent: '#a78bfa' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'accent', 14, 'Sash'),
      b.fill({ x: F.x + F.w - 30, y: neckY + 14, w: 8, h: 40 }, 'accent', 'Sash tail 1'),
      b.fill({ x: F.x + F.w - 18, y: neckY + 14, w: 8, h: 32 }, 'accent', 'Sash tail 2'),
      ...bothLimbs((limb, n) => [
        b.fill(limbBand(limb, cuffY - 64, 52), 'secondary', `${n} shin wrap`),
        b.pattern(limbBand(limb, cuffY - 64, 52), 'stripes', 'primary', null, 10, `${n} wrap lines`, { angle: 20, opacity: 0.6 }),
      ]),
      ...shoes(b, '#111827', 12, 'Split-toe boot'),
      ...bothLimbs((limb, n) => [b.line(region(`${limb}-F`).x + 32, cuffY - 12, region(`${limb}-F`).x + 32, cuffY, 'secondary', 2, `${n} toe split`)]),
    ],
  }),
  tNew({
    id: 'pants-ronin-hakama',
    name: 'Ronin Striped Hakama',
    style: 'anime',
    clothingType: 'pants',
    description: 'Indigo hakama with fine pale stripes, deep pleats, amber ties and pale socks. Pairs with Ronin Ring Crest.',
    tags: ['hakama', 'samurai', 'stripes', 'pleats', 'traditional'],
    matches: 'shirt-ronin-ring-crest',
    palette: { primary: '#1e1b4b', secondary: '#e7e5e4', accent: '#b45309' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      b.pattern(torsoSides(), 'stripes', 'secondary', null, 12, 'Fine stripes', { angle: 90, opacity: 0.18 }),
      pleats(b, torsoSides(), 'Hip pleats', 24, 0.3),
      ...bothLimbs((limb, n) => [
        b.pattern(limbSides(limb), 'stripes', 'secondary', null, 12, `${n} fine stripes`, { angle: 90, opacity: 0.18 }),
        pleats(b, limbSides(limb), `${n} pleats`, 24, 0.3),
      ]),
      waistband(b, 'accent', 10, 'Waist ties'),
      b.line(F.x + 30, neckY + 10, F.x + 24, neckY + 44, 'accent', 4, 'Tie end left'),
      b.line(F.x + 40, neckY + 10, F.x + 44, neckY + 40, 'accent', 4, 'Tie end right'),
      b.shape('rect', { x: B.x + 34, y: B.y + 8, w: 60, h: 24 }, 'primary', 'Back board', { stroke: 'accent', strokeWidth: 2 }),
      ...shoes(b, 'secondary', 12, 'Tabi sock'),
    ],
  }),
  tNew({
    id: 'pants-glitch-street-cargo',
    name: 'Glitch Street Cargo',
    style: 'anime',
    clothingType: 'pants',
    description: 'Black cyber cargo pants with neon straps, glowing pocket edges and light-strip side seams. Pairs with Glitch Street Tech.',
    tags: ['cyberpunk', 'cargo', 'neon', 'straps', 'tech'],
    matches: 'shirt-glitch-street-tech',
    palette: { primary: '#0a0a0a', secondary: '#e879f9', accent: '#22d3ee' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'secondary', 10, 'Neon belt'),
      b.shape('rect', { x: mx - 9, y: neckY, w: 18, h: 10 }, 'accent', 'Buckle'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        const p = { x: o.x + 8, y: o.y + 40, w: o.w - 16, h: 40 };
        return [
          b.fill({ x: o.x + 28, y: o.y, w: 8, h: o.h }, 'accent', `${n} light seam`),
          b.shape('rect', p, 'primary', `${n} cargo pocket`, { stroke: 'secondary', strokeWidth: 2 }),
          b.fill(limbBand(limb, RF.y + 90, 5), 'secondary', `${n} thigh strap`),
          b.fill(limbBand(limb, cuffY - 24, 5), 'accent', `${n} ankle strap`),
        ];
      }),
      ...shoes(b, '#1f2937', 12, 'Sneaker'),
    ],
  }),
  tNew({
    id: 'pants-whisker-cafe-skirt',
    name: 'Whisker Cafe Skirt',
    style: 'anime',
    clothingType: 'pants',
    description: 'Knee-length navy skirt with a frilled white apron, a frill hem, dark tights and strap shoes. Pairs with Whisker Cafe Uniform.',
    tags: ['cafe', 'apron', 'skirt', 'frills', 'cat'],
    matches: 'shirt-whisker-cafe-dress',
    palette: { primary: '#1e293b', secondary: '#ffffff', accent: '#f9a8d4' },
    build: (b) => [
      ...classicBase(b, 'primary', '#0f172a', 'leg'),
      ...skirt(b, 'primary', 62),
      ...bothLimbs((limb, n) => frill(b, limbBand(limb, RF.y + 58, 12), 'secondary', `${n} hem frill`)),
      b.fill({ x: F.x + 20, y: F.y + 8, w: F.w - 40, h: F.h - 8 }, 'secondary', 'Apron'),
      b.pattern({ x: F.x + 20, y: F.y + F.h - 8, w: F.w - 40, h: 8 }, 'zigzag', 'accent', null, 8, 'Apron frill'),
      b.shape('ellipse', { x: mx - 8, y: F.y + 40, w: 16, h: 12 }, 'accent', 'Apron paw'),
      waistband(b, 'secondary', 8, 'Apron tie'),
      ...shoes(b, '#111827', 12, 'Strap shoe'),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - 18, 3), 'accent', `${n} shoe strap`)]),
    ],
  }),
  tNew({
    id: 'pants-dawn-training-gi',
    name: 'Dawn Training Pants',
    style: 'anime',
    clothingType: 'pants',
    description: 'Cream training pants with a dark knotted belt, worn knees and wrapped ankles. Pairs with Dawn Training Gi.',
    tags: ['gi', 'training', 'martial arts', 'belt', 'wraps'],
    matches: 'shirt-dawn-training-gi',
    palette: { primary: '#fef3c7', secondary: '#7f1d1d', accent: '#111827' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      b.gradient(torsoSides(), 'primary', '#d6c7a1', 'Fabric shade', { opacity: 0.45 }),
      waistband(b, 'accent', 12, 'Belt'),
      b.shape('rect', { x: mx - 8, y: neckY + 2, w: 16, h: 12 }, 'accent', 'Belt knot'),
      b.line(mx - 4, neckY + 12, mx - 12, neckY + 50, 'accent', 6, 'Belt end left'),
      b.line(mx + 4, neckY + 12, mx + 12, neckY + 50, 'accent', 6, 'Belt end right'),
      ...bothLimbs((limb, n) => {
        const f = region(`${limb}-F`);
        return [
          b.shape('ellipse', { x: f.x + 12, y: f.y + 54, w: f.w - 24, h: 26 }, '#d6c7a1', `${n} worn knee`, { opacity: 0.7 }),
          b.fill(limbBand(limb, cuffY - 30, 30), 'secondary', `${n} ankle wrap`),
          b.pattern(limbBand(limb, cuffY - 30, 30), 'stripes', 'primary', null, 10, `${n} wrap lines`, { angle: -20, opacity: 0.3 }),
        ];
      }),
      ...shoes(b, 'accent', 8, 'Training shoe'),
    ],
  }),
  tNew({
    id: 'pants-crimson-veil-coat',
    detail: { fabric: 'leather' },
    name: 'Crimson Veil Coat Tails',
    style: 'anime',
    clothingType: 'pants',
    description: 'The long coat continues over the thighs with crimson lining and silver trim, over dark trousers and tall boots. Pairs with Crimson Veil Coat.',
    tags: ['villain', 'long coat', 'coat tails', 'boots', 'dark'],
    matches: 'shirt-crimson-veil-coat',
    palette: { primary: '#0a0a0a', secondary: '#991b1b', accent: '#cbd5e1' },
    build: (b) => [
      ...classicBase(b, 'primary', '#262626', 'leg'),
      b.fill({ x: mx - 3, y: F.y, w: 6, h: F.h }, 'secondary', 'Coat opening lining'),
      ...bothLimbs((limb, n) => [
        b.fill(limbBand(limb, RF.y, 70), 'primary', `${n} coat tail`),
        b.fill(limbBand(limb, RF.y + 64, 6), 'secondary', `${n} lining edge`),
        b.fill(limbBand(limb, RF.y + 70, 2), 'accent', `${n} tail trim`),
        b.fill(limbBand(limb, cuffY - 46, 4), 'accent', `${n} boot buckle band`),
      ]),
      b.fill(torsoBand(hemY - 4, 2), 'accent', 'Coat trim'),
      ...[0, 1, 2, 3, 4].map((i) => b.shape('diamond', { x: B.x + 16 + i * 22, y: B.y + 100, w: 12, h: 12 }, 'accent', `Back diamond ${i + 1}`)),
      ...shoes(b, 'primary', 42, 'Tall boot'),
    ],
  }),
  tNew({
    id: 'pants-field-day-pe',
    name: 'Field Day PE Shorts',
    style: 'anime',
    clothingType: 'pants',
    description: 'Navy PE shorts with red side stripes over dark sport leggings, with white socks and trainers. Pairs with Field Day PE Shirt.',
    tags: ['pe', 'gym', 'shorts', 'school', 'sporty'],
    matches: 'shirt-field-day-pe',
    palette: { primary: '#ffffff', secondary: '#1e3a8a', accent: '#ef4444' },
    build: (b) => [
      ...classicBase(b, 'secondary', '#1f2937', 'leg'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        return [
          b.fill(limbBand(limb, RF.y, 44), 'secondary', `${n} shorts`),
          b.fill({ x: o.x + 26, y: RF.y, w: 6, h: 44 }, 'accent', `${n} side stripe`),
          b.fill({ x: o.x + 34, y: RF.y, w: 3, h: 44 }, 'primary', `${n} side piping`),
          b.fill(limbBand(limb, RF.y + 40, 4), 'primary', `${n} shorts hem`),
          b.fill(limbBand(limb, cuffY - 40, 28), 'primary', `${n} sock`),
          b.fill(limbBand(limb, cuffY - 36, 3), 'accent', `${n} sock stripe`),
        ];
      }),
      waistband(b, 'secondary', 10),
      ribbing(b, torsoBand(neckY, 10), 'primary', 'Waist rib', 0.35),
      ...shoes(b, 'primary', 12, 'Trainer'),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - 4, 4), 'secondary', `${n} trainer sole`)]),
    ],
  }),
  tNew({
    id: 'pants-sky-club-track',
    name: 'Sky Club Track Pants',
    style: 'anime',
    clothingType: 'pants',
    description: 'Sky blue club track pants with double white side stripes, a navy waistband and ribbed ankles. Pairs with Sky Club Track Jacket.',
    tags: ['track pants', 'club', 'school', 'sporty', 'stripes'],
    matches: 'shirt-sky-club-track',
    palette: { primary: '#38bdf8', secondary: '#ffffff', accent: '#1e3a8a' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'accent', 12),
      b.line(mx - 8, neckY + 12, mx - 8, neckY + 34, 'secondary', 2, 'Drawstring left'),
      b.line(mx + 8, neckY + 12, mx + 8, neckY + 34, 'secondary', 2, 'Drawstring right'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        return [
          b.fill({ x: o.x + 22, y: o.y, w: 6, h: o.h - 14 }, 'secondary', `${n} side stripe 1`),
          b.fill({ x: o.x + 36, y: o.y, w: 6, h: o.h - 14 }, 'secondary', `${n} side stripe 2`),
          b.fill(limbBand(limb, cuffY - 14, 14), 'accent', `${n} ankle rib`),
          ribbing(b, limbBand(limb, cuffY - 14, 14), 'secondary', `${n} ankle rib lines`),
        ];
      }),
      ...sparkle(b, region('left-F').x + 46, RF.y + 20, 14, 'secondary', 'Thigh sparkle'),
      ...shoes(b, 'secondary', 6, 'Trainer'),
    ],
  }),
];

// ---------- Anime-inspired T-shirt graphics (512 × 512, transparent) ----------

const ray = (b: Builder, cx: number, cy: number, deg: number, r1: number, r2: number, color: Paint, width: number, name: string): Layer => {
  const a = (deg * Math.PI) / 180;
  return b.line(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2, color, width, name);
};

export const ANIME_TSHIRTS: StarterTemplate[] = [
  tNew({
    id: 'tshirt-mochi-kitty',
    name: 'Mochi Kitty Chibi',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'An original round chibi kitty made from simple shapes: big shiny eyes, blush, little paws and a sparkle.',
    tags: ['chibi', 'mascot', 'cat', 'kawaii'],
    palette: { primary: '#ffffff', secondary: '#1f2937', accent: '#f472b6' },
    build: (b) => [
      b.shape('triangle', { x: 140, y: 96, w: 80, h: 90 }, 'primary', 'Ear left', { stroke: 'secondary', strokeWidth: 8, rotation: -14 }),
      b.shape('triangle', { x: 292, y: 96, w: 80, h: 90 }, 'primary', 'Ear right', { stroke: 'secondary', strokeWidth: 8, rotation: 14 }),
      b.shape('triangle', { x: 162, y: 124, w: 36, h: 40 }, 'accent', 'Ear inside left', { rotation: -14 }),
      b.shape('triangle', { x: 314, y: 124, w: 36, h: 40 }, 'accent', 'Ear inside right', { rotation: 14 }),
      b.shape('ellipse', { x: 112, y: 140, w: 288, h: 240 }, 'primary', 'Head', { stroke: 'secondary', strokeWidth: 8 }),
      b.shape('ellipse', { x: 180, y: 222, w: 44, h: 60 }, 'secondary', 'Eye left'),
      b.shape('ellipse', { x: 288, y: 222, w: 44, h: 60 }, 'secondary', 'Eye right'),
      b.shape('ellipse', { x: 192, y: 232, w: 16, h: 18 }, '#ffffff', 'Eye shine left'),
      b.shape('ellipse', { x: 300, y: 232, w: 16, h: 18 }, '#ffffff', 'Eye shine right'),
      b.shape('ellipse', { x: 146, y: 288, w: 46, h: 24 }, 'accent', 'Blush left', { opacity: 0.7 }),
      b.shape('ellipse', { x: 320, y: 288, w: 46, h: 24 }, 'accent', 'Blush right', { opacity: 0.7 }),
      b.shape('triangle', { x: 244, y: 290, w: 24, h: 16 }, 'accent', 'Nose', { rotation: 180 }),
      b.line(256, 306, 240, 318, 'secondary', 5, 'Mouth left'),
      b.line(256, 306, 272, 318, 'secondary', 5, 'Mouth right'),
      b.shape('ellipse', { x: 176, y: 364, w: 64, h: 46 }, 'primary', 'Paw left', { stroke: 'secondary', strokeWidth: 7 }),
      b.shape('ellipse', { x: 272, y: 364, w: 64, h: 46 }, 'primary', 'Paw right', { stroke: 'secondary', strokeWidth: 7 }),
      ...sparkle(b, 418, 130, 56, 'accent', 'Sparkle big'),
      ...sparkle(b, 96, 330, 34, 'accent', 'Sparkle small'),
    ],
  }),
  tNew({
    id: 'tshirt-focus-speed-lines',
    name: 'Focus Speed Lines',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'Manga-style focus lines bursting from the centre around a bold shout. Change the word to your own.',
    tags: ['speed lines', 'manga', 'action', 'text'],
    palette: { primary: '#111827', secondary: '#facc15', accent: '#ef4444' },
    build: (b) => [
      ...Array.from({ length: 24 }, (_, i) => ray(b, 256, 256, i * 15 + (i % 2) * 5, 120 + (i % 3) * 14, 250, 'primary', 4 + (i % 3) * 2, `Speed line ${i + 1}`)),
      b.shape('star', { x: 116, y: 136, w: 280, h: 240 }, 'secondary', 'Shout burst', { stroke: 'primary', strokeWidth: 8 }),
      b.text('GO!', { x: 136, y: 200, w: 240, h: 110 }, 'accent', 100, 'Shout', { font: 'display' }),
    ],
  }),
  tNew({
    id: 'tshirt-sparkle-sigil',
    name: 'Sparkle Sigil',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'An original emblem: a four-point sparkle inside a double ring, with orbiting little sparkles.',
    tags: ['sparkle', 'emblem', 'magic', 'badge'],
    palette: { primary: '#7c3aed', secondary: '#fde68a', accent: '#22d3ee' },
    build: (b) => [
      b.shape('ellipse', { x: 76, y: 76, w: 360, h: 360 }, null, 'Outer ring', { stroke: 'primary', strokeWidth: 14 }),
      b.shape('ellipse', { x: 110, y: 110, w: 292, h: 292 }, null, 'Inner ring', { stroke: 'accent', strokeWidth: 6 }),
      ...sparkle(b, 256, 256, 250, 'primary', 'Main sparkle'),
      ...sparkle(b, 256, 256, 150, 'secondary', 'Sparkle core'),
      b.shape('ellipse', { x: 240, y: 240, w: 32, h: 32 }, '#ffffff', 'Centre glint'),
      ...[45, 135, 225, 315].flatMap((deg, i) => {
        const a = (deg * Math.PI) / 180;
        return sparkle(b, 256 + Math.cos(a) * 166, 256 + Math.sin(a) * 166, 40, 'accent', `Orbit sparkle ${i + 1}`);
      }),
    ],
  }),
  tNew({
    id: 'tshirt-winged-heart-wand',
    name: 'Winged Heart Wand',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'A magical-girl-inspired winged heart above a star-tipped wand, with ribbons and sparkles.',
    tags: ['magical girl', 'heart', 'wings', 'wand', 'stars'],
    palette: { primary: '#ec4899', secondary: '#ffffff', accent: '#facc15' },
    build: (b) => [
      b.line(256, 250, 256, 470, 'accent', 14, 'Wand'),
      b.shape('ellipse', { x: 240, y: 452, w: 32, h: 24 }, 'primary', 'Wand end'),
      b.shape('triangle', { x: 210, y: 300, w: 40, h: 34 }, 'primary', 'Ribbon left', { rotation: 90 }),
      b.shape('triangle', { x: 262, y: 300, w: 40, h: 34 }, 'primary', 'Ribbon right', { rotation: -90 }),
      b.shape('ellipse', { x: 70, y: 110, w: 130, h: 70 }, 'secondary', 'Wing left top', { stroke: 'primary', strokeWidth: 5, rotation: -20 }),
      b.shape('ellipse', { x: 86, y: 170, w: 110, h: 56 }, 'secondary', 'Wing left low', { stroke: 'primary', strokeWidth: 5, rotation: 10 }),
      b.shape('ellipse', { x: 312, y: 110, w: 130, h: 70 }, 'secondary', 'Wing right top', { stroke: 'primary', strokeWidth: 5, rotation: 20 }),
      b.shape('ellipse', { x: 316, y: 170, w: 110, h: 56 }, 'secondary', 'Wing right low', { stroke: 'primary', strokeWidth: 5, rotation: -10 }),
      b.shape('heart', { x: 166, y: 90, w: 180, h: 164 }, 'primary', 'Heart', { stroke: 'secondary', strokeWidth: 8 }),
      b.shape('star', { x: 226, y: 130, w: 60, h: 60 }, 'accent', 'Heart star'),
      ...sparkle(b, 70, 300, 44, 'accent', 'Sparkle 1'),
      ...sparkle(b, 440, 290, 36, 'accent', 'Sparkle 2'),
      ...sparkle(b, 256, 50, 30, 'primary', 'Sparkle 3'),
    ],
  }),
  tNew({
    id: 'tshirt-bolt-bot',
    name: 'Bolt Bot',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'An original boxy little robot head with a glowing visor, one round antenna and bolt cheeks.',
    tags: ['robot', 'mecha', 'chibi', 'sci-fi'],
    palette: { primary: '#94a3b8', secondary: '#0f172a', accent: '#22d3ee' },
    build: (b) => [
      b.line(256, 70, 256, 130, 'secondary', 10, 'Antenna'),
      b.shape('ellipse', { x: 232, y: 46, w: 48, h: 48 }, 'accent', 'Antenna light', { stroke: 'secondary', strokeWidth: 6 }),
      b.shape('rect', { x: 96, y: 200, w: 40, h: 90 }, 'primary', 'Ear left', { stroke: 'secondary', strokeWidth: 8 }),
      b.shape('rect', { x: 376, y: 200, w: 40, h: 90 }, 'primary', 'Ear right', { stroke: 'secondary', strokeWidth: 8 }),
      b.shape('rect', { x: 126, y: 130, w: 260, h: 230 }, 'primary', 'Head', { stroke: 'secondary', strokeWidth: 10 }),
      b.shape('rect', { x: 154, y: 180, w: 204, h: 80 }, 'secondary', 'Visor'),
      b.shape('ellipse', { x: 186, y: 196, w: 46, h: 46 }, 'accent', 'Eye left'),
      b.shape('ellipse', { x: 280, y: 196, w: 46, h: 46 }, 'accent', 'Eye right'),
      b.fill({ x: 214, y: 300, w: 84, h: 12 }, 'secondary', 'Mouth grille 1'),
      b.fill({ x: 214, y: 320, w: 84, h: 12 }, 'secondary', 'Mouth grille 2'),
      ...[[150, 290], [342, 290]].map(([x, y], i) => b.shape('ellipse', { x: x!, y: y!, w: 20, h: 20 }, 'secondary', `Bolt ${i + 1}`)),
      b.text('BEEP', { x: 106, y: 390, w: 300, h: 70 }, 'accent', 60, 'Caption', { font: 'mono' }),
    ],
  }),
  tNew({
    id: 'tshirt-blossom-moon',
    name: 'Blossom Moon Night',
    style: 'anime',
    clothingType: 'tshirt',
    description: 'A big crescent moon with drifting blossom petals and twinkling sparkles.',
    tags: ['moon', 'blossom', 'petals', 'night', 'sparkle'],
    palette: { primary: '#fde68a', secondary: '#f9a8d4', accent: '#a78bfa' },
    build: (b) => [
      b.shape('ellipse', { x: 116, y: 76, w: 300, h: 300 }, 'primary', 'Moon'),
      b.shape('ellipse', { x: 196, y: 50, w: 280, h: 280 }, 'accent', 'Moon shadow', { opacity: 0.85 }),
      ...[
        [80, 300, 30],
        [150, 400, -20],
        [300, 380, 40],
        [400, 420, 10],
        [430, 300, -30],
        [230, 440, 60],
        [60, 180, 20],
      ].map(([x, y, r], i) => b.shape('ellipse', { x: x!, y: y!, w: 30, h: 42 }, 'secondary', `Petal ${i + 1}`, { rotation: r! })),
      ...sparkle(b, 440, 90, 44, 'primary', 'Sparkle 1'),
      ...sparkle(b, 90, 90, 30, 'secondary', 'Sparkle 2'),
      ...sparkle(b, 360, 240, 24, 'primary', 'Sparkle 3'),
    ],
  }),
];

