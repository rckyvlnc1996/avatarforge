import { useEffect, useId, useState, type ReactNode } from 'react';
import { CLOTHING_TYPES } from '../core/clothing';
import { emitAppEvent } from '../core/events';
import { PALETTE_PRESETS, usedRoles } from '../core/palette';
import {
  addToCollection,
  collectionsWith,
  createCollection,
  createVariant,
  discardUnusedPictures,
  outfitMembers,
  PRODUCT_CATEGORIES,
  removeFromCollection,
  storeProductPictures,
  unlinkOutfit,
  variantsOf,
} from '../core/product';
import { LISTING_LIMITS } from '../core/publishing';
import type { ProjectDocument } from '../core/schema';
import { ProjectThumb, SaveIndicator, useAssetUrl } from '../shared/ProjectCard';
import { href, navigate } from '../shared/router';
import { BottomSheet, Button, buttonClass, Card, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectList, useProjectSession, type ProjectSessionApi } from '../shared/useProjects';
import { createMatchingProject, matchingLabel } from './matching';
import { useCollections } from './useCollections';
import './products.css';

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

function Picture({ assetId, label }: { assetId: string; label: string }) {
  const url = useAssetUrl(assetId);
  return <div className="af-product-pic">{url ? <img src={url} alt={label} /> : <Spinner label="Loading picture" />}</div>;
}

function MiniProject({ doc, children }: { doc: ProjectDocument; children?: ReactNode }) {
  return (
    <div className="af-mini-project">
      <a className="af-mini-project-link" href={href(`/product/${doc.id}`)}>
        <ProjectThumb doc={doc} />
        <span>
          <strong>{doc.name}</strong>
          <span className="muted small" style={{ display: 'block' }}>
            {CLOTHING_TYPES[doc.clothingType].label}
          </span>
        </span>
      </a>
      {children}
    </div>
  );
}

/** `#/product/<id>`: get a design ready to sell — listing text, category, pictures, variations, outfit set, collections. */
export function ProductScreen({ id }: { id: string }) {
  const state = useProjectSession(id);
  useEffect(() => {
    emitAppEvent({ type: 'product-opened' });
  }, [id]);
  if (state.status === 'loading') return <Spinner label="Opening product" />;
  if (state.status === 'error') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🧭"
          title="Project not found"
          action={
            <a className="af-btn af-btn--primary" href="#/projects">
              Go to Projects
            </a>
          }
        >
          {state.message}
        </EmptyState>
      </main>
    );
  }
  return <ProductView session={state.data} />;
}

