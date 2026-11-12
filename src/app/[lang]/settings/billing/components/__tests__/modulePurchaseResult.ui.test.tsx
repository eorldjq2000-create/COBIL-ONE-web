import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ModulePurchaseResult } from '../ModulePurchaseResult';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO' }),
}));

describe('ModulePurchaseResult', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('R1 renders opened module, activated links, removes storage, and closes on button click', async () => {
    sessionStorage.setItem(
      'cobil_module_purchase_result',
      JSON.stringify({ modules: ['scm'], links: ['L1'] }),
    );
    render(<ModulePurchaseResult />);

    expect(await screen.findByText(/스마트 SCM & 물류 모듈이 열렸어요/)).toBeDefined();
    expect(screen.getByText('지금 켜진 연결')).toBeDefined();
    expect(screen.getByText('주문→출하 자동 연결')).toBeDefined();

    const link = screen.getByRole('link', { name: '해당 메뉴로' });
    expect(link.getAttribute('href')).toBe('/ko/scm');
    expect(sessionStorage.getItem('cobil_module_purchase_result')).toBeNull();

    const closeBtn = screen.getByRole('button', { name: '닫기' });
    fireEvent.click(closeBtn);
    expect(screen.queryByTestId('module-purchase-result')).toBeNull();
  });

  it('R2 renders opened module without links section when links empty', () => {
    sessionStorage.setItem(
      'cobil_module_purchase_result',
      JSON.stringify({ modules: ['finance'], links: [] }),
    );
    render(<ModulePurchaseResult />);

    expect(screen.getByTestId('module-purchase-result')).toBeDefined();
    expect(screen.queryByText('지금 켜진 연결')).toBeNull();
    const link = screen.getByRole('link', { name: '해당 메뉴로' });
    expect(link.getAttribute('href')).toBe('/ko/finance');
  });

  it('R3 renders nothing when storage empty, invalid json, or empty modules', () => {
    // 1. 저장값 없음
    const { unmount: u1 } = render(<ModulePurchaseResult />);
    expect(screen.queryByTestId('module-purchase-result')).toBeNull();
    u1();

    // 2. 저장값 'x'
    sessionStorage.setItem('cobil_module_purchase_result', 'x');
    const { unmount: u2 } = render(<ModulePurchaseResult />);
    expect(screen.queryByTestId('module-purchase-result')).toBeNull();
    expect(sessionStorage.getItem('cobil_module_purchase_result')).toBeNull();
    u2();

    // 3. { modules: [], links: [] }
    sessionStorage.setItem(
      'cobil_module_purchase_result',
      JSON.stringify({ modules: [], links: [] }),
    );
    render(<ModulePurchaseResult />);
    expect(screen.queryByTestId('module-purchase-result')).toBeNull();
    expect(sessionStorage.getItem('cobil_module_purchase_result')).toBeNull();
  });
});
