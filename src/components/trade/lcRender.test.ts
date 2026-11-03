import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import LcList, { LcListProps } from './LcList';
import LcForm from './LcForm';
import type { LcRow } from './lcForm.logic';

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => React.createElement('div', { 'data-portal': 'true' }, children),
}));

const t = (k: string) => k;
const noop = () => {};
const row: LcRow = {
  id: 'lc1', rev: 1, lc_number: 'M12AB', issuing_bank: 'Bank', applicant: 'ACME', beneficiary: 'Cobil',
  port_of_loading: { name: 'BUSAN', locode: 'KRPUS' }, port_of_discharge: { name: 'LA', locode: null },
  latest_shipment_date: '2026-12-10', expiry_date: '2026-12-31', presentation_days: 21, max_weight_kg: null,
  amount: '1000', currency: 'USD', tolerance_pct: 0, partial_shipment: 'ALLOWED', bank_holidays: [], memo: '',
};

function list(over: Partial<LcListProps>): string {
  return renderToStaticMarkup(React.createElement(LcList, {
    t, canEdit: true, status: 'ready', rows: [row], keyword: '', notice: null, busy: false, docsHref: '/orders/trade-docs',
    onKeyword: noop, onReload: noop, onNew: noop, onEdit: noop, onDelete: noop, ...over,
  }));
}

describe('LC screens render', () => {
  it('shows only the existing fallback text when the module is closed (flag off)', () => {
    const html = list({ status: 'closed' });
    expect(html).toContain('무역 서류 인식은 준비 중입니다.');
    expect(html).not.toContain('신용장 등록');
    expect(html).not.toContain('M12AB');
  });

  it('lists rows with edit controls for sales writers', () => {
    const html = list({});
    expect(html).toContain('M12AB');
    expect(html).toContain('1,000 USD');
    expect(html).toContain('신용장 등록');
    expect(html).toContain('수정');
    expect(html).toContain('/orders/trade-docs');
  });

  it('hides create/edit/delete for viewers', () => {
    const html = list({ canEdit: false });
    expect(html).toContain('M12AB');
    expect(html).not.toContain('신용장 등록');
    expect(html).not.toContain('>삭제<');
  });

  it('shows empty and error states', () => {
    expect(list({ rows: [] })).toContain('등록된 신용장이 없습니다');
    expect(list({ status: 'error', errorCode: 'FORBIDDEN' })).toContain('이 작업을 할 권한이 없습니다');
  });

  it('form renders create mode empty and edit mode with locked number', () => {
    const save = vi.fn();
    const create = renderToStaticMarkup(React.createElement(LcForm, { t, editing: null, busy: false, onSave: save, onClose: noop }));
    expect(create).toContain('data-portal');
    expect(create).toContain('신용장 등록');
    expect(create).toContain('value="21"');
    const edit = renderToStaticMarkup(React.createElement(LcForm, { t, editing: row, busy: false, onSave: save, onClose: noop }));
    expect(edit).toContain('신용장 수정');
    expect(edit).toMatch(/disabled=""[^>]*value="M12AB"/);
    expect(save).not.toHaveBeenCalled();
  });
});
