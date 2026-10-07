import { describe, it, expect } from 'vitest';
import { getRowActions, actionErrorMessage, kpiCounts, LEGACY_READY_NO_LINES_MSG } from './shipmentRowActions.logic';

const hist = (status: string) => ({ status_history: [{ status: 'READY' }, { status }] });

describe('getRowActions', () => {
  it('READY → confirm', () => expect(getRowActions({ status: 'READY' }, true)).toEqual(['confirm']));
  it('SHIPPED → deliver', () => expect(getRowActions({ status: 'SHIPPED' }, true)).toEqual(['deliver']));
  it('PARTIAL_SHIPPED → deliver', () => expect(getRowActions({ status: 'PARTIAL_SHIPPED' }, true)).toEqual(['deliver']));
  it('전량반품 SHIPPED → 없음', () =>
    expect(getRowActions({ status: 'SHIPPED', return_status: 'FULL' }, true)).toEqual([]));
  it('DELIVERED → 없음', () => expect(getRowActions({ status: 'DELIVERED' }, true)).toEqual([]));
  it('CANCELED → 없음', () => expect(getRowActions({ status: 'CANCELED' }, true)).toEqual([]));
  it('status 없이 history 끝 SHIPPED → deliver', () => expect(getRowActions(hist('SHIPPED'), true)).toEqual(['deliver']));
  it('canManage false → 없음', () => expect(getRowActions({ status: 'READY' }, false)).toEqual([]));
});

describe('actionErrorMessage', () => {
  it('LEGACY_READY_NO_LINES → 안내 문구', () =>
    expect(actionErrorMessage('LEGACY_READY_NO_LINES', 'x')).toBe(LEGACY_READY_NO_LINES_MSG));
  it('그 외 → 서버 문구', () => expect(actionErrorMessage('INVALID_STATUS', '상태 오류')).toBe('상태 오류'));
});

describe('kpiCounts', () => {
  it('취소 제외·history 판독·DELIVERED 분리', () => {
    const list = [
      { status: 'READY' },
      { status: 'CANCELED' },
      { status: 'CANCELLED' },
      { status: 'PARTIAL_SHIPPED' },
      hist('SHIPPED'),
      { status: 'DELIVERED' },
    ];
    expect(kpiCounts(list)).toEqual({ ready: 1, shipped: 2, delivered: 1 });
  });
});
