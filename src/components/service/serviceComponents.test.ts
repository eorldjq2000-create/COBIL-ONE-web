import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import WarrantyBadge from './WarrantyBadge';
import ServiceStatusBadge from './ServiceStatusBadge';
import ServiceStatsPanel from './ServiceStatsPanel';
import ServiceList from './ServiceList';
import { formatWon, formatDateTime } from './formatters';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'portal' }, children),
}));

describe('Service UI Components', () => {
  it('formatWon: 원 단위 절사 및 포맷팅 (원 기호 없이 한글 원 표기)', () => {
    expect(formatWon(125000)).toBe('125,000 원');
    expect(formatWon(0)).toBe('0 원');
    expect(formatWon(null)).toBe('0 원');
  });

  it('formatDateTime: 유효한 ISO 일시 포맷팅', () => {
    expect(formatDateTime(null)).toBe('-');
    expect(formatDateTime('invalid')).toBe('-');
    const formatted = formatDateTime('2026-11-04T09:30:00.000Z');
    expect(formatted).toContain('2026');
  });

  it('WarrantyBadge: 상태별 텍스트 렌더링', () => {
    const htmlIn = renderToStaticMarkup(React.createElement(WarrantyBadge, { status: 'IN' }));
    expect(htmlIn).toContain('보증 중');

    const htmlOut = renderToStaticMarkup(React.createElement(WarrantyBadge, { status: 'OUT' }));
    expect(htmlOut).toContain('보증 만료');

    const htmlUnknown = renderToStaticMarkup(React.createElement(WarrantyBadge, { status: 'UNKNOWN' }));
    expect(htmlUnknown).toContain('확인 필요');
  });

  it('ServiceStatusBadge: 상태별 텍스트 렌더링', () => {
    const htmlReceived = renderToStaticMarkup(React.createElement(ServiceStatusBadge, { status: 'RECEIVED' }));
    expect(htmlReceived).toContain('접수');

    const htmlRepair = renderToStaticMarkup(React.createElement(ServiceStatusBadge, { status: 'IN_REPAIR' }));
    expect(htmlRepair).toContain('수리 중');

    const htmlDone = renderToStaticMarkup(React.createElement(ServiceStatusBadge, { status: 'DONE' }));
    expect(htmlDone).toContain('완료');
  });

  it('ServiceStatsPanel: 통계 수치 및 불량 증상 렌더링', () => {
    const mockStats = {
      total_count: 10,
      recurrent_count: 2,
      recurrent_rate: 20,
      status_counts: {
        RECEIVED: 3,
        ASSIGNED: 2,
        IN_REPAIR: 2,
        DONE: 2,
        CLOSED: 1,
        CANCELLED: 0,
      },
      symptom_breakdown: [
        { symptom: '전원 불량', count: 5 },
        { symptom: '소음 발생', count: 3 },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ServiceStatsPanel, { stats: mockStats, loading: false })
    );
    expect(html).toContain('10');
    expect(html).toContain('20%');
    expect(html).toContain('전원 불량');
  });

  it('ServiceList: 티켓 목록 테이블 렌더링', () => {
    const mockTickets = [
      {
        id: 't-1',
        no: 'AS-20261104-0001',
        client_id: 'CLI-01',
        client_name: '한빛전자',
        item_id: 'ITEM-1',
        item_name: '공기청정기',
        serial: 'SN-0001',
        symptom: '팬 작동 정지',
        photos: [],
        warranty: 'IN' as const,
        mode: 'CARRY_IN' as const,
        status: 'RECEIVED' as const,
        parts: [],
        labor_minutes: 0,
        labor_rate: 0,
        charge_total: 0,
        history: [],
        created_at: '2026-11-04T10:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(ServiceList, {
        tickets: mockTickets,
        loading: false,
        selectedStatus: 'ALL',
        onSelectStatus: vi.fn(),
        searchTerm: '',
        onSearchChange: vi.fn(),
        onSelectTicket: vi.fn(),
        onOpenIntake: vi.fn(),
      })
    );

    expect(html).toContain('AS-20261104-0001');
    expect(html).toContain('한빛전자');
    expect(html).toContain('공기청정기');
  });
});
