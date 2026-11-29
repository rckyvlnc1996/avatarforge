import type { Layer } from '../core/schema';
import {
  bothLimbs,
  buttons,
  classicBase,
  limbBand,
  limbSides,
  locked,
  outerFace,
  plaid,
  polyline,
  quilt,
  region,
  ribbing,
  SHADE,
  torsoBand,
  torsoSides,
  zip,
  type Builder,
  type Paint,
} from './builders';
import { drawstringPair, seam } from './detailKit';
import { B, cuffs, cuffY, cx, F, hemY, LF, neckY, RF, tNew, U, type StarterTemplate } from './kit';

/**
 * Newer Shirt starters. Bands that should continue from the torso onto the sleeves use the same offset from the
 * shoulder line (torso faces start at F.y, sleeve faces at RF.y), so stripes and colour blocks line up on the avatar.
 */

const TR = region('torso-R');
const TL = region('torso-L');
const mx = cx(F);
const bx = cx(B);

/** A band at the same height on the torso and both sleeves (dy from the shoulder line). */
const bodyBand = (b: Builder, dy: number, h: number, color: Paint, name: string, opacity = 1): Layer[] => [
  b.fill(torsoBand(F.y + dy, h), color, `${name} (body)`, { opacity }),
  b.fill(limbBand('right', RF.y + dy, h), color, `${name} (right sleeve)`, { opacity }),
  b.fill(limbBand('left', LF.y + dy, h), color, `${name} (left sleeve)`, { opacity }),
];

const ribbedCuffs = (b: Builder, color: Paint, h: number, rib: Paint): Layer[] =>
  bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - h, h), color, `${n} cuff`), ribbing(b, limbBand(limb, cuffY - h, h), rib, `${n} cuff rib`)]);

const ribbedHem = (b: Builder, color: Paint, h: number, rib: Paint): Layer[] => [
  b.fill(torsoBand(hemY - h, h), color, 'Hem band'),
  ribbing(b, torsoBand(hemY - h, h), rib, 'Hem rib'),
];

/** Kangaroo pocket with soft inner shading and slanted openings. */
const kangarooPocket = (b: Builder, edge: Paint, shade: Paint): Layer[] => {
  const p = { x: F.x + 22, y: F.y + 80, w: 84, h: 40 };
  return [
    b.gradient(p, 'primary', shade, 'Pocket shading', { opacity: 0.35 }),
    b.shape('rect', p, null, 'Pocket edge', { stroke: edge, strokeWidth: 2 }),
    b.line(p.x + 2, p.y + 2, p.x + 14, p.y + p.h - 2, edge, 3, 'Pocket opening left'),
    b.line(p.x + p.w - 2, p.y + 2, p.x + p.w - 14, p.y + p.h - 2, edge, 3, 'Pocket opening right'),
    seam(b, p.x + 16, p.y + 4, p.w - 32, 'h', 'pocket top', 2),
  ];
};

/** Cords with a soft shadow and aglets (detailKit). */
const drawstrings = (b: Builder, color: Paint, tip: Paint): Layer[] => drawstringPair(b, mx, F.y + 8, 10, 38, color, tip);

const hood = (b: Builder, fill: Paint, shade: Paint): Layer[] => [
  b.fill(U, shade, 'Hood shadow', { opacity: 0.35 }),
  // The hood rests on the back: a soft shadow just below its rim.
  locked(b.shape('ellipse', { x: B.x + 14, y: B.y - 30, w: 100, h: 86 }, SHADE, 'Shading · hood drop', { clip: 'torso-B', opacity: 0.25 })),
  b.shape('ellipse', { x: B.x + 16, y: B.y - 34, w: 96, h: 84 }, fill, 'Hood', { clip: 'torso-B', stroke: shade, strokeWidth: 3 }),
  b.shape('ellipse', { x: B.x + 30, y: B.y - 34, w: 68, h: 60 }, shade, 'Hood inside', { clip: 'torso-B', opacity: 0.3 }),
  b.shape('ellipse', { x: mx - 26, y: F.y - 16, w: 52, h: 34 }, shade, 'Hood opening', { clip: 'torso-F', opacity: 0.55 }),
];

/** Shirt V (shirt front showing inside a jacket) with small collar points. */
const shirtV = (b: Builder, depth: number, width: number, color: Paint): Layer[] => [
  b.shape('triangle', { x: mx - width / 2, y: F.y, w: width, h: depth }, color, 'Shirt front', { rotation: 180 }),
  b.shape('triangle', { x: mx - 15, y: F.y, w: 13, h: 11 }, color, 'Collar point left', { rotation: 180, stroke: '#cbd5e1', strokeWidth: 1 }),
  b.shape('triangle', { x: mx + 2, y: F.y, w: 13, h: 11 }, color, 'Collar point right', { rotation: 180, stroke: '#cbd5e1', strokeWidth: 1 }),
];

const lapels = (b: Builder, depth: number, half: number, color: Paint, width: number, opacity = 1): Layer[] => [
  b.line(mx - half, F.y, mx - 1, F.y + depth, color, width, 'Lapel left', { opacity }),
  b.line(mx + half, F.y, mx + 1, F.y + depth, color, width, 'Lapel right', { opacity }),
];

const bowTie = (b: Builder, y: number, w: number, color: Paint, name = 'Bow'): Layer[] => [
  b.shape('triangle', { x: mx - w - 2, y, w, h: w * 0.8 }, color, `${name} left`, { rotation: 90 }),
  b.shape('triangle', { x: mx + 2, y, w, h: w * 0.8 }, color, `${name} right`, { rotation: -90 }),
  b.shape('ellipse', { x: mx - 5, y: y + w * 0.4 - 5, w: 10, h: 10 }, color, `${name} knot`, { stroke: '#ffffff', strokeWidth: 1 }),
];

