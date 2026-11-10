import './hrTestSupport';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { branchId, companyId, projectId } from './hrFixtures';
import HrPayrollList from '../HrPayrollList';
import WithholdingPage from '@/app/[lang]/hr/withholding/page';
import YearEndContent from '@/app/[lang]/hr/year-end/components/YearEndContent';
import HrInsurancesContent from '@/app/[lang]/hr/insurances/components/HrInsurancesContent';

afterEach(cleanup);

function setupCustomNetwork() {
  const api = network();
  const baseFetch = globalThis.fetch;
  const calls: [string, RequestInit | undefined][] = [];
  const handler = vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    const headers = new Headers(init?.headers);
    if (url.pathname.startsWith('/api/v2/engines/') || url.pathname.startsWith('/api/v2/hr/')) {
      if (headers.get('x-company-id') !== companyId) {
        return Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 });
      }
      calls.push([url.pathname, init]);
      return Response.json({ ok: true });
    }
    return baseFetch(path, init);
  });
  vi.stubGlobal('fetch', handler);
  const customWrites = () => calls.filter(([, init]) => init?.method !== 'GET');
  const expectCustomWrite = (path: string, body: Record<string, unknown>, method = 'POST') => {
    expect(customWrites()).toHaveLength(1);
    const [p, init] = customWrites()[0];
    expect(p).toBe(path);
    expect(init?.method).toBe(method);
    expect(JSON.parse(String(init?.body))).toEqual(body);
    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(headers.get('Authorization')).toBe('Bearer v2-test-token');
    expect(headers.get('x-company-id')).toBe(companyId);
    expect(headers.get('x-branch-id')).toBe(branchId);
  };
  return { ...api, customWrites, expectCustomWrite };
}

describe('hrPayroll.ui.test: 급여·원천세·연말정산·4대보험 화면 연결', () => {
  it('급여 결과 목록을 조회하고 급여 검토 액션을 v2 엔드포인트로 전송한다', async () => {
    const api = setupCustomNetwork();
    render(<HrPayrollList month="2026-11" setMonth={() => {}} />);
    await screen.findByText(/홍직원/);
    expect(screen.getByText(/총액: 9007199254740993원/)).toBeTruthy();
    expect(screen.getByText(/실수령: 9007199254740893원/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '급여 검토' }));
    await waitFor(() => expect(api.customWrites()).toHaveLength(1));
    api.expectCustomWrite('/api/v2/hr/payroll-actions', {
      action: 'review', payroll_run_id: projectId, row_version: 3,
    });
  });

  it('원천징수 신고 목록을 조회하고 원천세 집계 엔진을 호출한다', async () => {
    const api = setupCustomNetwork();
    render(<WithholdingPage />);
    await screen.findByText(/WHT-2026-11/);

    fireEvent.click(screen.getByRole('button', { name: '원천세 집계 실행' }));
    await waitFor(() => expect(api.customWrites()).toHaveLength(1));
    const nowMonth = new Date().toISOString().slice(0, 7);
    api.expectCustomWrite('/api/v2/engines/withholding/filing/run', { year_month: nowMonth });
  });

  it('연말정산 목록을 조회하고 연말정산 실행 엔진을 호출한다', async () => {
    const api = setupCustomNetwork();
    render(<YearEndContent />);
    await screen.findByText(/홍직원/);
    expect(screen.getByText(/-12000원/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '연말정산 실행' }));
    await waitFor(() => expect(api.customWrites()).toHaveLength(1));
    api.expectCustomWrite('/api/v2/engines/withholding/year-end/run', { tax_year: new Date().getFullYear() });
  });

  it('4대보험 프로필과 원장을 조회하고 EDI 서식 내보내기는 보류 안내를 유지한다', async () => {
    setupCustomNetwork();
    render(<HrInsurancesContent />);
    await screen.findByText(/홍직원/);
    expect(screen.getAllByText(/HEALTH/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/직원 부담: 50000원/)).toBeTruthy();
    const ediButton = screen.getByRole('button', { name: /신고 파일 만들기\(EDI\) · 준비 중/ }) as HTMLButtonElement;
    expect(ediButton.disabled).toBe(true);
  });
});
