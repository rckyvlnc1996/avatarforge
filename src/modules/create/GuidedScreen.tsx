import { useMemo, useState } from 'react';
import { CLOTHING_TYPES, type ClothingType } from '../core/clothing';
import { PALETTE_PRESETS, ROLE_LABELS, type Palette } from '../core/palette';
import { navigate } from '../shared/router';
import { Button, CardButton, useToast } from '../shared/ui';
import { filterTemplates, STARTER_TEMPLATES, styleLabel, TEMPLATE_STYLES, type StarterTemplate, type TemplateStyle } from '../templates/library';
import { filterSets, SETS, setTemplates, type OutfitSet } from '../templates/sets';
import { TemplateThumb } from '../templates/TemplatesScreen';
import { createProjectFromTemplate, createProjectsFromSet } from '../templates/useTemplate';

/**
 * Guided Mode (spec §5): clothing type → style → colours → starter design → editor (Guided, colours step open).
 * Uses the same template library and project format as everything else.
 */
type Step = 'type' | 'style' | 'colors' | 'starter';
const STEPS: Step[] = ['type', 'style', 'colors', 'starter'];
const STEP_TITLES: Record<Step, string> = {
  type: 'What do you want to make?',
  style: 'Pick a style',
  colors: 'Choose your colours',
  starter: 'Pick a starting design',
};
const ICON: Record<ClothingType, string> = { tshirt: '👕', shirt: '🧥', pants: '👖' };
/** Shirt and Pants first; the T-shirt (a square chest picture) last, so it isn't mistaken for a shirt. */
const GUIDED_TYPES: { id: ClothingType | 'set'; icon: string; title: string; text: string }[] = [
  { id: 'shirt', icon: ICON.shirt, title: 'Shirt', text: CLOTHING_TYPES.shirt.description },
  { id: 'pants', icon: ICON.pants, title: 'Pants', text: CLOTHING_TYPES.pants.description },
  { id: 'set', icon: '🧥👖', title: 'Set (Shirt + Pants)', text: 'A shirt and matching pants in the same colours, linked as one outfit.' },
  { id: 'tshirt', icon: ICON.tshirt, title: 'T-shirt graphic', text: 'A square picture shown on the chest, worn over any shirt.' },
];

/** Palette choice: a preset, the template's own colours, or the user's custom set. */
type ColorChoice = { kind: 'original' } | { kind: 'preset'; id: string } | { kind: 'custom'; colors: Palette };

