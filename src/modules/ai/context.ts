import type { AiDesignContext, AiLayerSummary } from '../../../supabase/functions/_shared/context.ts';
import { CONTEXT_LIMITS } from '../../../supabase/functions/_shared/context.ts';
import { currentPalette } from '../core/palette';
import { COLOR_PROPS, type Layer, type ProjectDocument } from '../core/schema';

/**
 * Builds the compact, text-only description of the open design that Forge AI receives.
 * No image pixels are included; photos and drawings are described only by type and name.
 */
export function buildContext(doc: ProjectDocument): AiDesignContext {
  // Keep the topmost layers if a design has more than the limit (those are what users usually mean).
  const layers = doc.layers.slice(-CONTEXT_LIMITS.maxLayers).map(summarizeLayer);
  return { clothingType: doc.clothingType, background: doc.canvas.background, palette: currentPalette(doc.layers), layers };
}

function summarizeLayer(l: Layer): AiLayerSummary {
  const colors: Record<string, string> = {};
  for (const prop of COLOR_PROPS) {
    const v = (l as unknown as Record<string, unknown>)[prop];
    if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) colors[prop] = v.toLowerCase();
  }
  const out: AiLayerSummary = { id: l.id, type: l.type, name: l.name.slice(0, CONTEXT_LIMITS.maxNameChars), visible: l.visible, colors };
  if (l.colorRoles && Object.keys(l.colorRoles).length) out.roles = { ...l.colorRoles } as AiLayerSummary['roles'];
  const part = l.clipRegionId ?? (l.type === 'fill' ? l.regionId : null);
  if (part) out.part = part;
  const detail = l.type === 'pattern' ? l.pattern : l.type === 'shape' ? l.shape : l.type === 'text' ? `"${l.text}"` : l.locked ? 'locked' : '';
  if (detail) out.detail = detail.slice(0, CONTEXT_LIMITS.maxDetailChars);
  return out;
}

export const AI_IMAGE_MAX_SIDE = 512;

/** Size that fits inside max×max without upscaling, keeping the aspect ratio. */
export function downscaledSize(width: number, height: number, max = AI_IMAGE_MAX_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * Prepares an optional reference picture for the AI: decoded, shrunk to ≤512 px and re-encoded as JPEG, so a
 * full-resolution photo is never uploaded. Throws a readable error for unsupported files.
 */
export async function prepareReferenceImage(file: Blob): Promise<{ mediaType: 'image/jpeg'; base64: string; previewUrl: string }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPEG or WEBP picture.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That picture is too large (over 15 MB).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That picture couldn’t be opened.');
  }
  const size = downscaledSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This device couldn’t prepare the picture.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const previewUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { mediaType: 'image/jpeg', base64: previewUrl.slice(previewUrl.indexOf(',') + 1), previewUrl };
}
