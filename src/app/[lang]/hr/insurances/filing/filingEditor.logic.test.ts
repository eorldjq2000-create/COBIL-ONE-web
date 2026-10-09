import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  AGENCIES_FOR_KIND,
  FILING_EDITOR_KOREAN_STRINGS,
  periodKindOf,
  defaultPeriod,
  candidatesFor,
  canCreate,
  buildCreateBody,
  activeLineCount,
  g2Text,
  editableFields,
  buildPatch,
  idemKeyFor,
  newIdemKey,
  type FilingForm,
  type CandidateItem,
} from './filingEditor.logic';
import type { InsuranceEvent } from '@/lib/hr/insurance/types';
import type { EventMark } from './filingBatch.logic';

describe('filingEditor.logic', () => {
  it('조합표 5종이 올바르게 정의되어 있어야 한다', () => {
    expect(AGENCIES_FOR_KIND.ACQ).toEqual(['COMWEL', 'NPS', 'NHIS']);
    expect(AGENCIES_FOR_KIND.LOSE).toEqual(['COMWEL', 'NPS', 'NHIS']);
    expect(AGENCIES_FOR_KIND.WAGE_TOTAL).toEqual(['COMWEL']);
    expect(AGENCIES_FOR_KIND.DAILY_WORK).toEqual(['COMWEL']);
    expect(AGENCIES_FOR_KIND.WITHHOLDING_STATEMENT).toEqual(['NTS']);
  });

  it('기간 종류 및 기본값(KST 1월 1일 -> 전년도/지난달)이 올바르게 계산되어야 한다', () => {
    expect(periodKindOf('ACQ')).toBe('none');
    expect(periodKindOf('LOSE')).toBe('none');
    expect(periodKindOf('WAGE_TOTAL')).toBe('year');
    expect(periodKindOf('WITHHOLDING_STATEMENT')).toBe('year');
    expect(periodKindOf('DAILY_WORK')).toBe('month');

    // 2026-01-01 기준
    expect(defaultPeriod('WAGE_TOTAL', '2026-01-01')).toBe('2025');
    expect(defaultPeriod('WITHHOLDING_STATEMENT', '2026-01-01')).toBe('2025');
    expect(defaultPeriod('DAILY_WORK', '2026-01-01')).toBe('2025-12');
    expect(defaultPeriod('DAILY_WORK', '2026-05-20')).toBe('2026-04');
    expect(defaultPeriod('ACQ', '2026-01-01')).toBe('');
  });

  it('후보 비활성 처리가 OPEN, FILED, RETURNED 상태에 따라 정확해야 한다', () => {
    const baseEv = {
      event_date: '2026-03-01', source: 'MANUAL' as const, filing_state: 'DRAFT' as const,
      layoutVerified: false as const, created_at: '2026-03-01',
    };
    const events: InsuranceEvent[] = [
      { ...baseEv, id: 'ev-open', uid: 'u1', type: 'ACQUIRE', employee_name: '홍길동' },
      { ...baseEv, id: 'ev-filed', uid: 'u2', type: 'ACQUIRE', employee_name: '이순신' },
      { ...baseEv, id: 'ev-returned', uid: 'u3', type: 'ACQUIRE', employee_name: '강감찬' },
      { ...baseEv, id: 'ev-free', uid: 'u4', type: 'ACQUIRE', employee_name: '을지문덕' },
    ];
    const marks: EventMark[] = [
      { event_id: 'ev-open', agency: 'COMWEL', state: 'OPEN', batch_id: 'b-open' },
      { event_id: 'ev-filed', agency: 'COMWEL', state: 'FILED', batch_id: 'b-filed' },
      { event_id: 'ev-returned', agency: 'COMWEL', state: 'RETURNED', batch_id: 'b-ret' },
    ];

    const candidates = candidatesFor('ACQ', { events, marks, agency: 'COMWEL' });
    const cOpen = candidates.find((c) => c.key === 'ev-open');
    const cFiled = candidates.find((c) => c.key === 'ev-filed');
    const cRet = candidates.find((c) => c.key === 'ev-returned');
    const cFree = candidates.find((c) => c.key === 'ev-free');

    expect(cOpen?.disabled).toBe(true);
    expect(cOpen?.disabledReason).toBe('이 기관 신고용 묶음에 있음');
    expect(cFiled?.disabled).toBe(true);
    expect(cFiled?.disabledReason).toBe('이 기관 신고용 묶음에 있음');
    expect(cRet?.disabled).toBe(true);
    expect(cRet?.disabledReason).toBe('반송 — 정정 묶음으로');
    expect(cFree?.disabled).toBe(false);
  });

  it('canCreate는 0명, 450명 초과, 연도 섞임을 감지해야 한다', () => {
    expect(canCreate('ACQ', [])).toEqual({ ok: false, reason: 'NO_TARGETS' });

    const over450 = Array.from({ length: 451 }, (_, i) => ({
      key: `k${i}`, uid: `u${i}`, name: `name${i}`, year: '2026', disabled: false,
    }));
    expect(canCreate('ACQ', over450)).toEqual({ ok: false, reason: 'TOO_MANY_LINES' });

    const mixedYears: CandidateItem[] = [
      { key: '1', uid: 'u1', name: 'A', year: '2025', disabled: false },
      { key: '2', uid: 'u2', name: 'B', year: '2026', disabled: false },
    ];
    expect(canCreate('ACQ', mixedYears)).toEqual({ ok: false, reason: 'MIXED_EVENT_YEAR' });

    const valid: CandidateItem[] = [
      { key: '1', uid: 'u1', name: 'A', year: '2026', disabled: false },
      { key: '2', uid: 'u2', name: 'B', year: '2026', disabled: false },
    ];
    expect(canCreate('ACQ', valid)).toEqual({ ok: true });
  });

  it('buildCreateBody는 취득에 uids/period 없음, 보수총액에 event_ids 없음을 보장해야 한다', () => {
    const selAcq: CandidateItem[] = [{ key: 'ev-1', uid: 'u-1', name: '홍길동', disabled: false }];
    const bodyAcq = buildCreateBody('ACQ', 'COMWEL', undefined, selAcq);
    expect(bodyAcq.event_ids).toEqual(['ev-1']);
    expect(bodyAcq.uids).toBeUndefined();
    expect(bodyAcq.period).toBeUndefined();

    const selWage: CandidateItem[] = [{ key: 'u-1', uid: 'u-1', name: '홍길동', disabled: false }];
    const bodyWage = buildCreateBody('WAGE_TOTAL', 'COMWEL', '2025', selWage);
    expect(bodyWage.uids).toEqual(['u-1']);
    expect(bodyWage.event_ids).toBeUndefined();
    expect(bodyWage.period).toBe('2025');
  });

  it('activeLineCount 및 g2Text가 정상 동작해야 한다', () => {
    expect(activeLineCount([{ excluded: false }, { excluded: true }, {}])).toBe(2);
    expect(g2Text(3)).toBe('다음 단계에서 주민등록번호 3명분을 입력합니다');
    expect(g2Text(0)).toBe('');
  });

  it('editableFields는 supplement_fields 순서와 codeTable을 올바르게 반환해야 한다', () => {
    const form: FilingForm = {
      form_id: 'f1',
      verified: false,
      supplement_fields: ['FIELD_B', 'FIELD_A'],
      columns: [
        { key: 'FIELD_A', header: '항목A', type: 'text' },
        { key: 'FIELD_B', header: '항목B', type: 'code', codeTable: { '01': '값1', '02': '값2' } },
        { key: 'READONLY_C', header: '읽기전용', type: 'text' },
      ],
    };
    const fields = editableFields(form);
    expect(fields).toHaveLength(2);
    expect(fields[0].key).toBe('FIELD_B');
    expect(fields[0].codeTable).toBeDefined();
    expect(fields[1].key).toBe('FIELD_A');
  });

  it('buildPatch는 바뀐 줄만 반환하고 480건 초과 시 오류를 던져야 한다', () => {
    const patch = buildPatch(2, [{ uid: 'u-1', supplement: { a: 'val' } }]);
    expect(patch.version).toBe(2);
    expect(patch.lines).toHaveLength(1);

    const over480 = Array.from({ length: 481 }, (_, i) => ({ uid: `u-${i}` }));
    expect(() => buildPatch(1, over480)).toThrow('TOO_MANY_CHANGES');
  });

  it('idemKeyFor는 같은 본문에 같은 키, 다른 본문에 새 키를 반환해야 한다', () => {
    const key1 = newIdemKey();
    expect(key1).toBeTruthy();
    const prev = { hash: 'hash-abc', key: key1 };
    expect(idemKeyFor('hash-abc', prev)).toBe(key1);
    const key2 = idemKeyFor('hash-xyz', prev);
    expect(key2).not.toBe(key1);
  });

  it('filingEditor의 모든 한국어 상수가 4개 로케일에 키로 등록되어 있어야 한다', () => {
    const locales = ['ko', 'en', 'ja', 'zh'];
    const repoRoot = path.resolve(__dirname, '../../../../../../');
    for (const loc of locales) {
      const locPath = path.join(repoRoot, `src/locales/${loc}.json`);
      const raw = fs.readFileSync(locPath, 'utf8');
      const data = JSON.parse(raw);
      for (const kStr of FILING_EDITOR_KOREAN_STRINGS) {
        expect(data[kStr], `Missing key in ${loc}.json: ${kStr}`).toBeDefined();
      }
    }
  });
});
