import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  logAuditAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { GET, POST } from './route';
import { buildJournalUploadEntries } from '@/app/[lang]/finance/journal-entries/components/useJournalExcelUpload';

describe('/api/finance/journal-entries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 401 when unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/journal-entries'));
      expect(res.status).toBe(401);
    });

    it('returns list of journal entries successfully', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-A' },
      });

      const mockSnap = {
        docs: [
          {
            id: 'entry-1',
            data: () => ({
              type: 'expense',
              date: '2026-08-18',
              total_amount: 50000,
              description: 'Office Snacks',
            }),
          },
        ],
      };

      const queryMock = {
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue(mockSnap),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => queryMock),
          })),
        })),
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/journal-entries'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.entries).toHaveLength(1);
      expect(json.entries[0].description).toBe('Office Snacks');
    });
  });

  describe('POST', () => {
    it('rejects without canWriteFinance permission with 403', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.getAdminDb.mockReturnValue({});

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-1' },
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 10000,
            description: 'Pen',
          }),
        })
      );

      expect(res.status).toBe(403);
    });

    it('rejects payload missing Idempotency-Key with 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);
      mocks.getAdminDb.mockReturnValue({});

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 10000,
            description: 'Pen',
          }),
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Idempotency-Key');
    });

    it('rejects invalid payload failing Zod validation with 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn() })) })) })),
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-1' },
          body: JSON.stringify({
            type: 'invalid_type', // Invalid enum
            date: 'invalid_date',
            total_amount: -100, // Negative amount
            description: '',
          }),
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Invalid payload');
    });

    it('creates single journal entry and logs audit action successfully', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'new-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-uniq-1' },
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 35000,
            description: 'Lunch with clients',
          }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.id).toBeDefined();
      expect(mocks.logAuditAction).toHaveBeenCalled();
    });

    it('submitJournalEntry 의 실제 페이로드(MANUAL·POSTED·lines 2줄) → 200', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'manual-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-manual-1' },
          body: JSON.stringify({
            date: '2026-08-18',
            description: '사무용품 구입',
            type: 'MANUAL',
            status: 'POSTED',
            total_amount: 50000,
            client_id: 'client-1',
            client_name: '오피스알파',
            project_id: 'proj-1',
            project_name: '본사 운영',
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0, memo: '사무용품 구입' },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 50000, memo: '사무용품 구입' },
            ],
          }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.id).toBeDefined();
      expect(runTransaction).toHaveBeenCalledTimes(1);
    });

    it('차대 불일치 → 400 + 쓰기 0', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn() })) })) })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-mismatch-1' },
          body: JSON.stringify({
            date: '2026-08-18',
            description: '차대 불일치 전표',
            type: 'MANUAL',
            status: 'POSTED',
            total_amount: 50000,
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0, memo: '차대 불일치' },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 40000, memo: '차대 불일치' },
            ],
          }),
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('차변과 대변 합계가 일치하지 않습니다.');
      expect(runTransaction).not.toHaveBeenCalled();
    });

    it('status APPROVED → 400 + 쓰기 0', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn() })) })) })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-approved-1' },
          body: JSON.stringify({
            date: '2026-08-18',
            description: '자가 승인 시도 전표',
            type: 'MANUAL',
            status: 'APPROVED',
            total_amount: 50000,
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0, memo: '승인 시도' },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 50000, memo: '승인 시도' },
            ],
          }),
        })
      );

      expect(res.status).toBe(400);
      expect(runTransaction).not.toHaveBeenCalled();
    });

    it('모르는 필드 is_admin_override → 저장 문서에 없음', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      let savedData: any = null;
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((_ref, data) => {
            if (data && data.description === '오버라이드 테스트') {
              savedData = data;
            }
          }),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'override-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-unknown-1' },
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 35000,
            description: '오버라이드 테스트',
            is_admin_override: true,
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(savedData).toBeDefined();
      expect(savedData.is_admin_override).toBeUndefined();
    });

    it('클라가 source: BAD_DEBT_ALLOWANCE·app_version:2·migrated_from_v1:true 보냄 → 200 저장, 저장 문서에 세 키 없음', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      let savedData: any = null;
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((_ref, data) => {
            if (data && data.description === '오프라인 큐 마이그레이션 전표') {
              savedData = data;
            }
          }),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'source-tamper-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-source-tamper-1' },
          body: JSON.stringify({
            type: 'MANUAL',
            date: '2026-08-18',
            total_amount: 50000,
            description: '오프라인 큐 마이그레이션 전표',
            source: 'BAD_DEBT_ALLOWANCE',
            app_version: 2,
            migrated_from_v1: true,
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0 },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 50000 },
            ],
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(savedData).toBeDefined();
      expect(savedData.source).toBeUndefined();
      expect(savedData.app_version).toBeUndefined();
      expect(savedData.migrated_from_v1).toBeUndefined();
    });

    it('배열(엑셀) 2건 → 200', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
        };
        return await cb(transaction);
      });

      let idCounter = 0;
      const docMock = vi.fn(() => ({
        id: `bulk-entry-${++idCounter}`,
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-bulk-1' },
          body: JSON.stringify([
            {
              date: '2026-08-18',
              description: '엑셀 전표 1',
              type: 'MANUAL',
              status: 'POSTED',
              total_amount: 10000,
              lines: [
                { account_code: '505', account_name: '소모품비', debit: 10000, credit: 0, memo: '엑셀 전표 1' },
                { account_code: '102', account_name: '보통예금', debit: 0, credit: 10000, memo: '엑셀 전표 1' },
              ],
            },
            {
              date: '2026-08-18',
              description: '엑셀 전표 2',
              type: 'MANUAL',
              status: 'POSTED',
              total_amount: 20000,
              lines: [
                { account_code: '501', account_name: '급여', debit: 20000, credit: 0, memo: '엑셀 전표 2' },
                { account_code: '102', account_name: '보통예금', debit: 0, credit: 20000, memo: '엑셀 전표 2' },
              ],
            },
          ]),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.count).toBe(2);
      expect(json.ids).toHaveLength(2);
    });

    it('엑셀 행 파싱 결과(buildJournalUploadEntries)가 스키마에 부합하여 저장 성공', async () => {
      const excelRows = [
        {
          '날짜': '2026-07-12',
          '적요': 'A물산 외상대금 입금',
          '계정과목': '보통예금',
          '차변금액': 1500000,
          '대변금액': 0,
          '거래처': 'A물산',
        },
        {
          '날짜': '2026-07-12',
          '적요': 'A물산 외상대금 입금',
          '계정과목': '외상매출금',
          '차변금액': 0,
          '대변금액': 1500000,
          '거래처': 'A물산',
        },
      ];

      const { validEntries, errorCount } = buildJournalUploadEntries(excelRows);
      expect(errorCount).toBe(0);
      expect(validEntries).toHaveLength(1);
      expect(validEntries[0].type).toBe('MANUAL');
      expect(validEntries[0].status).toBe('POSTED');
      expect(validEntries[0].total_amount).toBe(1500000);
      expect(validEntries[0].lines).toHaveLength(2);
      expect(validEntries[0].lines[0].account_code).toBe('103'); // 보통예금
      expect(validEntries[0].lines[1].account_code).toBe('108'); // 외상매출금

      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'excel-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-excel-test' },
          body: JSON.stringify(validEntries),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(runTransaction).toHaveBeenCalledTimes(1);
    });

    it('ALL posting mode: forces journal entry status to DRAFT regardless of client status', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const capturedWrites: any[] = [];
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((ref, data) => capturedWrites.push({ ref, data })),
        };
        return await cb(transaction);
      });

      const configSnap = {
        exists: true,
        data: () => ({ posting_mode: 'ALL' }),
      };

      const docMock = vi.fn((id?: string) => ({
        id: id || 'entry-draft-id',
        get: vi.fn().mockResolvedValue(id === 'accounting' ? configSnap : { exists: false }),
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-all-mode' },
          body: JSON.stringify({
            type: 'expense',
            status: 'POSTED', // Client requests POSTED, but mode is ALL
            date: '2026-08-18',
            total_amount: 15000,
            description: 'Team coffee',
          }),
        })
      );

      expect(res.status).toBe(200);
      const entryWrite = capturedWrites.find((w) => w.data?.description === 'Team coffee');
      expect(entryWrite).toBeDefined();
      expect(entryWrite.data.status).toBe('DRAFT');
    });

    it('origin=excel 요청 시 기본 모드에서도 AUTO 반영 모드가 적용되어 DRAFT 상태로 저장', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const capturedWrites: any[] = [];
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((ref, data) => capturedWrites.push({ ref, data })),
        };
        return await cb(transaction);
      });

      // 기본 모드 (IMPORTANT_ONLY): MANUAL -> POSTED, AUTO -> DRAFT
      const configSnap = {
        exists: true,
        data: () => ({ posting_mode: 'IMPORTANT_ONLY' }),
      };

      const docMock = vi.fn((id?: string) => ({
        id: id || 'entry-excel-id',
        get: vi.fn().mockResolvedValue(id === 'accounting' ? configSnap : { exists: false }),
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries?origin=excel', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-origin-excel' },
          body: JSON.stringify({
            type: 'expense',
            status: 'POSTED', // Client requests POSTED, but origin=excel forces AUTO mode
            date: '2026-08-18',
            total_amount: 20000,
            description: 'Excel imported expense',
          }),
        })
      );

      expect(res.status).toBe(200);
      const entryWrite = capturedWrites.find((w) => w.data?.description === 'Excel imported expense');
      expect(entryWrite).toBeDefined();
      expect(entryWrite.data.status).toBe('DRAFT');
    });
  });
});
