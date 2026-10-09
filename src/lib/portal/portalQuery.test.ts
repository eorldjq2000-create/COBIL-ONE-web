import { describe, it, expect } from 'vitest';
import {
  parsePortalQuery,
  validatePortalPathId,
  assertPortalPathId,
  encodeCursor,
  decodeCursor,
  validatePortalDateRange,
  PortalScopeContext,
} from './portalQuery';
import { PortalError } from './portalEmail';

describe('portalQuery (§9-C V1~V8, F12 8, 10, 11)', () => {
  const context: PortalScopeContext = {
    client_id: 'X',
    company_code: 'C1',
    client_name: 'TargetClient',
    uid: 'portal_uid_123',
  };

  describe('query parameters and scope checking (§9-C V1~V5)', () => {
    it('V1: rejects multiple conflicting scope values with 403 SCOPE_MISMATCH', () => {
      expect(() => parsePortalQuery('?client_id=X&client_id=Y', [], context)).toThrow(PortalError);
      try {
        parsePortalQuery('?client_id=X&client_id=Y', [], context);
      } catch (err: unknown) {
        expect((err as PortalError).code).toBe('SCOPE_MISMATCH');
        expect((err as PortalError).status).toBe(403);
      }
    });

    it('V2: allows duplicate identical scope values matching context', () => {
      const result = parsePortalQuery('?client_id=X&client_id=X', [], context);
      expect(result).toEqual({});
    });

    it('V3: normalizes key casing, brackets, hyphens, and percent-encoding to catch mismatches', () => {
      const variants = [
        '?Client_ID=Y',
        '?CLIENTID=Y',
        '?client-id=Y',
        '?client_id[]=Y',
        '?client_id%5B%5D=Y',
        '?client%5Fid=Y',
        '?companyCode=C2',
        '?cc=C2',
        '?uid=other',
      ];

      for (const query of variants) {
        expect(() => parsePortalQuery(query, [], context)).toThrow(PortalError);
      }
    });

    it('V4: strictly requires literal value equality without value normalization', () => {
      const valueVariants = [
        '?client_id=X%20',
        '?client_id=%20X',
        '?client_id=x', // lowercase mismatch
        '?client_id=Ｘ', // full-width Unicode
        '?client_id=X%00',
      ];

      for (const query of valueVariants) {
        expect(() => parsePortalQuery(query, [], context)).toThrow(PortalError);
      }
    });

    it('V5: rejects unknown parameters and duplicate allowed parameters', () => {
      expect(() => parsePortalQuery('?foo=1', ['cursor'], context)).toThrow(PortalError);
      try {
        parsePortalQuery('?foo=1', ['cursor'], context);
      } catch (err: unknown) {
        expect((err as PortalError).code).toBe('UNKNOWN_PARAM');
        expect((err as PortalError).status).toBe(400);
      }

      expect(() => parsePortalQuery('?cursor=a&cursor=b', ['cursor'], context)).toThrow(PortalError);
      try {
        parsePortalQuery('?cursor=a&cursor=b', ['cursor'], context);
      } catch (err: unknown) {
        expect((err as PortalError).code).toBe('DUPLICATE_PARAM');
        expect((err as PortalError).status).toBe(400);
      }
    });

    it('parses valid allowed parameters successfully', () => {
      const result = parsePortalQuery('?client_id=X&cursor=cur123&from=2026-01-01', ['cursor', 'from'], context);
      expect(result).toEqual({ cursor: 'cur123', from: '2026-01-01' });
    });
  });

  describe('query limits, path IDs, and cursors (§9-C V6, V7, F12 10, 11)', () => {
    it('V6: rejects queries > 2048 chars, cursors > 200 chars, and malformed path IDs', () => {
      const longQuery = `?cursor=${'a'.repeat(2045)}`;
      expect(longQuery.length).toBeGreaterThan(2048);
      expect(() => parsePortalQuery(longQuery, ['cursor'], context)).toThrow(PortalError);

      const longCursor = 'b'.repeat(201);
      expect(() => decodeCursor(longCursor)).toThrow(PortalError);

      expect(validatePortalPathId('a'.repeat(129))).toBe(false);
      expect(validatePortalPathId('../secret')).toBe(false);
      expect(validatePortalPathId('doc%2Fid')).toBe(false);
      expect(() => assertPortalPathId('../traversal')).toThrow(PortalError);
    });

    it('V7: verifies and protects cursor encoding and decoding with tampering detection', () => {
      const payload = { id: 'order_123', created_at: '2026-10-09' };
      const cursor = encodeCursor(payload);
      expect(cursor.length).toBeLessThanOrEqual(200);

      const decoded = decodeCursor(cursor);
      expect(decoded.id).toBe('order_123');
      expect(decoded.created_at).toBe('2026-10-09');

      // Invalid base64 or corrupted structure
      expect(() => decodeCursor('not_base64_json!@#$')).toThrow(PortalError);

      // Tampered payload
      const rawJson = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      rawJson.d.id = 'other_id'; // tampered without updating checksum
      const tampered = Buffer.from(JSON.stringify(rawJson)).toString('base64url');
      expect(() => decodeCursor(tampered)).toThrow(PortalError);
    });
  });

  describe('date range validation (§9-C V8)', () => {
    const fixedNow = new Date('2026-10-09T03:00:00.000Z'); // 12:00:00 KST

    it('V8: rejects invalid dates, format errors, reverse order, future dates, and spans > 366 days', () => {
      expect(() => validatePortalDateRange('2026-02-30', '2026-03-01', fixedNow)).toThrow(PortalError);
      expect(() => validatePortalDateRange('2026/10/01', '2026/10/02', fixedNow)).toThrow(PortalError);
      expect(() => validatePortalDateRange('2026-10-05', '2026-10-01', fixedNow)).toThrow(PortalError);

      // > 366 days
      expect(() => validatePortalDateRange('2024-01-01', '2025-01-03', fixedNow)).toThrow(PortalError);

      // Future date in KST (tomorrow is 2026-10-10)
      expect(() => validatePortalDateRange('2026-10-01', '2026-10-10', fixedNow)).toThrow(PortalError);

      // Valid range passes
      expect(() => validatePortalDateRange('2026-10-01', '2026-10-09', fixedNow)).not.toThrow();
    });
  });
});
