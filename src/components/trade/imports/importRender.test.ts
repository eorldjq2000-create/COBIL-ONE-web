import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { formatKrw, formatForeign, formatNumber } from './types';
import ImportStatusBadge from './ImportStatusBadge';
import ImportShipmentList from './ImportShipmentList';
import ImportDetailHeader from './ImportDetailHeader';
import type { ImportShipment } from './types';

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-portal': 'true' }, children),
}));

const t = (k: string) => k;
const noop = () => {};

const sampleShipment: ImportShipment = {
  id: 'imp-1',
  shipment_no: 'IM-261104-0001',
  po_ids: ['PO-1'],
  supplier_id: 'S1',
  supplier_name: 'ACME Corp',
  currency: 'USD',
  fx_rate_at_po: 1380,
  bl_no: 'MSKU1234',
  eta: '2026-11-20',
  lines: [
    {
      item_id: 'it1',
      item_name: '센서A',
      qty: 1000,
      unit_price_foreign: 10,
      amount_foreign: 10000,
      goods_amount_krw: 13800000,
      allocated_duty_krw: 1104000,
      allocated_cost_krw: 1524000,
      landed_unit_cost_krw: 15324,
    },
  ],
  costs: [],
  allocation_method: 'VALUE',
  status: 'CLEARED',
  trade_doc_ids: [],
  created_at: null,
  created_by: 'u1',
};

describe('Import UI Formatters and Static Render', () => {
  it('formatKrw, formatForeign, formatNumber formats correctly', () => {
    expect(formatKrw(15324)).toBe('15,324 원');
    expect(formatForeign(10000, 'USD')).toBe('USD 10,000.00');
    expect(formatNumber(1000)).toBe('1,000');
  });

  it('ImportStatusBadge renders correct badge label', () => {
    const html1 = renderToStaticMarkup(React.createElement(ImportStatusBadge, { status: 'ORDERED', t }));
    expect(html1).toContain('발주완료');

    const html2 = renderToStaticMarkup(React.createElement(ImportStatusBadge, { status: 'CLEARED', t }));
    expect(html2).toContain('통관완료');

    const html3 = renderToStaticMarkup(React.createElement(ImportStatusBadge, { status: 'CLOSED', t }));
    expect(html3).toContain('정산마감');
  });

  it('ImportShipmentList renders table with shipment details', () => {
    const html = renderToStaticMarkup(
      React.createElement(ImportShipmentList, {
        t,
        list: [sampleShipment],
        loading: false,
        statusFilter: 'ALL',
        onStatusFilter: noop,
        keyword: '',
        onKeyword: noop,
        onSelectShipment: noop,
        onOpenCreate: noop,
      })
    );
    expect(html).toContain('IM-261104-0001');
    expect(html).toContain('ACME Corp');
    expect(html).toContain('MSKU1234');
    expect(html).toContain('수입 건 등록');
    expect(html).toContain('통관완료');
  });

  it('ImportDetailHeader renders shipment information and navigation', () => {
    const html = renderToStaticMarkup(
      React.createElement(ImportDetailHeader, {
        t,
        shipment: sampleShipment,
        onBack: noop,
      })
    );
    expect(html).toContain('IM-261104-0001');
    expect(html).toContain('ACME Corp');
    expect(html).toContain('1380 원');
  });
});
