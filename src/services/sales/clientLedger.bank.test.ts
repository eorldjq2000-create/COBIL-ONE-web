import { describe, expect, it } from 'vitest';
import { toKstDateString } from '@/lib/kst';
import { buildCollectionJournal } from './clientLedger';

const p = { collectionId: 'C1', amount: 1000, status: 'POSTED' as const, uid: 'U1' };

describe('buildCollectionJournal date 선택 인자', () => {
  it('date 를 주면 그 날짜로 전표를 만든다', () => {
    expect(buildCollectionJournal({ ...p, date: '2026-08-04' })?.date).toBe('2026-08-04');
  });

  it('date 를 안 주면 기존처럼 오늘(KST)', () => {
    expect(buildCollectionJournal(p)?.date).toBe(toKstDateString());
  });
});
