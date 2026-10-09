import { describe, it, expect } from 'vitest';
import { summarizeTrackingStatus } from './apiAdapter';

describe('summarizeTrackingStatus with RETURNED (§11-5)', () => {
  it('전부 DELIVERED -> DELIVERED', () => {
    expect(summarizeTrackingStatus([{ status: 'DELIVERED' }])).toBe('DELIVERED');
    expect(
      summarizeTrackingStatus([{ status: 'DELIVERED' }, { status: 'DELIVERED' }])
    ).toBe('DELIVERED');
  });

  it('DELIVERED + RETURNED -> RETURNED (모두 종료된 상태)', () => {
    expect(
      summarizeTrackingStatus([{ status: 'DELIVERED' }, { status: 'RETURNED' }])
    ).toBe('RETURNED');
    expect(
      summarizeTrackingStatus([{ status: 'RETURNED' }, { status: 'RETURNED' }])
    ).toBe('RETURNED');
  });

  it('하나라도 IN_TRANSIT -> IN_TRANSIT', () => {
    expect(
      summarizeTrackingStatus([{ status: 'DELIVERED' }, { status: 'IN_TRANSIT' }])
    ).toBe('IN_TRANSIT');
    expect(
      summarizeTrackingStatus([{ status: 'RETURNED' }, { status: 'IN_TRANSIT' }])
    ).toBe('IN_TRANSIT');
    expect(
      summarizeTrackingStatus([
        { status: 'DELIVERED' },
        { status: 'RETURNED' },
        { status: 'IN_TRANSIT' },
      ])
    ).toBe('IN_TRANSIT');
  });

  it('기존 분기 회귀 1: 빈 배열 또는 falsy -> NONE', () => {
    expect(summarizeTrackingStatus([])).toBe('NONE');
    expect(summarizeTrackingStatus(undefined as any)).toBe('NONE');
  });

  it('기존 분기 회귀 2: 전부 UNKNOWN -> UNKNOWN', () => {
    expect(
      summarizeTrackingStatus([{ status: 'UNKNOWN' }, { status: 'UNKNOWN' }])
    ).toBe('UNKNOWN');
  });

  it('기존 분기 회귀 3: 일부만 DELIVERED이거나 미완료 상태 -> IN_TRANSIT', () => {
    expect(
      summarizeTrackingStatus([{ status: 'DELIVERED' }, { status: 'REGISTERED' }])
    ).toBe('IN_TRANSIT');
  });
});
