import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { resetDatabaseForTests } from '../src/modules/core/storage';

// Vitest globals are off, so Testing Library can't register its automatic cleanup.
afterEach(async () => {
  cleanup();
  localStorage.clear();
  window.location.hash = '';
  await resetDatabaseForTests();
});

// The owner's phone runs the full suite under heavy load (several workers, ~350 MB free RAM). Screen tests that
// pass alone or in CI sometimes miss Testing Library's 1 s default wait there. Give async queries more room.
configure({ asyncUtilTimeout: 5000 });
