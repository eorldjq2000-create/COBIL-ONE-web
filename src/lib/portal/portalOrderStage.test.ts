import { describe, expect, it } from 'vitest';
import { portalOrderStage } from './portalOrderStage';

describe('portalOrderStage', () => {
  it('1. PENDING 상태는 RECEIVED 반환', () => {
    expect(portalOrderStage({ status: 'PENDING' })).toBe('RECEIVED');
  });

  it('2. PENDING_PRICE_APPROVAL 상태는 내부 가격 승인 대기 노출 없이 RECEIVED 반환', () => {
    expect(portalOrderStage({ status: 'PENDING_PRICE_APPROVAL' })).toBe('RECEIVED');
  });

  it('3. APPROVED 상태는 APPROVED 반환', () => {
    expect(portalOrderStage({ status: 'APPROVED' })).toBe('APPROVED');
  });

  it('4. PARTIAL_SHIPPED 상태는 PARTIAL 반환', () => {
    expect(portalOrderStage({ status: 'PARTIAL_SHIPPED' })).toBe('PARTIAL');
  });

  it('5. SHIPPED 상태 - 연결 출하가 0개인 경우 SHIPPED 반환', () => {
    expect(portalOrderStage({ status: 'SHIPPED' }, [])).toBe('SHIPPED');
    expect(portalOrderStage({ status: 'SHIPPED' }, null)).toBe('SHIPPED');
    expect(portalOrderStage({ status: 'SHIPPED' })).toBe('SHIPPED');
  });

  it('6. SHIPPED 상태 - 연결 출하 중 일부만 DELIVERED인 경우 SHIPPED 반환', () => {
    const shipments = [
      { status: 'DELIVERED' },
      { status: 'IN_TRANSIT' },
    ];
    expect(portalOrderStage({ status: 'SHIPPED' }, shipments)).toBe('SHIPPED');
  });

  it('7. SHIPPED 상태 - 연결 출하가 모두 DELIVERED인 경우 DELIVERED 반환', () => {
    const shipments = [
      { status: 'DELIVERED' },
      { status: 'DELIVERED' },
    ];
    expect(portalOrderStage({ status: 'SHIPPED' }, shipments)).toBe('DELIVERED');
  });

  it('8. DELIVERED 상태는 DELIVERED 반환', () => {
    expect(portalOrderStage({ status: 'DELIVERED' })).toBe('DELIVERED');
  });

  it('9. REJECTED 상태는 REJECTED 반환', () => {
    expect(portalOrderStage({ status: 'REJECTED' })).toBe('REJECTED');
  });

  it('10. CANCELED 상태는 CANCELED 반환', () => {
    expect(portalOrderStage({ status: 'CANCELED' })).toBe('CANCELED');
    expect(portalOrderStage({ status: 'CANCELLED' })).toBe('CANCELED');
  });

  it('11. 모르는 상태나 빈 값은 RECEIVED가 아닌 UNKNOWN 반환', () => {
    expect(portalOrderStage({ status: 'CUSTOM_STATUS' })).toBe('UNKNOWN');
    expect(portalOrderStage({ status: 'DRAFT' })).toBe('UNKNOWN');
    expect(portalOrderStage({ status: '' })).toBe('UNKNOWN');
    expect(portalOrderStage(null)).toBe('UNKNOWN');
    expect(portalOrderStage(undefined)).toBe('UNKNOWN');
  });
});
