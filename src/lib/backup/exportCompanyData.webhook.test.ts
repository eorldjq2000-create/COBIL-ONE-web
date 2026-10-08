import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getBackupBucket: vi.fn(),
}));

import {
  EXCLUDED_COLLECTIONS,
  isExcludedCollection,
  exportCompanyData,
} from './exportCompanyData';

describe('exportCompanyData WebhookDeliveries exclusion (C-W2b)', () => {
  it('1. EXCLUDED_COLLECTIONS 에 WebhookDeliveries 가 포함되어 있음', () => {
    expect(EXCLUDED_COLLECTIONS.has('WebhookDeliveries')).toBe(true);
    expect(isExcludedCollection('WebhookDeliveries')).toBe(true);
  });

  it('2. exportCompanyData 실행 시 WebhookDeliveries 컬렉션은 백업 대상에서 건너뜀', async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const bucketMock = {
      file: vi.fn().mockReturnValue({ save: saveMock }),
    };

    const webhookDeliveriesColl = {
      id: 'WebhookDeliveries',
      limit: vi.fn(),
    };

    const regularColl = {
      id: 'Items',
      path: 'Companies/COMP_WH/Items',
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          empty: false,
          docs: [
            {
              id: 'it1',
              ref: { path: 'Companies/COMP_WH/Items/it1', listCollections: vi.fn().mockResolvedValue([]) },
              data: () => ({ name: '품목1' }),
            },
          ],
        }),
      }),
    };

    const companyRef = {
      path: 'Companies/COMP_WH',
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ name: '테스트회사' }),
      }),
      listCollections: vi.fn().mockResolvedValue([regularColl, webhookDeliveriesColl]),
    };

    const dbMock = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue(companyRef),
      }),
    };

    const res = await exportCompanyData('COMP_WH', 'backup_wh', dbMock as any, bucketMock as any);

    expect(webhookDeliveriesColl.limit).not.toHaveBeenCalled();
    expect(regularColl.limit).toHaveBeenCalled();
    expect(res.countsByCollection['WebhookDeliveries']).toBeUndefined();
    expect(res.countsByCollection['Items']).toBe(1);
  });
});
