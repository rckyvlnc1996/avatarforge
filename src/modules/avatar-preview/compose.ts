import type { ClothingType } from '../core/clothing';
import { CLASSIC_TEMPLATE, faceShortLabel, partLabel, type Part } from '../templates/geometry';
import { HEAD_TEXTURE_SIZE } from './rig';

/** The subset of CanvasRenderingContext2D the compositor uses (lets tests record the drawing order). */
export interface ComposeCtx {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
  drawImage(image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number): void;
  save(): void;
  restore(): void;
  beginPath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
}

/** Flattened clothing images, at their native template size, by clothing type. */
export type Outfit = Partial<Record<ClothingType, CanvasImageSource>>;

export const TEX_W = CLASSIC_TEMPLATE.width;
export const TEX_H = CLASSIC_TEMPLATE.height;

/** Torso front face, where a T-shirt image is shown (Roblox stretches the square T-shirt onto the torso front). */
export const TSHIRT_RECT = (() => {
  const f = CLASSIC_TEMPLATE.regions.find((r) => r.id === 'torso-F')!;
  return { x: f.x, y: f.y, w: f.w, h: f.h };
})();

function clipToPart(ctx: ComposeCtx, part: Part) {
  ctx.beginPath();
  for (const r of CLASSIC_TEMPLATE.regions) if (r.part === part) ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
}

/**
 * Texture for the torso and arms: skin, then the pants' torso part (pants are worn under the shirt), then the shirt,
 * then a T-shirt on the torso front. Transparent clothing pixels show the skin, as on Roblox.
 */
export function composeUpper(ctx: ComposeCtx, skin: string, outfit: Outfit) {
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  if (outfit.pants) {
    ctx.save();
    clipToPart(ctx, 'torso');
    ctx.drawImage(outfit.pants, 0, 0, TEX_W, TEX_H);
    ctx.restore();
  }
  if (outfit.shirt) ctx.drawImage(outfit.shirt, 0, 0, TEX_W, TEX_H);
  if (outfit.tshirt) ctx.drawImage(outfit.tshirt, TSHIRT_RECT.x, TSHIRT_RECT.y, TSHIRT_RECT.w, TSHIRT_RECT.h);
}

/** Texture for the legs: skin, then pants. Shirts never reach the legs. */
export function composeLegs(ctx: ComposeCtx, skin: string, outfit: Outfit) {
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  if (outfit.pants) ctx.drawImage(outfit.pants, 0, 0, TEX_W, TEX_H);
}

const DEBUG_COLORS: Record<string, string> = {
  F: '#e53935',
  B: '#1e88e5',
  L: '#fdd835',
  R: '#43a047',
  U: '#00acc1',
  D: '#fb8c00',
};

/**
 * "Orientation check" texture: each template face in its own colour with its name, plus a ▲ marking the image's top
 * edge. On a correct preview every label reads upright from outside and the names match the side you're looking at.
 */
export function drawOrientationTexture(ctx: CanvasRenderingContext2D, clothing: 'shirt' | 'pants', skin: string) {
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  for (const r of CLASSIC_TEMPLATE.regions) {
    ctx.fillStyle = DEBUG_COLORS[r.face] ?? '#888';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const name = r.part === 'torso' ? faceShortLabel(r) : `${partLabel(r.part, clothing).replace(/ (arm|leg)$/, '').toUpperCase()} ${r.face}`;
    const size = Math.min(22, (r.w * 1.6) / Math.max(4, name.length));
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.fillText(name, r.x + r.w / 2, r.y + r.h / 2);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('▲ top', r.x + r.w / 2, r.y + 9);
  }
}

/** A simple, original default face on skin colour (two eyes and a smile). */
export function drawHead(ctx: CanvasRenderingContext2D, skin: string) {
  const s = HEAD_TEXTURE_SIZE;
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#1b1b1f';
  ctx.beginPath();
  ctx.ellipse(s * 0.36, s * 0.42, s * 0.05, s * 0.08, 0, 0, Math.PI * 2);
  ctx.ellipse(s * 0.64, s * 0.42, s * 0.05, s * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b1b1f';
  ctx.lineWidth = s * 0.035;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(s / 2, s * 0.56, s * 0.17, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();
}
