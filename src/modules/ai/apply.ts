import type { AiClothing, AiPlan, AiStyle, AiTarget, DesignOp } from '../../../supabase/functions/_shared/opSchema.ts';
import { applyPalette, ROLE_LABELS } from '../core/palette';
import { COLOR_PROPS, newId, type ColorProp, type Layer, type ProjectDocument } from '../core/schema';
import { CLASSIC_TEMPLATE, placementTargets, regionLabel, usesClassicTemplate, type Rect } from '../templates/geometry';

/**
 * Applies a validated Forge AI plan to a COPY of the design's artwork. The original document is never touched, so
 * the caller can show a preview and either discard the result or commit it as one undo step.
 */
export interface AppliedPlan {
  layers: Layer[];
  background: string | null;
  /** One human-readable line per change (and per change that had to be skipped). */
  changes: string[];
  /** Set when the plan asked for a matching item; the app creates it only if the user agrees. */
  matching: { clothingType: AiClothing; style: AiStyle | null } | null;
  /** True when at least one change affected the artwork. */
  changed: boolean;
}

const CLOTHING_NAMES: Record<AiClothing, string> = { tshirt: 'T-shirt', shirt: 'Shirt', pants: 'Pants' };

const baseLayer = (name: string, r: Rect) => ({
  id: newId(),
  name: name.slice(0, 40),
  visible: true,
  locked: false,
  opacity: 1,
  x: r.x,
  y: r.y,
  width: r.w,
  height: r.h,
  rotation: 0,
});

function targetRect(doc: ProjectDocument, target: AiTarget): { rect: Rect; label: string } {
  const t = placementTargets(doc.clothingType, doc.canvas).find((p) => p.id === target);
  if (t) return { rect: t.rect, label: t.label };
  return { rect: { x: 0, y: 0, w: doc.canvas.width, h: doc.canvas.height }, label: 'Whole design' };
}

/** Faces a fill should cover: one face, every face of a part, or the whole canvas (null). */
function fillFaces(doc: ProjectDocument, target: AiTarget) {
  if (!usesClassicTemplate(doc.clothingType) || target === 'canvas') return null;
  if (target.startsWith('part-')) {
    const part = target.slice(5);
    return CLASSIC_TEMPLATE.regions.filter((r) => r.part === part);
  }
  return CLASSIC_TEMPLATE.regions.filter((r) => r.id === target);
}

function colorPropOf(layer: Layer, wanted: ColorProp | null): ColorProp | null {
  const has = (p: ColorProp) => typeof (layer as unknown as Record<string, unknown>)[p] === 'string';
  if (wanted) return has(wanted) ? wanted : null;
  return COLOR_PROPS.find(has) ?? null;
}

