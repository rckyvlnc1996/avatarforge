import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest globals are off, so Testing Library can't register its automatic cleanup.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
