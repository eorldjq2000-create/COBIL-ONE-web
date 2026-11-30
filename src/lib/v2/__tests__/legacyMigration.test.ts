// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { notifyLegacyResponse } from '../legacyMigration';

describe('notifyLegacyResponse', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fires cobil:legacy-api-unavailable on 410 and 401 for legacy /api/* endpoints', () => {
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener('cobil:legacy-api-unavailable', listener);
    try {
      notifyLegacyResponse('/api/legacy/x', new Response(null, { status: 410 }));
      notifyLegacyResponse('/api/legacy/y', new Response(null, { status: 401 }));
      expect(events).toHaveLength(2);
    } finally {
      window.removeEventListener('cobil:legacy-api-unavailable', listener);
    }
  });

  it('does not fire for /api/v2/* 410 or legacy /api/* 200', () => {
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener('cobil:legacy-api-unavailable', listener);
    try {
      notifyLegacyResponse('/api/v2/r/x', new Response(null, { status: 410 }));
      notifyLegacyResponse('/api/legacy/x', new Response(null, { status: 200 }));
      expect(events).toHaveLength(0);
    } finally {
      window.removeEventListener('cobil:legacy-api-unavailable', listener);
    }
  });
});