export function applyPlan(doc: ProjectDocument, plan: AiPlan): AppliedPlan {
  let layers = [...doc.layers];
  let background = doc.canvas.background;
  const changes: string[] = [];
  let matching: AppliedPlan['matching'] = null;
  let changed = false;
  const find = (id: string) => layers.find((l) => l.id === id);
  const named = (id: string) => `“${find(id)?.name ?? 'layer'}”`;

  const apply = (op: DesignOp) => {
    switch (op.op) {
      case 'setRoleColor': {
        if (!layers.some((l) => Object.values(l.colorRoles ?? {}).includes(op.role))) {
          changes.push(`Skipped: this design has no “${ROLE_LABELS[op.role].toLowerCase()}” group.`);
          return;
        }
        const next = applyPalette(layers, { [op.role]: op.color });
        if (next.some((l, i) => l !== layers[i])) changed = true;
        layers = next;
        changes.push(`${ROLE_LABELS[op.role]} → ${op.color}`);
        return;
      }
      case 'setLayerColor': {
        const l = find(op.layerId);
        if (!l) return void changes.push('Skipped a layer that was already removed.');
        if (l.locked) return void changes.push(`Skipped ${named(l.id)}: it’s locked.`);
        const prop = colorPropOf(l, op.prop);
        if (!prop) return void changes.push(`Skipped ${named(l.id)}: it has no colour to change.`);
        layers = layers.map((x) => (x.id === l.id ? ({ ...x, [prop]: op.color } as Layer) : x));
        changed = true;
        changes.push(`${named(l.id)} colour → ${op.color}`);
        return;
      }
      case 'setBackground':
        background = op.color;
        changed = true;
        changes.push(op.color ? `Background → ${op.color}` : 'Background removed (transparent)');
        return;
      case 'fillPart': {
        const faces = fillFaces(doc, op.target);
        if (!faces) {
          layers.push({ ...baseLayer('AI colour', { x: 0, y: 0, w: doc.canvas.width, h: doc.canvas.height }), type: 'fill', color: op.color, regionId: null });
          changes.push(`Whole design filled with ${op.color}`);
        } else {
          for (const f of faces) {
            layers.push({ ...baseLayer(`AI · ${regionLabel(f, doc.clothingType)}`, f), type: 'fill', color: op.color, regionId: f.id });
          }
          changes.push(`${targetRect(doc, op.target).label} filled with ${op.color}`);
        }
        changed = true;
        return;
      }
      case 'addPattern': {
        const t = targetRect(doc, op.target);
        layers.push({
          ...baseLayer(`AI ${op.pattern}`, t.rect),
          type: 'pattern',
          pattern: op.pattern,
          color: op.color,
          background: op.background,
          size: op.size,
          angle: op.angle,
          clipRegionId: op.target.startsWith('part-') || op.target === 'canvas' ? null : op.target,
        });
        changed = true;
        changes.push(`Added ${op.pattern} on ${t.label.toLowerCase()}`);
        return;
      }
      case 'addGradient': {
        const t = targetRect(doc, op.target);
        layers.push({ ...baseLayer('AI gradient', t.rect), type: 'gradient', kind: op.kind, from: op.from, to: op.to, angle: op.angle });
        changed = true;
        changes.push(`Added a gradient on ${t.label.toLowerCase()}`);
        return;
      }
      case 'addText': {
        const t = targetRect(doc, op.target);
        // Shrink the font until the (estimated) text fits the part, so it never spills onto other faces.
        const lineWidth = (size: number) => op.text.length * size * 0.6 + size * 0.2;
        let size = op.size;
        while (size > 8 && (lineWidth(size) > t.rect.w * 0.95 || size * 1.2 > t.rect.h * 0.95)) size -= 1;
        const w = Math.min(t.rect.w, Math.ceil(lineWidth(size)));
        const h = Math.ceil(size * 1.2);
        const box = { x: t.rect.x + (t.rect.w - w) / 2, y: t.rect.y + (t.rect.h - h) / 2, w, h };
        layers.push({ ...baseLayer(op.text, box), type: 'text', text: op.text, fontFamily: 'sans', fontSize: size, fontWeight: 700, color: op.color, align: 'center' });
        changed = true;
        changes.push(`Added text “${op.text}” on ${t.label.toLowerCase()}`);
        return;
      }
      case 'addShape': {
        const t = targetRect(doc, op.target);
        const side = Math.max(4, Math.round(Math.min(t.rect.w, t.rect.h) * op.scale));
        const box = { x: t.rect.x + (t.rect.w - side) / 2, y: t.rect.y + (t.rect.h - side) / 2, w: side, h: side };
        layers.push({ ...baseLayer(`AI ${op.shape}`, box), type: 'shape', shape: op.shape, fill: op.color, stroke: null, strokeWidth: 4 });
        changed = true;
        changes.push(`Added a ${op.shape === 'ellipse' ? 'circle' : op.shape === 'rect' ? 'box' : op.shape} on ${t.label.toLowerCase()}`);
        return;
      }
      case 'removeLayer':
      case 'simplify': {
        const ids = op.op === 'removeLayer' ? [op.layerId] : op.removeLayerIds;
        for (const id of ids) {
          const l = find(id);
          if (!l) continue;
          if (l.locked) {
            changes.push(`Kept ${named(id)}: it’s locked.`);
            continue;
          }
          changes.push(`Removed ${named(id)}`);
          layers = layers.filter((x) => x.id !== id);
          changed = true;
        }
        return;
      }
      case 'setLayerVisibility': {
        const l = find(op.layerId);
        if (!l || l.visible === op.visible) return;
        layers = layers.map((x) => (x.id === l.id ? { ...x, visible: op.visible } : x));
        changed = true;
        changes.push(`${op.visible ? 'Showed' : 'Hid'} ${named(l.id)}`);
        return;
      }
      case 'moveLayer': {
        const idx = layers.findIndex((l) => l.id === op.layerId);
        if (idx < 0) return;
        const [l] = layers.splice(idx, 1) as [Layer];
        const to = op.to === 'top' ? layers.length : op.to === 'bottom' ? 0 : op.to === 'up' ? Math.min(layers.length, idx + 1) : Math.max(0, idx - 1);
        layers.splice(to, 0, l);
        if (to !== idx) changed = true;
        changes.push(`Moved “${l.name}” ${op.to === 'top' ? 'to the top' : op.to === 'bottom' ? 'to the bottom' : op.to}`);
        return;
      }
      case 'createMatchingProject':
        matching = { clothingType: op.clothingType, style: op.style };
        changes.push(`Suggests matching ${CLOTHING_NAMES[op.clothingType]} in the same colours`);
        return;
    }
  };

  for (const op of plan.ops) apply(op);
  return { layers, background, changes, matching, changed };
}
