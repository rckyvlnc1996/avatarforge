import { useEffect, useRef, useState } from 'react';
import { CLOTHING_TYPES } from '../core/clothing';
import type { Palette } from '../core/palette';
import { navigate, useRoute } from '../shared/router';
import { BottomSheet, Button, EmptyState, useToast } from '../shared/ui';
import { filterTemplates, getTemplate, STARTER_TEMPLATES, styleLabel, TEMPLATE_STYLES, type StarterTemplate, type TemplateStyle } from './library';
import { loadTemplatePreview, peekTemplatePreview, previewCacheKey } from './preview';
import { filterSets, getSet, SETS, setTemplates, type OutfitSet } from './sets';
import { createProjectFromTemplate, createProjectsFromSet } from './useTemplate';
import { SetAvatarThumb } from '../avatar-preview/AvatarThumb';
import './templates.css';

/** The library's tabs: Shirts, Pants, Sets (shirt + pants) and T-shirt graphics (a separate Roblox type). */
export type TemplateTab = 'shirt' | 'pants' | 'set' | 'tshirt';
export const TEMPLATE_TABS: { id: TemplateTab; label: string }[] = [
  { id: 'shirt', label: 'Shirts' },
  { id: 'pants', label: 'Pants' },
  { id: 'set', label: 'Sets' },
  { id: 'tshirt', label: 'T-shirt graphics' },
];
const isTab = (v: string | null): v is TemplateTab => TEMPLATE_TABS.some((t) => t.id === v);

/** What a tab lists: starters of one clothing type, or outfit sets. */
export function tabItems(tab: TemplateTab, style: TemplateStyle | 'all' | 'new'): StarterTemplate[] | OutfitSet[] {
  return tab === 'set' ? filterSets(SETS, style) : filterTemplates(STARTER_TEMPLATES, tab, style);
}

/**
 * Thumbnail URL for a template, loaded once the element is near the viewport. Rendering happens off the React
 * render path, one card per idle slice (see preview.ts); pending work is cancelled when the card unmounts.
 * `undefined` while loading, `null` when it can't be drawn.
 */
function useTemplatePreview(tpl: StarterTemplate, palette: Partial<Palette> | undefined, ref: React.RefObject<HTMLElement | null>) {
  const key = previewCacheKey(tpl, palette);
  const [state, setState] = useState<{ key: string; url: string | null } | null>(() => {
    const hit = peekTemplatePreview(tpl, palette);
    return hit ? { key, url: hit } : null;
  });
  const args = useRef({ tpl, palette });
  useEffect(() => {
    args.current = { tpl, palette };
  });

  useEffect(() => {
    if (state?.key === key) return;
    const ctrl = new AbortController();
    const load = () => {
      const { tpl: t, palette: p } = args.current;
      loadTemplatePreview(t, p, ctrl.signal).then(
        (url) => !ctrl.signal.aborted && setState({ key, url }),
        (err: unknown) => {
          if (ctrl.signal.aborted) return;
          // Another card sharing this render was cancelled: try again for this one.
          if (err instanceof Error && err.name === 'AbortError') load();
          else setState({ key, url: null });
        },
      );
    };
    const el = ref.current;
    let observer: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer?.disconnect();
            load();
          }
        },
        { rootMargin: '200px' },
      );
      observer.observe(el);
    } else load();
    return () => {
      ctrl.abort();
      observer?.disconnect();
    };
    // `state` is deliberately left out: it only changes as a result of this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ref]);

  return state?.key === key ? state.url : undefined;
}

/** Template preview image (rendered on the phone from the template's layers), a skeleton while it loads, and a text fallback. */
export function TemplateThumb({ tpl, palette }: { tpl: StarterTemplate; palette?: Partial<Palette> }) {
  const ref = useRef<HTMLDivElement>(null);
  const url = useTemplatePreview(tpl, palette, ref);
  const info = CLOTHING_TYPES[tpl.clothingType];
  return (
    <div
      ref={ref}
      className={`af-thumb${tpl.clothingType === 'tshirt' ? ' af-thumb--transparent' : ''}${url === undefined ? ' af-thumb--loading' : ''}`}
      style={{ aspectRatio: `${info.width} / ${info.height}` }}
      aria-hidden="true"
    >
      {url ? (
        <img className="af-thumb-img" src={url} alt="" decoding="async" />
      ) : url === null ? (
        <span className="af-thumb-label">{info.label.replace('Classic ', '')}</span>
      ) : null}
    </div>
  );
}