export function GuidedScreen() {
  const toast = useToast();
  const [step, setStep] = useState<Step>('type');
  const [type, setType] = useState<ClothingType | 'set' | null>(null);
  const [style, setStyle] = useState<TemplateStyle | 'all'>('all');
  const [choice, setChoice] = useState<ColorChoice>({ kind: 'original' });
  const [custom, setCustom] = useState<Palette>({ primary: '#111827', secondary: '#ffffff', accent: '#8b5cf6' });
  const [busy, setBusy] = useState(false);

  const forType = useMemo(() => (type && type !== 'set' ? filterTemplates(STARTER_TEMPLATES, type, 'all') : []), [type]);
  const sets = type === 'set' ? filterSets(SETS, style) : [];
  const styles = TEMPLATE_STYLES.filter((s) => (type === 'set' ? SETS : forType).some((t) => t.style === s.id));
  const starters = style === 'all' ? forType : filterTemplates(forType, 'all', style);

  const palette: Palette | undefined = useMemo(() => {
    if (choice.kind === 'preset') return PALETTE_PRESETS.find((p) => p.id === choice.id)?.colors;
    if (choice.kind === 'custom') return choice.colors;
    return undefined;
  }, [choice]);

  const index = STEPS.indexOf(step);
  const back = () => (index === 0 ? navigate('/create') : setStep(STEPS[index - 1]!));

  const start = async (tpl: StarterTemplate) => {
    setBusy(true);
    try {
      const doc = await createProjectFromTemplate(tpl, palette);
      navigate(`/edit/${doc.id}?mode=guided&step=colors`);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t start this design.', 'error');
      setBusy(false);
    }
  };

  const startSet = async (set: OutfitSet) => {
    setBusy(true);
    try {
      const { shirt } = await createProjectsFromSet(set, palette);
      toast.show('Set created: shirt + pants');
      navigate(`/edit/${shirt.id}?mode=guided&step=colors`);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t start this set.', 'error');
      setBusy(false);
    }
  };

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back" onClick={back}>
          ←
        </Button>
        <h1 style={{ fontSize: 'var(--text-lg)' }}>{STEP_TITLES[step]}</h1>
      </header>
      <p className="muted small" aria-live="polite">
        Step {index + 1} of {STEPS.length}
      </p>

      {step === 'type' && (
        <div className="stack">
          {GUIDED_TYPES.map((t) => (
            <CardButton
              key={t.id}
              className="af-type-card"
              onClick={() => {
                setType(t.id);
                setStyle('all');
                setStep('style');
              }}
            >
              <span className="af-type-icon" aria-hidden="true">
                {t.icon}
              </span>
              <span>
                <strong>{t.title}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {t.text}
                </span>
              </span>
            </CardButton>
          ))}
        </div>
      )}

      {step === 'style' && (
        <div className="af-guided-grid">
          {[{ id: 'all' as const, label: 'Show me everything' }, ...styles].map((s) => (
            <button
              key={s.id}
              type="button"
              className="af-chip af-guided-choice"
              aria-pressed={style === s.id}
              onClick={() => {
                setStyle(s.id);
                setStep('colors');
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {step === 'colors' && (
        <div className="stack">
          <div className="af-guided-grid" role="group" aria-label="Colour sets">
            <button type="button" className="af-chip af-guided-choice" aria-pressed={choice.kind === 'original'} onClick={() => setChoice({ kind: 'original' })}>
              Keep each design’s own colours
            </button>
            {PALETTE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="af-chip af-guided-choice"
                aria-pressed={choice.kind === 'preset' && choice.id === p.id}
                onClick={() => setChoice({ kind: 'preset', id: p.id })}
              >
                <span className="af-guided-dots" aria-hidden="true">
                  {Object.values(p.colors).map((c) => (
                    <span key={c} style={{ background: c }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
            <button type="button" className="af-chip af-guided-choice" aria-pressed={choice.kind === 'custom'} onClick={() => setChoice({ kind: 'custom', colors: custom })}>
              My own colours
            </button>
          </div>
          {choice.kind === 'custom' && (
            <div className="row" style={{ gap: 'var(--space-4)' }}>
              {(['primary', 'secondary', 'accent'] as const).map((r) => (
                <label key={r} className="af-field" style={{ alignItems: 'center' }}>
                  <span className="small">{ROLE_LABELS[r]}</span>
                  <input
                    type="color"
                    className="af-color-input"
                    value={custom[r]}
                    onChange={(e) => {
                      const next = { ...custom, [r]: e.target.value };
                      setCustom(next);
                      setChoice({ kind: 'custom', colors: next });
                    }}
                  />
                </label>
              ))}
            </div>
          )}
          <Button block size="lg" onClick={() => setStep('starter')}>
            Next: pick a design
          </Button>
        </div>
      )}

      {step === 'starter' && type && (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            {style === 'all' ? 'All styles' : styleLabel(style)} · {type === 'set' ? 'Shirt + Pants' : CLOTHING_TYPES[type].label.replace('Classic ', '')}. Tap one to start. You
            can change everything later.
          </p>
          <div className="af-project-grid">
            {sets.map((set) => {
              const parts = setTemplates(set);
              if (!parts) return null;
              return (
                <button key={set.id} type="button" className="af-template-card" disabled={busy} onClick={() => void startSet(set)} aria-label={`Start with ${set.name}`}>
                  <span className="af-set-flat">
                    <TemplateThumb tpl={parts.shirt} palette={palette} />
                    <TemplateThumb tpl={parts.pants} palette={palette ?? parts.shirt.palette} />
                  </span>
                  <span className="af-template-name">{parts.shirt.name}</span>
                  <span className="af-template-meta">{styleLabel(set.style)} · Shirt + Pants</span>
                </button>
              );
            })}
            {starters.map((tpl) => (
              <button key={tpl.id} type="button" className="af-template-card" disabled={busy} onClick={() => void start(tpl)} aria-label={`Start with ${tpl.name}`}>
                <TemplateThumb tpl={tpl} palette={palette} />
                <span className="af-template-name">{tpl.name}</span>
                <span className="af-template-meta">{styleLabel(tpl.style)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
