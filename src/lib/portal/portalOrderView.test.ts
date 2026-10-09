import { describe, expect, it } from 'vitest';
import {
  toPortalOrderDetailView,
  toPortalOrderItemView,
  toPortalOrderShipmentView,
  toPortalOrderSummaryView,
} from './portalOrderView';

const FORBIDDEN_FIELDS = [
  'memo',
  'internal_note',
  'internal_memo',
  'list_price',
  'price_source',
  'created_by',
  'assignee',
  'cost',
  'branch',
  'branch_id',
  'branch_uid',
  'margin',
  'profit',
];

describe('portalOrderView', () => {
  it('1. 주문 및 품목에 내부 필드가 포함되어 있어도 응답 키에 0개 노출 (허용 필드 방식)', () => {
    const rawOrder = {
      id: 'SO-100',
      order_number: 'ORD-2026-001',
      created_at: '2026-10-09T09:00:00.000Z',
      total_amount: 50000,
      status: 'APPROVED',
      memo: '고객에게 절대 노출 금지',
      internal_note: '영업팀 마진 20%',
      list_price: 60000,
      price_source: 'MANUAL_DISCOUNT',
      created_by: 'staff-user-1',
      assignee: 'manager-kim',
      cost: 30000,
      branch_id: 'BRANCH-SEOUL',
      items: [
        {
          item_name: '테스트 부품',
          spec: '100x200',
          qty: 5,
          unit_price: 10000,
          amount: 50000,
          shipped_qty: 0,
          cost: 6000,
          list_price: 12000,
          price_source: 'TIER_B',
          memo: '품목 내부 메모',
        },
      ],
    };

    const summary = toPortalOrderSummaryView(rawOrder);
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(summary).not.toHaveProperty(forbidden);
    }
    expect(summary).toEqual({
      id: 'SO-100',
      order_number: 'ORD-2026-001',
      created_at: '2026-10-09',
      total_amount: 50000,
      stage: 'APPROVED',
      item_count: 1,
    });

    const detail = toPortalOrderDetailView(rawOrder);
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(detail).not.toHaveProperty(forbidden);
    }
    expect(detail.items).toHaveLength(1);
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(detail.items[0]).not.toHaveProperty(forbidden);
    }
    expect(detail.items[0]).toEqual({
      item_name: '테스트 부품',
      spec: '100x200',
      qty: 5,
      unit_price: 10000,
      amount: 50000,
      shipped_qty: 0,
    });
  });

  it('2. items[] 가 비어 있고 하위 Items(fallbackSubItems) 가 있는 경우 하위 컬렉션 품목 매핑', () => {
    const rawOrderEmptyItems = {
      id: 'SO-200',
      order_number: 'ORD-2026-002',
      created_at: '2026-10-09T10:00:00.000Z',
      total_amount: 20000,
      status: 'PENDING',
      items: [],
    };

    const subcollectionItems = [
      {
        id: 'sub-item-1',
        item_name: '하위 부품 A',
        spec: 'A-Type',
        qty: 2,
        unit_price: 10000,
        amount: 20000,
        shipped_qty: 0,
        cost: 4000,
      },
    ];

    const detail = toPortalOrderDetailView(rawOrderEmptyItems, subcollectionItems);
    expect(detail.items).toHaveLength(1);
    expect(detail.items[0]).toEqual({
      item_name: '하위 부품 A',
      spec: 'A-Type',
      qty: 2,
      unit_price: 10000,
      amount: 20000,
      shipped_qty: 0,
    });
    expect(detail.items[0]).not.toHaveProperty('cost');
  });

  it('3. toPortalOrderShipmentView 내부 정보 격리 및 KST 날짜 변환', () => {
    const rawShipment = {
      id: 'SHIP-1',
      shipment_no: 'TRK-999',
      status: 'DELIVERED',
      created_at: '2026-10-05T01:00:00.000Z',
      driver_name: '김기사',
      cost: 5000,
    };

    const view = toPortalOrderShipmentView(rawShipment);
    expect(view).toEqual({
      shipment_no: 'TRK-999',
      status: 'DELIVERED',
      created_at: '2026-10-05',
    });
    expect(view).not.toHaveProperty('driver_name');
    expect(view).not.toHaveProperty('cost');
  });
});
