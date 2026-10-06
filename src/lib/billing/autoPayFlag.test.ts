import { describe, it, expect, vi } from 'vitest';
import { isAutoPayReady } from './autoPayFlag';

const mockGet = vi.fn();
vi.mock('../firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({
        get: mockGet,
      })
    })
  })
}));

describe('isAutoPayReady', () => {
  it('returns true if set to true', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ isAutoPayReady: true }) });
    expect(await isAutoPayReady()).toBe(true);
  });
  it('returns false if document not exists', async () => {
    mockGet.mockResolvedValueOnce({ exists: false });
    expect(await isAutoPayReady()).toBe(false);
  });
  it('returns false on db error', async () => {
    mockGet.mockRejectedValueOnce(new Error('db error'));
    expect(await isAutoPayReady()).toBe(false);
  });
});
