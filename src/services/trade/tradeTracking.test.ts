import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { getTradeTracking } from './tradeTracking';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('tradeTracking', () => {
  const cc = 'COMP_A';
  const docId = 'doc_bl_001';
  const actor = { uid: 'u_user', userData: { company_code: cc, role: 'member', branch_uid: 'br_01' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;
  let mockFetchTracking: any;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    mockFetchTracking = vi.fn();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL',
      status: 'CONFIRMED',
      branch_uid: 'br_01',
      fields: { bl_number: { value: 'MSCU1234567' } },
    });
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 20, remaining: 19, reset: 1700000060000 });
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('retrieves tracking info normally with 0 doc writes', async () => {
    mockFetchTracking.mockResolvedValue({
      cargMtNo: 'MSCU1234567', prcsStts: '통관 완료', vessel: 'SHIP A', carrier: 'LINE B',
    });

    const writesBefore = testDb.writes.length;
    const res = await getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking });
    expect(res.status).toBe(200);
    expect(res.body.bl_number).toBe('MSCU1234567');
    expect(res.body.tracking.prcsStts).toBe('통관 완료');
    expect(mockFetchTracking).toHaveBeenCalledWith('MSCU1234567');
    expect(testDb.writes.length).toBe(writesBefore);

    const jsonStr = JSON.stringify(res.body);
    expect(jsonStr).not.toContain('Mock');
    expect(jsonStr).not.toContain('COBIL');
    expect(jsonStr).not.toContain('lc_id');
    expect(jsonStr).not.toContain('charge_key');
  });

  it('rejects unconfirmed documents (EXTRACTED, UPLOADED, VOID) with 409 NOT_CONFIRMED', async () => {
    for (const st of ['EXTRACTED', 'UPLOADED', 'VOID']) {
      testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
        doc_type: 'BL', status: st, fields: { bl_number: { value: 'MSCU1234567' } },
      });
      await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
        .rejects.toMatchObject({ code: 'NOT_CONFIRMED' });
      expect(mockFetchTracking).not.toHaveBeenCalled();
    }
  });

  it('rejects non-BL document types (INVOICE, PACKING) with 409 INVALID_STATUS', async () => {
    for (const dt of ['INVOICE', 'PACKING']) {
      testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
        doc_type: dt, status: 'CONFIRMED', fields: { bl_number: { value: 'MSCU1234567' } },
      });
      await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
        .rejects.toMatchObject({ code: 'INVALID_STATUS' });
      expect(mockFetchTracking).not.toHaveBeenCalled();
    }
  });

  it('validates bl_number boundaries (5~35 chars)', async () => {
    mockFetchTracking.mockResolvedValue({ cargMtNo: 'VAL', prcsStts: 'OK', vessel: null, carrier: null });

    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'CONFIRMED', fields: {},
    });
    await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'INVALID_STATUS' });

    for (const bad of ['', '1234', 'A'.repeat(36), '../etc', 12345]) {
      testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
        doc_type: 'BL', status: 'CONFIRMED', fields: { bl_number: { value: bad } },
      });
      await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
        .rejects.toMatchObject({ code: 'INVALID_STATUS' });
    }

    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'CONFIRMED', fields: { bl_number: { value: 'A1234' } },
    });
    expect((await getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking })).status).toBe(200);

    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'CONFIRMED', fields: { bl_number: { value: 'A' + '1'.repeat(34) } },
    });
    expect((await getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking })).status).toBe(200);
  });

  it('isolates by company and branch', async () => {
    await expect(getTradeTracking(testDb.db, actor, 'nonexistent', { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_other_br`, {
      doc_type: 'BL', status: 'CONFIRMED', branch_uid: 'br_02', fields: { bl_number: { value: 'MSCU1234567' } },
    });
    const staffActor = { ...actor, userData: { ...actor.userData, role: 'staff' } };
    await expect(getTradeTracking(testDb.db, staffActor, 'doc_other_br', { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
  });

  it('enforces permissions and feature flag without consuming rate limit', async () => {
    const viewerActor = { uid: 'v1', userData: { company_code: cc, role: 'viewer' } };
    await expect(getTradeTracking(testDb.db, viewerActor, docId, { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'NOT_OPEN' });

    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it('handles rate limit exceeded with 429 and retryAfterSec', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false, limit: 20, remaining: 0, reset: 1700000030000 });
    const p = getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking, nowMs: 1700000000000 });
    await expect(p).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterSec: 30 });
    expect(mockFetchTracking).not.toHaveBeenCalled();
  });

  it('maps errors from fetchTracking to TRACKING_UNAVAILABLE (502)', async () => {
    mockFetchTracking.mockRejectedValue(new TradeDocError('TRACKING_UNAVAILABLE'));
    await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });

    mockFetchTracking.mockRejectedValue(new Error('Sensitive upstream network trace'));
    await expect(getTradeTracking(testDb.db, actor, docId, { fetchTracking: mockFetchTracking }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
  });
});