function ProductView({ session }: { session: ProjectSessionApi }) {
  const { doc, update } = session;
  const toast = useToast();
  const list = useProjectList();
  const collections = useCollections();
  const [busy, setBusy] = useState<string | null>(null);
  const [variantSheet, setVariantSheet] = useState(false);
  const [newCollection, setNewCollection] = useState('');
  const nameId = useId();
  const descId = useId();
  const catId = useId();
  const newColId = useId();

  const all = list.status === 'ready' ? list.data : [];
  const original = doc.product.variantOf ? all.find((p) => p.id === doc.product.variantOf) ?? null : null;
  const variants = variantsOf(doc, all);
  const outfit = outfitMembers(doc, all);
  const myCollections = collections.status === 'ready' ? collectionsWith(doc.id, collections.data) : [];
  const canVary = usedRoles(doc.layers).length > 0;
  const listing = doc.publishing.listing;

  /**
   * Runs a slow action while this project stays open for editing. Pending edits are saved first so the action sees
   * them. The session stays live, so the user can keep typing: never reload/replace the document afterwards (that
   * would drop those edits) and never rely on a direct write to this project surviving (autosave writes the session's
   * copy). Instead the action returns the product fields it changed, which are merged in through the session.
   */
  const run = async (key: string, action: () => Promise<Partial<ProjectDocument['product']> | void>, fallback: string) => {
    setBusy(key);
    try {
      await session.flush();
      const patch = await action();
      if (patch && Object.keys(patch).length) {
        update((d) => ({ ...d, product: { ...d.product, ...patch } }));
        await session.flush();
      }
    } catch (e) {
      toast.show(errMsg(e, fallback), 'error');
    } finally {
      setBusy(null);
    }
  };

  const setListing = (field: 'name' | 'description', value: string) => {
    update((d) => ({ ...d, publishing: { ...d.publishing, listing: { ...d.publishing.listing, [field]: value.slice(0, LISTING_LIMITS[field]) } } }));
    emitAppEvent({ type: 'listing-edited' });
  };

  const makePictures = () =>
    run(
      'pictures',
      async () => {
        const { renderProjectFlat } = await import('../avatar-preview/flatten');
        const { renderProductThumbnails } = await import('../avatar-preview/thumbnail');
        const flat = await renderProjectFlat(doc);
        if (!flat) throw new Error('Couldn’t draw this design. Try again.');
        const blobs = await renderProductThumbnails(flat, doc.clothingType, { views: ['front', 'back'], size: 420 });
        const ids = await storeProductPictures(doc, blobs.map((blob) => ({ blob, size: 420 })));
        // Through the session, so a listing edit made while drawing is kept and autosave never writes back the old ids.
        let replaced: string[] = [];
        update((d) => {
          replaced = d.product.pictureAssetIds;
          return { ...d, product: { ...d.product, pictureAssetIds: ids } };
        });
        await session.flush();
        // Only deletes pictures the stored project no longer uses (kept if that save failed and will retry).
        await discardUnusedPictures(doc.id, replaced);
        toast.show('Product pictures saved with this design.');
      },
      'Couldn’t make product pictures.',
    );

  const makeVariant = (presetId: string) => {
    const preset = PALETTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setVariantSheet(false);
    void run(
      'variant',
      async () => {
        const v = await createVariant(doc.id, preset.colors, preset.name);
        toast.show(`“${v.name}” made. It’s a separate design you can edit.`);
      },
      'Couldn’t make the variation.',
    );
  };

  const makeMatching = () =>
    run(
      'matching',
      async () => {
        const m = await createMatchingProject(doc.id);
        toast.show(`“${m.name}” made in the same colours and added to this outfit set.`);
        return { outfitId: m.product.outfitId };
      },
      'Couldn’t make the matching piece.',
    );

  const toggleCollection = (collectionId: string, inside: boolean) =>
    void (inside ? removeFromCollection(collectionId, doc.id) : addToCollection(collectionId, doc.id)).catch((e: unknown) =>
      toast.show(errMsg(e, 'Couldn’t change the collection.'), 'error'),
    );

  const addCollection = async () => {
    try {
      await createCollection(newCollection, [doc.id]);
      setNewCollection('');
    } catch (e) {
      toast.show(errMsg(e, 'Couldn’t make the collection.'), 'error');
    }
  };

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back to project" onClick={() => navigate(`/projects/${doc.id}`)}>
          ←
        </Button>
        <h1 style={{ fontSize: 'var(--text-xl)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Product</h1>
        <SaveIndicator state={session.saveState} error={session.saveError} />
      </header>
      <p className="muted" style={{ marginTop: 0 }}>
        Get <strong>{doc.name}</strong> ready to sell: its listing text, pictures, colour variations and matching pieces. Roblox decides what
        gets approved; this just keeps your items organised.
      </p>

      <div className="stack">
        <Card className="stack">
          <h2 className="af-card-title">Pictures</h2>
          {doc.product.pictureAssetIds.length > 0 ? (
            <div className="af-product-pics">
              {doc.product.pictureAssetIds.map((a, i) => (
                <Picture key={a} assetId={a} label={i === 0 ? 'Front of the avatar wearing the design' : 'Back of the avatar wearing the design'} />
              ))}
            </div>
          ) : (
            <div className="af-product-pics">
              <ProjectThumb doc={doc} />
            </div>
          )}
          <Button variant="secondary" block disabled={busy !== null} onClick={() => void makePictures()} data-tour="product-pictures">
            {busy === 'pictures' ? 'Making pictures…' : doc.product.pictureAssetIds.length ? 'Remake 3D product pictures' : 'Make 3D product pictures'}
          </Button>
          <p className="muted small" style={{ margin: 0 }}>
            Front and back on the 3D avatar, saved with this design. Preview only — Roblox may render clothing slightly differently.
          </p>
        </Card>

        <Card className="stack">
          <h2 className="af-card-title">Listing</h2>
          <div className="af-field">
            <label htmlFor={nameId}>Item name</label>
            <input id={nameId} className="af-input" value={listing.name} maxLength={LISTING_LIMITS.name} onChange={(e) => setListing('name', e.target.value)} placeholder={doc.name} />
            <span className="muted small">
              {listing.name.length}/{LISTING_LIMITS.name} (AvatarForge suggestion)
            </span>
          </div>
          <div className="af-field">
            <label htmlFor={descId}>Item description</label>
            <textarea
              id={descId}
              className="af-textarea"
              value={listing.description}
              maxLength={LISTING_LIMITS.description}
              onChange={(e) => setListing('description', e.target.value)}
              placeholder="What makes this item special?"
            />
            <span className="muted small">
              {listing.description.length}/{LISTING_LIMITS.description}
            </span>
          </div>
          <div className="af-field">
            <label htmlFor={catId}>Category</label>
            <select
              id={catId}
              className="af-input"
              value={doc.product.category ?? ''}
              onChange={(e) => update((d) => ({ ...d, product: { ...d.product, category: e.target.value || null } }))}
            >
              <option value="">Choose a category</option>
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <span className="muted small">For organising your items in AvatarForge. Roblox’s own categories are chosen when you upload.</span>
          </div>
          <a className={buttonClass({ variant: 'secondary', block: true })} href={href(`/publish/${doc.id}`)}>
            Open the Publishing Assistant
          </a>
        </Card>

        <Card className="stack">
          <h2 className="af-card-title">Colour variations</h2>
          {original && (
            <p className="small" style={{ margin: 0 }}>
              This is the <strong>{doc.product.variantName ?? 'colour'}</strong> version of <a href={href(`/product/${original.id}`)}>{original.name}</a>.
            </p>
          )}
          {variants.length > 0 && (
            <div className="stack">
              {variants.map((v) => (
                <MiniProject key={v.id} doc={v} />
              ))}
            </div>
          )}
          {canVary ? (
            <Button variant="secondary" block disabled={busy !== null} onClick={() => setVariantSheet(true)} data-tour="product-variant">
              {busy === 'variant' ? 'Making variation…' : '+ Make a colour variation'}
            </Button>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              Variations change a design’s colour groups. This design has none (it wasn’t made from a template or in Guided mode), so make a
              copy and recolour it in the editor instead.
            </p>
          )}
        </Card>

        <Card className="stack">
          <h2 className="af-card-title">Outfit set</h2>
          {outfit.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              Not part of an outfit yet. Make {matchingLabel(doc.clothingType)} in the same colours and style.
            </p>
          ) : (
            <div className="stack">
              {outfit.map((m) => (
                <MiniProject key={m.id} doc={m}>
                  <Button variant="secondary" onClick={() => navigate(`/preview/${doc.id}?with=${m.id}`)} data-tour="product-wear">
                    Wear together
                  </Button>
                </MiniProject>
              ))}
            </div>
          )}
          <Button block disabled={busy !== null} onClick={() => void makeMatching()} data-tour="product-matching">
            {busy === 'matching' ? 'Making…' : `+ Create ${matchingLabel(doc.clothingType)}`}
          </Button>
          {outfit.length > 0 && (
            <Button variant="ghost" block disabled={busy !== null} onClick={() => void run('unlink', async () => {
                    await unlinkOutfit(doc.id);
                    return { outfitId: null };
                  },
'Couldn’t leave the outfit set.')}>
              Remove this design from the outfit set
            </Button>
          )}
        </Card>

        <Card className="stack">
          <h2 className="af-card-title">Collections</h2>
          {collections.status === 'ready' && collections.data.length > 0 && (
            <div className="af-chips" role="group" aria-label="Collections this design is in">
              {collections.data.map((c) => {
                const inside = myCollections.some((m) => m.id === c.id);
                return (
                  <button key={c.id} type="button" className="af-chip" aria-pressed={inside} onClick={() => toggleCollection(c.id, inside)}>
                    {inside ? '✓ ' : ''}
                    {c.name}
                  </button>
                );
              })}
            </div>
          )}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void addCollection();
            }}
          >
            <label htmlFor={newColId} className="visually-hidden">
              New collection name
            </label>
            <input id={newColId} className="af-input" placeholder="New collection, e.g. Summer drop" value={newCollection} maxLength={60} onChange={(e) => setNewCollection(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!newCollection.trim()}>
              Add
            </Button>
          </form>
          <a className="small" href={href('/collections')}>
            See all collections
          </a>
        </Card>
      </div>

      <BottomSheet open={variantSheet} onClose={() => setVariantSheet(false)} title="Pick colours for the variation">
        <p className="muted small">A new design is made in these colours. The original stays as it is.</p>
        <div className="af-variant-grid">
          {PALETTE_PRESETS.map((p) => (
            <button key={p.id} type="button" className="af-variant-option" onClick={() => makeVariant(p.id)}>
              <span className="af-variant-swatches" aria-hidden="true">
                <span style={{ background: p.colors.primary }} />
                <span style={{ background: p.colors.secondary }} />
                <span style={{ background: p.colors.accent }} />
              </span>
              {p.name}
            </button>
          ))}
        </div>
      </BottomSheet>
    </main>
  );
}
