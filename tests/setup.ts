import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { resetDatabaseForTests } from '../src/modules/core/storage';

// Vitest globals are off, so Testing Library can't register its automatic cleanup.
afterEach(async () => {
  cleanup();
  localStorage.clear();
  window.location.hash = '';
  await resetDatabaseForTests();
});
