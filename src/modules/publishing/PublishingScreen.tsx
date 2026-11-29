import { emitAppEvent } from '../core/events';
import { useEffect, useId, useState } from 'react';
import { CLOTHING_TYPES } from '../core/clothing';
import {
  changedSinceExport,
  CHECKLIST,
  checklistProgress,
  checkListingText,
  LISTING_LIMITS,
  listingReady,
  MAX_NOTE,
  setChecklistItem,
  setStatusByUser,
  STATUS_INFO,
  validateListing,
  type ListingField,
} from '../core/publishing';
import { PUBLISH_STATUSES, type ProjectDocument, type PublishStatus } from '../core/schema';
import { navigate } from '../shared/router';
import { Button, Card, EmptyState, Spinner, useToast } from '../shared/ui';
import { StatusBadge } from '../shared/StatusBadge';
import { useProjectSession, type ProjectSessionApi } from '../shared/useProjects';
import { ROBLOX_FACTS } from './robloxFacts';
import './publishing.css';

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

const external = { target: '_blank', rel: 'noreferrer' } as const;

function BeforeYouStart() {
  return (
    <Card className="stack">
      <h2 className="af-pub-h2">Before you start</h2>
      <ul className="af-pub-facts">
        <li>
          <strong>You upload it yourself on Roblox.</strong> AvatarForge prepares the file and text; it can’t upload for you, and it never asks for your
          Roblox password or cookies.
        </li>
        <li>
          <strong>Roblox decides who can upload.</strong> For example, Roblox currently asks for ID verification or a linked parent account.{' '}
          <a href={ROBLOX_FACTS.creatorRequirementsUrl} {...external}>
            Creator requirements
          </a>
        </li>
        <li>
          <strong>Roblox charges an upload fee.</strong> Currently {ROBLOX_FACTS.uploadFee} (checked {ROBLOX_FACTS.verifiedOn}), usually not refunded if
          the item is rejected.{' '}
          <a href={ROBLOX_FACTS.feesUrl} {...external}>
            Check the current fee
          </a>
        </li>
        <li>
          <strong>Roblox reviews every item</strong> and decides whether it’s approved and can go on sale.
        </li>
        <li>
          <strong>Your sales are yours.</strong> AvatarForge doesn’t take a cut of your Roblox sales and can’t see them.
        </li>
      </ul>
    </Card>
  );
}

function ListingField({
  field,
  label,
  value,
  multiline,
  onChange,
}: {
  field: ListingField;
  label: string;
  value: string;
  multiline?: boolean;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const toast = useToast();
  const issues = checkListingText(field, value);
  const limit = LISTING_LIMITS[field];
  const Input = multiline ? 'textarea' : 'input';
  return (
    <div className="af-field">
      <label htmlFor={id}>{label}</label>
      <Input
        id={id}
        className="af-input"
        value={value}
        rows={multiline ? 4 : undefined}
        maxLength={limit * 4}
        onChange={(e: { target: { value: string } }) => onChange(e.target.value)}
      />
      <div className="af-pub-fieldbar">
        <span className={`small ${value.length > limit ? 'af-pub-over' : 'muted'}`} aria-live="polite">
          {value.length} / {limit}
        </span>
        <Button
          variant="ghost"
          disabled={!value.trim()}
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={() => void copyText(value).then((ok) => toast.show(ok ? `${label} copied.` : 'Couldn’t copy. Select the text and copy it instead.', ok ? undefined : 'error'))}
        >
          📋 Copy
        </Button>
      </div>
      {issues.map((i) => (
        <p key={i.message} className="af-pub-warn small" role="note">
          ! {i.message}
        </p>
      ))}
    </div>
  );
}

function StatusUpdater({ doc, onSet }: { doc: ProjectDocument; onSet: (status: PublishStatus, note: string) => void }) {
  const selectId = useId();
  const noteId = useId();
  const [status, setStatus] = useState<PublishStatus>(doc.metadata.publishStatus);
  const [note, setNote] = useState('');
  return (
    <div className="stack">
      <div className="af-field">
        <label htmlFor={selectId}>Update the status</label>
        <select id={selectId} className="af-input" value={status} onChange={(e) => setStatus(e.target.value as PublishStatus)}>
          {PUBLISH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_INFO[s].label}
              {STATUS_INFO[s].robloxSide ? ' (on Roblox)' : ''}
            </option>
          ))}
        </select>
        <span className="muted small">{STATUS_INFO[status].hint}</span>
      </div>
      <div className="af-field">
        <label htmlFor={noteId}>Note (optional, e.g. why Roblox rejected it)</label>
        <input id={noteId} className="af-input" value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button
        variant="secondary"
        disabled={status === doc.metadata.publishStatus && !note.trim()}
        onClick={() => {
          onSet(status, note);
          setNote('');
        }}
      >
        Save status
      </Button>
    </div>
  );
}

