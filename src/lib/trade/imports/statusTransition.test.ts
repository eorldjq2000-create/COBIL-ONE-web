import { describe, it, expect } from 'vitest';
import {
  canTransitionImportStatus,
  assertValidImportTransition,
  InvalidStatusTransitionError,
} from './statusTransition';

describe('statusTransition (수입 단계별 상태 전이 검증)', () => {
  it('순차적인 정상 전이 허용: ORDERED -> SHIPPED -> ARRIVED -> CLEARED -> RECEIVED -> CLOSED', () => {
    expect(canTransitionImportStatus('ORDERED', 'SHIPPED')).toBe(true);
    expect(canTransitionImportStatus('SHIPPED', 'ARRIVED')).toBe(true);
    expect(canTransitionImportStatus('ARRIVED', 'CLEARED')).toBe(true);
    expect(canTransitionImportStatus('CLEARED', 'RECEIVED')).toBe(true);
    expect(canTransitionImportStatus('RECEIVED', 'CLOSED')).toBe(true);
  });

  it('동일 상태 유지 (idempotent 업데이트) 허용', () => {
    expect(canTransitionImportStatus('ORDERED', 'ORDERED')).toBe(true);
    expect(canTransitionImportStatus('CLEARED', 'CLEARED')).toBe(true);
  });

  it('단계를 건너뛰거나 역방향 전이는 거부되어야 한다', () => {
    expect(canTransitionImportStatus('ORDERED', 'CLEARED')).toBe(false);
    expect(canTransitionImportStatus('ORDERED', 'RECEIVED')).toBe(false);
    expect(canTransitionImportStatus('CLEARED', 'SHIPPED')).toBe(false);
    expect(canTransitionImportStatus('CLOSED', 'ORDERED')).toBe(false);

    expect(() => assertValidImportTransition('ORDERED', 'RECEIVED')).toThrow(
      InvalidStatusTransitionError
    );
  });
});
