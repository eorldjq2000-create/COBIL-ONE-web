import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LotInputRows, { LotInputRowsProps } from './LotInputRows';
import { newRow } from './lotInputRows.logic';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
  }),
}));

describe('LotInputRows render tests', () => {
  const baseProps: LotInputRowsProps = {
    inboundQty: 100,
    isFood: false,
    rows: [
      { key: '1', lotNumber: 'L-1', expiry: '2026-12-31', mfg: '2026-01-01', qty: '100' },
    ],
    unassigned: false,
    rowErrors: [],
    sumError: undefined,
    onRowsChange: vi.fn(),
    onUnassignedChange: vi.fn(),
  };

  it('renders default non-food row with 4 inputs and add-row button', () => {
    const html = renderToStaticMarkup(React.createElement(LotInputRows, { ...baseProps }));
    expect(html).toContain('lotIn_col_number');
    expect(html).toContain('lotIn_col_expiry');
    expect(html).toContain('lotIn_col_mfg');
    expect(html).toContain('lotIn_col_qty');
    expect(html).toContain('lotIn_add_row');
    expect(html).not.toContain('lotIn_required');
  });

  it('renders required label for food items', () => {
    const html = renderToStaticMarkup(React.createElement(LotInputRows, { ...baseProps, isFood: true }));
    expect(html).toContain('lotIn_required');
    expect(html).toContain('lotIn_unassigned_food');
  });

  it('hides rows when unassigned is true', () => {
    const html = renderToStaticMarkup(React.createElement(LotInputRows, { ...baseProps, unassigned: true }));
    expect(html).not.toContain('lotIn_col_number');
    expect(html).not.toContain('lotIn_add_row');
    expect(html).toContain('lotIn_unassigned');
  });

  it('renders sum mismatch when sum is incorrect', () => {
    const html = renderToStaticMarkup(
      React.createElement(LotInputRows, {
        ...baseProps,
        rows: [{ key: '1', lotNumber: 'L-1', expiry: '', mfg: '', qty: '80' }],
        sumError: 'LOT_QTY_MISMATCH',
      })
    );
    expect(html).toContain('lotIn_sum_mismatch');
  });

  it('hides add-row button when row count reaches 200', () => {
    const rows200 = Array.from({ length: 200 }, (_, i) => newRow(String(i)));
    const html = renderToStaticMarkup(React.createElement(LotInputRows, { ...baseProps, rows: rows200 }));
    expect(html).not.toContain('lotIn_add_row');
  });

  it('does not contain fixed keyword in markup', () => {
    const html = renderToStaticMarkup(React.createElement(LotInputRows, { ...baseProps }));
    expect(html).not.toContain('fixed');
  });

  it('renders error message for FOOD_EXPIRY_REQUIRED', () => {
    const html = renderToStaticMarkup(
      React.createElement(LotInputRows, {
        ...baseProps,
        isFood: true,
        rowErrors: [{ index: 0, field: 'expiry', code: 'FOOD_EXPIRY_REQUIRED' }],
      })
    );
    expect(html).toContain('lotIn_err_food_expiry_required');
  });
});
