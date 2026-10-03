import { describe, expect, it, vi } from 'vitest';
import {
  checkShipmentIdempotency,
  computeShipmentRequestHash,
  isValidIdempotencyKey,
  parseShipmentIdempotencyKey,
} from './shipmentIdempotency';

describe('shipmentIdempotency', () => {
  describe('key format and parsing', () => {
    it('validates 8~64 alphanumeric, dash, and underscore characters', () => {
      expect(isValidIdempotencyKey('12345678')).toBe(true);
      expect(isValidIdempotencyKey('key-valid_1234-abcd')).toBe(true);
      expect(isValidIdempotencyKey('a'.repeat(64))).toBe(true);

      expect(isValidIdempotencyKey('1234567')).toBe(false);
      expect(isValidIdempotencyKey('a'.repeat(65))).toBe(false);
      expect(isValidIdempotencyKey('')).toBe(false);
      expect(isValidIdempotencyKey('has space 1234')).toBe(false);
      expect(isValidIdempotencyKey('invalid@key!')).toBe(false);
    });

    it('parses null/undefined as valid with null key for backward compatibility', () => {
      expect(parseShipmentIdempotencyKey(null)).toEqual({ valid: true, key: null });
      expect(parseShipmentIdempotencyKey(undefined)).toEqual({ valid: true, key: null });
    });

    it('parses valid header key', () => {
      expect(parseShipmentIdempotencyKey('valid-key-1234')).toEqual({
        valid: true,
        key: 'valid-key-1234',
      });
    });

    it('rejects invalid key format with valid=false', () => {
      expect(parseShipmentIdempotencyKey('short')).toEqual({ valid: false, key: null });
      expect(parseShipmentIdempotencyKey('')).toEqual({ valid: false, key: null });
      expect(parseShipmentIdempotencyKey('bad/slash/key')).toEqual({ valid: false, key: null });
    });
  });

  describe('request hash normalization', () => {
    it('generates identical hash regardless of lines array order', () => {
      const hash1 = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-CENTRAL',
        lines: [
          { item_key: 'ITEM-B', qty: 2 },
          { item_key: 'ITEM-A', qty: 5 },
        ],
      });

      const hash2 = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-CENTRAL',
        lines: [
          { item_key: 'ITEM-A', qty: 5 },
          { item_key: 'ITEM-B', qty: 2 },
        ],
      });

      expect(hash1).toBe(hash2);
    });

    it('generates identical hash regardless of items array order', () => {
      const hash1 = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-CENTRAL',
        items: [
          { item_id: 'ITEM-B', qty: 2 },
          { item_id: 'ITEM-A', qty: 5 },
        ],
      });

      const hash2 = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-CENTRAL',
        items: [
          { item_id: 'ITEM-A', qty: 5 },
          { item_id: 'ITEM-B', qty: 2 },
        ],
      });

      expect(hash1).toBe(hash2);
    });

    it('generates different hash when qty or warehouse or order changes', () => {
      const base = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-CENTRAL',
        lines: [{ item_key: 'ITEM-A', qty: 5 }],
      });

      const diffQty = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-CENTRAL',
        lines: [{ item_key: 'ITEM-A', qty: 4 }],
      });

      const diffWh = computeShipmentRequestHash({
        salesOrderId: 'SO-100',
        warehouseId: 'WH-BUSAN',
        lines: [{ item_key: 'ITEM-A', qty: 5 }],
      });

      const diffSo = computeShipmentRequestHash({
        salesOrderId: 'SO-200',
        warehouseId: 'WH-CENTRAL',
        lines: [{ item_key: 'ITEM-A', qty: 5 }],
      });

      expect(base).not.toBe(diffQty);
      expect(base).not.toBe(diffWh);
      expect(base).not.toBe(diffSo);
    });
  });

  describe('checkShipmentIdempotency in transaction', () => {
    it('returns null without querying when key is null', async () => {
      const mockGet = vi.fn();
      const res = await checkShipmentIdempotency({ get: mockGet }, { id: 'SH-1' }, null, 'hash-1');
      expect(res).toBeNull();
      expect(mockGet).not.toHaveBeenCalled();
    });

    it('returns null when document does not exist yet', async () => {
      const mockGet = vi.fn().mockResolvedValue({ exists: false, data: () => undefined });
      const res = await checkShipmentIdempotency({ get: mockGet }, { id: 'SHP_key-1' }, 'key-1', 'hash-1');
      expect(res).toBeNull();
      expect(mockGet).toHaveBeenCalledWith({ id: 'SHP_key-1' });
    });

    it('returns idempotent result when document exists with matching hash', async () => {
      const mockGet = vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ request_hash: 'hash-1', shipment_no: 'SH-2026-001' }),
      });
      const res = await checkShipmentIdempotency({ get: mockGet }, { id: 'SHP_key-1' }, 'key-1', 'hash-1');
      expect(res).toEqual({
        idempotent: true,
        shipmentId: 'SHP_key-1',
        shipmentNo: 'SH-2026-001',
      });
    });

    it('throws 409 IDEMPOTENCY_KEY_REUSED when document exists with different hash', async () => {
      const mockGet = vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ request_hash: 'hash-original', shipment_no: 'SH-2026-001' }),
      });
      await expect(
        checkShipmentIdempotency({ get: mockGet }, { id: 'SHP_key-1' }, 'key-1', 'hash-different')
      ).rejects.toMatchObject({
        message: 'IDEMPOTENCY_KEY_REUSED',
        status: 409,
        code: 'IDEMPOTENCY_KEY_REUSED',
      });
    });
  });
});
