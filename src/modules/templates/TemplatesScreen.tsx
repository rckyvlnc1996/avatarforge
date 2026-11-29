import { useMemo, useState } from 'react';
import { CLOTHING_TYPES, isClothingType, type ClothingType } from '../core/clothing';
import type { Palette } from '../core/palette';
import { navigate, useRoute } from '../shared/router';
import { BottomSheet, Button, EmptyState, useToast } from '../shared/ui';
import { filterTemplates, getTemplate, STARTER_TEMPLATES, styleLabel, TEMPLATE_STYLES, type StarterTemplate, type TemplateStyle } from './library';
import { templatePreviewUrl } from './preview';
import { createProjectFromTemplate } from './useTemplate';
import './templates.css';

const TYPE_CHIPS: { id: ClothingType | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'shirt', label: 'Shirts' },
  { id: 'pants', label: 'Pants' },
  { id: 'tshirt', label: 'T-shirts' },
];

/** Template preview image (rendered on the phone from the template's layers), with a text fallback. */
export function TemplateThumb({ tpl, palette }: { tpl: StarterTemplate; palette?: Partial<Palette> }) {
  const url = useMemo(() => templatePreviewUrl(tpl, palette), [tpl, palette]);
  const info = CLOTHING_TYPES[tpl.clothingType];
  return (
    <div
      className={`af-thumb${tpl.clothingType === 'tshirt' ? ' af-thumb--transparent' : ''}`}
      style={{ aspectRatio: `${info.width} / ${info.height}` }}
      aria-hidden="true"
    >
      {url ? <img className="af-thumb-img" src={url} alt="" /> : <span className="af-thumb-label">{info.label.replace('Classic ', '')}</span>}
    </div>
  );
}

export function TemplateCard({ tpl, onOpen }: { tpl: StarterTemplate; onOpen: (tpl: StarterTemplate) => void }) {
  return (
    <button type="button" className="af-template-card" onClick={() => onOpen(tpl)} aria-label={`${tpl.name}, ${tpl.isNew ? 'new, ' : ''}${styleLabel(tpl.style)} ${CLOTHING_TYPES[tpl.clothingType].label}`}>
      <span className="af-template-thumb-wrap">
        <TemplateThumb tpl={tpl} />
        {tpl.isNew && <span className="af-template-new">New</span>}
      </span>
      <span className="af-template-name">{tpl.name}</span>
      <span className="af-template-meta">
        {styleLabel(tpl.style)} · {CLOTHING_TYPES[tpl.clothingType].label.replace('Classic ', '')}
      </span>
    </button>
  );
}

/** Details + "Use this template". Shared by the Templates screen and Home. */
export function TemplateDetailSheet({ tpl, onClose }: { tpl: StarterTemplate | null; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const use = async () => {
    if (!tpl) return;
    setBusy(true);
    try {
      const doc = await createProjectFromTemplate(tpl);
      navigate(`/edit/${doc.id}`);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t create a project from this template.', 'error');
      setBusy(false);
    }
  };
  return (
    <BottomSheet open={tpl !== null} onClose={() => !busy && onClose()} title={tpl?.name ?? 'Template'}>
      {tpl && (
        <div className="stack">
          <div className="af-template-hero">
            <TemplateThumb tpl={tpl} />
          </div>
          <p style={{ margin: 0 }}>{tpl.description}</p>
          <div className="row" style={{ gap: 'var(--space-2)' }}>
            <span className="af-badge">{CLOTHING_TYPES[tpl.clothingType].label}</span>
            <span className="af-badge">{styleLabel(tpl.style)}</span>
            <span className="af-badge">{tpl.premium ? 'Premium' : 'Free'}</span>
            {tpl.isNew && <span className="af-badge">New</span>}
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            By {tpl.creator}. {tpl.license} Every part stays editable: colours, patterns, shapes and text.
          </p>
          <Button block size="lg" onClick={() => void use()} disabled={busy}>
            {busy ? 'Creating…' : 'Use this template'}
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}

export function TemplatesScreen() {
  const route = useRoute();
  const rawType = route.query.get('type');
  const type: ClothingType | 'all' = rawType && isClothingType(rawType) ? rawType : 'all';
  const rawStyle = route.query.get('style');
  const style: TemplateStyle | 'all' | 'new' =
    rawStyle === 'new' ? 'new' : TEMPLATE_STYLES.some((s) => s.id === rawStyle) ? (rawStyle as TemplateStyle) : 'all';
  const open = getTemplate(route.query.get('open') ?? '') ?? null;

  const setQuery = (next: { type?: string; style?: string; open?: string | null }) => {
    const q = new URLSearchParams();
    const t = next.type ?? type;
    const s = next.style ?? style;
    if (t !== 'all') q.set('type', t);
    if (s !== 'all') q.set('style', s);
    const o = next.open === undefined ? open?.id : next.open;
    if (o) q.set('open', o);
    const qs = q.toString();
    navigate(`/templates${qs ? `?${qs}` : ''}`, { replace: true });
  };

  const forType = filterTemplates(STARTER_TEMPLATES, type, 'all');
  const styles = TEMPLATE_STYLES.filter((s) => forType.some((tpl) => tpl.style === s.id));
  const shown = filterTemplates(forType, 'all', style);

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Templates</h1>
      </header>
      <p className="muted">Pick a starter design, then make it yours. Everything stays editable.</p>
      <div className="af-chips" role="group" aria-label="Clothing type">
        {TYPE_CHIPS.map((c) => (
          <button key={c.id} type="button" className="af-chip" aria-pressed={type === c.id} onClick={() => setQuery({ type: c.id, style: 'all' })}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="af-chips" role="group" aria-label="Style">
        <button type="button" className="af-chip" aria-pressed={style === 'all'} onClick={() => setQuery({ style: 'all' })}>
          All styles
        </button>
        {forType.some((tpl) => tpl.isNew) && (
          <button type="button" className="af-chip" aria-pressed={style === 'new'} onClick={() => setQuery({ style: 'new' })}>
            New
          </button>
        )}
        {styles.map((s) => (
          <button key={s.id} type="button" className="af-chip" aria-pressed={style === s.id} onClick={() => setQuery({ style: s.id })}>
            {s.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState icon="🧵" title="No templates here yet">
          Try another style or clothing type.
        </EmptyState>
      ) : (
        <div className="af-project-grid" style={{ marginTop: 'var(--space-4)' }}>
          {shown.map((tpl) => (
            <TemplateCard key={tpl.id} tpl={tpl} onOpen={(x) => setQuery({ open: x.id })} />
          ))}
        </div>
      )}
      <TemplateDetailSheet tpl={open} onClose={() => setQuery({ open: null })} />
    </main>
  );
}
