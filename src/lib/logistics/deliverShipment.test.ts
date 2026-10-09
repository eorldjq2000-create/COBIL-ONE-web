import { describe, expect, it } from 'vitest';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { deliverShipmentInTx } from './deliverShipment';

describe('deliverShipmentInTx', () => {
  const company_code = 'COMP-TEST';
  const shipmentId = 'SH-100';

  const createMockDb = (shipData: any, exists = true) => {
    const shipmentRef = { id: shipmentId, path: `Companies/${company_code}/Shipments/${shipmentId}` };
    const db = {
      collection: (col: string) => ({
        doc: (docId: string) => {
          if (col === 'Companies' && docId === company_code) {
            return {
              collection: (subCol: string) => ({
                doc: (id: string) => shipmentRef,
              }),
            };
          }
          return { collection: () => ({ doc: () => ({}) }) };
        },
      }),
    };
    const underlyingTx = {
      get: async (ref: any) => ({
        exists,
        data: () => shipData,
      }),
      set: () => {},
    };
    return { db, underlyingTx, shipmentRef };
  };

  it('SHIPPED 상태에서 배송완료 전이 성공 및 status_history 추가 (전이 1)', async () => {
    const shipData = {
      status: 'SHIPPED',
      branch_id: 'HQ',
      status_history: [{ status: 'READY', at: new Date('2026-10-01') }],
    };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    const fixedDate = new Date('2026-10-10T10:00:00Z');
    const result = await deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
      uid: 'user-1',
      userRole: 'admin',
      userBranch: 'HQ',
      now: fixedDate,
    });

    expect(result).toEqual({ success: true, status: 'DELIVERED' });
    const writes = strictTx.getWrites();
    expect(writes.length).toBe(1);
    expect(writes[0].type).toBe('set');
    expect(writes[0].data.status).toBe('DELIVERED');
    expect(writes[0].data.delivered_by).toBe('user-1');
    expect(writes[0].data.delivered_at).toBe(fixedDate);
    expect(writes[0].data.status_history.length).toBe(2);
    expect(writes[0].data.status_history[1].status).toBe('DELIVERED');
  });

  it('PARTIAL_SHIPPED 상태에서 배송완료 전이 성공 (전이 2)', async () => {
    const shipData = {
      status: 'PARTIAL_SHIPPED',
      branch_id: 'HQ',
    };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    const result = await deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
      uid: 'user-2',
      userRole: 'admin',
      userBranch: 'HQ',
      nowMs: 1700000000000,
    });

    expect(result).toEqual({ success: true, status: 'DELIVERED' });
    const writes = strictTx.getWrites();
    expect(writes.length).toBe(1);
    expect(writes[0].data.status).toBe('DELIVERED');
  });

  it('actor 객체로 인자가 전달되어도 배송완료 전이 성공 (전이 3)', async () => {
    const shipData = {
      status: 'SHIPPED',
      branch_id: 'BR-1',
    };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    const result = await deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
      uid: 'user-3',
      actor: { uid: 'user-3', role: 'admin', branch: 'BR-1', rank: '사원' },
    });

    expect(result).toEqual({ success: true, status: 'DELIVERED' });
    expect(strictTx.getWrites().length).toBe(1);
  });

  it('skipBranchValidation 옵션으로 지점 검증 생략 시 성공 (전이 4)', async () => {
    const shipData = {
      status: 'SHIPPED',
      branch_id: 'OTHER_BRANCH',
    };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    const result = await deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
      uid: 'driver-1',
      skipBranchValidation: true,
    });

    expect(result).toEqual({ success: true, status: 'DELIVERED' });
    expect(strictTx.getWrites().length).toBe(1);
  });

  it('이미 DELIVERED 상태인 경우 멱등 반환 및 쓰기 0회', async () => {
    const shipData = {
      status: 'DELIVERED',
      branch_id: 'HQ',
    };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    const result = await deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
      uid: 'user-1',
      userRole: 'admin',
      userBranch: 'HQ',
    });

    expect(result).toEqual({ idempotent: true, status: 'DELIVERED' });
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('READY 상태인 경우 409 INVALID_STATUS 에러 및 쓰기 0회 (거부 1)', async () => {
    const shipData = { status: 'READY', branch_id: 'HQ' };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    await expect(
      deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
        uid: 'user-1',
        userRole: 'admin',
        userBranch: 'HQ',
      })
    ).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });

    expect(strictTx.getWrites().length).toBe(0);
  });

  it('CANCELED 상태인 경우 409 INVALID_STATUS 에러 및 쓰기 0회 (거부 2)', async () => {
    const shipData = { status: 'CANCELED', branch_id: 'HQ' };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    await expect(
      deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
        uid: 'user-1',
        userRole: 'admin',
        userBranch: 'HQ',
      })
    ).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });

    expect(strictTx.getWrites().length).toBe(0);
  });

  it('전량 반품(return_status: FULL)인 경우 409 ALREADY_FULLY_RETURNED 에러 (거부 3)', async () => {
    const shipData = { status: 'SHIPPED', return_status: 'FULL', branch_id: 'HQ' };
    const { db, underlyingTx } = createMockDb(shipData);
    const strictTx = new StrictTransaction(underlyingTx);

    await expect(
      deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
        uid: 'user-1',
        userRole: 'admin',
        userBranch: 'HQ',
      })
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_FULLY_RETURNED' });

    expect(strictTx.getWrites().length).toBe(0);
  });

  it('존재하지 않는 출하 문서인 경우 404 NOT_FOUND 에러', async () => {
    const { db, underlyingTx } = createMockDb(null, false);
    const strictTx = new StrictTransaction(underlyingTx);

    await expect(
      deliverShipmentInTx(strictTx, db, company_code, shipmentId, {
        uid: 'user-1',
        userRole: 'admin',
        userBranch: 'HQ',
      })
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    expect(strictTx.getWrites().length).toBe(0);
  });
});
