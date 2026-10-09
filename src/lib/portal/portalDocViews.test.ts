import { describe, expect, it } from 'vitest';
import {
  toPortalShipmentSummaryView,
  toPortalDeliveryNoteView,
  toPortalInvoiceSummaryView,
  toPortalLedgerEntryView,
} from './portalDocViews';
import type { LedgerEntry } from '@/lib/sales/receivableLedger';

describe('portalDocViews', () => {
  const FORBIDDEN_INTERNAL_KEYS = [
    'memo',
    'created_by',
    'cost',
    'receiver_phone',
    'receiver_name',
    'seal_data_url',
    'internal_note',
  ];

  function collectKeys(obj: any): string[] {
    if (!obj || typeof obj !== 'object') return [];
    let keys: string[] = [];
    if (Array.isArray(obj)) {
      for (const item of obj) {
        keys = keys.concat(collectKeys(item));
      }
    } else {
      for (const [k, v] of Object.entries(obj)) {
        keys.push(k);
        keys = keys.concat(collectKeys(v));
      }
    }
    return keys;
  }

  it('toPortalShipmentSummaryView: contains 0 forbidden internal keys', () => {
    const dirtyDoc = {
      id: 'SH-001',
      shipment_no: 'TRK-100',
      order_number: 'ORD-100',
      carrier_name: 'CJ대한통운',
      tracking_number: '1234567890',
      status: 'SHIPPED',
      created_at: '2026-10-09T00:00:00.000Z',
      delivered_at: '2026-10-10T00:00:00.000Z',
      memo: '비공개 메모',
      created_by: 'uid-admin',
      cost: 50000,
      receiver_phone: '010-1234-5678',
      receiver_name: '홍길동',
      seal_data_url: 'data:image/png;base64,1234',
      internal_note: '관리자 전용 비망록',
    };

    const view = toPortalShipmentSummaryView(dirtyDoc);
    const keys = collectKeys(view);

    for (const forbidden of FORBIDDEN_INTERNAL_KEYS) {
      expect(keys).not.toContain(forbidden);
    }

    expect(view.shipment_no).toBe('TRK-100');
    expect(view.carrier_name).toBe('CJ대한통운');
    expect(view.tracking_url).toBeDefined();
    expect(view.status).toBe('SHIPPED');
  });

  it('toPortalDeliveryNoteView: contains 0 forbidden internal keys in seller, client, items', () => {
    const dirtyParams = {
      shipment: {
        id: 'SH-001',
        shipment_no: 'TRK-100',
        created_at: '2026-10-09T00:00:00.000Z',
        memo: '출하 내부 메모',
        created_by: 'uid-user',
        receiver_phone: '010-9999-8888',
        receiver_name: '수령자',
        internal_note: '출하 노트',
        items: [
          {
            item_name: '볼트',
            spec: 'M8',
            qty: 10,
            unit_price: 500,
            amount: 5000,
            cost: 200,
            memo: '원가 절감품',
            internal_note: '품목 내부 메모',
          },
        ],
      },
      sellerProfile: {
        company_name: '코빌 공급사',
        biz_no: '123-45-67890',
        ceo_name: '대표자',
        address: '서울시',
        phone: '02-1234-5678',
        seal_data_url: 'data:image/png;base64,SEAL_SECRET',
        memo: '회사 내부 비고',
        created_by: 'uid-master',
      },
      client: {
        client_id: 'CLI-X',
        client_name: '고객사 X',
      },
    };

    const view = toPortalDeliveryNoteView(dirtyParams);
    const keys = collectKeys(view);

    for (const forbidden of FORBIDDEN_INTERNAL_KEYS) {
      expect(keys).not.toContain(forbidden);
    }

    expect(view.seller.company_name).toBe('코빌 공급사');
    expect(view.seller.biz_no).toBe('123-45-67890');
    expect((view.seller as any).seal_data_url).toBeUndefined();
    expect(view.items[0].item_name).toBe('볼트');
    expect(view.items[0].qty).toBe(10);
    expect(view.items[0].amount).toBe(5000);
    expect((view.items[0] as any).cost).toBeUndefined();
    expect(view.total_amount).toBe(5000);
  });

  it('toPortalInvoiceSummaryView: contains 0 forbidden internal keys', () => {
    const dirtyDoc = {
      id: 'INV-001',
      date: '2026-10-09',
      supply_amount: 100000,
      tax_amount: 10000,
      total: 110000,
      status: 'ISSUED',
      app_no: 'APP-123456',
      memo: '세금계산서 메모',
      created_by: 'uid-accountant',
      cost: 80000,
      receiver_phone: '010-0000-0000',
      receiver_name: '세무담당',
      seal_data_url: 'data:image/png;base64,INVOICE_SEAL',
      internal_note: '매출 계산서 비망',
    };

    const view = toPortalInvoiceSummaryView(dirtyDoc);
    const keys = collectKeys(view);

    for (const forbidden of FORBIDDEN_INTERNAL_KEYS) {
      expect(keys).not.toContain(forbidden);
    }

    expect(view.supply_amount).toBe(100000);
    expect(view.tax_amount).toBe(10000);
    expect(view.total).toBe(110000);
    expect(view.status).toBe('ISSUED');
  });

  it('toPortalLedgerEntryView: contains 0 forbidden internal keys', () => {
    const entry: LedgerEntry = {
      occurred_at: '2026-10-09',
      type: 'SALE',
      amount: 100000,
      ref_type: 'SHIPMENT',
      ref_id: 'SH-101',
      balance: 100000,
    };

    const dirtyEntry = {
      ...entry,
      memo: '원장 메모',
      created_by: 'uid-admin',
      cost: 50000,
      receiver_phone: '010-0000-0000',
      receiver_name: '수령인',
      seal_data_url: 'data:image/png;base64,SEAL',
      internal_note: '내부 비망록',
    };

    const view = toPortalLedgerEntryView(dirtyEntry as any);
    const keys = collectKeys(view);

    for (const forbidden of FORBIDDEN_INTERNAL_KEYS) {
      expect(keys).not.toContain(forbidden);
    }

    expect(view.type).toBe('SALE');
    expect(view.amount).toBe(100000);
    expect(view.balance).toBe(100000);
    expect(view.ref_no).toBe('SH-101');
  });
});
