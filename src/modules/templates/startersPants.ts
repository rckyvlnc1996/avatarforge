import type { Layer } from '../core/schema';
import {
  bothLimbs,
  buttons,
  classicBase,
  limbBand,
  limbSides,
  outerFace,
  plaid,
  polyline,
  quilt,
  region,
  ribbing,
  torsoBand,
  torsoSides,
  type Builder,
  type Paint,
} from './builders';
import { seam } from './detailKit';
import { B, cuffs, cuffY, cx, F, neckY, RF, tNew, type StarterTemplate } from './kit';

/**
 * Newer Pants starters. On Pants the torso faces are the hips (top edge = waist) and the limb faces are the legs
 * (top = hip, bottom = ankle). Several are the other half of a Shirt set (`matches`): same style and colours.
 */

const mx = cx(F);
const front = (limb: 'right' | 'left') => region(`${limb}-F`);
const back = (limb: 'right' | 'left') => region(`${limb}-B`);

const waistband = (b: Builder, color: Paint, h: number, name = 'Waistband'): Layer => b.fill(torsoBand(neckY, h), color, name);

const beltLoops = (b: Builder, color: Paint): Layer[] =>
  [F.x + 16, F.x + F.w - 22, B.x + 16, B.x + B.w - 22].map((x, i) => b.fill({ x, y: neckY - 1, w: 6, h: 14 }, color, `Belt loop ${i + 1}`));

const frontPockets = (b: Builder, color: Paint, width = 2): Layer[] => [
  b.line(F.x + 8, F.y + 16, F.x + 30, F.y + 42, color, width, 'Front pocket left'),
  b.line(F.x + F.w - 8, F.y + 16, F.x + F.w - 30, F.y + 42, color, width, 'Front pocket right'),
];

/** Patch pockets on the seat with a stitched top hem (their drop shadow comes from the detail pass). */
const backPockets = (b: Builder, color: Paint, fill: Paint | null = null): Layer[] =>
  [B.x + 14, B.x + B.w - 52].flatMap((x, i) => {
    const side = i === 0 ? 'left' : 'right';
    return [
      b.shape('rect', { x, y: B.y + 26, w: 38, h: 40 }, fill, `Back pocket ${side}`, { stroke: color, strokeWidth: 1.5 }),
      seam(b, x + 3, B.y + 31, 32, 'h', `back pocket ${side} hem`, 2),
    ];
  });

const fly = (b: Builder, color: Paint): Layer => b.line(mx, neckY + 12, mx + 2, F.y + 58, color, 1.5, 'Fly stitch');