export function TemplateCard({ tpl, onOpen }: { tpl: StarterTemplate; onOpen: (tpl: StarterTemplate) => void }) {
  return (
    // No aria-label: the visible name and meta form the accessible name (WCAG 2.5.3 Label in Name), then hidden extras.
    <button type="button" className="af-template-card" onClick={() => onOpen(tpl)}>
      <span className="af-template-thumb-wrap" aria-hidden="true">
        <TemplateThumb tpl={tpl} />
        {tpl.isNew && <span className="af-template-new">New</span>}
      </span>
      <span className="af-template-name">{tpl.name}</span>
      {' '}
      <span className="af-template-meta">
        {styleLabel(tpl.style)} · {CLOTHING_TYPES[tpl.clothingType].label.replace('Classic ', '')}
      </span>
      {tpl.isNew && <span className="visually-hidden">, new</span>}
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

/** Flat fallback for a set: the shirt and the pants (in the shirt's colours) side by side. */
function SetFlat({ set }: { set: OutfitSet }) {
  const parts = setTemplates(set);
  if (!parts) return null;
  return (
    <span className="af-set-flat">
      <TemplateThumb tpl={parts.shirt} />
      <TemplateThumb tpl={parts.pants} palette={parts.shirt.palette} />
    </span>
  );
}

export function SetCard({ set, onOpen }: { set: OutfitSet; onOpen: (set: OutfitSet) => void }) {
  const parts = setTemplates(set);
  if (!parts) return null;
  return (
    // Name = the visible text first (WCAG 2.5.3), then which shirt and pants the set makes.
    <button type="button" className="af-template-card" onClick={() => onOpen(set)}>
      <span className="af-template-thumb-wrap" aria-hidden="true">
        <SetAvatarThumb setId={set.id} fallback={<SetFlat set={set} />} className="af-set-thumb" />
        {set.isNew && <span className="af-template-new">New</span>}
      </span>
      <span className="af-template-name">{parts.shirt.name}</span>
      {' '}
      <span className="af-template-meta">
        {styleLabel(set.style)} · Shirt + Pants
      </span>
      <span className="visually-hidden">
        , {set.name}: {parts.shirt.name} shirt + {parts.pants.name} pants{set.isNew ? ', new' : ''}
      </span>
    </button>
  );
}

/** Details + "Use this set": creates the shirt and the pants (same colours), linked as an outfit, and opens the shirt. */
export function SetDetailSheet({ set, onClose }: { set: OutfitSet | null; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const parts = set ? setTemplates(set) : undefined;
  const use = async () => {
    if (!set) return;
    setBusy(true);
    try {
      const { shirt } = await createProjectsFromSet(set);
      toast.show('Set created: shirt + pants');
      navigate(`/edit/${shirt.id}`);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t create this set.', 'error');
      setBusy(false);
    }
  };
  return (
    <BottomSheet open={set !== null} onClose={() => !busy && onClose()} title={set?.name ?? 'Set'}>
      {set && parts && (
        <div className="stack">
          <div className="af-template-hero">
            <SetFlat set={set} />
          </div>
          <p style={{ margin: 0 }}>
            <strong>{parts.shirt.name}</strong> shirt + <strong>{parts.pants.name}</strong> pants, in the same colours. You get two projects, linked as one
            outfit; switch between them from the editor.
          </p>
          <div className="row" style={{ gap: 'var(--space-2)' }}>
            <span className="af-badge">Shirt + Pants</span>
            <span className="af-badge">{styleLabel(set.style)}</span>
            <span className="af-badge">Free</span>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            By {parts.shirt.creator}. {parts.shirt.license}
          </p>
          <Button block size="lg" onClick={() => void use()} disabled={busy}>
            {busy ? 'Creating…' : 'Use this set'}
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}

export function TemplatesScreen() {
  const route = useRoute();
  const rawType = route.query.get('type');
  const type: TemplateTab = isTab(rawType) ? rawType : 'shirt';
  const rawStyle = route.query.get('style');
  const style: TemplateStyle | 'all' | 'new' =
    rawStyle === 'new' ? 'new' : TEMPLATE_STYLES.some((s) => s.id === rawStyle) ? (rawStyle as TemplateStyle) : 'all';
  const openId = route.query.get('open') ?? '';
  const open = getTemplate(openId) ?? null;
  const openSet = getSet(openId) ?? null;

  const setQuery = (next: { type?: string; style?: string; open?: string | null }) => {
    const q = new URLSearchParams();
    const t = next.type ?? type;
    const s = next.style ?? style;
    if (t !== 'shirt') q.set('type', t);
    if (s !== 'all') q.set('style', s);
    const o = next.open === undefined ? (open?.id ?? openSet?.id) : next.open;
    if (o) q.set('open', o);
    const qs = q.toString();
    navigate(`/templates${qs ? `?${qs}` : ''}`, { replace: true });
  };

  const forType: { style: TemplateStyle; isNew?: boolean }[] = tabItems(type, 'all');
  const styles = TEMPLATE_STYLES.filter((s) => forType.some((tpl) => tpl.style === s.id));
  const shown = tabItems(type, style);

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Templates</h1>
      </header>
      <p className="muted">
        {type === 'set'
          ? 'A shirt and its matching pants. You get both as projects in the same colours.'
          : type === 'tshirt'
            ? 'T-shirt graphics are square pictures shown on the chest, worn over any shirt.'
            : 'Pick a starter design, then make it yours. Everything stays editable.'}
      </p>
      <div className="af-chips" role="group" aria-label="Clothing type">
        {TEMPLATE_TABS.map((c) => (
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
          {type === 'set'
            ? (shown as OutfitSet[]).map((set) => <SetCard key={set.id} set={set} onOpen={(x) => setQuery({ open: x.id })} />)
            : (shown as StarterTemplate[]).map((tpl) => <TemplateCard key={tpl.id} tpl={tpl} onOpen={(x) => setQuery({ open: x.id })} />)}
        </div>
      )}
      <TemplateDetailSheet tpl={open} onClose={() => setQuery({ open: null })} />
      <SetDetailSheet set={openSet} onClose={() => setQuery({ open: null })} />
    </main>
  );
}
