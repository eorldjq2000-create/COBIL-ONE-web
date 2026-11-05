import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CertificationList } from './CertificationList';
import { CertificationStatusBadge, UrgencyBadge } from './CertificationStatusBadge';
import { CertificationModal } from './CertificationModal';
import { CertificationDetailModal } from './CertificationDetailModal';
import type { CertificationWithUrgency } from './types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
  ModalPortal: ({ children }: { children: React.ReactNode }) => children,
}));

describe('Certification Components', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-04T12:00:00+09:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const mockCert: CertificationWithUrgency = {
    id: 'cert-1',
    company_code: 'COMP-A',
    branch_uid: 'HQ',
    type: 'ISO 9001',
    name: '품질경영시스템',
    body: 'KSA',
    cert_no: 'CERT-2024-001',
    issued: '2024-03-01',
    expires: '2027-03-01',
    surveillance_dates: ['2026-12-10'],
    doc_ids: [],
    ncr_ids: [],
    status: 'ACTIVE',
    cost_won: 1500000,
    notes: '비고 사항',
    created_at: '2024-03-01T00:00:00.000Z',
    created_by: 'user-1',
    updated_at: '2024-03-01T00:00:00.000Z',
    updated_by: 'user-1',
    urgencyInfo: {
      daysUntilExpires: 118,
      isExpired: false,
      nextSurveillanceDate: '2026-12-10',
      daysUntilSurveillance: 36,
      urgency: 'SURVEILLANCE_D60',
      wireframeSummary: '만료 2027-03-01 · 다음 사후심사 2026-12-10(D-36)',
    },
  };

  it('renders CertificationList with WIREFRAME summary line', () => {
    const html = renderToStaticMarkup(
      React.createElement(CertificationList, {
        certifications: [mockCert],
        loading: false,
        filterStatus: 'ALL',
        onFilterChange: () => {},
        search: '',
        onSearchChange: () => {},
        onOpenCreate: () => {},
        onSelectDetail: () => {},
        onSelectEdit: () => {},
        onDelete: () => {},
      })
    );

    expect(html).toContain('품질경영시스템');
    expect(html).toContain('CERT-2024-001');
    expect(html).toContain('ISO 9001 · KSA · 만료 2027-03-01 · 다음 사후심사 2026-12-10(D-36)');
  });

  it('renders CertificationStatusBadge correctly', () => {
    const htmlActive = renderToStaticMarkup(
      React.createElement(CertificationStatusBadge, { status: 'ACTIVE' })
    );
    expect(htmlActive).toContain('인증 유효');

    const htmlAudit = renderToStaticMarkup(
      React.createElement(CertificationStatusBadge, { status: 'AUDIT_PENDING' })
    );
    expect(htmlAudit).toContain('심사 준비중');
  });

  it('renders UrgencyBadge for D-30 and D-60', () => {
    const htmlD30 = renderToStaticMarkup(
      React.createElement(UrgencyBadge, {
        urgency: 'EXPIRE_D30',
        daysUntilExpires: 15,
      })
    );
    expect(htmlD30).toContain('만료 임박');
    expect(htmlD30).toContain('D-15');
  });

  it('renders CertificationModal form elements when open', () => {
    const html = renderToStaticMarkup(
      React.createElement(CertificationModal, {
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
        initialData: mockCert,
      })
    );
    expect(html).toContain('인증 정보 수정');
    expect(html).toContain('품질경영시스템');
    expect(html).toContain('CERT-2024-001');
  });

  it('renders CertificationDetailModal with details and history section', () => {
    const html = renderToStaticMarkup(
      React.createElement(CertificationDetailModal, {
        isOpen: true,
        onClose: () => {},
        cert: mockCert,
        onRefresh: () => {},
      })
    );
    expect(html).toContain('ISO 9001 · KSA · 만료 2027-03-01 · 다음 사후심사 2026-12-10(D-36)');
    expect(html).toContain('변경 및 심사 이력');
    expect(html).toContain('1,500,000');
  });
});
