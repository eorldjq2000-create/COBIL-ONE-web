import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RentalStatusBadge } from './RentalStatusBadge';
import { RentalContractList } from './RentalContractList';
import { RentalHeader } from './RentalHeader';
import { formatCurrency, formatNumber } from './RentalNumberFormat';
import type { RentalContract } from '@/lib/rental/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'portal' }, children),
}));

describe('Rental UI Components tests', () => {
  it('formats currency with 원 suffix and numbers properly without toLocaleString in tsx', () => {
    expect(formatCurrency(150000)).toBe('150,000 원');
    expect(formatNumber(1095)).toBe('1,095');
  });

  it('renders status badges with correct texts', () => {
    const htmlActive = renderToStaticMarkup(
      React.createElement(RentalStatusBadge, { status: 'ACTIVE' })
    );
    expect(htmlActive).toContain('운용중');

    const htmlReturn = renderToStaticMarkup(
      React.createElement(RentalStatusBadge, { status: 'RETURN_REQUESTED' })
    );
    expect(htmlReturn).toContain('회수요청');

    const htmlReturned = renderToStaticMarkup(
      React.createElement(RentalStatusBadge, { status: 'RETURNED' })
    );
    expect(htmlReturned).toContain('회수완료');
  });

  it('renders header with tabs and action button', () => {
    const html = renderToStaticMarkup(
      React.createElement(RentalHeader, {
        activeTab: 'RENTAL',
        onTabChange: vi.fn(),
        onOpenCreate: vi.fn(),
      })
    );
    expect(html).toContain('리스·렌탈 계약 관리');
    expect(html).toContain('대여(렌탈) 계약');
    expect(html).toContain('임차(리스) 계약');
    expect(html).toContain('월 청구 관리');
    expect(html).toContain('계약 등록');
  });

  it('renders contract list faithfully to WIREFRAME layout', () => {
    const mockContract: RentalContract = {
      id: 'RT-0003',
      contract_no: 'RT-0003',
      kind: 'RENTAL',
      asset_id: 'AST-1',
      asset_name: '정수기 ×5',
      client_id: 'CLI-1',
      client_name: '한빛상사',
      start_date: '2026-01-01',
      end_date: '2027-12-31',
      monthly_fee: 150000,
      deposit: 500000,
      billing_day: 25,
      status: 'ACTIVE',
      next_billing_date: '2026-11-25',
      branch_uid: 'HQ',
    };

    const html = renderToStaticMarkup(
      React.createElement(RentalContractList, {
        contracts: [mockContract],
        loading: false,
        onSelectContract: vi.fn(),
      })
    );

    // Wireframe layout components: RT-0003 정수기 ×5 · 한빛상사 · 월 150,000 원 · 2026-01~2027-12 · 다음 청구 11-25
    expect(html).toContain('RT-0003');
    expect(html).toContain('정수기 ×5');
    expect(html).toContain('한빛상사');
    expect(html).toContain('150,000 원');
    expect(html).toContain('2026-01~2027-12');
    expect(html).toContain('11-25');
  });
});
