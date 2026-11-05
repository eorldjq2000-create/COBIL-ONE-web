import { describe, it, expect, vi } from 'vitest';
import { isSerialItem, isSerialItemInTx, computeWarrantyUntil } from './isSerialItem';

describe('isSerialItem & isSerialItemInTx fail-closed', () => {
  it('isSerialItem: 플래그 검사', () => {
    expect(isSerialItem({ serial_tracking: true })).toBe(true);
    expect(isSerialItem({ is_serial_managed: true })).toBe(true);
    expect(isSerialItem({ serial_managed: true })).toBe(true);
    expect(isSerialItem({ serial_tracking: false })).toBe(false);
    expect(isSerialItem(null)).toBe(false);
  });

  it('isSerialItemInTx: 플래그가 있으면 쿼리 없이 즉시 true', async () => {
    const tx = { get: vi.fn() };
    const res = await isSerialItemInTx(tx, null, { serial_tracking: true });
    expect(res).toBe(true);
    expect(tx.get).not.toHaveBeenCalled();
  });

  it('isSerialItemInTx: itemRef 가 없으면 false', async () => {
    const tx = { get: vi.fn() };
    const res = await isSerialItemInTx(tx, null, {});
    expect(res).toBe(false);
  });

  it('isSerialItemInTx: 서브컬렉션 조회 실패 시 catch 로 삼키지 않고 예외를 그대로 던진다 (fail-closed)', async () => {
    const tx = {
      get: vi.fn().mockRejectedValue(new Error('Firestore connection timeout')),
    };
    const itemRef = {
      collection: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue('MOCK_QUERY'),
      }),
    };

    await expect(isSerialItemInTx(tx, itemRef, {})).rejects.toThrow('Firestore connection timeout');
  });

  it('computeWarrantyUntil: 정상 계산', () => {
    const res = computeWarrantyUntil('2026-01-01', 12);
    expect(res).toBe('2027-01-01');
    expect(computeWarrantyUntil('2026-01-01', 0)).toBeNull();
  });
});
