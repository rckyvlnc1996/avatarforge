import type { ClothingType } from '../core/clothing';
import type { FitMode } from '../core/schema';
import { BottomSheet, Button } from '../shared/ui';
import { clipTargets, faceShortLabel, getRegion } from '../templates/geometry';

/**
 * "Image in a part": pick a template part (tap it on the mini map or in the list), choose Fit or Fill, then pick a
 * photo. The image is clipped to that part and stays a normal, editable image layer.
 */
export function PartImageSheet(props: {
  open: boolean;
  onClose: () => void;
  clothing: ClothingType;
  canvas: { width: number; height: number };
  partId: string;
  onPart: (id: string) => void;
  fitMode: FitMode;
  onFitMode: (m: FitMode) => void;
  onPick: (source: 'image' | 'camera') => void;
  title?: string;
}) {
  const targets = clipTargets(props.clothing, props.canvas);
  const current = targets.find((t) => t.id === props.partId) ?? targets[0]!;
  const classic = targets.length > 1;
  return (
    <BottomSheet open={props.open} onClose={props.onClose} title={props.title ?? 'Add an image to a part'}>
      <div className="stack">
        {classic && (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Tap the part where the image should go.
            </p>
            <div className="af-partmap" style={{ aspectRatio: `${props.canvas.width} / ${props.canvas.height}` }} role="group" aria-label="Template parts">
              {targets.map((t) => {
                const reg = getRegion(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="af-partmap-cell"
                    aria-pressed={t.id === current.id}
                    aria-label={t.label}
                    style={{
                      left: `${(t.rect.x / props.canvas.width) * 100}%`,
                      top: `${(t.rect.y / props.canvas.height) * 100}%`,
                      width: `${(t.rect.w / props.canvas.width) * 100}%`,
                      height: `${(t.rect.h / props.canvas.height) * 100}%`,
                    }}
                    onClick={() => props.onPart(t.id)}
                  >
                    {reg ? faceShortLabel(reg) : ''}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {classic ? (
          <label className="af-field">
            <span>Part</span>
            <select className="af-input" value={current.id} onChange={(e) => props.onPart(e.target.value)}>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p style={{ margin: 0 }}>
            <strong>{current.label}</strong>
          </p>
        )}
        <div className="af-chips" role="radiogroup" aria-label="How the image fills the part">
          <button type="button" role="radio" className="af-chip" aria-checked={props.fitMode === 'fit'} aria-pressed={props.fitMode === 'fit'} onClick={() => props.onFitMode('fit')}>
            Fit: show the whole image
          </button>
          <button type="button" role="radio" className="af-chip" aria-checked={props.fitMode === 'fill'} aria-pressed={props.fitMode === 'fill'} onClick={() => props.onFitMode('fill')}>
            Fill: cover the whole part
          </button>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          The image is never stretched. Anything outside the part is hidden, and you can move or resize it afterwards.
        </p>
        <div className="row">
          <Button onClick={() => props.onPick('image')}>🖼️ Choose a photo</Button>
          <Button variant="secondary" onClick={() => props.onPick('camera')}>
            📷 Take a photo
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
