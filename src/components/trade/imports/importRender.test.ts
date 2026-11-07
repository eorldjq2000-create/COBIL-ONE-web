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
  id: '11111111-1111-4111-8111-111111111111',
  row_version: 1,
  document_no: 'IM-261104-0001',
  supplier_id: '22222222-2222-4222-8222-222222222222',
  supplier_name: 'ACME Corp',
  incoterm: 'FOB',
  vessel_or_flight: 'MSKU1234',
  shipped_on: '2026-11-04',
  arrived_on: '2026-11-20',
  status: 'CUSTOMS_CLEARED',
};

describe('Import UI Formatters and Static Render', () => {
  it('formatKrw, formatForeign, formatNumber formats correctly', () => {
    expect(formatKrw(15324)).toBe('15,324 원');
    expect(formatForeign(10000, 'USD')).toBe('USD 10,000.00');
    expect(formatNumber(1000)).toBe('1,000');
  });

  it('ImportStatusBadge renders correct badge label', () => {
    const html1 = renderToStaticMarkup(React.createElement(ImportStatusBadge, { status: 'PLANNED', t }));
    expect(html1).toContain('선적 예정');

    const html2 = renderToStaticMarkup(React.createElement(ImportStatusBadge, { status: 'CUSTOMS_CLEARED', t }));
    expect(html2).toContain('통관완료');

    const html3 = renderToStaticMarkup(React.createElement(ImportStatusBadge, { status: 'SETTLED', t }));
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
    expect(html).toContain('통관완료');
    expect(html).toContain('목록으로');
  });
});