export const MORE_SHIRTS: StarterTemplate[] = [
  // ---------- Streetwear ----------
  tNew({
    id: 'shirt-cloud-hoodie',
    name: 'Cloud Hoodie',
    style: 'streetwear',
    clothingType: 'shirt',
    description: 'Slate hoodie with a hood on the back, drawstrings, a shaded kangaroo pocket and ribbed cuffs.',
    tags: ['hoodie', 'pocket', 'drawstrings'],
    matches: 'pants-cozy-joggers',
    palette: { primary: '#334155', secondary: '#0f172a', accent: '#f8fafc' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.gradient(limbBand('right', RF.y, 30), 'secondary', 'primary', 'Right shoulder shade', { opacity: 0.25 }),
      b.gradient(limbBand('left', LF.y, 30), 'secondary', 'primary', 'Left shoulder shade', { opacity: 0.25 }),
      ...hood(b, 'primary', 'secondary'),
      ...drawstrings(b, 'accent', 'accent'),
      ...kangarooPocket(b, 'secondary', 'secondary'),
      ...ribbedHem(b, 'primary', 14, 'secondary'),
      ...ribbedCuffs(b, 'primary', 14, 'secondary'),
    ],
  }),
  tNew({
    id: 'shirt-campus-varsity',
    name: 'Campus Varsity',
    style: 'streetwear',
    clothingType: 'shirt',
    description: 'Varsity jacket: maroon body, cream sleeves, striped rib trims, snaps and a star patch.',
    tags: ['jacket', 'varsity', 'letterman'],
    palette: { primary: '#7f1d1d', secondary: '#f5f5f4', accent: '#fbbf24' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'sleeve'),
      b.line(mx, F.y + 6, mx, hemY, 'secondary', 2, 'Front opening', { opacity: 0.6 }),
      b.shape('ellipse', { x: mx - 26, y: neckY - 14, w: 52, h: 28 }, 'primary', 'Rib collar', { clip: 'torso-F', stroke: 'accent', strokeWidth: 3 }),
      ...buttons(b, mx, F.y + 18, 5, 22, 'secondary', 'Snap', 8),
      b.shape('star', { x: F.x + 80, y: F.y + 20, w: 34, h: 34 }, 'secondary', 'Star patch', { stroke: 'accent', strokeWidth: 3 }),
      b.fill(torsoBand(hemY - 16, 16), 'primary', 'Rib hem'),
      b.fill(torsoBand(hemY - 12, 3), 'accent', 'Hem stripe 1'),
      b.fill(torsoBand(hemY - 6, 3), 'accent', 'Hem stripe 2'),
      ...bothLimbs((limb, n) => [
        b.fill(limbBand(limb, cuffY - 16, 16), 'primary', `${n} rib cuff`),
        b.fill(limbBand(limb, cuffY - 12, 3), 'accent', `${n} cuff stripe 1`),
        b.fill(limbBand(limb, cuffY - 6, 3), 'accent', `${n} cuff stripe 2`),
      ]),
      b.text('CREW', { x: B.x + 4, y: B.y + 22, w: B.w - 8, h: 40 }, 'secondary', 34, 'Back word', { font: 'display' }),
      b.text('26', { x: B.x + 4, y: B.y + 66, w: B.w - 8, h: 40 }, 'accent', 34, 'Back number', { font: 'display' }),
    ],
  }),
  tNew({
    id: 'shirt-flight-bomber',
    name: 'Flight Bomber',
    style: 'streetwear',
    clothingType: 'shirt',
    description: 'Olive bomber with a dark rib collar, hem and cuffs, an orange zip and a sleeve utility pocket.',
    tags: ['jacket', 'bomber', 'zip'],
    matches: 'pants-utility-cargo',
    palette: { primary: '#365314', secondary: '#1c1917', accent: '#f97316' },
    build: (b) => {
      const lo = outerFace('left');
      return [
        ...classicBase(b, 'primary', 'primary', 'sleeve'),
        b.gradient(torsoSides(), 'primary', 'secondary', 'Fabric sheen', { opacity: 0.25 }),
        b.shape('ellipse', { x: mx - 28, y: neckY - 14, w: 56, h: 28 }, 'secondary', 'Rib collar', { clip: 'torso-F' }),
        ...zip(b, mx, F.y + 10, hemY - 14, 'accent'),
        b.line(F.x + 14, F.y + 84, F.x + 30, F.y + 110, 'secondary', 4, 'Welt pocket left'),
        b.line(F.x + F.w - 14, F.y + 84, F.x + F.w - 30, F.y + 110, 'secondary', 4, 'Welt pocket right'),
        b.shape('rect', { x: lo.x + 14, y: LF.y + 20, w: 36, h: 26 }, 'primary', 'Sleeve pocket', { stroke: 'secondary', strokeWidth: 2 }),
        b.line(lo.x + 20, LF.y + 26, lo.x + 44, LF.y + 26, 'accent', 2, 'Sleeve pocket zip'),
        b.fill({ x: bx - 10, y: B.y + 6, w: 20, h: 10 }, 'accent', 'Back tab'),
        ...ribbedHem(b, 'secondary', 14, 'accent'),
        ...ribbedCuffs(b, 'secondary', 14, 'accent'),
      ];
    },
  }),
  tNew({
    id: 'shirt-snow-puffer',
    name: 'Snow Puffer',
    style: 'streetwear',
    clothingType: 'shirt',
    description: 'Padded puffer jacket: each quilted row is shaded light to dark, lined up from body to sleeves.',
    tags: ['jacket', 'puffer', 'quilted', 'winter'],
    palette: { primary: '#1d4ed8', secondary: '#172554', accent: '#93c5fd' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...quilt(b, torsoSides(), 5, 'accent', 'secondary', 'Body quilting'),
      ...quilt(b, limbSides('right'), 5, 'accent', 'secondary', 'Right sleeve quilting'),
      ...quilt(b, limbSides('left'), 5, 'accent', 'secondary', 'Left sleeve quilting'),
      b.fill({ x: mx - 30, y: F.y, w: 60, h: 12 }, 'secondary', 'Stand collar', { opacity: 0.8 }),
      ...zip(b, mx, F.y + 2, hemY, 'accent'),
      ...cuffs(b, 'secondary', 8),
    ],
  }),
  tNew({
    id: 'shirt-blue-denim-jacket',
    name: 'Blue Denim Jacket',
    style: 'streetwear',
    clothingType: 'shirt',
    description: 'Faded denim jacket with gold stitching, flap chest pockets, a button placket and a waistband.',
    tags: ['jacket', 'denim', 'jeans'],
    palette: { primary: '#2563eb', secondary: '#1e3a8a', accent: '#f59e0b' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.gradient(torsoSides(), 'primary', 'secondary', 'Body fade', { opacity: 0.5 }),
      b.gradient(limbSides('right'), 'primary', 'secondary', 'Right sleeve fade', { opacity: 0.5 }),
      b.gradient(limbSides('left'), 'primary', 'secondary', 'Left sleeve fade', { opacity: 0.5 }),
      b.fill(torsoBand(F.y + 26, 2), 'accent', 'Yoke stitch'),
      b.shape('triangle', { x: mx - 30, y: F.y, w: 26, h: 20 }, 'secondary', 'Collar left', { rotation: 180 }),
      b.shape('triangle', { x: mx + 4, y: F.y, w: 26, h: 20 }, 'secondary', 'Collar right', { rotation: 180 }),
      b.line(mx - 6, F.y + 20, mx - 6, hemY - 14, 'accent', 1.5, 'Placket stitch'),
      ...buttons(b, mx, F.y + 22, 5, 20, 'accent', 'Button', 7),
      ...[F.x + 14, F.x + F.w - 46].flatMap((x, i) => [
        b.shape('rect', { x, y: F.y + 34, w: 32, h: 30 }, null, `Chest pocket ${i + 1}`, { stroke: 'accent', strokeWidth: 1.5 }),
        b.shape('rect', { x, y: F.y + 34, w: 32, h: 10 }, 'secondary', `Pocket flap ${i + 1}`, { stroke: 'accent', strokeWidth: 1.5 }),
      ]),
      b.line(B.x, B.y + 26, bx, B.y + 46, 'accent', 1.5, 'Back yoke left'),
      b.line(bx, B.y + 46, B.x + B.w, B.y + 26, 'accent', 1.5, 'Back yoke right'),
      b.fill(torsoBand(hemY - 14, 14), 'secondary', 'Waistband', { opacity: 0.7 }),
      b.fill(torsoBand(hemY - 15, 1.5), 'accent', 'Waistband stitch'),
      ...cuffs(b, 'secondary', 14),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, cuffY - 15, 1.5), 'accent', `${n} cuff stitch`)]),
    ],
  }),
  // ---------- Casual ----------
  tNew({
    id: 'shirt-weekend-flannel',
    name: 'Weekend Flannel',
    style: 'casual',
    clothingType: 'shirt',
    description: 'Red and black flannel check that lines up across body and sleeves, with chest pockets and a collar.',
    tags: ['flannel', 'plaid', 'check', 'buttons'],
    palette: { primary: '#b91c1c', secondary: '#111827', accent: '#fca5a5' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...plaid(b, torsoSides(), 'secondary', 'accent', 32, 'Body check'),
      ...plaid(b, limbSides('right'), 'secondary', 'accent', 32, 'Right sleeve check'),
      ...plaid(b, limbSides('left'), 'secondary', 'accent', 32, 'Left sleeve check'),
      b.shape('triangle', { x: mx - 28, y: F.y, w: 26, h: 20 }, 'primary', 'Collar left', { rotation: 180, stroke: 'secondary', strokeWidth: 2 }),
      b.shape('triangle', { x: mx + 2, y: F.y, w: 26, h: 20 }, 'primary', 'Collar right', { rotation: 180, stroke: 'secondary', strokeWidth: 2 }),
      ...buttons(b, mx, F.y + 22, 5, 22, 'accent', 'Button', 6),
      ...[F.x + 16, F.x + F.w - 46].flatMap((x, i) => [
        b.shape('rect', { x, y: F.y + 30, w: 30, h: 28 }, null, `Chest pocket ${i + 1}`, { stroke: 'secondary', strokeWidth: 2 }),
        b.fill({ x, y: F.y + 30, w: 30, h: 8 }, 'secondary', `Pocket flap ${i + 1}`, { opacity: 0.8 }),
      ]),
      ...cuffs(b, 'secondary', 8),
    ],
  }),
  tNew({
    id: 'shirt-harbour-stripe-tee',
    name: 'Harbour Stripe Tee',
    style: 'casual',
    clothingType: 'shirt',
    description: 'White long-sleeve tee with navy stripes that run straight across body and sleeves.',
    tags: ['stripes', 'tee', 'long sleeve'],
    palette: { primary: '#ffffff', secondary: '#1e3a8a', accent: '#ef4444' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.pattern(torsoBand(F.y + 24, F.h - 24), 'stripes', 'secondary', null, 16, 'Body stripes'),
      b.pattern(limbBand('right', RF.y + 24, RF.h - 24), 'stripes', 'secondary', null, 16, 'Right sleeve stripes'),
      b.pattern(limbBand('left', LF.y + 24, LF.h - 24), 'stripes', 'secondary', null, 16, 'Left sleeve stripes'),
      b.shape('ellipse', { x: mx - 24, y: neckY - 12, w: 48, h: 24 }, null, 'Collar', { clip: 'torso-F', stroke: 'secondary', strokeWidth: 3 }),
      b.shape('heart', { x: F.x + 88, y: F.y + 8, w: 16, h: 14 }, 'accent', 'Little heart'),
    ],
  }),
  tNew({
    id: 'shirt-layer-up-tee',
    name: 'Layer Up Tee',
    style: 'casual',
    clothingType: 'shirt',
    description: 'A mustard tee over a dark long sleeve: short sleeves with a soft shadow and the undershirt hem peeking out.',
    tags: ['layered', 'tee', 'long sleeve'],
    palette: { primary: '#facc15', secondary: '#1f2937', accent: '#ffffff' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'sleeve'),
      ...bothLimbs((limb, n) => {
        const f = limb === 'right' ? RF : LF;
        return [
          b.fill(limbBand(limb, f.y, 44), 'primary', `${n} short sleeve`),
          b.fill(limbBand(limb, f.y + 40, 4), 'secondary', `${n} sleeve hem`, { opacity: 0.25 }),
          b.gradient(limbBand(limb, f.y + 44, 10), '#000000', 'secondary', `${n} sleeve shadow`, { opacity: 0.35 }),
          ribbing(b, limbBand(limb, cuffY - 12, 12), 'accent', `${n} cuff rib`, 0.15),
        ];
      }),
      b.fill(torsoBand(hemY - 10, 10), 'secondary', 'Undershirt hem'),
      b.gradient(torsoBand(hemY - 18, 8), 'primary', '#000000', 'Hem shadow', { opacity: 0.25 }),
      b.shape('ellipse', { x: mx - 24, y: neckY - 12, w: 48, h: 24 }, 'secondary', 'Undershirt collar', { clip: 'torso-F' }),
      b.shape('ellipse', { x: mx - 28, y: neckY - 14, w: 56, h: 30 }, null, 'Tee collar', { clip: 'torso-F', stroke: 'primary', strokeWidth: 4 }),
      b.text('weekend', { x: F.x + 8, y: F.y + 52, w: F.w - 16, h: 30 }, 'secondary', 26, 'Front word', { font: 'serif', weight: 700 }),
    ],
  }),
  // ---------- Y2K ----------
  tNew({
    id: 'shirt-butterfly-crop',
    name: 'Butterfly Crop',
    style: 'y2k',
    clothingType: 'shirt',
    description: 'Pink crop-top look over a white undershirt, with a butterfly, little stars and a back message.',
    tags: ['crop', 'butterfly', 'stars', 'layered'],
    palette: { primary: '#f0abfc', secondary: '#ffffff', accent: '#7c3aed' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'sleeve'),
      ...bothLimbs((limb, n) => [b.fill(limbBand(limb, (limb === 'right' ? RF : LF).y, 30), 'primary', `${n} cap sleeve`)]),
      b.pattern(limbBand('right', RF.y + 30, RF.h - 30), 'stars', 'accent', null, 26, 'Right sleeve stars', { opacity: 0.45 }),
      b.pattern(limbBand('left', LF.y + 30, LF.h - 30), 'stars', 'accent', null, 26, 'Left sleeve stars', { opacity: 0.45 }),
      b.fill(torsoBand(F.y + 92, hemY - (F.y + 92)), 'secondary', 'Undershirt'),
      b.fill(torsoBand(F.y + 88, 5), 'accent', 'Crop trim'),
      b.shape('ellipse', { x: mx - 36, y: F.y + 18, w: 34, h: 30 }, 'accent', 'Wing upper left', { rotation: -20, stroke: 'secondary', strokeWidth: 2 }),
      b.shape('ellipse', { x: mx + 2, y: F.y + 18, w: 34, h: 30 }, 'accent', 'Wing upper right', { rotation: 20, stroke: 'secondary', strokeWidth: 2 }),
      b.shape('ellipse', { x: mx - 28, y: F.y + 44, w: 24, h: 22 }, 'accent', 'Wing lower left', { rotation: 20, stroke: 'secondary', strokeWidth: 2 }),
      b.shape('ellipse', { x: mx + 4, y: F.y + 44, w: 24, h: 22 }, 'accent', 'Wing lower right', { rotation: -20, stroke: 'secondary', strokeWidth: 2 }),
      b.shape('ellipse', { x: mx - 3, y: F.y + 20, w: 6, h: 44 }, 'secondary', 'Butterfly body'),
      b.line(mx - 1, F.y + 22, mx - 10, F.y + 10, 'secondary', 2, 'Antenna left'),
      b.line(mx + 1, F.y + 22, mx + 10, F.y + 10, 'secondary', 2, 'Antenna right'),
      ...[[F.x + 14, F.y + 20], [F.x + 104, F.y + 60], [F.x + 18, F.y + 66]].map(([x, y], i) =>
        b.shape('star', { x: x!, y: y!, w: 12, h: 12 }, 'secondary', `Little star ${i + 1}`),
      ),
      b.text('fly high', { x: B.x + 4, y: B.y + 36, w: B.w - 8, h: 34 }, 'accent', 26, 'Back text', { font: 'cursive' }),
    ],
  }),
  tNew({
    id: 'shirt-block-party',
    name: 'Block Party',
    style: 'y2k',
    clothingType: 'shirt',
    description: 'Bold colour-block top: halves swap sides from body to sleeves, joined by one bright band.',
    tags: ['color block', 'colour block', 'bright'],
    palette: { primary: '#22d3ee', secondary: '#f472b6', accent: '#fef08a' },
    build: (b) => [
      b.fill(region('torso-U'), 'primary', 'Shoulders'),
      b.fill({ x: TR.x, y: F.y, w: mx - TR.x, h: F.h }, 'primary', 'Body right half'),
      b.fill({ x: mx, y: F.y, w: TL.x + TL.w - mx, h: F.h }, 'secondary', 'Body left half'),
      b.fill({ x: B.x, y: B.y, w: B.w / 2, h: B.h }, 'secondary', 'Back left half'),
      b.fill({ x: bx, y: B.y, w: B.w / 2, h: B.h }, 'primary', 'Back right half'),
      b.fill(region('torso-D'), 'primary', 'Underside'),
      b.fill({ x: limbSides('right').x, y: region('right-U').y, w: limbSides('right').w, h: cuffY + 66 - region('right-U').y }, 'secondary', 'Right sleeve colour'),
      b.fill({ x: limbSides('left').x, y: region('left-U').y, w: limbSides('left').w, h: cuffY + 66 - region('left-U').y }, 'primary', 'Left sleeve colour'),
      ...bodyBand(b, 70, 14, 'accent', 'Bright band'),
      b.shape('heart', { x: mx - 12, y: F.y + 30, w: 24, h: 22 }, 'accent', 'Chest heart', { stroke: '#ffffff', strokeWidth: 2 }),
      ...cuffs(b, 'accent', 8),
    ],
  }),
  // ---------- Cute ----------
  tNew({
    id: 'shirt-ribbon-sweetie',
    name: 'Ribbon Sweetie',
    style: 'cute',
    clothingType: 'shirt',
    description: 'Pastel pink polka-dot top with a round collar, a ribbon bow at the neck and a big bow on the back.',
    tags: ['bow', 'ribbon', 'dots', 'pastel'],
    palette: { primary: '#fecdd3', secondary: '#ffffff', accent: '#f43f5e' },
    build: (b) => {
      const bow = (x: number, y: number, s: number, name: string) => [
        b.shape('triangle', { x: x - s - 2, y, w: s, h: s * 0.9 }, 'accent', `${name} left`, { rotation: 90, stroke: 'secondary', strokeWidth: 2 }),
        b.shape('triangle', { x: x + 2, y, w: s, h: s * 0.9 }, 'accent', `${name} right`, { rotation: -90, stroke: 'secondary', strokeWidth: 2 }),
        b.shape('ellipse', { x: x - s * 0.22, y: y + s * 0.45 - s * 0.25, w: s * 0.44, h: s * 0.5 }, 'accent', `${name} knot`, { stroke: 'secondary', strokeWidth: 2 }),
      ];
      return [
        ...classicBase(b, 'primary', 'primary', 'sleeve'),
        b.pattern(torsoSides(), 'dots', 'secondary', null, 22, 'Body dots', { opacity: 0.8 }),
        b.pattern(limbSides('right'), 'dots', 'secondary', null, 22, 'Right sleeve dots', { opacity: 0.8 }),
        b.pattern(limbSides('left'), 'dots', 'secondary', null, 22, 'Left sleeve dots', { opacity: 0.8 }),
        b.shape('ellipse', { x: mx - 46, y: neckY - 14, w: 44, h: 30 }, 'secondary', 'Collar left', { clip: 'torso-F', stroke: 'accent', strokeWidth: 2 }),
        b.shape('ellipse', { x: mx + 2, y: neckY - 14, w: 44, h: 30 }, 'secondary', 'Collar right', { clip: 'torso-F', stroke: 'accent', strokeWidth: 2 }),
        ...bow(mx, F.y + 8, 22, 'Neck bow'),
        ...bow(bx, B.y + 18, 44, 'Back bow'),
        ...bothLimbs((limb, n) => [
          b.fill(limbBand(limb, cuffY - 10, 10), 'secondary', `${n} cuff`),
          b.fill(limbBand(limb, cuffY - 12, 2), 'accent', `${n} cuff line`),
        ]),
      ];
    },
  }),
  tNew({
    id: 'shirt-heart-cardigan',
    name: 'Heart Cardigan',
    style: 'cute',
    clothingType: 'shirt',
    description: 'Baby-blue open cardigan over a white tee, with heart buttons, heart-print sleeves and ribbed trims.',
    tags: ['cardigan', 'hearts', 'layered', 'pastel'],
    palette: { primary: '#bfdbfe', secondary: '#ffffff', accent: '#ec4899' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill({ x: mx - 20, y: F.y, w: 40, h: F.h }, 'secondary', 'Tee underneath'),
      b.gradient({ x: mx - 20, y: F.y, w: 8, h: F.h }, '#000000', 'secondary', 'Cardigan shadow left', { angle: 0, opacity: 0.15 }),
      b.gradient({ x: mx + 12, y: F.y, w: 8, h: F.h }, 'secondary', '#000000', 'Cardigan shadow right', { angle: 0, opacity: 0.15 }),
      ...[0, 1, 2, 3].map((i) => b.shape('heart', { x: mx - 31, y: F.y + 30 + i * 22, w: 10, h: 9 }, 'accent', `Heart button ${i + 1}`)),
      b.shape('heart', { x: F.x + 90, y: F.y + 30, w: 22, h: 20 }, 'accent', 'Chest heart'),
      b.pattern(limbSides('right'), 'hearts', 'accent', null, 26, 'Right sleeve hearts', { opacity: 0.35 }),
      b.pattern(limbSides('left'), 'hearts', 'accent', null, 26, 'Left sleeve hearts', { opacity: 0.35 }),
      b.shape('heart', { x: bx - 34, y: B.y + 26, w: 68, h: 62 }, null, 'Back heart', { stroke: 'accent', strokeWidth: 4 }),
      ribbing(b, torsoBand(hemY - 12, 12), 'accent', 'Hem rib', 0.25),
      ...bothLimbs((limb, n) => [ribbing(b, limbBand(limb, cuffY - 12, 12), 'accent', `${n} cuff rib`, 0.25)]),
    ],
  }),
  tNew({
    id: 'shirt-bunny-hood',
    name: 'Bunny Hood',
    style: 'cute',
    clothingType: 'shirt',
    description: 'Cream hoodie with floppy bunny ears on the hood, a pom-pom tail, a tiny face and a kangaroo pocket.',
    tags: ['hoodie', 'bunny', 'ears', 'pastel'],
    palette: { primary: '#f5f5f4', secondary: '#f9a8d4', accent: '#78716c' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...hood(b, 'primary', 'accent'),
      ...[B.x + 26, B.x + B.w - 52].flatMap((x, i) => [
        b.shape('ellipse', { x, y: B.y + 30, w: 26, h: 72 }, 'primary', `Ear ${i + 1}`, { stroke: 'accent', strokeWidth: 2 }),
        b.shape('ellipse', { x: x + 6, y: B.y + 40, w: 14, h: 52 }, 'secondary', `Inner ear ${i + 1}`),
      ]),
      b.shape('ellipse', { x: bx - 12, y: hemY - 38, w: 24, h: 24 }, '#ffffff', 'Pom-pom tail', { stroke: 'secondary', strokeWidth: 2 }),
      ...drawstrings(b, 'secondary', 'secondary'),
      b.shape('ellipse', { x: mx - 14, y: F.y + 56, w: 6, h: 8 }, 'accent', 'Eye left'),
      b.shape('ellipse', { x: mx + 8, y: F.y + 56, w: 6, h: 8 }, 'accent', 'Eye right'),
      b.shape('heart', { x: mx - 5, y: F.y + 64, w: 10, h: 8 }, 'secondary', 'Nose'),
      ...kangarooPocket(b, 'accent', 'accent'),
      ...cuffs(b, 'secondary', 10),
    ],
  }),
  // ---------- Fantasy ----------
  tNew({
    id: 'shirt-knight-tabard',
    name: 'Knight Tabard',
    style: 'fantasy',
    clothingType: 'shirt',
    description: 'Blue knight tabard with gold trim and a sun shield over grey mail, with shaded shoulder plates.',
    tags: ['knight', 'armor', 'armour', 'medieval'],
    matches: 'pants-armor-greaves',
    palette: { primary: '#1d4ed8', secondary: '#9ca3af', accent: '#facc15' },
    build: (b) => [
      ...classicBase(b, 'secondary', 'secondary', 'sleeve'),
      b.pattern(torsoSides(), 'dots', '#4b5563', null, 8, 'Body mail', { opacity: 0.6 }),
      b.pattern(limbSides('right'), 'dots', '#4b5563', null, 8, 'Right sleeve mail', { opacity: 0.6 }),
      b.pattern(limbSides('left'), 'dots', '#4b5563', null, 8, 'Left sleeve mail', { opacity: 0.6 }),
      ...[F, B].flatMap((face, i) => {
        const side = i === 0 ? 'Front' : 'Back';
        return [
          b.fill({ x: face.x + 20, y: face.y, w: 88, h: face.h }, 'primary', `${side} tabard`),
          b.fill({ x: face.x + 20, y: face.y, w: 4, h: face.h }, 'accent', `${side} trim left`),
          b.fill({ x: face.x + 104, y: face.y, w: 4, h: face.h }, 'accent', `${side} trim right`),
        ];
      }),
      b.shape('diamond', { x: mx - 20, y: F.y + 24, w: 40, h: 52 }, 'accent', 'Shield', { stroke: 'secondary', strokeWidth: 2 }),
      b.shape('star', { x: mx - 11, y: F.y + 39, w: 22, h: 22 }, 'primary', 'Shield sun'),
      b.fill(torsoBand(F.y + 92, 10), '#78350f', 'Belt'),
      b.shape('rect', { x: mx - 7, y: F.y + 91, w: 14, h: 12 }, null, 'Buckle', { stroke: 'accent', strokeWidth: 2 }),
      ...bothLimbs((limb, n) => {
        const f = limb === 'right' ? RF : LF;
        return [
          b.gradient(limbBand(limb, f.y, 30), '#e5e7eb', 'secondary', `${n} shoulder plate`),
          b.fill(limbBand(limb, f.y + 28, 3), 'accent', `${n} plate rim`),
        ];
      }),
      ...cuffs(b, 'accent', 10, 'Gauntlet'),
    ],
  }),
  tNew({
    id: 'shirt-starfall-mage',
    name: 'Starfall Mage Robe',
    style: 'fantasy',
    clothingType: 'shirt',
    description: 'Deep purple robe with gold front trims, a starry print, wide bell cuffs and a crescent moon on the back.',
    tags: ['mage', 'wizard', 'robe', 'stars', 'moon'],
    palette: { primary: '#3b0764', secondary: '#e9d5ff', accent: '#fbbf24' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.pattern(torsoSides(), 'stars', 'accent', null, 34, 'Body stars', { opacity: 0.35 }),
      b.pattern(limbSides('right'), 'stars', 'accent', null, 34, 'Right sleeve stars', { opacity: 0.35 }),
      b.pattern(limbSides('left'), 'stars', 'accent', null, 34, 'Left sleeve stars', { opacity: 0.35 }),
      b.gradient({ x: mx - 16, y: F.y, w: 32, h: F.h }, 'primary', 'secondary', 'Inner panel', { opacity: 0.3 }),
      b.fill({ x: mx - 22, y: F.y, w: 6, h: F.h }, 'accent', 'Front trim left'),
      b.fill({ x: mx + 16, y: F.y, w: 6, h: F.h }, 'accent', 'Front trim right'),
      b.shape('ellipse', { x: mx - 28, y: neckY - 14, w: 56, h: 28 }, null, 'Collar', { clip: 'torso-F', stroke: 'accent', strokeWidth: 3 }),
      b.fill(torsoBand(hemY - 10, 10), 'accent', 'Hem trim'),
      b.shape('ellipse', { x: bx - 30, y: B.y + 24, w: 60, h: 60 }, 'accent', 'Moon'),
      b.shape('ellipse', { x: bx - 14, y: B.y + 16, w: 56, h: 56 }, 'primary', 'Moon shadow'),
      b.shape('star', { x: bx + 14, y: B.y + 78, w: 18, h: 18 }, 'secondary', 'Back star'),
      ...bothLimbs((limb, n) => [
        b.fill(limbBand(limb, cuffY - 24, 24), 'secondary', `${n} bell cuff`, { opacity: 0.25 }),
        b.fill(limbBand(limb, cuffY - 26, 4), 'accent', `${n} cuff trim`),
        b.fill(limbBand(limb, cuffY - 4, 4), 'accent', `${n} cuff edge`),
      ]),
    ],
  }),
  tNew({
    id: 'shirt-leafwalker',
    name: 'Leafwalker Tunic',
    style: 'fantasy',
    clothingType: 'shirt',
    description: 'Forest-green elven tunic with a leaf collar, a crossing sash, vines down the sleeves and a leaf-cut hem.',
    tags: ['elf', 'elven', 'leaf', 'forest'],
    palette: { primary: '#166534', secondary: '#bbf7d0', accent: '#a16207' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.gradient(torsoSides(), 'secondary', 'primary', 'Light from above', { opacity: 0.2 }),
      ...[0, 1, 2, 3, 4].map((i) =>
        b.shape('ellipse', { x: F.x + 25 + i * 18, y: F.y - 6, w: 14, h: 28 }, 'secondary', `Collar leaf ${i + 1}`, { rotation: (i - 2) * 18, clip: 'torso-F' }),
      ),
      b.fill({ x: F.x - 6, y: F.y + 54, w: 140, h: 12 }, 'accent', 'Sash', { rotation: 35, clip: 'torso-F' }),
      b.fill({ x: B.x - 6, y: B.y + 54, w: 140, h: 12 }, 'accent', 'Sash back', { rotation: -35, clip: 'torso-B' }),
      b.shape('diamond', { x: mx - 8, y: F.y + 96, w: 16, h: 20 }, 'secondary', 'Leaf clasp'),
      b.pattern(torsoBand(hemY - 16, 16), 'zigzag', 'secondary', null, 16, 'Leaf-cut hem', { opacity: 0.7 }),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        const vx = cx(o);
        return [
          b.line(vx, o.y, vx, o.y + o.h, 'secondary', 2, `${n} vine`, { opacity: 0.8 }),
          ...[0, 1, 2, 3].map((i) =>
            b.shape('ellipse', { x: vx + (i % 2 === 0 ? 1 : -13), y: o.y + 14 + i * 28, w: 12, h: 20 }, 'secondary', `${n} vine leaf ${i + 1}`, {
              rotation: i % 2 === 0 ? 40 : -40,
            }),
          ),
        ];
      }),
      ...cuffs(b, 'accent', 6),
    ],
  }),
  // ---------- Futuristic ----------
  tNew({
    id: 'shirt-circuit-glow',
    name: 'Circuit Glow',
    style: 'futuristic',
    clothingType: 'shirt',
    description: 'Black tech top with cyan circuit traces, a glowing purple chest core and light-strip sleeves.',
    tags: ['circuit', 'neon', 'tech', 'glow'],
    matches: 'pants-neon-tech',
    palette: { primary: '#020617', secondary: '#22d3ee', accent: '#a855f7' },
    build: (b) => {
      const trace = (pts: [number, number][], name: string) => [
        ...polyline(b, pts, 'secondary', 2, name),
        b.shape('ellipse', { x: pts.at(-1)![0] - 3, y: pts.at(-1)![1] - 3, w: 6, h: 6 }, 'secondary', `${name} node`),
      ];
      return [
        ...classicBase(b, 'primary', 'primary', 'sleeve'),
        ...trace([[F.x + 8, F.y + 30], [F.x + 36, F.y + 30], [F.x + 48, F.y + 44], [F.x + 48, F.y + 110]], 'Trace left'),
        ...trace([[F.x + F.w - 8, F.y + 30], [F.x + F.w - 36, F.y + 30], [F.x + F.w - 48, F.y + 44], [F.x + F.w - 48, F.y + 110]], 'Trace right'),
        ...trace([[F.x + 8, F.y + 92], [F.x + 28, F.y + 92], [F.x + 36, F.y + 104]], 'Trace low'),
        b.gradient({ x: mx - 28, y: F.y + 36, w: 56, h: 56 }, 'accent', 'primary', 'Core glow', { kind: 'radial' }),
        b.shape('ellipse', { x: mx - 14, y: F.y + 50, w: 28, h: 28 }, null, 'Core ring', { stroke: 'secondary', strokeWidth: 3 }),
        b.pattern(B, 'grid', 'secondary', null, 16, 'Back grid', { opacity: 0.2 }),
        b.text('ONLINE', { x: B.x + 4, y: B.y + 48, w: B.w - 8, h: 28 }, 'secondary', 22, 'Back text', { font: 'mono' }),
        ...bothLimbs((limb, n) => {
          const o = outerFace(limb);
          return [
            b.fill({ x: cx(o) - 2, y: o.y, w: 4, h: o.h }, 'secondary', `${n} light strip`),
            ...[0, 1, 2].map((i) => b.shape('ellipse', { x: cx(o) - 4, y: o.y + 24 + i * 36, w: 8, h: 8 }, 'accent', `${n} light node ${i + 1}`)),
          ];
        }),
        ...cuffs(b, 'accent', 4, 'Glow cuff'),
      ];
    },
  }),
  tNew({
    id: 'shirt-cyber-shell',
    name: 'Cyber Shell Jacket',
    style: 'futuristic',
    clothingType: 'shirt',
    description: 'Charcoal jacket with an off-centre zip, yellow light bands, hazard-stripe hem and a coded back print.',
    tags: ['cyber', 'jacket', 'zip', 'tech'],
    palette: { primary: '#18181b', secondary: '#facc15', accent: '#f43f5e' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill(TR, '#27272a', 'Right side panel'),
      b.fill(TL, '#27272a', 'Left side panel'),
      b.line(mx + 20, F.y, mx - 10, hemY, 'secondary', 3, 'Off-centre zip'),
      b.shape('rect', { x: F.x + 10, y: F.y + 20, w: 34, h: 22 }, null, 'Chest panel', { stroke: 'secondary', strokeWidth: 2 }),
      b.shape('triangle', { x: F.x + 100, y: F.y + 22, w: 16, h: 14 }, 'accent', 'Chest mark'),
      ...bodyBand(b, 50, 6, 'secondary', 'Light band'),
      b.pattern(torsoBand(hemY - 14, 14), 'stripes', 'secondary', null, 14, 'Hazard hem', { angle: 45 }),
      b.text('SYS//ON', { x: B.x + 4, y: B.y + 70, w: B.w - 8, h: 26 }, 'secondary', 20, 'Back text', { font: 'mono' }),
      b.shape('triangle', { x: bx - 12, y: B.y + 18, w: 24, h: 22 }, 'accent', 'Back mark'),
      ...cuffs(b, 'accent', 6),
    ],
  }),
  tNew({
    id: 'shirt-holo-shimmer',
    name: 'Holo Shimmer',
    style: 'futuristic',
    clothingType: 'shirt',
    description: 'Holographic shirt: lilac to pink to aqua gradients with light streaks and sparkles.',
    tags: ['holographic', 'gradient', 'shiny', 'sparkle'],
    palette: { primary: '#a5b4fc', secondary: '#f0abfc', accent: '#67e8f9' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.gradient(torsoSides(), 'primary', 'secondary', 'Body shimmer', { angle: 0 }),
      b.gradient(torsoSides(), 'accent', 'secondary', 'Body glow', { angle: 45, opacity: 0.45 }),
      ...bothLimbs((limb, n) => [
        b.gradient(limbSides(limb), 'secondary', 'primary', `${n} sleeve shimmer`, { angle: 0 }),
        b.gradient(limbSides(limb), 'accent', 'secondary', `${n} sleeve glow`, { angle: 45, opacity: 0.45 }),
      ]),
      b.line(F.x + 20, F.y + 100, F.x + 70, F.y + 20, '#ffffff', 6, 'Light streak 1', { opacity: 0.45, clip: 'torso-F' }),
      b.line(F.x + 44, F.y + 112, F.x + 94, F.y + 32, '#ffffff', 3, 'Light streak 2', { opacity: 0.45, clip: 'torso-F' }),
      ...[[F.x + 96, F.y + 16, 20], [F.x + 20, F.y + 14, 12], [B.x + 30, B.y + 30, 18], [B.x + 92, B.y + 76, 14]].map(([x, y, s], i) =>
        b.shape('star', { x: x!, y: y!, w: s!, h: s! }, '#ffffff', `Sparkle ${i + 1}`),
      ),
      b.shape('ellipse', { x: mx - 24, y: neckY - 12, w: 48, h: 24 }, null, 'Collar', { clip: 'torso-F', stroke: '#ffffff', strokeWidth: 3 }),
      b.fill(torsoBand(hemY - 6, 6), '#ffffff', 'Hem shine', { opacity: 0.6 }),
    ],
  }),
  // ---------- Sportswear ----------
  tNew({
    id: 'shirt-retro-track-top',
    name: 'Retro Track Top',
    style: 'sportswear',
    clothingType: 'shirt',
    description: 'Teal zip track top with a white chest band that wraps onto the sleeves and double arm stripes.',
    tags: ['tracksuit', 'track top', 'zip', 'stripes'],
    matches: 'pants-retro-track',
    palette: { primary: '#0f766e', secondary: '#f8fafc', accent: '#f59e0b' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...bodyBand(b, 36, 26, 'secondary', 'Chest band'),
      ...bodyBand(b, 62, 4, 'accent', 'Chest band line'),
      b.fill({ x: mx - 28, y: F.y, w: 56, h: 10 }, 'secondary', 'Stand collar'),
      ...zip(b, mx, F.y + 2, hemY, 'accent'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        return [
          b.fill({ x: cx(o) - 9, y: o.y, w: 5, h: o.h }, 'secondary', `${n} arm stripe 1`),
          b.fill({ x: cx(o) + 4, y: o.y, w: 5, h: o.h }, 'secondary', `${n} arm stripe 2`),
        ];
      }),
      b.text('RUN CLUB', { x: B.x + 4, y: B.y + 74, w: B.w - 8, h: 26 }, 'secondary', 20, 'Back text', { font: 'display' }),
      b.fill(torsoBand(hemY - 10, 10), 'accent', 'Hem band'),
      ...cuffs(b, 'accent', 8),
    ],
  }),
  tNew({
    id: 'shirt-fast-break-jersey',
    name: 'Fast Break Jersey',
    style: 'sportswear',
    clothingType: 'shirt',
    description: 'Purple team jersey with a V neck, shoulder yoke, side stripes and a big number. Change it to yours.',
    tags: ['jersey', 'number', 'team'],
    palette: { primary: '#7c3aed', secondary: '#ffffff', accent: '#facc15' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...bodyBand(b, 0, 12, 'secondary', 'Shoulder yoke'),
      ...bodyBand(b, 12, 4, 'accent', 'Yoke line'),
      b.shape('triangle', { x: mx - 16, y: F.y, w: 32, h: 24 }, 'secondary', 'V neck', { rotation: 180, stroke: 'accent', strokeWidth: 2 }),
      b.fill({ x: TR.x + 24, y: TR.y, w: 16, h: TR.h }, 'accent', 'Right side stripe'),
      b.fill({ x: TL.x + 24, y: TL.y, w: 16, h: TL.h }, 'accent', 'Left side stripe'),
      b.text('23', { x: F.x + 17, y: F.y + 39, w: F.w - 30, h: 70 }, 'accent', 64, 'Number shadow', { font: 'display' }),
      b.text('23', { x: F.x + 14, y: F.y + 36, w: F.w - 30, h: 70 }, 'secondary', 64, 'Front number', { font: 'display' }),
      b.text('PLAYER', { x: B.x + 4, y: B.y + 22, w: B.w - 8, h: 24 }, 'secondary', 20, 'Back name', { font: 'display' }),
      b.text('23', { x: B.x + 4, y: B.y + 50, w: B.w - 8, h: 70 }, 'secondary', 64, 'Back number', { font: 'display' }),
      ...cuffs(b, 'secondary', 6),
    ],
  }),
  tNew({
    id: 'shirt-hooped-kit',
    name: 'Hooped Match Kit',
    style: 'sportswear',
    clothingType: 'shirt',
    description: 'Teal and white hooped football kit; hoops line up across body and sleeves, with a crest and back number.',
    tags: ['football', 'soccer', 'kit', 'hoops', 'stripes'],
    matches: 'pants-shorts-leggings',
    palette: { primary: '#0d9488', secondary: '#ffffff', accent: '#0f172a' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.pattern(torsoSides(), 'stripes', 'secondary', null, 32, 'Body hoops'),
      b.pattern(limbSides('right'), 'stripes', 'secondary', null, 32, 'Right sleeve hoops'),
      b.pattern(limbSides('left'), 'stripes', 'secondary', null, 32, 'Left sleeve hoops'),
      b.fill({ x: mx - 30, y: F.y, w: 60, h: 10 }, 'accent', 'Collar'),
      b.shape('triangle', { x: mx - 10, y: F.y + 8, w: 20, h: 14 }, 'accent', 'Collar V', { rotation: 180 }),
      b.shape('diamond', { x: F.x + 86, y: F.y + 20, w: 22, h: 26 }, 'accent', 'Crest', { stroke: 'secondary', strokeWidth: 2 }),
      b.shape('star', { x: F.x + 91, y: F.y + 27, w: 12, h: 12 }, 'secondary', 'Crest star'),
      b.shape('rect', { x: bx - 36, y: B.y + 30, w: 72, h: 72 }, 'accent', 'Number panel'),
      b.text('9', { x: bx - 36, y: B.y + 34, w: 72, h: 64 }, 'secondary', 58, 'Back number', { font: 'display' }),
      b.fill(torsoBand(hemY - 6, 6), 'accent', 'Hem'),
      ...cuffs(b, 'accent', 8),
    ],
  }),
  // ---------- Luxury-inspired ----------
  tNew({
    id: 'shirt-sharp-suit',
    detail: { fabric: 'flannel' },
    name: 'Sharp Suit',
    style: 'luxury',
    clothingType: 'shirt',
    description: 'Charcoal suit jacket over a white shirt and red tie, with lapels, pocket square and shirt cuffs.',
    tags: ['suit', 'tie', 'formal', 'jacket'],
    matches: 'pants-tailored-trousers',
    palette: { primary: '#1f2937', secondary: '#f8fafc', accent: '#b91c1c' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...shirtV(b, 72, 56, 'secondary'),
      ...lapels(b, 74, 30, '#0b1220', 5),
      b.shape('diamond', { x: mx - 6, y: F.y + 4, w: 12, h: 12 }, 'accent', 'Tie knot'),
      b.shape('diamond', { x: mx - 7, y: F.y + 12, w: 14, h: 58 }, 'accent', 'Tie'),
      ...buttons(b, mx, F.y + 84, 2, 18, '#0b1220', 'Jacket button', 7),
      b.line(F.x + 86, F.y + 40, F.x + 110, F.y + 40, '#0b1220', 2, 'Chest pocket'),
      b.shape('triangle', { x: F.x + 92, y: F.y + 30, w: 14, h: 10 }, 'secondary', 'Pocket square'),
      b.fill({ x: F.x + 12, y: F.y + 102, w: 30, h: 4 }, '#0b1220', 'Pocket flap left'),
      b.fill({ x: F.x + 86, y: F.y + 102, w: 30, h: 4 }, '#0b1220', 'Pocket flap right'),
      b.line(bx, B.y + 92, bx, hemY, '#0b1220', 2, 'Back vent'),
      ...cuffs(b, 'secondary', 6, 'Shirt cuff'),
    ],
  }),
  tNew({
    id: 'shirt-waistcoat-classic',
    detail: { fabric: 'flannel' },
    name: 'Waistcoat Classic',
    style: 'luxury',
    clothingType: 'shirt',
    description: 'Slate waistcoat over a crisp white shirt with rolled sleeves, gold buttons and a dark bow tie.',
    tags: ['vest', 'waistcoat', 'formal', 'bow tie'],
    palette: { primary: '#334155', secondary: '#ffffff', accent: '#ca8a04' },
    build: (b) => [
      ...classicBase(b, 'primary', 'secondary', 'sleeve'),
      b.fill(U, 'secondary', 'Shirt shoulders'),
      b.fill({ x: TR.x, y: TR.y, w: TR.w, h: 18 }, 'secondary', 'Right armhole'),
      b.fill({ x: TL.x, y: TL.y, w: TL.w, h: 18 }, 'secondary', 'Left armhole'),
      ...shirtV(b, 62, 52, 'secondary'),
      ...bowTie(b, F.y + 6, 16, '#111827'),
      ...buttons(b, mx, F.y + 68, 4, 13, 'accent', 'Button', 6),
      b.line(F.x + 14, F.y + 86, F.x + 40, F.y + 82, 'accent', 2, 'Welt pocket left'),
      b.line(F.x + F.w - 14, F.y + 86, F.x + F.w - 40, F.y + 82, 'accent', 2, 'Welt pocket right'),
      b.fill({ x: F.x, y: F.y + 110, w: F.w, h: 18 }, 'secondary', 'Shirt below vest'),
      b.pattern({ x: F.x, y: F.y + 110, w: F.w, h: 18 }, 'zigzag', 'primary', null, 32, 'Pointed hem', { angle: 180 }),
      b.gradient(B, 'primary', '#0f172a', 'Satin back', { opacity: 0.6 }),
      b.fill({ x: bx - 24, y: B.y + 70, w: 48, h: 6 }, 'accent', 'Back strap'),
      ...bothLimbs((limb, n) => {
        const f = limb === 'right' ? RF : LF;
        return [
          b.fill(limbBand(limb, f.y + 62, 12), 'secondary', `${n} rolled sleeve`),
          b.fill(limbBand(limb, f.y + 62, 2), '#cbd5e1', `${n} roll fold top`),
          b.fill(limbBand(limb, f.y + 72, 2), '#cbd5e1', `${n} roll fold bottom`),
        ];
      }),
    ],
  }),
  tNew({
    id: 'shirt-gala-tuxedo',
    detail: { fabric: 'flannel' },
    name: 'Gala Tuxedo',
    style: 'luxury',
    clothingType: 'shirt',
    description: 'Black tuxedo with satin lapels, a pleated white shirt, shirt studs and a bow tie.',
    tags: ['tuxedo', 'formal', 'bow tie', 'gala'],
    palette: { primary: '#0a0a0a', secondary: '#ffffff', accent: '#3f3f46' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.gradient(torsoSides(), 'accent', 'primary', 'Fabric sheen', { angle: 0, opacity: 0.25 }),
      ...shirtV(b, 84, 52, 'secondary'),
      ...[-10, -4, 4, 10].map((dx, i) => b.line(mx + dx, F.y + 22, mx + dx * 0.4, F.y + 66, '#d4d4d4', 1, `Shirt pleat ${i + 1}`)),
      ...buttons(b, mx, F.y + 30, 3, 14, 'primary', 'Stud', 5),
      ...lapels(b, 86, 28, 'accent', 9),
      ...bowTie(b, F.y + 8, 16, 'primary'),
      b.shape('ellipse', { x: mx - 4, y: F.y + 88, w: 8, h: 8 }, 'accent', 'Jacket button'),
      ...cuffs(b, 'secondary', 6, 'Shirt cuff'),
    ],
  }),
  // ---------- Anime-inspired (original school uniforms) ----------
  tNew({
    id: 'shirt-seaside-sailor',
    name: 'Seaside Sailor Uniform',
    style: 'anime',
    clothingType: 'shirt',
    description: 'White school blouse with a navy sailor collar trimmed in white stripes and a red neck scarf.',
    tags: ['school', 'uniform', 'sailor collar'],
    matches: 'pants-pleated-school-skirt',
    palette: { primary: '#f8fafc', secondary: '#1e3a8a', accent: '#dc2626' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill(U, 'secondary', 'Collar over shoulders'),
      b.fill({ x: U.x + 6, y: U.y + 6, w: U.w - 12, h: 3 }, 'primary', 'Shoulder collar stripe'),
      b.fill({ x: B.x + 10, y: B.y, w: B.w - 20, h: 52 }, 'secondary', 'Sailor collar'),
      b.shape('rect', { x: B.x + 16, y: B.y - 2, w: B.w - 32, h: 48 }, null, 'Collar stripes', { stroke: 'primary', strokeWidth: 2, clip: 'torso-B' }),
      b.shape('triangle', { x: mx - 46, y: F.y, w: 92, h: 58 }, 'secondary', 'Front collar', { rotation: 180 }),
      b.shape('triangle', { x: mx - 28, y: F.y, w: 56, h: 36 }, 'primary', 'Collar opening', { rotation: 180 }),
      ...lapels(b, 52, 40, 'primary', 2),
      b.shape('triangle', { x: mx - 14, y: F.y + 44, w: 28, h: 26 }, 'accent', 'Scarf', { rotation: 180 }),
      b.shape('diamond', { x: mx - 7, y: F.y + 38, w: 14, h: 14 }, 'accent', 'Scarf knot'),
      ...bothLimbs((limb, n) => [
        b.fill(limbBand(limb, cuffY - 12, 12), 'secondary', `${n} cuff`),
        b.fill(limbBand(limb, cuffY - 8, 2), 'primary', `${n} cuff stripe`),
      ]),
    ],
  }),
  tNew({
    id: 'shirt-academy-blazer',
    name: 'Academy Blazer',
    style: 'anime',
    clothingType: 'shirt',
    description: 'Navy school blazer over a white shirt, with a red ribbon tie, an emblem pocket and gold buttons.',
    tags: ['school', 'uniform', 'blazer', 'ribbon'],
    matches: 'pants-plaid-skirt',
    palette: { primary: '#172554', secondary: '#ffffff', accent: '#e11d48' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      ...shirtV(b, 58, 48, 'secondary'),
      ...lapels(b, 60, 28, 'secondary', 2, 0.5),
      ...bowTie(b, F.y + 8, 14, 'accent', 'Ribbon'),
      b.line(mx - 3, F.y + 18, mx - 8, F.y + 34, 'accent', 3, 'Ribbon tail left'),
      b.line(mx + 3, F.y + 18, mx + 8, F.y + 34, 'accent', 3, 'Ribbon tail right'),
      b.shape('rect', { x: F.x + 86, y: F.y + 34, w: 28, h: 24 }, null, 'Emblem pocket', { stroke: 'secondary', strokeWidth: 1.5 }),
      b.shape('diamond', { x: F.x + 92, y: F.y + 37, w: 16, h: 18 }, 'accent', 'Emblem'),
      b.shape('star', { x: F.x + 95, y: F.y + 41, w: 10, h: 10 }, 'secondary', 'Emblem star'),
      ...buttons(b, mx, F.y + 70, 2, 20, '#facc15', 'Gold button', 7),
      b.fill({ x: F.x + 12, y: F.y + 100, w: 30, h: 4 }, 'secondary', 'Pocket flap left', { opacity: 0.4 }),
      b.fill({ x: F.x + 86, y: F.y + 100, w: 30, h: 4 }, 'secondary', 'Pocket flap right', { opacity: 0.4 }),
      ...cuffs(b, 'secondary', 4, 'Shirt cuff'),
      ...bothLimbs((limb, n) => {
        const o = outerFace(limb);
        return buttons(b, cx(o), cuffY - 22, 2, 9, '#facc15', `${n} sleeve button`, 5);
      }),
    ],
  }),
];

