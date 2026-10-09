import { describe, it, expect } from 'vitest';
import { computeLotDocId, getLotDocId, normalizeLotNumber } from './lotDocId';

describe('lotDocId (D6 LOT 문서 ID 생성 규칙)', () => {
  it('같은 창고, 품목, LOT 번호는 항상 동일한 ID를 생성한다', () => {
    const id1 = computeLotDocId('WH-1', 'ITEM-1', 'LOT-2026-A');
    const id2 = computeLotDocId('WH-1', 'ITEM-1', 'LOT-2026-A');
    expect(id1).toBe(id2);
    expect(id1).toMatch(/^LOTV2_[a-f0-9]{24}$/);
    expect(id1.length).toBe(30);
  });

  it('getLotDocId 별칭 함수도 동일하게 동작한다', () => {
    const id1 = getLotDocId('WH-1', 'ITEM-1', 'LOT-2026-A');
    const id2 = computeLotDocId('WH-1', 'ITEM-1', 'LOT-2026-A');
    expect(id1).toBe(id2);
  });

  it('입력값이 하나라도 다르면 서로 다른 ID가 생성된다', () => {
    const base = computeLotDocId('WH-1', 'ITEM-1', 'LOT-A');
    const diffWh = computeLotDocId('WH-2', 'ITEM-1', 'LOT-A');
    const diffItem = computeLotDocId('WH-1', 'ITEM-2', 'LOT-A');
    const diffLot = computeLotDocId('WH-1', 'ITEM-1', 'LOT-B');

    expect(base).not.toBe(diffWh);
    expect(base).not.toBe(diffItem);
    expect(base).not.toBe(diffLot);
  });

  it('LOT 번호의 앞뒤 공백은 normalizeLotNumber 및 computeLotDocId에서 trim된다', () => {
    expect(normalizeLotNumber('  LOT-A  ')).toBe('LOT-A');
    const idTrimmed = computeLotDocId('WH-1', 'ITEM-1', 'LOT-A');
    const idWithSpaces = computeLotDocId('WH-1', 'ITEM-1', '  LOT-A  ');
    expect(idWithSpaces).toBe(idTrimmed);
  });
});
