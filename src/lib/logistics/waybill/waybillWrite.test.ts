import { describe, expect, it, vi } from 'vitest';
import {
  assertWaybillStatusAllowed,
  assertNoCrossDuplicate,
  prepareAttachWaybill,
  prepareDeleteWaybill,
} from './waybillWrite';

describe('waybillWrite unit tests', () => {
  describe('assertWaybillStatusAllowed', () => {
    it('READY, SHIPPED, PARTIAL_SHIPPED 상태는 허용된다', () => {
      expect(() => assertWaybillStatusAllowed({ status: 'READY' })).not.toThrow();
      expect(() => assertWaybillStatusAllowed({ status: 'SHIPPED' })).not.toThrow();
      expect(() => assertWaybillStatusAllowed({ status: 'PARTIAL_SHIPPED' })).not.toThrow();
    });

    it('CANCELED, DELIVERED 상태는 409 INVALID_STATUS 에러를 던진다', () => {
      expect(() => assertWaybillStatusAllowed({ status: 'CANCELED' })).toThrowError(
        expect.objectContaining({ status: 409, code: 'INVALID_STATUS' })
      );
      expect(() => assertWaybillStatusAllowed({ status: 'DELIVERED' })).toThrowError(
        expect.objectContaining({ status: 409, code: 'INVALID_STATUS' })
      );
    });
  });

  describe('assertNoCrossDuplicate', () => {
    it('다른 출하서에 동일 운송장이 있으면 409 DUPLICATE_TRACKING 에러를 던진다', async () => {
      const mockTx = {
        get: vi.fn().mockResolvedValue({
          docs: [{ id: 'SH-OTHER' }],
        }),
      };
      const mockCol = { where: vi.fn().mockReturnThis() };

      await expect(
        assertNoCrossDuplicate(mockTx, mockCol, '1234567890', 'SH-CURRENT')
      ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_TRACKING' });
    });

    it('동일 출하서이거나 결과가 없으면 통과한다', async () => {
      const mockTx = {
        get: vi.fn().mockResolvedValue({
          docs: [{ id: 'SH-CURRENT' }],
        }),
      };
      const mockCol = { where: vi.fn().mockReturnThis() };

      await expect(
        assertNoCrossDuplicate(mockTx, mockCol, '1234567890', 'SH-CURRENT')
      ).resolves.toBeUndefined();
    });
  });

  describe('prepareAttachWaybill', () => {
    const fixedNow = new Date('2026-10-08T10:00:00.000Z');

    it('새 운송장 부착 시 updateData를 구성하고 invoice_no는 덮어쓰지 않는다', () => {
      const shipData = { invoice_no: 'INV-OLD-999', waybills: [] };
      const res = prepareAttachWaybill(
        shipData,
        { carrier_code: 'CJ', tracking_number: '1234567890', boxes: 2 },
        'user-1',
        fixedNow
      );

      expect(res.idempotent).toBe(false);
      if (!res.idempotent) {
        expect(res.nextWaybills).toHaveLength(1);
        expect(res.primary.tracking_number).toBe('1234567890');
        expect(res.primary.carrier_name).toBe('CJ대한통운');
        expect(res.updateData.tracking_status).toBe('REGISTERED');
        expect(res.updateData.tracking_source).toBe('manual');
        expect(res.updateData.updated_by).toBe('user-1');
        expect(res.updateData.invoice_no).toBeUndefined();
      }
    });

    it('이미 등록된 동일 운송장 번호는 idempotent: true를 반환한다', () => {
      const shipData = {
        waybills: [{ carrier_code: 'CJ', tracking_number: '1234567890', boxes: 1 }],
      };
      const res = prepareAttachWaybill(
        shipData,
        { carrier_code: 'CJ', tracking_number: '1234-5678-90', boxes: 1 },
        'user-1',
        fixedNow
      );
      expect(res.idempotent).toBe(true);
      if (res.idempotent) {
        expect(res.tracking_number).toBe('1234567890');
      }
    });

    it('운송장이 이미 20개면 400 MAX_WAYBILLS_EXCEEDED 에러를 던진다', () => {
      const existingWaybills = Array.from({ length: 20 }, (_, i) => ({
        carrier_code: 'CJ' as const,
        tracking_number: `100000000${i}`,
        boxes: 1,
      }));
      expect(() =>
        prepareAttachWaybill(
          { waybills: existingWaybills },
          { carrier_code: 'CJ', tracking_number: '9999999999', boxes: 1 },
          'user-1',
          fixedNow
        )
      ).toThrowError(expect.objectContaining({ status: 400, code: 'MAX_WAYBILLS_EXCEEDED' }));
    });
  });

  describe('prepareDeleteWaybill', () => {
    const fixedNow = new Date('2026-10-08T10:00:00.000Z');

    it('다중 운송장 중 1건 삭제 시 나머지 운송장으로 primary가 동기화된다', () => {
      const shipData = {
        waybills: [
          { carrier_code: 'CJ', tracking_number: '1111111111', boxes: 1 },
          { carrier_code: 'HANJIN', tracking_number: '2222222222', boxes: 2 },
        ],
      };
      const res = prepareDeleteWaybill(shipData, '1111111111', 'user-1', fixedNow);
      expect(res.nextWaybills).toHaveLength(1);
      expect(res.primary.tracking_number).toBe('2222222222');
      expect(res.tracking_status).toBe('REGISTERED');
    });

    it('마지막 운송장 삭제 시 tracking_status가 NONE으로 전이된다', () => {
      const shipData = {
        waybills: [{ carrier_code: 'CJ', tracking_number: '1111111111', boxes: 1 }],
      };
      const res = prepareDeleteWaybill(shipData, '1111111111', 'user-1', fixedNow);
      expect(res.nextWaybills).toHaveLength(0);
      expect(res.primary.tracking_number).toBe('');
      expect(res.tracking_status).toBe('NONE');
    });

    it('존재하지 않는 운송장 번호 삭제 시 404 NOT_FOUND 에러를 던진다', () => {
      const shipData = {
        waybills: [{ carrier_code: 'CJ', tracking_number: '1111111111', boxes: 1 }],
      };
      expect(() =>
        prepareDeleteWaybill(shipData, '9999999999', 'user-1', fixedNow)
      ).toThrowError(expect.objectContaining({ status: 404, code: 'NOT_FOUND' }));
    });
  });
});
