import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApprovalRequest } from './approvalCreation';
import * as moduleEntitlement from '@/lib/moduleEntitlement';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));

describe('approvalCreation attempt 2 (REVIEW #4, #6, fix2)', () => {
  const company_code = 'CO_FIX2';
  const requesterUid = 'req_user';
  let mockDocs: Map<string, Record<string, unknown>>;
  let mockUsers: Map<string, Record<string, unknown>>;
  let mockLocks: Map<string, Record<string, unknown>>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDocs = new Map();
    mockUsers = new Map([
      ['approver_1', { user_name: '정상1', rank: '과장', company_code, is_approved: true, isActive: true }],
      ['approver_2', { user_name: '정상2', rank: '차장', company_code, is_approved: true, isActive: true }],
      ['approver_3', { user_name: '정상3', rank: '부장', company_code, is_approved: true, isActive: true }],
      ['user_withdrawn_status', { user_name: '탈퇴자1', rank: '대리', company_code, is_approved: true, status: 'WITHDRAWN' }],
      ['user_is_withdrawn', { user_name: '탈퇴자2', rank: '대리', company_code, is_approved: true, is_withdrawn: true }],
      ['user_not_active', { user_name: '비활성자', rank: '대리', company_code, is_approved: true, isActive: false }],
    ]);
    mockLocks = new Map();

    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({ get: vi.fn(async () => ({ exists: mockUsers.has(uid), data: () => mockUsers.get(uid) })) })),
            where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) })) })) })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'IdempotencyLocks') {
                return {
                  doc: vi.fn((key: string) => ({
                    get: vi.fn(async () => ({ exists: mockLocks.has(key), data: () => mockLocks.get(key) })),
                    set: vi.fn(async (d: any) => { mockLocks.set(key, d); }),
                  })),
                };
              }
              return {
                add: vi.fn(async (d: any) => { const id = `doc_${mockDocs.size + 1}`; mockDocs.set(id, d); return { id }; }),
                doc: vi.fn((docId?: string) => {
                  const id = docId || `doc_${mockDocs.size + 1}`;
                  return {
                    id,
                    get: vi.fn(async () => ({ exists: mockDocs.has(id), data: () => mockDocs.get(id) })),
                    set: vi.fn(async (d: any) => { mockDocs.set(id, d); }),
                  };
                }),
                where: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    get: vi.fn(async () => {
                      for (const [id, doc] of mockDocs.entries()) {
                        if (doc.idempotency_key) return { empty: false, docs: [{ id, data: () => doc }] };
                      }
                      return { empty: true, docs: [] };
                    }),
                  })),
                })),
              };
            }),
          })),
        };
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = { get: vi.fn(async (ref: any) => ref.get()), set: vi.fn(async (ref: any, d: any) => ref?.set?.(d)) };
        return cb(tx);
      }),
    };

    vi.mocked(getAdminDb).mockReturnValue(mockDb as unknown as ReturnType<typeof getAdminDb>);
    vi.spyOn(moduleEntitlement, 'checkModuleEntitlement').mockResolvedValue({ allowed: true, reason: 'ok' });
  });

  it('rejects withdrawn approver with status WITHDRAWN, is_withdrawn true, or isActive false (400)', async () => {
    const basePayload = {
      doc_type: '기안서', title: '합의 상신',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'user_withdrawn_status' }] }],
    };
    await expect(createApprovalRequest(company_code, basePayload as any, requesterUid)).rejects.toThrow('탈퇴 또는 비활성화');

    const payload2 = {
      ...basePayload,
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'user_is_withdrawn' }] }],
    };
    await expect(createApprovalRequest(company_code, payload2 as any, requesterUid)).rejects.toThrow('탈퇴 또는 비활성화');

    const payload3 = {
      ...basePayload,
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'user_not_active' }] }],
    };
    await expect(createApprovalRequest(company_code, payload3 as any, requesterUid)).rejects.toThrow('탈퇴 또는 비활성화');
  });

  it('rejects approver count outside 2~5 range and invalid mode with 400', async () => {
    const oneApprover = {
      doc_type: '기안서', title: '합의 1명',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }] }],
    };
    await expect(createApprovalRequest(company_code, oneApprover as any, requesterUid)).rejects.toThrow('2명 이상 5명 이하');

    const invalidMode = {
      doc_type: '기안서', title: '모드 오류',
      approval_line: [{ mode: 'MAJORITY', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };
    await expect(createApprovalRequest(company_code, invalidMode as any, requesterUid))
      .rejects.toThrow("합의 방식(mode)은 'ALL' 또는 'ANY' 여야 합니다.");
  });

  it('sanitizes client-sent status/acted_at and initializes to PENDING', async () => {
    const dirtyPayload = {
      doc_type: '기안서', title: '위변조 시도',
      approval_line: [{
        mode: 'ALL', status: 'APPROVED',
        approvers: [
          { uid: 'approver_1', status: 'APPROVED', acted_at: '2026-01-01T00:00:00Z' },
          { uid: 'approver_2', status: 'REJECTED' },
        ],
      }],
    };

    const res = await createApprovalRequest(company_code, dirtyPayload as any, requesterUid);
    const created = mockDocs.get(res.id) as any;
    expect(created.status).toBe('PENDING');
    expect(created.approval_line[0].status).toBe('PENDING');
    expect(created.approval_line[0].approvers[0].status).toBe('PENDING');
    expect(created.approval_line[0].approvers[0].acted_at).toBeUndefined();
    expect(created.approval_line[0].approvers[1].status).toBe('PENDING');
  });

  it('throws 409 when idempotency key exists with different request hash', async () => {
    const payload1 = {
      doc_type: '기안서', title: '초기 기안', idempotency_key: 'idem-fixed-key',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };
    const res1 = await createApprovalRequest(company_code, payload1 as any, requesterUid);
    expect(res1.id).toBeDefined();

    const payload2 = {
      doc_type: '기안서', title: '위조된 기안', idempotency_key: 'idem-fixed-key',
      approval_line: [{ mode: 'ALL', approvers: [{ uid: 'approver_1' }, { uid: 'approver_2' }] }],
    };
    await expect(createApprovalRequest(company_code, payload2 as any, requesterUid)).rejects.toThrow('Idempotency-Key');
  });
});
