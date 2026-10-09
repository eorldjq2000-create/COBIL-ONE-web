import { describe, expect, it } from 'vitest';
import { isServerDownload } from './accessLogScope';

describe('accessLogScope dynamic download route patterns', () => {
  it('identifies dynamic EDI raw download route with valid id as download', () => {
    expect(isServerDownload('GET', '/api/scm/edi/documents/OUT856_abc/raw')).toBe(true);
    expect(isServerDownload('GET', '/api/scm/edi/documents/OUT856-123_test/raw')).toBe(true);
  });

  it('rejects non-GET methods on dynamic EDI raw route', () => {
    expect(isServerDownload('DELETE', '/api/scm/edi/documents/OUT856_abc/raw')).toBe(false);
    expect(isServerDownload('POST', '/api/scm/edi/documents/OUT856_abc/raw')).toBe(false);
    expect(isServerDownload('PUT', '/api/scm/edi/documents/OUT856_abc/raw')).toBe(false);
  });

  it('rejects invalid or malformed path structures', () => {
    expect(isServerDownload('GET', '/api/scm/edi/documents/OUT856_abc/raw/x')).toBe(false);
    expect(isServerDownload('GET', '/api/scm/edi/documents/a/b/raw')).toBe(false);
    expect(isServerDownload('GET', '/api/scm/edi/documents//raw')).toBe(false);
  });

  it('preserves existing static download routes (regression check)', () => {
    expect(isServerDownload('POST', '/api/hr/recruiting/download-sar')).toBe(true);
    expect(isServerDownload('POST', '/api/settings/backups')).toBe(true);
  });

  it('rejects literal [id] placeholder path to ensure only resolved IDs are matched', () => {
    expect(isServerDownload('GET', '/api/scm/edi/documents/[id]/raw')).toBe(false);
  });
});
