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

describe('exportCompanyData AccessLogs exclusion', () => {
  it('EXCLUDED_COLLECTIONS 에 AccessLogs 가 포함되어 있음', () => {
    expect(EXCLUDED_COLLECTIONS.has('AccessLogs')).toBe(true);
    expect(isExcludedCollection('AccessLogs')).toBe(true);
    expect(isExcludedCollection('accesslogs')).toBe(false); // case sensitive
  });

  it('exportCompanyData 실행 시 AccessLogs 컬렉션은 백업 대상에서 건너뜀', async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const bucketMock = {
      file: vi.fn().mockReturnValue({ save: saveMock }),
    };

    const accessLogsColl = {
      id: 'AccessLogs',
      limit: vi.fn(),
    };

    const regularColl = {
      id: 'Users',
      path: 'Companies/COMP_1/Users',
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          empty: false,
          docs: [
            {
              id: 'u1',
              ref: { path: 'Companies/COMP_1/Users/u1', listCollections: vi.fn().mockResolvedValue([]) },
              data: () => ({ name: '홍길동' }),
            },
          ],
        }),
      }),
    };

    const companyRef = {
      path: 'Companies/COMP_1',
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ name: '회사' }),
      }),
      listCollections: vi.fn().mockResolvedValue([regularColl, accessLogsColl]),
    };

    const dbMock = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue(companyRef),
      }),
    };

    const res = await exportCompanyData('COMP_1', 'backup_1', dbMock as any, bucketMock as any);

    expect(accessLogsColl.limit).not.toHaveBeenCalled();
    expect(regularColl.limit).toHaveBeenCalled();
    expect(res.countsByCollection['AccessLogs']).toBeUndefined();
    expect(res.countsByCollection['Users']).toBe(1);
  });
});
