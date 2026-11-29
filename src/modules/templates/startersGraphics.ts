import {
  bothLimbs,
  classicBase,
  limbBand,
  limbSides,
  petals,
  pixelArt,
  polyline,
  region,
  ribbing,
  torsoBand,
  torsoSides,
} from './builders';
import { B, cuffs, cuffY, cx, F, hemY, LF, neckY, RF, tNew, U, type StarterTemplate } from './kit';

/** Newer T-shirt graphics (512 × 512, transparent) and illusion shading starters. */

export const MORE_TSHIRTS: StarterTemplate[] = [
  tNew({
    id: 'tshirt-stay-creative',
    name: 'Stay Creative',
    style: 'casual',
    clothingType: 'tshirt',
    description: 'A bold two-line slogan with a brush underline, a pencil and sparkles.',
    tags: ['slogan', 'text', 'pencil'],
    palette: { primary: '#7c3aed', secondary: '#f59e0b', accent: '#ec4899' },
    build: (b) => [
      b.text('STAY', { x: 56, y: 92, w: 400, h: 120 }, 'primary', 110, 'Word 1', { font: 'display' }),
      b.text('CREATIVE', { x: 26, y: 220, w: 460, h: 100 }, 'accent', 84, 'Word 2', { font: 'display' }),
      b.line(90, 340, 420, 330, 'secondary', 14, 'Brush underline'),
      b.fill({ x: 300, y: 380, w: 120, h: 26 }, 'secondary', 'Pencil body', { rotation: -20 }),
      b.shape('triangle', { x: 410, y: 352, w: 26, h: 26 }, 'primary', 'Pencil tip', { rotation: 70 }),
      b.shape('star', { x: 60, y: 40, w: 44, h: 44 }, 'secondary', 'Sparkle 1'),
      b.shape('star', { x: 420, y: 60, w: 30, h: 30 }, 'accent', 'Sparkle 2'),
      b.shape('star', { x: 70, y: 380, w: 28, h: 28 }, 'primary', 'Sparkle 3'),
    ],
  }),
  tNew({
    id: 'tshirt-planet-party',
    name: 'Planet Party',
    style: 'fantasy',
    clothingType: 'tshirt',
    description: 'A ringed planet with little moons and a sky full of stars.',
    tags: ['space', 'planet', 'stars', 'moon'],
    palette: { primary: '#6366f1', secondary: '#f472b6', accent: '#fde047' },
    build: (b) => [
      b.shape('ellipse', { x: 156, y: 120, w: 200, h: 200 }, 'primary', 'Planet'),
      b.shape('ellipse', { x: 190, y: 150, w: 80, h: 40 }, '#ffffff', 'Planet shine', { opacity: 0.3 }),
      b.fill({ x: 170, y: 250, w: 170, h: 14 }, 'secondary', 'Planet band', { opacity: 0.5, rotation: -12 }),
      b.shape('ellipse', { x: 86, y: 190, w: 340, h: 70 }, null, 'Ring', { stroke: 'secondary', strokeWidth: 14, rotation: -12 }),
      b.shape('ellipse', { x: 392, y: 104, w: 42, h: 42 }, 'secondary', 'Moon 1'),
      b.shape('ellipse', { x: 88, y: 330, w: 28, h: 28 }, 'accent', 'Moon 2'),
      ...[[60, 60, 40], [420, 300, 34], [250, 30, 26], [380, 400, 30], [120, 420, 22], [36, 250, 24]].map(([x, y, s], i) =>
        b.shape('star', { x: x!, y: y!, w: s!, h: s! }, 'accent', `Star ${i + 1}`),
      ),
      b.text('OUT OF THIS WORLD', { x: 20, y: 440, w: 472, h: 50 }, 'secondary', 40, 'Caption', { font: 'display' }),
    ],
  }),
  tNew({
    id: 'tshirt-bloop',
    name: 'Bloop the Blob',
    style: 'cute',
    clothingType: 'tshirt',
    description: 'An original round mascot with big eyes, rosy cheeks, little feet and an antenna star.',
    tags: ['mascot', 'character', 'blob'],
    palette: { primary: '#34d399', secondary: '#ffffff', accent: '#111827' },
    build: (b) => [
      b.line(256, 130, 256, 80, 'accent', 6, 'Antenna'),
      b.shape('star', { x: 232, y: 48, w: 48, h: 48 }, '#facc15', 'Antenna star', { stroke: 'accent', strokeWidth: 3 }),
      b.shape('ellipse', { x: 176, y: 340, w: 64, h: 36 }, 'primary', 'Foot left', { stroke: 'accent', strokeWidth: 5 }),
      b.shape('ellipse', { x: 272, y: 340, w: 64, h: 36 }, 'primary', 'Foot right', { stroke: 'accent', strokeWidth: 5 }),
      b.shape('ellipse', { x: 126, y: 120, w: 260, h: 240 }, 'primary', 'Body', { stroke: 'accent', strokeWidth: 6 }),
      b.shape('ellipse', { x: 160, y: 144, w: 80, h: 40 }, 'secondary', 'Shine', { opacity: 0.35, rotation: -20 }),
      b.shape('ellipse', { x: 186, y: 196, w: 52, h: 62 }, 'secondary', 'Eye left', { stroke: 'accent', strokeWidth: 4 }),
      b.shape('ellipse', { x: 274, y: 196, w: 52, h: 62 }, 'secondary', 'Eye right', { stroke: 'accent', strokeWidth: 4 }),
      b.shape('ellipse', { x: 204, y: 216, w: 24, h: 30 }, 'accent', 'Pupil left'),
      b.shape('ellipse', { x: 292, y: 216, w: 24, h: 30 }, 'accent', 'Pupil right'),
      b.shape('ellipse', { x: 156, y: 266, w: 36, h: 20 }, '#f9a8d4', 'Cheek left'),
      b.shape('ellipse', { x: 320, y: 266, w: 36, h: 20 }, '#f9a8d4', 'Cheek right'),
      b.shape('ellipse', { x: 240, y: 276, w: 32, h: 22 }, 'accent', 'Mouth'),
      b.text('BLOOP', { x: 56, y: 400, w: 400, h: 80 }, 'accent', 68, 'Name', { font: 'display' }),
    ],
  }),
  tNew({
    id: 'tshirt-sunset-mode',
    name: 'Sunset Mode',
    style: 'y2k',
    clothingType: 'tshirt',
    description: 'A retro gradient sky with a half sun, mountains and a glowing grid floor.',
    tags: ['sunset', 'gradient', 'retro', 'grid'],
    palette: { primary: '#f43f5e', secondary: '#fbbf24', accent: '#4c1d95' },
    build: (b) => [
      b.gradient({ x: 96, y: 48, w: 320, h: 200 }, 'accent', 'primary', 'Sky'),
      b.gradient({ x: 96, y: 148, w: 320, h: 100 }, 'primary', 'secondary', 'Sky glow', { opacity: 0.7 }),
      b.shape('ellipse', { x: 176, y: 158, w: 160, h: 160 }, '#fef3c7', 'Sun'),
      b.shape('triangle', { x: 96, y: 168, w: 140, h: 80 }, 'accent', 'Mountain left'),
      b.shape('triangle', { x: 276, y: 188, w: 140, h: 60 }, 'accent', 'Mountain right'),
      b.fill({ x: 96, y: 248, w: 320, h: 90 }, 'accent', 'Ground'),
      b.pattern({ x: 96, y: 248, w: 320, h: 90 }, 'grid', 'primary', null, 30, 'Grid floor', { opacity: 0.8 }),
      b.text('SUNSET MODE', { x: 26, y: 360, w: 460, h: 80 }, 'primary', 62, 'Caption', { font: 'display' }),
    ],
  }),
  tNew({
    id: 'tshirt-pixel-heart',
    name: 'Pixel Heart',
    style: 'casual',
    clothingType: 'tshirt',
    description: 'A chunky pixel-art heart with a shine and a shadow, plus a game-style caption.',
    tags: ['pixel', 'heart', 'game', 'retro'],
    palette: { primary: '#ef4444', secondary: '#ffffff', accent: '#111827' },
    build: (b) => {
      const heart = ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
      return [
        ...pixelArt(b, heart, 106, 66, 36, 'accent', 'Shadow pixel'),
        ...pixelArt(b, heart, 94, 54, 36, 'primary', 'Heart pixel'),
        ...pixelArt(b, ['##', '#.'], 130, 90, 36, 'secondary', 'Shine pixel'),
        b.text('FULL HEALTH', { x: 26, y: 380, w: 460, h: 70 }, 'accent', 56, 'Caption', { font: 'mono' }),
      ];
    },
  }),
  tNew({
    id: 'tshirt-blaze',
    name: 'Blaze',
    style: 'streetwear',
    clothingType: 'tshirt',
    description: 'A three-tone flame made of layered teardrops, with side flickers and a bold word.',
    tags: ['flame', 'fire', 'hot'],
    palette: { primary: '#ef4444', secondary: '#f97316', accent: '#fde047' },
    build: (b) => [
      b.shape('heart', { x: 120, y: 120, w: 80, h: 140 }, 'secondary', 'Flicker left', { rotation: 160 }),
      b.shape('heart', { x: 312, y: 140, w: 70, h: 120 }, 'secondary', 'Flicker right', { rotation: 200 }),
      b.shape('heart', { x: 126, y: 40, w: 260, h: 320 }, 'primary', 'Outer flame', { rotation: 180 }),
      b.shape('heart', { x: 161, y: 130, w: 190, h: 230 }, 'secondary', 'Middle flame', { rotation: 180 }),
      b.shape('heart', { x: 201, y: 220, w: 110, h: 140 }, 'accent', 'Inner flame', { rotation: 180 }),
      b.text('BLAZE', { x: 56, y: 380, w: 400, h: 100 }, 'primary', 90, 'Word', { font: 'display' }),
    ],
  }),
  tNew({
    id: 'tshirt-charged-up',
    name: 'Charged Up',
    style: 'futuristic',
    clothingType: 'tshirt',
    description: 'A thick outlined lightning bolt with sparks and an energetic caption.',
    tags: ['lightning', 'bolt', 'energy'],
    palette: { primary: '#facc15', secondary: '#ffffff', accent: '#1e1b4b' },
    build: (b) => {
      const bolt: [number, number][] = [
        [320, 40],
        [196, 210],
        [300, 210],
        [192, 370],
      ];
      return [
        ...polyline(b, bolt, 'accent', 50, 'Bolt outline'),
        ...polyline(b, bolt, 'primary', 32, 'Bolt'),
        ...polyline(b, [[300, 70], [226, 180]], 'secondary', 6, 'Bolt shine', { opacity: 0.8 }),
        b.shape('star', { x: 90, y: 110, w: 40, h: 40 }, 'primary', 'Spark 1'),
        b.shape('star', { x: 380, y: 230, w: 34, h: 34 }, 'primary', 'Spark 2'),
        b.shape('star', { x: 120, y: 290, w: 26, h: 26 }, 'secondary', 'Spark 3'),
        b.text('CHARGED UP', { x: 26, y: 400, w: 460, h: 80 }, 'accent', 64, 'Caption', { font: 'display' }),
      ];
    },
  }),
  tNew({
    id: 'tshirt-bloom',
    name: 'Bloom',
    style: 'cute',
    clothingType: 'tshirt',
    description: 'A big eight-petal flower on a curvy stem with two leaves and a handwritten word.',
    tags: ['flower', 'petals', 'nature'],
    palette: { primary: '#f472b6', secondary: '#fbcfe8', accent: '#facc15' },
    build: (b) => [
      b.line(256, 250, 256, 400, '#16a34a', 12, 'Stem'),
      b.shape('ellipse', { x: 266, y: 320, w: 70, h: 30 }, '#22c55e', 'Leaf right', { rotation: -25 }),
      b.shape('ellipse', { x: 176, y: 350, w: 70, h: 30 }, '#22c55e', 'Leaf left', { rotation: 25 }),
      ...petals(b, 256, 180, 8, 72, 66, 96, 'primary', 'Petal', { stroke: 'secondary', strokeWidth: 4 }),
      b.shape('ellipse', { x: 211, y: 135, w: 90, h: 90 }, 'accent', 'Flower centre', { stroke: 'secondary', strokeWidth: 4 }),
      b.text('bloom', { x: 56, y: 410, w: 400, h: 80 }, 'primary', 64, 'Word', { font: 'cursive' }),
    ],
  }),
];

