// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import EhsPage from '../page';

const EXPECTED_COMPANY = 'COMP_TEST_EHS';

interface CustomMatchers<R = unknown> { toBeInTheDocument(): R; }
declare module 'vitest' {
  interface Assertion<T = any> extends CustomMatchers<T> {}
  interface AsymmetricMatchersContaining extends CustomMatchers {}
}
expect.extend({
  toBeInTheDocument: (received: unknown) => {
    const el = received as Element | null | undefined;
    return {
      pass: Boolean(el && (el.ownerDocument?.contains(el) ?? true)),
      message: () => 'expected element to be in document',
    };
  },
});

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'u-ehs-test',
      role: 'admin',
      company_code: EXPECTED_COMPANY,
      rank: '대표이사',
    },
    currentViewBranchId: null,
  }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('EHS Dashboard UI (v2)', () => {
  const mockFetch = vi.fn<typeof fetch>();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should load EHS items from /api/v2/r/ehs-* endpoints and render tabs', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      // 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다
      if (companyId !== EXPECTED_COMPANY) {
        return new Response(JSON.stringify({ error: 'INVALID_COMPANY' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/v2/r/ehs-risks')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                risk_no: 'RSK-001',
                hazard: '고소작업 추락 위험',
                workplace: '조립 1라인',
                risk_factor: '고소작업 추락 위험',
                likelihood: 3,
                impact: 4,
                risk_level: 12,
                countermeasure: '안전난간 설치',
                countermeasure_status: 'IN_PROGRESS',
                action_due_date: '2026-12-31',
                reassessment_date: '2027-01-15',
                status: 'IDENTIFIED',
                created_at: '2026-11-01T09:00:00+09:00',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/r/ehs-inspections')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: '22222222-2222-4222-8222-222222222222',
                inspection_no: 'INSP-001',
                title: '11월 정기 안전점검',
                inspection_date: '2026-11-05',
                inspection_type: 'REGULAR',
                target_area: '공장 전체',
                inspector_name: '홍길동',
                result: 'PASS',
                status: 'COMPLETED',
                created_at: '2026-11-05T09:00:00+09:00',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/r/ehs-incidents')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: '33333333-3333-4333-8333-333333333333',
                incident_no: 'INC-001',
                title: '지게차 접촉 아차사고',
                incident_date: '2026-11-02',
                incident_type: 'NEAR_MISS',
                location: '물류창고 A동',
                reporter_name: '김철수',
                status: 'REPORTED',
                created_at: '2026-11-02T14:00:00+09:00',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/r/ehs-reviews')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: '44444444-4444-4444-8444-444444444444',
                target_period: '2026년 하반기',
                review_date: '2026-11-08',
                reviewer_name: '이대표',
                reviewer_rank: '대표이사',
                summary: '안전보건관리체계 이행 점검 완료',
                budget_executed_amount: 50000000,
                status: 'SIGNED',
                created_at: '2026-11-08T10:00:00+09:00',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    render(<EhsPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/r/ehs-risks'),
        expect.anything()
      );
    });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/r/ehs-inspections'),
      expect.anything()
    );
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/r/ehs-incidents'),
      expect.anything()
    );
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/r/ehs-reviews'),
      expect.anything()
    );

    // 교육 이력 탭 클릭 및 렌더링 확인
    const eduTabButton = screen.getByText('안전교육 이력');
    fireEvent.click(eduTabButton);

    expect(screen.getByText('산업안전보건 교육 이력')).toBeInTheDocument();
  });
});
