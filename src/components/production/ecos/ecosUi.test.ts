import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import EcoImpactTable from './EcoImpactTable';
import DrawingPreviewModal from './DrawingPreviewModal';
import BomRevisionHistoryModal from './BomRevisionHistoryModal';
import EcoDetailModal from './EcoDetailModal';
import { EcoDoc, DrawingDoc, BomVersionDoc } from '@/lib/production/ecos/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k
  })
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'modal-portal' }, children)
}));

describe('ECO UI Components', () => {
  it('renders EcoImpactTable with correct counts and order items', () => {
    const html = renderToStaticMarkup(
      React.createElement(EcoImpactTable, {
        impact: {
          open_orders: [
            { orderId: 'ORD-1', orderNo: 'PO-001', product_name: '브래킷A', quantity: 50, status: 'IN_PROGRESS', bom_rev: 'A' }
          ],
          stock_qty: 120,
          open_pos: [
            { poId: 'PO-9', poNo: 'PO-BUY-1', status: 'ORDERED', itemId: 'MAT-STEEL', remainingQty: 10 }
          ],
          summary: { openOrderCount: 1, totalStockQty: 120, openPoCount: 1, affectedParentCount: 0 }
        }
      })
    );

    expect(html).toContain('진행 생산지시');
    expect(html).toContain('현재 재고');
    expect(html).toContain('미입고 발주');
    expect(html).toContain('PO-001');
    expect(html).toContain('120');
  });

  it('renders DrawingPreviewModal when open', () => {
    const dummyDrawing: DrawingDoc = {
      id: 'DWG-1',
      item_id: 'ITEM-BRACKET',
      rev: 'C',
      file: { id: 'F1', name: 'bracket-c.pdf', url: 'https://example.com/bracket.pdf' },
      status: 'ACTIVE'
    };

    const html = renderToStaticMarkup(
      React.createElement(DrawingPreviewModal, {
        isOpen: true,
        onClose: () => {},
        drawing: dummyDrawing
      })
    );

    expect(html).toContain('도면 미리보기');
    expect(html).toContain('ITEM-BRACKET');
    expect(html).toContain('bracket-c.pdf');
  });

  it('renders BomRevisionHistoryModal with revisions', () => {
    const dummyVersions: BomVersionDoc[] = [
      {
        id: 'A',
        rev: 'A',
        effective_date: '2026-01-01',
        status: 'ACTIVE',
        materials: [{ name: '자재1', qty: 2, unit: 'EA' }],
        product_name: '브래킷A',
        unit: 'EA'
      }
    ];

    const html = renderToStaticMarkup(
      React.createElement(BomRevisionHistoryModal, {
        isOpen: true,
        onClose: () => {},
        productName: '브래킷A',
        versions: dummyVersions
      })
    );

    expect(html).toContain('BOM 개정 이력');
    expect(html).toContain('브래킷A');
    expect(html).toContain('개정 A');
    expect(html).toContain('현재 활성 버전');
  });

  it('renders EcoDetailModal with details and status', () => {
    const dummyEco: EcoDoc = {
      id: 'ECO-1',
      no: 'ECO-202611-0004',
      title: '두께 2T에서 2.3T로 변경',
      bom_id: 'BOM-1',
      item_ids: ['MAT-STEEL'],
      reason: '고객사 강도 향상 요청',
      from_rev: 'B',
      to_rev: 'C',
      effective_date: '2026-11-20',
      impact: {
        open_orders: [],
        stock_qty: 120,
        open_pos: [],
        summary: { openOrderCount: 0, totalStockQty: 120, openPoCount: 0, affectedParentCount: 0 }
      },
      approval_doc_id: 'APP-100',
      status: 'APPROVED',
      new_materials: [{ name: '철판 2.3T', qty: 1, unit: 'EA' }]
    };

    const html = renderToStaticMarkup(
      React.createElement(EcoDetailModal, {
        isOpen: true,
        onClose: () => {},
        eco: dummyEco,
        onRefresh: () => {}
      })
    );

    expect(html).toContain('ECO-202611-0004');
    expect(html).toContain('두께 2T에서 2.3T로 변경');
    expect(html).toContain('승인 완료');
    expect(html).toContain('적용일에 반영하기');
  });
});