export const MORE_PANTS: StarterTemplate[] = [
  tNew({
    id: 'pants-utility-cargo',
    name: 'Utility Cargo',
    style: 'streetwear',
    clothingType: 'pants',
    description: 'Olive cargo pants with flap side pockets, knee patches, ankle straps and orange pull tabs.',
    tags: ['cargo', 'pockets', 'utility'],
    matches: 'shirt-flight-bomber',
    palette: { primary: '#365314', secondary: '#1c1917', accent: '#f97316' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'secondary', 12, 'Belt'),
      b.shape('rect', { x: mx - 9, y: neckY, w: 18, h: 12 }, 'accent', 'Buckle'),
      ...beltLoops(b, 'primary'),
      fly(b, 'secondary'),
      ...frontPockets(b, 'secondary'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        const f = front(limb);
        const p = { x: o.x + 6, y: o.y + 44, w: o.w - 12, h: 46 };
        return [
          b.shape('rect', p, 'primary', `${n} cargo pocket`, { stroke: 'secondary', strokeWidth: 2 }),
          b.fill({ ...p, h: 12 }, 'secondary', `${n} pocket flap`),
          b.fill({ x: cx(p) - 3, y: p.y + 10, w: 6, h: 8 }, 'accent', `${n} pull tab`),
          b.shape('rect', { x: f.x + 8, y: f.y + 58, w: f.w - 16, h: 30 }, null, `${n} knee patch`, { stroke: 'secondary', strokeWidth: 2 }),
          b.fill(limbBand(limb, cuffY - 20, 6), 'secondary', `${n} ankle strap`),
          b.fill({ x: cx(o) - 4, y: cuffY - 22, w: 8, h: 10 }, 'accent', `${n} strap buckle`),
        ];
      }),
      ...backPockets(b, 'secondary'),
    ],
  }),
  tNew({
    id: 'pants-distressed-denim',
    name: 'Distressed Denim',
    style: 'casual',
    clothingType: 'pants',
    description: 'Light-wash jeans with ripped knees (light threads, no skin), hip fading and a frayed hem.',
    tags: ['jeans', 'denim', 'ripped'],
    palette: { primary: '#60a5fa', secondary: '#1d4ed8', accent: '#f8fafc' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      b.gradient(limbSides('right'), 'secondary', 'primary', 'Right leg wash', { opacity: 0.6 }),
      b.gradient(limbSides('left'), 'secondary', 'primary', 'Left leg wash', { opacity: 0.6 }),
      waistband(b, 'secondary', 10),
      b.shape('ellipse', { x: mx - 5, y: neckY + 1, w: 10, h: 8 }, '#d97706', 'Top button'),
      fly(b, 'secondary'),
      ...frontPockets(b, 'secondary'),
      ...backPockets(b, 'secondary'),
      ...bothLimbs((limb, n) => {
        const f = front(limb);
        const rip = (x: number, y: number, w: number, h: number, name: string) => [
          b.shape('ellipse', { x, y, w, h }, 'accent', name, { opacity: 0.9 }),
          ...[0.3, 0.55, 0.8].map((k, i) => b.line(x + 3, y + h * k, x + w - 3, y + h * k, 'primary', 1.5, `${name} thread ${i + 1}`)),
        ];
        return [
          ...[0, 1, 2].map((i) => b.line(f.x + 10, f.y + 8 + i * 7, f.x + 28, f.y + 4 + i * 7, 'accent', 1.5, `${n} whisker ${i + 1}`, { opacity: 0.45 })),
          ...rip(f.x + 12, f.y + 56, 40, 20, `${n} knee rip`),
          ...(limb === 'left' ? rip(f.x + 30, f.y + 22, 22, 10, 'Left thigh rip') : []),
          b.pattern(limbBand(limb, cuffY - 8, 8), 'zigzag', 'accent', null, 8, `${n} frayed hem`, { opacity: 0.6, angle: 180 }),
        ];
      }),
    ],
  }),
  tNew({
    id: 'pants-wide-leg-baggy',
    name: 'Wide Leg Baggy',
    style: 'streetwear',
    clothingType: 'pants',
    description: 'Dark baggy jeans with a front sheen, stacked folds at the ankles and big back pockets.',
    tags: ['jeans', 'baggy', 'denim', 'wide leg'],
    palette: { primary: '#1e40af', secondary: '#172554', accent: '#93c5fd' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'secondary', 12),
      ...beltLoops(b, 'primary'),
      fly(b, 'accent'),
      ...frontPockets(b, 'accent', 1.5),
      ...backPockets(b, 'accent', 'secondary'),
      ...bothLimbs((limb, n) => {
        const f = front(limb);
        const o = outerFace(limb);
        return [
          b.gradient({ x: f.x + 16, y: f.y, w: 32, h: f.h }, 'accent', 'primary', `${n} front sheen`, { angle: 0, opacity: 0.25 }),
          b.line(cx(o), o.y, cx(o), o.y + o.h, 'accent', 1.5, `${n} side seam`, { opacity: 0.6 }),
          ...quilt(b, limbBand(limb, cuffY - 48, 48), 4, 'accent', 'secondary', `${n} ankle stack`, 0.35),
        ];
      }),
    ],
  }),
  tNew({
    id: 'pants-cozy-joggers',
    name: 'Cozy Joggers',
    style: 'streetwear',
    clothingType: 'pants',
    description: 'Slate joggers with a white side stripe, ribbed waist with drawstrings and gathered ankle cuffs.',
    tags: ['joggers', 'sweatpants', 'side stripe'],
    matches: 'shirt-cloud-hoodie',
    palette: { primary: '#334155', secondary: '#0f172a', accent: '#f8fafc' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'primary', 14),
      ribbing(b, torsoBand(neckY, 14), 'secondary', 'Waist rib', 0.35),
      b.line(mx - 8, neckY + 12, mx - 10, neckY + 34, 'accent', 2, 'Drawstring left'),
      b.line(mx + 8, neckY + 12, mx + 10, neckY + 34, 'accent', 2, 'Drawstring right'),
      b.shape('rect', { x: B.x + B.w - 46, y: B.y + 26, w: 30, h: 30 }, null, 'Back pocket', { stroke: 'secondary', strokeWidth: 2 }),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        const f = front(limb);
        return [
          b.fill({ x: cx(o) - 5, y: o.y, w: 10, h: o.h - 16 }, 'accent', `${n} side stripe`),
          b.shape('ellipse', { x: f.x + 10, y: f.y + 52, w: f.w - 20, h: 30 }, 'secondary', `${n} knee shade`, { opacity: 0.18 }),
          b.gradient(limbBand(limb, cuffY - 30, 14), 'primary', 'secondary', `${n} gather shade`, { opacity: 0.35 }),
          b.fill(limbBand(limb, cuffY - 16, 16), 'secondary', `${n} ankle cuff`, { opacity: 0.6 }),
          ribbing(b, limbBand(limb, cuffY - 16, 16), 'secondary', `${n} cuff rib`, 0.4),
        ];
      }),
    ],
  }),
  tNew({
    id: 'pants-plaid-skirt',
    name: 'Plaid Skirt Look',
    style: 'anime',
    clothingType: 'pants',
    description: 'A pleated plaid skirt look over dark tights with white knee socks. Pairs with Academy Blazer.',
    tags: ['skirt', 'plaid', 'school', 'uniform', 'pleats'],
    matches: 'shirt-academy-blazer',
    palette: { primary: '#172554', secondary: '#ffffff', accent: '#e11d48' },
    build: (b) => [
      ...classicBase(b, 'primary', '#1f2937', 'leg'),
      ...plaid(b, torsoSides(), 'secondary', 'accent', 24, 'Skirt check'),
      ...bothLimbs((limb, n) => {
        const top = limbBand(limb, RF.y, 48);
        return [
          b.fill(top, 'primary', `${n} skirt`),
          ...plaid(b, top, 'secondary', 'accent', 24, `${n} skirt check`),
          b.pattern(top, 'stripes', '#000000', null, 16, `${n} pleats`, { angle: 90, opacity: 0.2 }),
          b.fill(limbBand(limb, RF.y + 46, 3), 'accent', `${n} skirt hem`),
          b.fill(limbBand(limb, cuffY - 52, 42), 'secondary', `${n} knee sock`),
          b.fill(limbBand(limb, cuffY - 52, 3), 'accent', `${n} sock stripe`),
          b.fill(limbBand(limb, cuffY - 10, 10), '#111827', `${n} shoe`),
        ];
      }),
      b.pattern(torsoSides(), 'stripes', '#000000', null, 16, 'Hip pleats', { angle: 90, opacity: 0.2 }),
      waistband(b, 'primary', 10),
    ],
  }),
  tNew({
    id: 'pants-pleated-school-skirt',
    name: 'Pleated School Skirt',
    style: 'anime',
    clothingType: 'pants',
    description: 'Navy pleated skirt with a white stripe at the hem, dark tights, white socks and a little red bow.',
    tags: ['skirt', 'pleats', 'school', 'uniform'],
    matches: 'shirt-seaside-sailor',
    palette: { primary: '#f8fafc', secondary: '#1e3a8a', accent: '#dc2626' },
    build: (b) => [
      ...classicBase(b, 'secondary', '#1f2937', 'leg'),
      b.pattern(torsoSides(), 'stripes', '#000000', null, 16, 'Hip pleats', { angle: 90, opacity: 0.2 }),
      ...bothLimbs((limb, n) => {
        const top = limbBand(limb, RF.y, 52);
        return [
          b.fill(top, 'secondary', `${n} skirt`),
          b.pattern(top, 'stripes', '#000000', null, 16, `${n} pleats`, { angle: 90, opacity: 0.22 }),
          b.fill(limbBand(limb, RF.y + 44, 3), 'primary', `${n} hem stripe`),
          b.fill(limbBand(limb, cuffY - 48, 38), 'primary', `${n} sock`),
          b.fill(limbBand(limb, cuffY - 10, 10), '#111827', `${n} shoe`),
        ];
      }),
      waistband(b, 'secondary', 10),
      b.shape('triangle', { x: F.x + 92, y: neckY + 8, w: 14, h: 12 }, 'accent', 'Bow left', { rotation: 90 }),
      b.shape('triangle', { x: F.x + 108, y: neckY + 8, w: 14, h: 12 }, 'accent', 'Bow right', { rotation: -90 }),
    ],
  }),
  tNew({
    id: 'pants-retro-track',
    name: 'Retro Track Pants',
    style: 'sportswear',
    clothingType: 'pants',
    description: 'Teal track pants with double white side stripes, knee piping and ankle zips. Pairs with Retro Track Top.',
    tags: ['tracksuit', 'track pants', 'stripes'],
    matches: 'shirt-retro-track-top',
    palette: { primary: '#0f766e', secondary: '#f8fafc', accent: '#f59e0b' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'secondary', 10),
      b.line(mx - 6, neckY + 10, mx - 8, neckY + 30, 'accent', 2, 'Drawstring left'),
      b.line(mx + 6, neckY + 10, mx + 8, neckY + 30, 'accent', 2, 'Drawstring right'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        return [
          b.fill({ x: cx(o) - 9, y: o.y, w: 5, h: o.h }, 'secondary', `${n} stripe 1`),
          b.fill({ x: cx(o) + 4, y: o.y, w: 5, h: o.h }, 'secondary', `${n} stripe 2`),
          b.fill(limbBand(limb, RF.y + 64, 3), 'accent', `${n} knee piping`),
          b.line(o.x + 8, cuffY - 26, o.x + 8, cuffY - 8, 'accent', 2, `${n} ankle zip`),
        ];
      }),
      ...cuffs(b, 'accent', 8),
    ],
  }),
  tNew({
    id: 'pants-shorts-leggings',
    name: 'Shorts Over Leggings',
    style: 'sportswear',
    clothingType: 'pants',
    description: 'Teal sports shorts with white trim worn over navy leggings. Pairs with Hooped Match Kit.',
    tags: ['shorts', 'leggings', 'football', 'soccer', 'layered'],
    matches: 'shirt-hooped-kit',
    palette: { primary: '#0d9488', secondary: '#ffffff', accent: '#0f172a' },
    build: (b) => [
      ...classicBase(b, 'primary', 'accent', 'leg'),
      waistband(b, 'secondary', 10),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        return [
          b.fill(limbBand(limb, RF.y, 56), 'primary', `${n} shorts leg`),
          b.fill(limbBand(limb, RF.y + 52, 4), 'secondary', `${n} shorts hem`),
          b.gradient(limbBand(limb, RF.y + 56, 8), '#000000', 'accent', `${n} shorts shadow`, { opacity: 0.35 }),
          b.fill({ x: cx(o) - 4, y: o.y, w: 8, h: 52 }, 'secondary', `${n} shorts stripe`),
          b.fill({ x: cx(o) - 1.5, y: o.y + 56, w: 3, h: o.h - 56 }, 'secondary', `${n} leggings line`, { opacity: 0.7 }),
        ];
      }),
    ],
  }),
  tNew({
    id: 'pants-armor-greaves',
    name: 'Armor Greaves',
    style: 'fantasy',
    clothingType: 'pants',
    description: 'Knight legs: blue tabard skirt with gold trim over mail, shaded steel greaves and knee guards.',
    tags: ['knight', 'armor', 'armour', 'medieval', 'greaves'],
    matches: 'shirt-knight-tabard',
    palette: { primary: '#1d4ed8', secondary: '#9ca3af', accent: '#facc15' },
    build: (b) => [
      ...classicBase(b, 'secondary', 'secondary', 'leg'),
      b.pattern(torsoSides(), 'dots', '#4b5563', null, 8, 'Hip mail', { opacity: 0.6 }),
      b.pattern(limbSides('right'), 'dots', '#4b5563', null, 8, 'Right leg mail', { opacity: 0.6 }),
      b.pattern(limbSides('left'), 'dots', '#4b5563', null, 8, 'Left leg mail', { opacity: 0.6 }),
      ...[F, B].flatMap((face, i) => {
        const side = i === 0 ? 'Front' : 'Back';
        return [
          b.fill({ x: face.x + 20, y: face.y, w: 88, h: face.h }, 'primary', `${side} tabard`),
          b.fill({ x: face.x + 20, y: face.y, w: 4, h: face.h }, 'accent', `${side} trim left`),
          b.fill({ x: face.x + 104, y: face.y, w: 4, h: face.h }, 'accent', `${side} trim right`),
          b.fill({ x: face.x + 20, y: face.y + face.h - 4, w: 88, h: 4 }, 'accent', `${side} trim hem`),
        ];
      }),
      waistband(b, '#78350f', 10, 'Belt'),
      ...bothLimbs((limb, n) => {
        const f = front(limb);
        return [
          b.gradient(limbBand(limb, cuffY - 60, 50), '#e5e7eb', '#6b7280', `${n} greave`),
          b.fill(limbBand(limb, cuffY - 60, 3), 'accent', `${n} greave rim`),
          b.gradient({ x: f.x + 26, y: cuffY - 58, w: 12, h: 46 }, '#ffffff', '#e5e7eb', `${n} greave shine`, { angle: 0, opacity: 0.6 }),
          b.shape('ellipse', { x: f.x + 14, y: cuffY - 76, w: 36, h: 28 }, 'secondary', `${n} knee guard`, { stroke: 'accent', strokeWidth: 2 }),
          b.fill(limbBand(limb, cuffY - 10, 10), '#4b5563', `${n} sabaton`),
        ];
      }),
    ],
  }),
  tNew({
    id: 'pants-neon-tech',
    name: 'Neon Tech Pants',
    style: 'futuristic',
    clothingType: 'pants',
    description: 'Black tech pants with cyan circuit traces, glowing knee panels and purple light strips. Pairs with Circuit Glow.',
    tags: ['neon', 'tech', 'circuit', 'glow'],
    matches: 'shirt-circuit-glow',
    palette: { primary: '#020617', secondary: '#22d3ee', accent: '#a855f7' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, 'accent', 6, 'Glow waistband'),
      b.fill(torsoBand(neckY + 6, 2), 'secondary', 'Waist line'),
      ...polyline(b, [[F.x + 12, F.y + 20], [F.x + 40, F.y + 20], [F.x + 52, F.y + 34]], 'secondary', 2, 'Hip trace'),
      ...bothLimbs((limb, n) => {
        const f = front(limb);
        const o = outerFace(limb);
        return [
          ...polyline(b, [[f.x + 12, f.y], [f.x + 12, f.y + 30], [f.x + 24, f.y + 42], [f.x + 24, f.y + 52]], 'secondary', 2, `${n} trace`),
          b.shape('ellipse', { x: f.x + 21, y: f.y + 50, w: 6, h: 6 }, 'secondary', `${n} trace node`),
          b.shape('rect', { x: f.x + 10, y: f.y + 60, w: f.w - 20, h: 26 }, null, `${n} knee panel`, { stroke: 'secondary', strokeWidth: 2 }),
          b.gradient({ x: f.x + 12, y: f.y + 62, w: f.w - 24, h: 22 }, 'accent', 'primary', `${n} knee glow`, { kind: 'radial', opacity: 0.7 }),
          b.fill({ x: cx(o) - 2, y: o.y, w: 4, h: o.h }, 'accent', `${n} light strip`),
          b.line(back(limb).x + 32, back(limb).y + 20, back(limb).x + 32, back(limb).y + 100, 'secondary', 1.5, `${n} back trace`, { opacity: 0.6 }),
        ];
      }),
      ...cuffs(b, 'secondary', 4, 'Glow cuff'),
    ],
  }),
  tNew({
    id: 'pants-tailored-trousers',
    detail: { fabric: 'flannel' },
    name: 'Tailored Trousers',
    style: 'luxury',
    clothingType: 'pants',
    description: 'Charcoal suit trousers with a pressed crease, slant pockets and a slim belt. Pairs with Sharp Suit.',
    tags: ['suit', 'trousers', 'formal'],
    matches: 'shirt-sharp-suit',
    palette: { primary: '#1f2937', secondary: '#f8fafc', accent: '#b91c1c' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      waistband(b, '#0b1220', 10, 'Belt'),
      b.shape('rect', { x: mx - 8, y: neckY + 1, w: 16, h: 8 }, null, 'Buckle', { stroke: 'secondary', strokeWidth: 2 }),
      ...frontPockets(b, '#0b1220'),
      b.line(B.x + 18, B.y + 30, B.x + 50, B.y + 30, '#0b1220', 3, 'Back welt left'),
      b.line(B.x + B.w - 50, B.y + 30, B.x + B.w - 18, B.y + 30, '#0b1220', 3, 'Back welt right'),
      ...buttons(b, B.x + 34, B.y + 34, 1, 0, '#0b1220', 'Back button', 5),
      ...bothLimbs((limb, n) => {
        const f = front(limb);
        const bk = back(limb);
        return [
          b.line(cx(f), f.y, cx(f), f.y + f.h, 'secondary', 1, `${n} front crease`, { opacity: 0.25 }),
          b.line(cx(bk), bk.y, cx(bk), bk.y + bk.h, 'secondary', 1, `${n} back crease`, { opacity: 0.2 }),
          b.fill(limbBand(limb, cuffY - 3, 3), '#0b1220', `${n} hem`),
        ];
      }),
    ],
  }),
];
