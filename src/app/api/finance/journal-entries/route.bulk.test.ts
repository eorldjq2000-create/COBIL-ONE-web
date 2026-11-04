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

import { POST } from './route';
import { buildJournalUploadEntries } from '@/app/[lang]/finance/journal-entries/components/useJournalExcelUpload';

describe('/api/finance/journal-entries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST', () => {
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
  });
});
