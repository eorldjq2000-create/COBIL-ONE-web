import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extractGeminiKeys, getGeminiKeys, resetGeminiKeysCache } from './geminiKeys';

describe('extractGeminiKeys', () => {
  it('extracts key when only gemini_key exists', () => {
    const data = { gemini_key: 'test-key-primary' };
    expect(extractGeminiKeys(data)).toEqual(['test-key-primary']);
  });

  it('extracts key when only legacy gemini_api_key exists', () => {
    const data = { gemini_api_key: 'test-key-legacy-single' };
    expect(extractGeminiKeys(data)).toEqual(['test-key-legacy-single']);
  });

  it('extracts keys from legacy gemini_api_keys array', () => {
    const data = { gemini_api_keys: ['test-key-arr-1', 'test-key-arr-2'] };
    expect(extractGeminiKeys(data)).toEqual(['test-key-arr-1', 'test-key-arr-2']);
  });

  it('extracts keys from legacy gemini object array with only ACTIVE status', () => {
    const data = {
      gemini: [
        { key: 'test-active-1', status: 'ACTIVE' },
        { key: 'test-inactive-2', status: 'INACTIVE' },
        { key: 'test-active-3', status: 'ACTIVE' },
      ],
    };
    expect(extractGeminiKeys(data)).toEqual(['test-active-1', 'test-active-3']);
  });

  it('deduplicates when multiple sources are mixed together preserving order', () => {
    const data = {
      gemini_key: 'test-shared-1',
      gemini_api_key: 'test-shared-2',
      gemini_api_keys: ['test-shared-1', 'test-arr-only'],
      gemini: [
        { key: 'test-shared-2', status: 'ACTIVE' },
        { key: 'test-active-only', status: 'ACTIVE' },
      ],
    };
    expect(extractGeminiKeys(data)).toEqual([
      'test-shared-1',
      'test-shared-2',
      'test-arr-only',
      'test-active-only',
    ]);
  });

  it('trims whitespace and ignores empty or blank strings', () => {
    const data = {
      gemini_key: '   ',
      gemini_api_key: '  test-trimmed-1  ',
      gemini_api_keys: ['', '   ', 'test-trimmed-2  '],
      gemini: [
        { key: '   ', status: 'ACTIVE' },
        { key: '  test-trimmed-3  ', status: 'ACTIVE' },
      ],
    };
    expect(extractGeminiKeys(data)).toEqual([
      'test-trimmed-1',
      'test-trimmed-2',
      'test-trimmed-3',
    ]);
  });

  it('returns empty array when gemini_enabled is false', () => {
    const data = {
      gemini_enabled: false,
      gemini_key: 'test-key-disabled',
      gemini_api_key: 'test-legacy-disabled',
      gemini_api_keys: ['test-arr-disabled'],
      gemini: [{ key: 'test-obj-disabled', status: 'ACTIVE' }],
    };
    expect(extractGeminiKeys(data)).toEqual([]);
  });

  it('returns empty array when data is undefined or null', () => {
    expect(extractGeminiKeys(undefined)).toEqual([]);
    expect(extractGeminiKeys(null)).toEqual([]);
    expect(extractGeminiKeys({})).toEqual([]);
    expect(extractGeminiKeys('invalid-type' as any)).toEqual([]);
  });
});

describe('getGeminiKeys', () => {
  beforeEach(() => {
    resetGeminiKeysCache();
  });

  it('reads system_config/global_apis and caches result for subsequent calls', async () => {
    const mockSnap = {
      exists: true,
      data: () => ({
        gemini_key: 'test-cached-key',
      }),
    };
    const mockDoc = {
      get: vi.fn().mockResolvedValue(mockSnap),
    };
    const mockCollection = {
      doc: vi.fn().mockReturnValue(mockDoc),
    };
    const mockDb = {
      collection: vi.fn().mockReturnValue(mockCollection),
    };

    const first = await getGeminiKeys(mockDb);
    expect(first).toEqual(['test-cached-key']);
    expect(mockDb.collection).toHaveBeenCalledWith('system_config');
    expect(mockCollection.doc).toHaveBeenCalledWith('global_apis');
    expect(mockDoc.get).toHaveBeenCalledTimes(1);

    // Second call should return cached value without querying DB again
    const second = await getGeminiKeys(mockDb);
    expect(second).toEqual(['test-cached-key']);
    expect(mockDoc.get).toHaveBeenCalledTimes(1);
  });

  it('returns empty array if doc does not exist', async () => {
    const mockSnap = {
      exists: false,
      data: () => null,
    };
    const mockDoc = {
      get: vi.fn().mockResolvedValue(mockSnap),
    };
    const mockCollection = {
      doc: vi.fn().mockReturnValue(mockDoc),
    };
    const mockDb = {
      collection: vi.fn().mockReturnValue(mockCollection),
    };

    const keys = await getGeminiKeys(mockDb);
    expect(keys).toEqual([]);
  });
});
