import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { OrderStatusBadge } from './OrderStatusBadge';
import { ShipmentStatusBadge } from './ShipmentStatusBadge';
import { PortalSummaryCards } from './PortalSummaryCards';
import { DeliveryNoteModal } from './DeliveryNoteModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
  }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/portal',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-portal': 'true' }, children),
}));

describe('Portal UI Components render test', () => {
  describe('OrderStatusBadge', () => {
    it('각 주문 단계별 라벨을 올바르게 렌더링한다', () => {
      const htmlReceived = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'RECEIVED' }));
      expect(htmlReceived).toContain('접수');

      const htmlApproved = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'APPROVED' }));
      expect(htmlApproved).toContain('승인');

      const htmlPartial = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'PARTIAL' }));
      expect(htmlPartial).toContain('부분출하');

      const htmlShipped = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'SHIPPED' }));
      expect(htmlShipped).toContain('출하완료');

      const htmlDelivered = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'DELIVERED' }));
      expect(htmlDelivered).toContain('배송완료');

      const htmlRejected = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'REJECTED' }));
      expect(htmlRejected).toContain('반려');

      const htmlCanceled = renderToStaticMarkup(React.createElement(OrderStatusBadge, { stage: 'CANCELED' }));
      expect(htmlCanceled).toContain('취소');
    });
  });

  describe('ShipmentStatusBadge', () => {
    it('출하 상태별 라벨을 올바르게 렌더링한다', () => {
      const htmlDelivered = renderToStaticMarkup(React.createElement(ShipmentStatusBadge, { status: 'DELIVERED' }));
      expect(htmlDelivered).toContain('배송완료');

      const htmlInTransit = renderToStaticMarkup(React.createElement(ShipmentStatusBadge, { status: 'IN_TRANSIT' }));
      expect(htmlInTransit).toContain('배송중');

      const htmlPreparing = renderToStaticMarkup(React.createElement(ShipmentStatusBadge, { status: 'PREPARING' }));
      expect(htmlPreparing).toContain('출하준비');
    });
  });

  describe('PortalSummaryCards', () => {
    it('미결 주문, 이번달 출하, 미수 잔액을 렌더링한다', () => {
      const summary = {
        in_progress_orders: 5,
        shipments_this_month: 12,
        receivable_balance: 1500000,
        as_of: '2026-11-04 12:00:00',
      };
      const html = renderToStaticMarkup(React.createElement(PortalSummaryCards, { summary, loading: false }));
      expect(html).toContain('미결 주문');
      expect(html).toContain('5');
      expect(html).toContain('이번 달 출하');
      expect(html).toContain('12');
      expect(html).toContain('미수 잔액');
      expect(html).toContain('1,500,000');
    });
  });

  describe('DeliveryNoteModal', () => {
    it('거래명세서 모달 정보가 정상 렌더링된다', () => {
      const note = {
        id: 'shp-1',
        shipment_no: 'SHP-001',
        shipped_at: '2026-11-03',
        seller: { company_name: '(주)코빌상사', biz_no: '123-45-67890' },
        client: { client_id: 'cl-1', client_name: '(주)한빛상사' },
        items: [
          { item_name: '브래킷 A', spec: '10x10', qty: 100, unit_price: 1500, amount: 150000 },
        ],
        total_amount: 150000,
      };

      const html = renderToStaticMarkup(React.createElement(DeliveryNoteModal, {
        note,
        isOpen: true,
        onClose: vi.fn(),
      }));

      expect(html).toContain('거래명세서');
      expect(html).toContain('(주)한빛상사');
      expect(html).toContain('(주)코빌상사');
      expect(html).toContain('브래킷 A');
      expect(html).toContain('150,000');
    });
  });
});
