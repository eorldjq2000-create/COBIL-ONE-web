import { describe, it, expect } from 'vitest';
import {
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_TEST_EVENT,
  webhookEventId,
  buildWebhookPayload,
  serializeWebhookBody,
  loadEventData,
  MAX_WEBHOOK_PAYLOAD_BYTES,
} from './webhookEvents';

describe('webhookEvents', () => {
  it('defines 5 production event types and 1 test event type', () => {
    expect(WEBHOOK_EVENT_TYPES).toEqual([
      'sales_order.confirmed',
      'shipment.created',
      'inventory.adjusted',
      'approval.completed',
      'tax_invoice.registered',
    ]);
    expect(WEBHOOK_TEST_EVENT).toBe('webhook.test');
  });

  describe('webhookEventId', () => {
    it('generates deterministic id starting with evt_', () => {
      const id1 = webhookEventId('sales_order.confirmed', 'cobil', 'so_123');
      const id2 = webhookEventId('sales_order.confirmed', 'cobil', 'so_123');
      const id3 = webhookEventId('sales_order.confirmed', 'cobil', 'so_456');

      expect(id1).toBe(id2);
      expect(id1).not.toBe(id3);
      expect(id1.startsWith('evt_')).toBe(true);
      expect(id1.length).toBe(36); // evt_ (4) + 32 hex chars
    });
  });

  describe('buildWebhookPayload', () => {
    it('sets version 1, KST +09:00 timestamp and given fields', () => {
      const testEpoch = 1791475200000; // 2026-10-08T16:00:00Z -> 2026-10-09T01:00:00+09:00
      const payload = buildWebhookPayload({
        id: 'evt_test',
        type: 'sales_order.confirmed',
        company_code: 'cobil',
        data: { test: true },
        now: testEpoch,
      });

      expect(payload.id).toBe('evt_test');
      expect(payload.type).toBe('sales_order.confirmed');
      expect(payload.version).toBe(1);
      expect(payload.company_code).toBe('cobil');
      expect(payload.timestamp.endsWith('+09:00')).toBe(true);
      expect(payload.data).toEqual({ test: true });
    });
  });

  describe('serializeWebhookBody', () => {
    it('returns standard body if within 64KB', () => {
      const payload = buildWebhookPayload({
        id: 'evt_small',
        type: 'shipment.created',
        company_code: 'cobil',
        data: { shipment_no: 'SH-001' },
      });
      const body = serializeWebhookBody(payload);
      expect(Buffer.byteLength(body, 'utf8')).toBeLessThanOrEqual(MAX_WEBHOOK_PAYLOAD_BYTES);
      const parsed = JSON.parse(body);
      expect(parsed.data.shipment_no).toBe('SH-001');
    });

    it('truncates arrays and adds *_truncated when payload exceeds 64KB (~70KB)', () => {
      const largeItems = Array.from({ length: 300 }, (_, i) => ({
        item_id: `item_${i}`,
        item_name: '상품이름_테스트_'.repeat(12),
        price: 15000 + i,
      }));

      const payload = buildWebhookPayload({
        id: 'evt_large',
        type: 'sales_order.confirmed',
        company_code: 'cobil',
        data: { client_id: 'client_1', items: largeItems },
      });

      const initialLength = Buffer.byteLength(JSON.stringify(payload), 'utf8');
      expect(initialLength).toBeGreaterThan(MAX_WEBHOOK_PAYLOAD_BYTES);

      const serialized = serializeWebhookBody(payload);
      expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThanOrEqual(MAX_WEBHOOK_PAYLOAD_BYTES);

      const parsed = JSON.parse(serialized);
      expect(parsed.data.items_truncated).toBe(true);
      expect(parsed.data.items.length).toBeLessThanOrEqual(200);
    });
  });

  describe('loadEventData', () => {
    it('returns null for non sales_order event without DB read', async () => {
      const mockDb = {
        collection: () => { throw new Error('should not call'); },
      };
      const res = await loadEventData(mockDb, 'cobil', 'shipment.created', 'ship_1');
      expect(res).toBeNull();
    });

    it('returns null if SalesOrder document does not exist', async () => {
      const mockDb = {
        collection: () => ({
          doc: () => ({
            collection: () => ({
              doc: () => ({
                get: async () => ({ exists: false }),
              }),
            }),
          }),
        }),
      };
      const res = await loadEventData(mockDb, 'cobil', 'sales_order.confirmed', 'so_999');
      expect(res).toBeNull();
    });

    it('returns exact allowed fields matching toApiObject schema', async () => {
      const mockDocData = {
        order_no: 'SO-2026-001',
        order_date: '2026-10-08',
        client_id: 'cli_01',
        client_name: '고객사A',
        total_amount: 500000,
        status: 'CONFIRMED',
        items: [
          { item_id: 'it_1', item_name: '아이템1', quantity: 10, price: 50000 },
        ],
        _secret_note: '내부용메모',
      };

      const mockDb = {
        collection: (c: string) => {
          expect(c).toBe('Companies');
          return {
            doc: (cc: string) => {
              expect(cc).toBe('cobil');
              return {
                collection: (sub: string) => {
                  expect(sub).toBe('SalesOrders');
                  return {
                    doc: (id: string) => {
                      expect(id).toBe('so_001');
                      return {
                        get: async () => ({ exists: true, data: () => mockDocData }),
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };

      const res = await loadEventData(mockDb, 'cobil', 'sales_order.confirmed', 'so_001');
      expect(res).not.toBeNull();
      expect(res?.id).toBe('so_001');
      expect(res?.client_id).toBe('cli_01');
      expect(res?.items).toHaveLength(1);
      expect((res as any)._secret_note).toBeUndefined();
    });
  });
});
