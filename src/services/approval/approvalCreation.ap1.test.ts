import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApprovalRequest } from './approvalCreation';
import { ApprovalCreationError } from './approvalCreationParallel';
import * as moduleEntitlement from '@/lib/moduleEntitlement';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));

describe('approvalCreation AP-1 (REVIEW #4, #6)', () => {
  const company_code = 'CO_TEST';
  const requesterUid = 'req_user';
  let mockDocs: Map<string, Record<string, unknown>>;
  let mockUsers: Map<string, Record<string, unknown>>;
  let mockLocks: Map<string, Record<string, unknown>>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDocs = new Map();
    mockUsers = new Map();
    mockLocks = new Map();

    mockUsers.set('approver_1', { user_name: '합의자1', rank: '과장', company_code, is_approved: true });
    mockUsers.set('approver_2', { user_name: '합의자2', rank: '차장', company_code, is_approved: true });
    mockUsers.set('approver_unapproved', { user_name: '미승인', rank: '대리', company_code, is_approved: false });
    mockUsers.set('approver_other_company', { user_name: '타사', rank: '과장', company_code: 'OTHER', is_approved: true });

    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockImplementation(async () => {
                const data = mockUsers.get(uid);
                return { exists: Boolean(data), data: () => data };
              }),
            })),
            where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })) })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'IdempotencyLocks') {
                return {
                  doc: vi.fn((lockKey: string) => ({
                    get: vi.fn().mockImplementation(async () => {
                      const data = mockLocks.get(lockKey);
                      return { exists: Boolean(data), data: () => data };
                    }),
                    set: vi.fn().mockImplementation(async (d: Record<string, unknown>) => { mockLocks.set(lockKey, d); }),
                  })),
                };
              }
              return {
                add: vi.fn().mockImplementation(async (d: Record<string, unknown>) => {
                  const id = `doc_${mockDocs.size + 1}`;
                  mockDocs.set(id, d);
                  return { id };
                }),
                doc: vi.fn((docId?: string) => {
                  const id = docId || `doc_${mockDocs.size + 1}`;
                  return {
                    id,
                    get: vi.fn().mockImplementation(async () => {
                      const data = mockDocs.get(id);
                      return { exists: Boolean(data), data: () => data };
                    }),
                    set: vi.fn().mockImplementation(async (d: Record<string, unknown>) => {
                      mockDocs.set(id, d);
                    }),
                  };
                }),
                where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) })) })),
              };
            }),
          })),
        };
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => ref.get()),
          set: vi.fn(async (ref: any, d: any) => {
            if (ref && typeof ref.set === 'function') await ref.set(d);
          }),
        };
        return cb(tx);
      }),
    };

    vi.mocked(getAdminDb).mockReturnValue(mockDb as unknown as ReturnType<typeof getAdminDb>);
    vi.spyOn(moduleEntitlement, 'checkModuleEntitlement').mockResolvedValue({ allowed: true, reason: 'ok' });
  });

  it('claims idempotency: identical request returns existing id, different body throws 409', async () => {
    const payload = {
      doc_type: '기안서',
      title: '비품 구매',
      idempotency_key: 'idem-key-1',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };

    const res1 = await createApprovalRequest(company_code, payload, requesterUid);
    expect(res1.id).toBeDefined();

    const res2 = await createApprovalRequest(company_code, payload, requesterUid);
    expect(res2.id).toBe(res1.id);
    expect(res2.isDuplicate).toBe(true);

    const differentPayload = { ...payload, title: '다른 제목' };
    await expect(createApprovalRequest(company_code, differentPayload, requesterUid)).rejects.toThrowError(ApprovalCreationError);

    try {
      await createApprovalRequest(company_code, differentPayload, requesterUid);
    } catch (err: unknown) {
      const e = err as ApprovalCreationError;
      expect(e.status).toBe(409);
      expect(e.code).toBe('IDEMPOTENCY_CONFLICT');
    }
  });

  it('rejects unapproved or other company approver (REVIEW #6)', async () => {
    const p1 = {
      doc_type: '기안서',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_unapproved' }] }],
    };
    await expect(createApprovalRequest(company_code, p1, requesterUid)).rejects.toThrowError('승인되지 않은 계정은 합의자로 지정할 수 없습니다.');

    const p2 = {
      doc_type: '기안서',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_other_company' }] }],
    };
    await expect(createApprovalRequest(company_code, p2, requesterUid)).rejects.toThrowError('동일 회사 소속이 아닌 합의자가 있습니다.');
  });

  it('rejects parallel steps on vacation or auto-workflow docs', async () => {
    const p = {
      doc_type: '휴가신청서',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };
    await expect(createApprovalRequest(company_code, p, requesterUid)).rejects.toThrowError('휴가 또는 자동전결 문서는 합의 단계를 지원하지 않습니다.');
  });

  it('rejects parallel step if approval module is not subscribed', async () => {
    vi.spyOn(moduleEntitlement, 'checkModuleEntitlement').mockResolvedValueOnce({ allowed: false, reason: 'not subscribed' });
    const p = {
      doc_type: '기안서',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };
    await expect(createApprovalRequest(company_code, p, requesterUid)).rejects.toThrowError('전자결재 모듈 구독사만 합의 단계를 사용할 수 있습니다.');
  });

  it('populates pending_uids correctly on creation (REVIEW #5)', async () => {
    const p = {
      doc_type: '기안서',
      title: '합의 기안',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };
    const res = await createApprovalRequest(company_code, p, requesterUid);
    const createdDoc = mockDocs.get(res.id);

    expect(createdDoc?.pending_uids).toEqual(['approver_1', 'approver_2']);
    expect(createdDoc?.current_step_index).toBe(0);
    const line = createdDoc?.approval_line as Record<string, unknown>[];
    expect(line[0].name).toBe('합의자1 외 1명');
  });
});
