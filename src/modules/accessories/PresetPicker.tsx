import { useEffect, useRef, useState } from 'react';
import { BottomSheet, Button } from '../shared/ui';
import { ATTACHMENTS } from './attachments';
import { runChecks } from './limits';
import {
  HAIR_PICKS,
  HAIR_STYLE_TAGS,
  hairPresetsFor,
  isHairPreset,
  PRESET_CATEGORIES,
  presetsInCategory,
  presetUsesGlow,
  type AccessoryPreset,
  type HairFilter,
  type PresetCategory,
} from './presets';
import { presetThumbnail } from './presetThumbs';

/** The studio's own wording for the glow (emissive) upload fee, so the sheet never disagrees with the Checks tab. */
export function glowNote(p: AccessoryPreset): string | null {
  return presetUsesGlow(p) ? (runChecks(p.design).find((c) => c.id === 'emissive')?.detail ?? null) : null;
}

function PresetThumb({ preset }: { preset: AccessoryPreset }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const load = () => void presetThumbnail(preset).then((u) => alive && setUrl(u));
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => {
        alive = false;
      };
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        load();
      }
    });
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [preset]);
  const hair = isHairPreset(preset);
  const hc = preset.design.hairColor;
  const { primary, secondary, accent } = hair ? { primary: hc.root, secondary: '#e0ac69', accent: hc.tip ?? hc.highlight ?? hc.root } : preset.design.palette;
  return (
    <div ref={ref} className="acc-preset-thumb" style={{ background: `linear-gradient(135deg, ${primary}55, ${secondary}44 60%, ${accent}55)` }} aria-hidden="true">
      {url ? (
        <img src={url} alt="" width={96} height={96} />
      ) : (
        <span className="acc-preset-flat">
          <span className="acc-preset-icon">{preset.icon}</span>
          <span>
            {[primary, secondary, accent].map((c, i) => (
              <span key={i} className="acc-dot" style={{ background: c }} />
            ))}
          </span>
        </span>
      )}
    </div>
  );
}

/** Bottom sheet listing the ready-made accessories with category chips. */
export function PresetSheet({
  open,
  title,
  intro,
  onClose,
  onPick,
  closeLabel = 'Close',
}: {
  open: boolean;
  title: string;
  intro: string;
  onClose: () => void;
  onPick: (p: AccessoryPreset) => void;
  closeLabel?: string;
}) {
  const [category, setCategory] = useState<PresetCategory | 'all'>('all');
  const [hairFilter, setHairFilter] = useState<HairFilter>('all');
  const list = category === 'Hair' ? hairPresetsFor(hairFilter) : presetsInCategory(category);
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="stack acc-preset-sheet">
        <p className="muted small" style={{ margin: 0 }}>
          {intro}
        </p>
        <div className="af-chips acc-preset-chips" role="group" aria-label="Preset categories">
          {(['all', ...PRESET_CATEGORIES] as const).map((c) => (
            <button key={c} type="button" className="af-chip" aria-pressed={category === c} onClick={() => setCategory(c)}>
              {c === 'all' ? 'All' : c}
            </button>
          ))}
        </div>
        {category === 'Hair' && (
          <>
            <div className="af-chips acc-preset-chips" role="group" aria-label="Hair styles">
              {(['all', ...HAIR_STYLE_TAGS, 'women', 'men'] as const).map((c) => (
                <button key={c} type="button" className="af-chip" aria-pressed={hairFilter === c} onClick={() => setHairFilter(c)}>
                  {c === 'all' ? 'All hair' : c === 'women' || c === 'men' ? HAIR_PICKS[c] : c}
                </button>
              ))}
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              Picks are just ideas: every hairstyle works on any avatar. Each one is a scalp base plus style parts you can change.
            </p>
          </>
        )}
        {category === 'Aura' && (
          <p className="muted small" style={{ margin: 0 }}>
            Auras are one static glowing shape, the kind of item Roblox’s Marketplace allows. Particle and animated auras are made inside a game instead.
          </p>
        )}
        <ul className="acc-preset-grid" aria-label="Presets">
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" className="acc-preset-card" onClick={() => onPick(p)} aria-label={`${p.name}: ${p.description}`}>
                <PresetThumb preset={p} />
                <span className="acc-preset-text">
                  <strong>{p.name}</strong>
                  <span className="muted small">
                    {ATTACHMENTS[p.design.attachment].label} · {p.design.parts.length} {p.design.parts.length === 1 ? 'part' : 'parts'}
                  </span>
                  {presetUsesGlow(p) && <span className="acc-preset-glow small">Glows: 500 Robux upload fee</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" block onClick={onClose}>
          {closeLabel}
        </Button>
      </div>
    </BottomSheet>
  );
}
