import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mockDb: { collection: vi.fn() },
  mockR2: { send: vi.fn() },
}));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/lib/r2', () => ({ r2Client: mocks.mockR2 }));

import { recordRejectedAuditLog, recordSuccessAuditLog } from './storageAndAudit';

describe('storageAndAudit branch isolation', () => {
  let auditLogsAdded: any[];
  let usersMap: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    auditLogsAdded = [];
    usersMap = new Map();

    mocks.mockDb.collection.mockImplementation((topCol: string) => {
      if (topCol === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn().mockResolvedValue({
              exists: usersMap.has(uid),
              data: () => usersMap.get(uid),
            }),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'AuditTrailLogs') {
              return {
                add: vi.fn(async (docData: any) => {
                  auditLogsAdded.push(docData);
                  return { id: 'audit_log_123' };
                }),
              };
            }
            return { doc: vi.fn() };
          }),
        })),
      };
    });
  });

  it('(a) 작성자 Users.branch_uid B1 -> AuditTrailLogs에 B1 기록', async () => {
    usersMap.set('user-op-1', { branch_uid: 'B1' });

    await recordSuccessAuditLog({
      userCompanyCode: 'COMP-A',
      hash: 'h123',
      provider: 'NTS',
      channelType: 'EXCEL',
      fileName: 'vat.xlsx',
      objectKey: 'raw/vat.xlsx',
      operatorUid: 'user-op-1',
      timestamp: '2026-10-08T00:00:00.000Z',
    });

    expect(auditLogsAdded.length).toBe(1);
    expect(auditLogsAdded[0].branch_uid).toBe('B1');
    expect(auditLogsAdded[0]).toEqual({
      event_type: 'FINANCE_FALLBACK_UPLOAD',
      actionType: 'CREATE',
      targetModule: 'FINANCE_FALLBACK',
      targetId: 'h123',
      provider: 'NTS',
      channelType: 'EXCEL',
      fileName: 'vat.xlsx',
      fileHash: 'h123',
      fileObjectKey: 'raw/vat.xlsx',
      operator_uid: 'user-op-1',
      timestamp: '2026-10-08T00:00:00.000Z',
      retention_years: 5,
      is_locked: true,
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    usersMap.set('user-op-2', { name: '이순신' });

    await recordRejectedAuditLog({
      userCompanyCode: 'COMP-A',
      provider: 'NTS',
      channelType: 'EXCEL',
      fileName: 'bad.xlsx',
      fileSize: 1024,
      reason: 'PARSING_FAILED',
      operatorUid: 'user-op-2',
      timestamp: '2026-10-08T00:00:00.000Z',
    });

    expect(auditLogsAdded.length).toBe(1);
    expect(auditLogsAdded[0].branch_uid).toBe('HQ');
    expect(auditLogsAdded[0].event_type).toBe('FINANCE_FALLBACK_UPLOAD_REJECTED');
  });

  it('(c) actor 객체 직접 전달 시 -> 해당 지점 적용', async () => {
    await recordSuccessAuditLog({
      userCompanyCode: 'COMP-A',
      hash: 'h999',
      provider: 'NTS',
      channelType: 'EXCEL',
      fileName: 'vat2.xlsx',
      objectKey: 'raw/vat2.xlsx',
      operatorUid: 'user-op-3',
      timestamp: '2026-10-08T00:00:00.000Z',
      actor: { branch_uid: 'B3' },
    });

    expect(auditLogsAdded.length).toBe(1);
    expect(auditLogsAdded[0].branch_uid).toBe('B3');
  });
});
