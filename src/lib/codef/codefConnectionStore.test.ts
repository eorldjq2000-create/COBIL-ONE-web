import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveConnectionAccount, type CodefConnectedAccount } from './codefConnectionStore';

describe('codefConnectionStore - saveConnectionAccount undefined guard', () => {
  const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(() => {
    process.env.CODEF_DATA_KEY = TEST_KEY;
    vi.clearAllMocks();
  });

  function assertNoUndefined(obj: any, path = ''): void {
    if (obj === undefined) {
      throw new Error(`Firebase Admin Error: Cannot write undefined at path "${path}"`);
    }
    if (obj !== null && typeof obj === 'object') {
      if (Array.isArray(obj)) {
        obj.forEach((item, index) => assertNoUndefined(item, `${path}[${index}]`));
      } else {
        Object.keys(obj).forEach((key) => {
          assertNoUndefined(obj[key], path ? `${path}.${key}` : key);
        });
      }
    }
  }

  it('login_type_level 및 client_type_level이 undefined인 계정 저장 시 set 데이터에 undefined가 전혀 없어야 함', async () => {
    let capturedPayload: any = null;

    const mockDocRef = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          connected_id_enc: 'enc-id',
          env: 'demo',
          accounts: [
            {
              organization: '0301',
              login_type: '1',
              connected_at: '2026-09-01T00:00:00Z',
              connected_by: 'user-0',
            },
          ],
        }),
      }),
      set: vi.fn((data: any) => {
        assertNoUndefined(data);
        capturedPayload = data;
        return Promise.resolve();
      }),
    };

    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => mockDocRef),
          })),
        })),
      })),
    };

    const accountWithUndefined: CodefConnectedAccount = {
      organization: '0302',
      login_type: '1',
      login_type_level: undefined,
      client_type_level: undefined,
      connected_at: '2026-09-26T00:00:00Z',
      connected_by: 'user-1',
    };

    await expect(
      saveConnectionAccount('COMP-TEST', accountWithUndefined, 'cid-12345', 'demo', mockDb)
    ).resolves.not.toThrow();

    expect(capturedPayload).not.toBeNull();
    expect(capturedPayload.accounts).toHaveLength(2);
    const addedAccount = capturedPayload.accounts.find((a: any) => a.organization === '0302');
    expect(addedAccount).toBeDefined();
    expect('login_type_level' in addedAccount).toBe(false);
    expect('client_type_level' in addedAccount).toBe(false);
    expect(addedAccount.connected_by).toBe('user-1');
  });

  it('기존 accounts 배열에 이미 undefined 키가 있어도 저장 시 정제되어 통과', async () => {
    let capturedPayload: any = null;

    const mockDocRef = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          connected_id_enc: 'enc-id',
          env: 'demo',
          accounts: [
            {
              organization: '0301',
              login_type: '1',
              login_type_level: undefined,
              connected_at: '2026-09-01T00:00:00Z',
              connected_by: 'user-0',
            },
          ],
        }),
      }),
      set: vi.fn((data: any) => {
        assertNoUndefined(data);
        capturedPayload = data;
        return Promise.resolve();
      }),
    };

    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => mockDocRef),
          })),
        })),
      })),
    };

    const newAccount: CodefConnectedAccount = {
      organization: '0303',
      login_type: '1',
      connected_at: '2026-09-26T00:00:00Z',
      connected_by: 'user-2',
    };

    await expect(
      saveConnectionAccount('COMP-TEST', newAccount, 'cid-67890', 'demo', mockDb)
    ).resolves.not.toThrow();

    expect(capturedPayload).not.toBeNull();
    const existingCleaned = capturedPayload.accounts.find((a: any) => a.organization === '0301');
    expect('login_type_level' in existingCleaned).toBe(false);
  });
});