// ---------- Illusion (fabric shading only; primary = garment, secondary = shadow, accent = highlight / second garment) ----------

const mx = cx(F);
const front = (limb: 'right' | 'left') => region(`${limb}-F`);

export const MORE_ILLUSION: StarterTemplate[] = [
  tNew({
    id: 'illusion-hoodie-over-shirt',
    name: 'Hoodie Over Shirt',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'Looks like a hoodie pulled over a collared shirt: collar points, shirt hem and cuffs peek out with soft shadows.',
    tags: ['hoodie', 'layered', 'shading'],
    palette: { primary: '#6b7280', secondary: '#111827', accent: '#f8fafc' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill(torsoBand(hemY - 12, 12), 'accent', 'Shirt hem'),
      b.gradient(torsoBand(hemY - 22, 10), 'primary', 'secondary', 'Hoodie hem shadow', { opacity: 0.55 }),
      b.shape('triangle', { x: mx - 18, y: F.y, w: 16, h: 14 }, 'accent', 'Shirt collar left', { rotation: 180 }),
      b.shape('triangle', { x: mx + 2, y: F.y, w: 16, h: 14 }, 'accent', 'Shirt collar right', { rotation: 180 }),
      b.shape('ellipse', { x: mx - 28, y: neckY - 14, w: 56, h: 32 }, null, 'Hood edge shadow', { clip: 'torso-F', stroke: 'secondary', strokeWidth: 5, opacity: 0.5 }),
      b.shape('ellipse', { x: B.x + 14, y: B.y - 34, w: 100, h: 86 }, 'secondary', 'Hood shadow', { clip: 'torso-B', opacity: 0.35 }),
      b.gradient({ x: F.x + 22, y: F.y + 80, w: 84, h: 34 }, 'primary', 'secondary', 'Pocket shadow', { opacity: 0.4 }),
      ...bothLimbs((limb, n) => {
        const f = limb === 'right' ? RF : LF;
        return [
          b.gradient(limbBand(limb, f.y + 56, 16), 'primary', 'secondary', `${n} elbow fold`, { opacity: 0.35 }),
          b.fill(limbBand(limb, cuffY - 8, 8), 'accent', `${n} shirt cuff`),
          b.gradient(limbBand(limb, cuffY - 18, 10), 'primary', 'secondary', `${n} cuff shadow`, { opacity: 0.5 }),
        ];
      }),
    ],
  }),
  tNew({
    id: 'illusion-layered-jacket',
    name: 'Layered Jacket Depth',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'An open jacket over a light tee, with inner-edge shadows, lapel shading and sleeve creases for real depth.',
    tags: ['jacket', 'layered', 'shading', 'depth'],
    palette: { primary: '#1e3a8a', secondary: '#020617', accent: '#e2e8f0' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.fill({ x: mx - 24, y: F.y, w: 48, h: F.h }, 'accent', 'Tee underneath'),
      b.gradient({ x: mx - 24, y: F.y, w: 14, h: F.h }, 'secondary', 'accent', 'Inner shadow left', { angle: 0, opacity: 0.55 }),
      b.gradient({ x: mx + 10, y: F.y, w: 14, h: F.h }, 'accent', 'secondary', 'Inner shadow right', { angle: 0, opacity: 0.55 }),
      b.gradient({ x: mx - 40, y: F.y, w: 16, h: 60 }, 'accent', 'primary', 'Lapel light left', { angle: 0, opacity: 0.3 }),
      b.gradient({ x: mx + 24, y: F.y, w: 16, h: 60 }, 'primary', 'accent', 'Lapel light right', { angle: 0, opacity: 0.3 }),
      b.fill({ x: U.x, y: U.y + U.h - 14, w: U.w, h: 14 }, 'secondary', 'Raised collar shadow', { opacity: 0.35 }),
      b.shape('ellipse', { x: B.x + 14, y: B.y + 20, w: 44, h: 50 }, 'secondary', 'Shoulder blade shade left', { opacity: 0.2 }),
      b.shape('ellipse', { x: B.x + 70, y: B.y + 20, w: 44, h: 50 }, 'secondary', 'Shoulder blade shade right', { opacity: 0.2 }),
      b.gradient(region('torso-R'), 'secondary', 'primary', 'Right side depth', { angle: 0, opacity: 0.4 }),
      b.gradient(region('torso-L'), 'primary', 'secondary', 'Left side depth', { angle: 0, opacity: 0.4 }),
      ...bothLimbs((limb, n) => {
        const f = limb === 'right' ? RF : LF;
        return [
          b.gradient(limbBand(limb, f.y + 50, 10), 'primary', 'secondary', `${n} crease 1`, { opacity: 0.4 }),
          b.gradient(limbBand(limb, f.y + 64, 8), 'secondary', 'primary', `${n} crease 2`, { opacity: 0.3 }),
        ];
      }),
      ...cuffs(b, 'secondary', 6),
    ],
  }),
  tNew({
    id: 'illusion-belt-tuck',
    name: 'Belt and Tuck',
    style: 'illusion',
    clothingType: 'shirt',
    description: 'A shirt tucked into a belt: soft blousing folds above the belt and a shaded buckle make the waist read real.',
    tags: ['belt', 'tucked', 'shading'],
    palette: { primary: '#f1f5f9', secondary: '#475569', accent: '#92400e' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'sleeve'),
      b.gradient(torsoBand(hemY - 34, 20), 'primary', 'secondary', 'Blousing shadow', { opacity: 0.45 }),
      ...[0, 1, 2, 3, 4].map((i) =>
        b.shape('ellipse', { x: F.x + 10 + i * 24, y: hemY - 34, w: 10, h: 22 }, 'secondary', `Fold ${i + 1}`, { opacity: 0.25, clip: 'torso-F' }),
      ),
      ...[0, 1, 2, 3, 4].map((i) =>
        b.shape('ellipse', { x: B.x + 10 + i * 24, y: hemY - 34, w: 10, h: 22 }, 'secondary', `Back fold ${i + 1}`, { opacity: 0.25, clip: 'torso-B' }),
      ),
      b.fill(torsoBand(hemY - 14, 14), 'accent', 'Belt'),
      b.gradient(torsoBand(hemY - 14, 5), '#ffffff', 'accent', 'Belt top light', { opacity: 0.3 }),
      b.shape('rect', { x: mx - 10, y: hemY - 15, w: 20, h: 16 }, 'secondary', 'Buckle', { stroke: '#e5e7eb', strokeWidth: 2 }),
      b.line(mx, F.y + 10, mx, hemY - 16, 'secondary', 1.5, 'Placket', { opacity: 0.5 }),
      ...bothLimbs((limb, n) => [b.gradient(limbBand(limb, (limb === 'right' ? RF : LF).y + 54, 14), 'primary', 'secondary', `${n} elbow fold`, { opacity: 0.3 })]),
      ...cuffs(b, 'secondary', 4),
    ],
  }),
  tNew({
    id: 'illusion-knee-pads-boots',
    name: 'Knee Pads and Boots',
    style: 'illusion',
    clothingType: 'pants',
    description: 'Shaded knee pads and tall boots with a highlight, laces and a sole line, so the legs look geared up.',
    tags: ['boots', 'knee pads', 'shading'],
    palette: { primary: '#57534e', secondary: '#1c1917', accent: '#d6d3d1' },
    build: (b) => [
      ...classicBase(b, 'primary', 'primary', 'leg'),
      b.fill(torsoBand(neckY, 10), 'secondary', 'Waistband'),
      ...bothLimbs((limb, n) => {
        const f = front(limb);
        const boot = limbBand(limb, cuffY - 44, 44);
        return [
          b.gradient(limbSides(limb), 'primary', 'secondary', `${n} leg shade`, { opacity: 0.25 }),
          b.shape('ellipse', { x: f.x + 10, y: f.y + 52, w: f.w - 20, h: 34 }, 'secondary', `${n} knee pad`),
          b.shape('ellipse', { x: f.x + 18, y: f.y + 56, w: f.w - 36, h: 12 }, 'accent', `${n} knee pad shine`, { opacity: 0.45 }),
          b.fill(boot, 'secondary', `${n} boot`),
          b.gradient({ x: f.x + 20, y: boot.y, w: 24, h: boot.h }, 'accent', 'secondary', `${n} boot shine`, { angle: 0, opacity: 0.35 }),
          b.fill(limbBand(limb, boot.y, 4), 'accent', `${n} boot cuff`),
          ...polyline(b, [[f.x + 24, boot.y + 8], [f.x + 40, boot.y + 14], [f.x + 24, boot.y + 20], [f.x + 40, boot.y + 26]], 'accent', 2, `${n} laces`),
          b.fill(limbBand(limb, cuffY - 5, 5), '#000000', `${n} sole`, { opacity: 0.6 }),
        ];
      }),
      ribbing(b, torsoSides(), 'secondary', 'Fabric texture', 0.06),
    ],
  }),
];
