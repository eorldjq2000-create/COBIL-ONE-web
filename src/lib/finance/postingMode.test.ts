import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POSTING_MODE,
  getPostingMode,
  isValidPostingMode,
  resolveEntryStatus,
  type EntryOrigin,
  type PostingMode,
} from './postingMode';

describe('postingMode', () => {
  describe('isValidPostingMode', () => {
    it('returns true for valid modes', () => {
      expect(isValidPostingMode('IMMEDIATE')).toBe(true);
      expect(isValidPostingMode('IMPORTANT_ONLY')).toBe(true);
      expect(isValidPostingMode('ALL')).toBe(true);
    });

    it('returns false for invalid modes', () => {
      expect(isValidPostingMode(null)).toBe(false);
      expect(isValidPostingMode(undefined)).toBe(false);
      expect(isValidPostingMode('UNKNOWN')).toBe(false);
      expect(isValidPostingMode(123)).toBe(false);
    });
  });

  describe('resolveEntryStatus (3 modes x 2 origins matrix)', () => {
    const matrix: Array<{
      mode: PostingMode;
      origin: EntryOrigin;
      expected: 'POSTED' | 'DRAFT';
    }> = [
      { mode: 'IMMEDIATE', origin: 'MANUAL', expected: 'POSTED' },
      { mode: 'IMMEDIATE', origin: 'AUTO', expected: 'POSTED' },
      { mode: 'IMPORTANT_ONLY', origin: 'MANUAL', expected: 'POSTED' },
      { mode: 'IMPORTANT_ONLY', origin: 'AUTO', expected: 'DRAFT' },
      { mode: 'ALL', origin: 'MANUAL', expected: 'DRAFT' },
      { mode: 'ALL', origin: 'AUTO', expected: 'DRAFT' },
    ];

    matrix.forEach(({ mode, origin, expected }) => {
      it(`mode=${mode} + origin=${origin} -> ${expected}`, () => {
        expect(resolveEntryStatus(mode, origin)).toBe(expected);
      });
    });

    it('falls back to IMPORTANT_ONLY when mode is undefined/null/invalid', () => {
      expect(resolveEntryStatus(undefined, 'MANUAL')).toBe('POSTED');
      expect(resolveEntryStatus(undefined, 'AUTO')).toBe('DRAFT');
      expect(resolveEntryStatus(null, 'MANUAL')).toBe('POSTED');
      expect(resolveEntryStatus(null, 'AUTO')).toBe('DRAFT');
      expect(resolveEntryStatus('INVALID_MODE', 'MANUAL')).toBe('POSTED');
      expect(resolveEntryStatus('INVALID_MODE', 'AUTO')).toBe('DRAFT');
    });
  });

  describe('getPostingMode', () => {
    it('returns default mode if db or cc is missing', async () => {
      expect(await getPostingMode(null, 'COMP-A')).toBe(DEFAULT_POSTING_MODE);
      expect(await getPostingMode({} as any, '')).toBe(DEFAULT_POSTING_MODE);
    });

    it('reads posting_mode correctly when document exists', async () => {
      const mockDoc = {
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ posting_mode: 'IMMEDIATE' }),
        }),
      };
      const mockDb = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => mockDoc),
            })),
          })),
        })),
      };

      const mode = await getPostingMode(mockDb, 'COMP-A');
      expect(mode).toBe('IMMEDIATE');
      expect(mockDb.collection).toHaveBeenCalledWith('Companies');
    });

    it('returns default mode when document does not exist', async () => {
      const mockDoc = {
        get: vi.fn().mockResolvedValue({
          exists: false,
          data: () => undefined,
        }),
      };
      const mockDb = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => mockDoc),
            })),
          })),
        })),
      };

      const mode = await getPostingMode(mockDb, 'COMP-A');
      expect(mode).toBe(DEFAULT_POSTING_MODE);
    });

    it('returns default mode when document data has invalid posting_mode', async () => {
      const mockDoc = {
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ posting_mode: 'INVALID_VALUE' }),
        }),
      };
      const mockDb = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => mockDoc),
            })),
          })),
        })),
      };

      const mode = await getPostingMode(mockDb, 'COMP-A');
      expect(mode).toBe(DEFAULT_POSTING_MODE);
    });

    it('returns default mode on read failure (graceful error handling)', async () => {
      const mockDoc = {
        get: vi.fn().mockRejectedValue(new Error('Firestore error')),
      };
      const mockDb = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => mockDoc),
            })),
          })),
        })),
      };

      const mode = await getPostingMode(mockDb, 'COMP-A');
      expect(mode).toBe(DEFAULT_POSTING_MODE);
    });
  });
});
