import { describe, it, expect } from 'vitest';
import path from 'path';
import fs from 'fs';
import {
  actionsFor,
  buildFiledBody,
  buildCorrectionBody,
  showReturnedBanner,
  FILING_FINISH_KOREAN_STRINGS,
  type OriginalBatchForCorrection,
} from './filingFinish.logic';

describe('filingFinish.logic', () => {
  describe('actionsFor', () => {
    it('상태 4종과 결과 조합에 따른 액션 목록을 정확히 반환해야 한다', () => {
      expect(actionsFor({ status: 'DRAFT' })).toEqual(['DISCARD']);
      expect(actionsFor({ status: 'GENERATED' })).toEqual(['MARK_FILED', 'DISCARD']);
      expect(actionsFor({ status: 'FILED', agency_result: 'NO_ERROR' })).toEqual([]);
      expect(actionsFor({ status: 'FILED', agency_result: 'UNKNOWN' })).toEqual([]);
      expect(actionsFor({ status: 'FILED', agency_result: null })).toEqual([]);
      expect(actionsFor({ status: 'DISCARDED' })).toEqual([]);
      expect(actionsFor(null)).toEqual([]);
      expect(actionsFor(undefined)).toEqual([]);
    });

    it('FILED 상태에서 HAD_ERRORS일 때 정정 묶음 유무에 따라 버튼이 분기되어야 한다', () => {
      expect(actionsFor({ status: 'FILED', agency_result: 'HAD_ERRORS' })).toEqual(['CREATE_CORRECTION']);
      expect(actionsFor({ status: 'FILED', agency_result: 'HAD_ERRORS', corrected_by_batch_id: null })).toEqual(['CREATE_CORRECTION']);
      expect(actionsFor({ status: 'FILED', agency_result: 'HAD_ERRORS', corrected_by_batch_id: 'batch-c2' })).toEqual(['VIEW_CORRECTION']);
    });
  });

  describe('showReturnedBanner', () => {
    it('FILED 상태이면서 HAD_ERRORS일 때만 배너를 표시해야 한다', () => {
      expect(showReturnedBanner({ status: 'FILED', agency_result: 'HAD_ERRORS' })).toBe(true);
      expect(showReturnedBanner({ status: 'FILED', agency_result: 'NO_ERROR' })).toBe(false);
      expect(showReturnedBanner({ status: 'GENERATED', agency_result: 'HAD_ERRORS' })).toBe(false);
      expect(showReturnedBanner(null)).toBe(false);
    });
  });

  describe('buildFiledBody', () => {
    it('정상 값과 공백 제거, 빈 문자열의 null 변환을 처리해야 한다', () => {
      const res = buildFiledBody({
        agency_result: 'NO_ERROR',
        receipt_no: '  REC-2026-001  ',
        submission_note: '   ',
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.agency_result).toBe('NO_ERROR');
        expect(res.receipt_no).toBe('REC-2026-001');
        expect(res.submission_note).toBeNull();
        expect(res.body).toEqual({
          agency_result: 'NO_ERROR',
          receipt_no: 'REC-2026-001',
          submission_note: null,
        });
      }
    });

    it('접수번호 41자 및 메모 201자 초과 시 오류를 반환해야 한다', () => {
      const longReceipt = buildFiledBody({
        agency_result: 'NO_ERROR',
        receipt_no: 'A'.repeat(41),
      });
      expect(longReceipt.ok).toBe(false);
      if (!longReceipt.ok) expect(longReceipt.code).toBe('RECEIPT_NO_TOO_LONG');

      const okReceipt = buildFiledBody({
        agency_result: 'NO_ERROR',
        receipt_no: 'A'.repeat(40),
      });
      expect(okReceipt.ok).toBe(true);

      const longNote = buildFiledBody({
        agency_result: 'HAD_ERRORS',
        submission_note: 'B'.repeat(201),
      });
      expect(longNote.ok).toBe(false);
      if (!longNote.ok) expect(longNote.code).toBe('NOTE_TOO_LONG');

      const okNote = buildFiledBody({
        agency_result: 'HAD_ERRORS',
        submission_note: 'B'.repeat(200),
      });
      expect(okNote.ok).toBe(true);
    });

    it('agency_result가 유효하지 않으면 오류를 반환해야 한다', () => {
      const res = buildFiledBody({ agency_result: undefined });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('AGENCY_RESULT_REQUIRED');
    });
  });

  describe('buildCorrectionBody', () => {
    it('취득(ACQ)은 event_ids만 포함하고 uids/period는 없으며 correction_of_batch_id가 있어야 한다', () => {
      const original: OriginalBatchForCorrection = {
        id: 'orig-batch-1',
        kind: 'ACQ',
        agency: 'COMWEL',
        period: null,
        lines: [
          { uid: 'u-1', event_id: 'ev-1', employee_name: '홍길동', excluded: false },
          { uid: 'u-2', event_id: 'ev-2', employee_name: '김철수', excluded: true },
          { uid: 'u-3', event_id: 'ev-3', employee_name: '이영희' },
        ],
      };
      const res = buildCorrectionBody(original);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.body.kind).toBe('ACQ');
        expect(res.body.agency).toBe('COMWEL');
        expect(res.body.event_ids).toEqual(['ev-1', 'ev-3']);
        expect(res.body.uids).toBeUndefined();
        expect(res.body.period).toBeUndefined();
        expect(res.body.correction_of_batch_id).toBe('orig-batch-1');
      }
    });

    it('보수총액(WAGE_TOTAL)은 uids와 period를 포함하고 correction_of_batch_id가 있어야 한다', () => {
      const original: OriginalBatchForCorrection = {
        id: 'orig-batch-2',
        kind: 'WAGE_TOTAL',
        agency: 'COMWEL',
        period: '2025',
        lines: [
          { uid: 'u-1', employee_name: '홍길동', excluded: false },
        ],
      };
      const res = buildCorrectionBody(original);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.body.kind).toBe('WAGE_TOTAL');
        expect(res.body.uids).toEqual(['u-1']);
        expect(res.body.event_ids).toBeUndefined();
        expect(res.body.period).toBe('2025');
        expect(res.body.correction_of_batch_id).toBe('orig-batch-2');
      }
    });

    it('빠지지 않은 대상이 0명이면 NO_TARGETS 오류를 반환해야 한다', () => {
      const allExcluded: OriginalBatchForCorrection = {
        id: 'orig-batch-3',
        kind: 'ACQ',
        agency: 'COMWEL',
        lines: [
          { uid: 'u-1', event_id: 'ev-1', excluded: true },
        ],
      };
      const res = buildCorrectionBody(allExcluded);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('NO_TARGETS');
    });
  });

  describe('한국어 상수 4개 로케일 등록 검증', () => {
    it('filingFinish의 한국어 상수 4개가 ko, en, ja, zh 로케일에 모두 등록되어 있어야 한다', () => {
      const locales = ['ko', 'en', 'ja', 'zh'];
      const repoRoot = path.resolve(__dirname, '../../../../../../');
      for (const loc of locales) {
        const locPath = path.join(repoRoot, `src/locales/${loc}.json`);
        const raw = fs.readFileSync(locPath, 'utf8');
        const data = JSON.parse(raw);
        for (const kStr of FILING_FINISH_KOREAN_STRINGS) {
          expect(data[kStr], `Missing key in ${loc}.json: ${kStr}`).toBeDefined();
        }
      }
    });
  });
});
