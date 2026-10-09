import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyLotHoldInTransaction } from './lotHold';

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn().mockResolvedValue('HOLD-0001'),
}));

describe('lotHold V2 보류 가능량 (설계 §9 501행 / D9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('V2 LOT: 잔량 30·보류 0 (최초 수량 100) → 보류 가능량 30으로 처리', async () => {
    const lotRef = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ id: 'hold-doc-1' })),
      })),
    };
    const companyRef = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => lotRef),
      })),
    };
    const mockTx = {
      set: vi.fn(),
      update: vi.fn(),
    };

    const res = await applyLotHoldInTransaction({
      company_code: 'COMP-A',
      lot_id: 'LOT_V2_001',
      lot_data: {
        lot_scheme: 'V2',
        quantity: 100,
        lot_remaining_qty: 30,
        hold_qty: 0,
      },
      uid: 'u-1',
      transaction: mockTx as any,
      companyRef: companyRef as any,
    });

    expect(res.new_hold_qty).toBe(30);
    expect(res.quality_status).toBe('HELD');
    expect(mockTx.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        hold_qty: 30,
      })
    );
  });

  it('옛 LOT(V2 아님): quantity 100·보류 10 → 기존 식(100 - 10 = 90) 적용', async () => {
    const lotRef = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ id: 'hold-doc-2' })),
      })),
    };
    const companyRef = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => lotRef),
      })),
    };
    const mockTx = {
      set: vi.fn(),
      update: vi.fn(),
    };

    const res = await applyLotHoldInTransaction({
      company_code: 'COMP-A',
      lot_id: 'LOT_LEGACY_001',
      lot_data: {
        quantity: 100,
        current_qty: 100,
        hold_qty: 10,
      },
      uid: 'u-1',
      transaction: mockTx as any,
      companyRef: companyRef as any,
    });

    expect(res.new_hold_qty).toBe(100);
    expect(res.quality_status).toBe('HELD');
    expect(mockTx.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        hold_qty: 90,
      })
    );
  });
});