function History({ doc }: { doc: ProjectDocument }) {
  const events = [...doc.publishing.history].reverse();
  if (!events.length) return <p className="muted small">No status changes yet.</p>;
  return (
    <ol className="af-history" aria-label="Status history">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`}>
          <StatusBadge status={e.status} /> <span className="muted small">{fmtTime(e.at)}</span>
          <div className="small">{e.source === 'user' ? 'You updated this' : 'Set by AvatarForge'}</div>
          {e.note && <div className="small muted">“{e.note}”</div>}
        </li>
      ))}
    </ol>
  );
}

function Assistant({ session }: { session: ProjectSessionApi }) {
  const toast = useToast();
  const doc = session.doc;
  const info = CLOTHING_TYPES[doc.clothingType];
  const typeName = info.label.replace('Classic ', '');
  const listing = doc.publishing.listing;
  const progress = checklistProgress(doc);
  const stale = changedSinceExport(doc);
  const exported = doc.publishing.exportedAt !== null;

  const setListing = (field: ListingField, value: string) => {
    session.update((d) => ({ ...d, publishing: { ...d.publishing, listing: { ...d.publishing.listing, [field]: value } } }));
    emitAppEvent({ type: 'listing-edited' });
  };
  const tick = (id: string, done: boolean) => {
    session.update((d) => setChecklistItem(d, id, done));
    if (done) emitAppEvent({ type: 'checklist-ticked' });
  };
  useEffect(() => {
    emitAppEvent({ type: 'publish-opened' });
  }, []);

  const fillFromProject = () =>
    session.update((d) => ({
      ...d,
      publishing: {
        ...d.publishing,
        listing: { ...d.publishing.listing, name: d.publishing.listing.name || d.name, description: d.publishing.listing.description || d.description },
      },
    }));

  const canMarkReady = exported && !stale && listingReady(listing);

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back" onClick={() => (history.length > 1 ? history.back() : navigate(`/projects/${doc.id}`))}>
          ←
        </Button>
        <h1 className="af-pub-title">Publish “{doc.name}”</h1>
      </header>

      <div className="stack">
        <Card className="stack">
          <div className="af-pub-statusline">
            <span>Status:</span> <StatusBadge status={doc.metadata.publishStatus} />
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {typeName} · checklist {progress.done} of {progress.total} done
          </p>
          {stale && (
            <p className="af-pub-warn" role="alert" style={{ margin: 0 }}>
              ! The design changed after your last export. Export again so Roblox gets the latest version.
            </p>
          )}
          {!exported && (
            <p className="muted small" style={{ margin: 0 }}>
              Start by exporting a checked PNG file.
            </p>
          )}
          <Button block variant={exported && !stale ? 'secondary' : 'primary'} onClick={() => navigate(`/export/${doc.id}`)}>
            {exported ? (stale ? 'Export again' : 'Open Export (save or share the PNG)') : 'Export a PNG'}
          </Button>
        </Card>

        <BeforeYouStart />

        <Card className="stack">
          <h2 className="af-pub-h2">Name and description</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Write them here, then copy them into Roblox’s upload form. Roblox doesn’t publish length limits for these, so the counters are AvatarForge
            suggestions. The checks below only catch common problems; Roblox’s moderators decide.
          </p>
          {!listing.name && !listing.description && (
            <Button variant="ghost" onClick={fillFromProject}>
              Use the project’s name and description
            </Button>
          )}
          <div data-tour="publish-listing">
            <ListingField field="name" label="Name" value={listing.name} onChange={(v) => setListing('name', v)} />
          </div>
          <ListingField field="description" label="Description" value={listing.description} multiline onChange={(v) => setListing('description', v)} />
          {validateListing(listing)
            .filter((i) => i.level === 'fail')
            .map((i) => (
              <p key={i.message} className="af-form-error">
                {i.message}
              </p>
            ))}
          <ListingField field="priceNote" label="Price notes (just for you)" value={listing.priceNote} onChange={(v) => setListing('priceNote', v)} />
          <p className="muted small" style={{ margin: 0 }}>
            You set the price on Roblox after upload (Manage → Set a price). Roblox may require extra steps or a membership to sell items.
          </p>
        </Card>

        <Card className="stack">
          <h2 className="af-pub-h2">Submission checklist</h2>
          <ul className="af-pub-checklist" data-tour="publish-checklist">
            {CHECKLIST.map((item) => (
              <li key={item.id}>
                <label className="af-toggle">
                  <input type="checkbox" checked={doc.publishing.checklist[item.id] === true} onChange={(e) => tick(item.id, e.target.checked)} />
                  <span>
                    {item.label}
                    {item.optional ? ' (optional)' : ''}
                    {item.id === 'asset-type' ? `: ${typeName}` : ''}
                    <span className="muted small" style={{ display: 'block' }}>
                      {item.detail}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {doc.metadata.publishStatus !== 'ready-for-submission' && BEFORE_READY.includes(doc.metadata.publishStatus) && (
            <>
              <Button
                variant="secondary"
                disabled={!canMarkReady}
                onClick={() => {
                  session.update((d) => setStatusByUser(d, 'ready-for-submission'));
                  toast.show('Marked as ready for submission.');
                }}
              >
                Mark as ready for submission
              </Button>
              {!canMarkReady && (
                <p className="muted small" style={{ margin: 0 }}>
                  Needs an up-to-date export and a name first.
                </p>
              )}
            </>
          )}
        </Card>

        <Card className="stack">
          <h2 className="af-pub-h2">Upload on Roblox</h2>
          <p className="small" style={{ margin: 0 }}>
            Roblox’s current steps: {ROBLOX_FACTS.uploadPath}, set Asset Type to <strong>{typeName}</strong>, pick your PNG, add the name and
            description, then Upload.
          </p>
          <p className="muted small" style={{ margin: 0 }}>
            AvatarForge doesn’t keep exported files. In the upload box, choose the PNG you saved (usually in Downloads). If you don’t have it any more,
            export it again.
          </p>
          <a
            className="af-btn af-btn--primary af-btn--block"
            href={ROBLOX_FACTS.creatorDashboardUrl}
            data-tour="publish-dashboard"
            onClick={() => emitAppEvent({ type: 'dashboard-opened' })}
            {...external}
          >
            Open Roblox Creator Dashboard ↗
          </a>
          <a className="small" href={ROBLOX_FACTS.classicClothingDocsUrl} {...external}>
            Roblox’s classic clothing guide
          </a>
        </Card>

        <Card className="stack">
          <h2 className="af-pub-h2">Track it</h2>
          <p className="muted small" style={{ margin: 0 }}>
            AvatarForge can’t see your items on Roblox. After you upload, update the status here yourself (check moderation in Creator Dashboard → Avatar
            Items → Classics → Configure).
          </p>
          <StatusUpdater
            key={doc.metadata.publishStatus}
            doc={doc}
            onSet={(status, note) => {
              session.update((d) => setStatusByUser(d, status, note));
              toast.show('Status saved.');
            }}
          />
          <h3 className="af-pub-h3">History</h3>
          <History doc={doc} />
        </Card>

        <Card className="stack">
          <h2 className="af-pub-h2">Automatic upload</h2>
          <p className="small" style={{ margin: 0 }}>
            Roblox’s Open Cloud API currently lists uploads for {ROBLOX_FACTS.openCloudUploadTypes.join(', ')}. Classic T-shirts, Shirts and Pants aren’t
            on that list (checked {ROBLOX_FACTS.verifiedOn}), so uploading them is done by you in Creator Dashboard.
          </p>
          <a className="small" href={ROBLOX_FACTS.openCloudAssetsUrl} {...external}>
            Open Cloud Assets API
          </a>
        </Card>
      </div>
    </main>
  );
}

/** Statuses where "Mark as ready for submission" makes sense (not yet on Roblox). */
const BEFORE_READY: PublishStatus[] = ['draft', 'editing', 'ready-for-export', 'exported'];

/** `#/publish/<id>`: guide one project from export to a Roblox submission, with honest, user-set statuses. */
export function PublishingScreen({ id }: { id: string }) {
  const session = useProjectSession(id);
  if (session.status === 'loading') return <Spinner label="Opening project" />;
  if (session.status === 'error') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🗂️"
          title="Project not found"
          action={
            <Button variant="primary" onClick={() => navigate('/projects')}>
              Back to projects
            </Button>
          }
        >
          {session.message}
        </EmptyState>
      </main>
    );
  }
  return <Assistant session={session.data} />;
}
