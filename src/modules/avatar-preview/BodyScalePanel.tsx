import { clampScale, ignoredScales, percent, SCALE_KEYS, SCALE_LABELS, SCALE_PRESETS, SCALE_RANGES, type AvatarScales } from './avatarScales';
import type { RigType } from './rig';

const HINTS: Record<keyof AvatarScales, string> = {
  height: 'Roblox allows 90–105 %.',
  width: 'Roblox allows 70–100 %.',
  head: 'Roblox allows 95–100 %.',
  proportion: 'Wide (0 %) to narrow (100 %). Only works when Body Type is above 0 %.',
  bodyType: 'Classic shape (0 %) to taller, slimmer Rthro-style (100 %).',
};

/**
 * The "Body" controls of the 3D preview: Roblox's avatar body sliders (verified ranges, see avatarScales.ts) and
 * common presets. R6 ignores all of them, and the panel says so.
 */
export function BodyScalePanel({ rig, scales, onChange, onUseR15 }: { rig: RigType; scales: AvatarScales; onChange: (s: AvatarScales) => void; onUseR15: () => void }) {
  const ignored = new Set(ignoredScales(rig));
  const active = SCALE_PRESETS.find((p) => SCALE_KEYS.every((k) => p.scales[k] === scales[k]));
  return (
    <section className="af-preview-body" aria-labelledby="af-preview-body-title">
      <h3 id="af-preview-body-title" className="af-preview-body-title">
        Body shape
      </h3>
      <p className="small muted">See how your clothing looks on the body shapes players actually use. Ranges are Roblox’s own avatar limits.</p>
      {rig === 'R6' && (
        <p className="small af-preview-note" role="note">
          Classic (R6) bodies ignore Height, Width, Head, Proportions and Body Type: in Roblox, body scaling only works on R15.{' '}
          <button type="button" className="af-chip" onClick={onUseR15}>
            Switch to R15
          </button>
        </p>
      )}
      <div className="af-chips" role="group" aria-label="Body presets">
        {SCALE_PRESETS.map((p) => (
          <button key={p.id} type="button" className="af-chip" aria-pressed={active?.id === p.id} title={p.note} onClick={() => onChange({ ...p.scales })}>
            {p.label}
          </button>
        ))}
      </div>
      {active && <p className="small muted">{active.note}</p>}
      {SCALE_KEYS.map((k) => {
        const r = SCALE_RANGES[k];
        const off = ignored.has(k) || (k === 'proportion' && scales.bodyType === 0);
        return (
          <label key={k} className="af-preview-slider">
            <span className="af-preview-slider-head">
              <span>{SCALE_LABELS[k]}</span>
              <span className="small muted">
                {percent(scales[k])}
                {ignored.has(k) ? ' · ignored on R6' : ''}
              </span>
            </span>
            <input
              type="range"
              min={r.min}
              max={r.max}
              step={r.step}
              value={scales[k]}
              aria-describedby={`af-scale-${k}`}
              disabled={ignored.has(k)}
              onChange={(e) => onChange({ ...scales, [k]: clampScale(k, Number(e.target.value)) })}
            />
            <span id={`af-scale-${k}`} className={`small muted${off ? ' af-preview-off' : ''}`}>
              {HINTS[k]}
            </span>
          </label>
        );
      })}
      <p className="small muted">
        AvatarForge stretches the blocky body to show the shape. Roblox uses differently shaped meshes for Body Type and Proportions, so the
        real look can differ. Classic clothing stretches with each body part here.
      </p>
    </section>
  );
}
