import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth';
import { createProjectDocument } from '../core/schema';
import { CloudStatus } from '../shared/ProjectCard';
import { SyncContext, type SyncApi } from '../shared/syncContext';
import { ToastProvider } from '../shared/ui';
import { CloudCard } from './CloudCard';

function fakeSync(overrides: Partial<SyncApi> = {}): SyncApi {
  return {
    available: true,
    running: false,
    progress: null,
    lastSyncedAt: null,
    lastError: null,
    conflicts: [],
    errorCount: 0,
    projectInfo: () => ({ badge: 'backed-up', error: null }),
    syncNow: vi.fn(async () => undefined),
    resolve: vi.fn(async () => undefined),
    ...overrides,
  };
}

function wrap(api: SyncApi | null, children: ReactNode) {
  return render(
    <AuthProvider config={null}>
      <ToastProvider>
        <SyncContext.Provider value={api}>{children}</SyncContext.Provider>
      </ToastProvider>
    </AuthProvider>,
  );
}

describe('Cloud backup card', () => {
  it('is hidden when there is no account', () => {
    const { container } = wrap(fakeSync({ available: false }), <CloudCard />);
    expect(container.textContent).toBe('');
  });

  it('runs a sync on request and shows progress', () => {
    const api = fakeSync({ running: true, progress: { done: 2, total: 5 } });
    wrap(api, <CloudCard />);
    expect(screen.getByText('Backing up… 2 of 5')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sync now' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows run errors in plain words', () => {
    wrap(fakeSync({ lastError: 'Cloud backup isn’t set up on the server yet (database not deployed).' }), <CloudCard />);
    expect(screen.getByText(/database not deployed/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  });

  it('lets the user choose a version for a conflict', async () => {
    const api = fakeSync({ conflicts: [{ projectId: 'p1', name: 'Flame Shirt', remoteDeleted: false, remoteUpdatedAt: '' }] });
    wrap(api, <CloudCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep both (as two designs)' }));
    await waitFor(() => expect(api.resolve).toHaveBeenCalledWith('p1', 'both'));
  });

  it('offers to keep or delete when the cloud copy was deleted elsewhere', async () => {
    const api = fakeSync({ conflicts: [{ projectId: 'p2', name: 'Old Tee', remoteDeleted: true, remoteUpdatedAt: '' }] });
    wrap(api, <CloudCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    expect(await screen.findByRole('button', { name: 'Keep it (back it up again)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Keep both/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete it here too' }));
    await waitFor(() => expect(api.resolve).toHaveBeenCalledWith('p2', 'cloud'));
  });
});

describe('project card cloud badge', () => {
  const doc = createProjectDocument('shirt', 'Badge');
  it('shows nothing without sync (local mode)', () => {
    const { container } = wrap(null, <CloudStatus doc={doc} />);
    expect(container.textContent).toBe('');
  });
  it('names the status in words, not only colour', () => {
    wrap(fakeSync({ projectInfo: () => ({ badge: 'error', error: 'Couldn’t reach the cloud.' }) }), <CloudStatus doc={doc} />);
    expect(screen.getByText(/Backup failed/)).toBeTruthy();
  });
});
