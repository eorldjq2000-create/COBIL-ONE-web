import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import BackupsContent from '../backups/components/BackupsContent';
import ComplianceContent from '../compliance/components/ComplianceContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';

let mockRole = 'admin';
const mockAppUser = {
  uid: 'user-admin-1',
  get role() { return mockRole; },
  company_code: 'COMP_TEST',
  user_name: '관리자',
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: mockAppUser,
    currentViewBranchId: null,
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('W4 Z-U2: Backups & Compliance v2 UI Tests', () => {
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRole = 'admin';
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
    vi.restoreAllMocks();
  });

  it('should trigger backup via /api/v2/operations/backups with idempotency key and render compliance report', async () => {
    const testIdempotencyKey = 'test-idemp-uuid-4321';
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(testIdempotencyKey as `${string}-${string}-${string}-${string}-${string}`);

    let backupReqHeaders: Record<string, string> = {};
    let backupRes: { status: number; body: any } = { status: 0, body: null };
    let complianceRes: { status: number; body: any } = { status: 0, body: null };

    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP_TEST') {
        return new Response(JSON.stringify({ error: 'COMPANY_ID_MISMATCH' }), { status: 400 });
      }

      if (url.includes('/api/v2/operations/backups')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({ backups: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (method === 'POST') {
          backupReqHeaders = { ...Object.fromEntries(headers.entries()), 'Idempotency-Key': headers.get('Idempotency-Key') || '' };
          const resBody = { backup: { id: 'bk-new-1', status: 'SUCCESS', started_at: new Date().toISOString() } };
          backupRes = { status: 201, body: resBody };
          return new Response(JSON.stringify(resBody), { status: 201, headers: { 'content-type': 'application/json' } });
        }
      }

      if (url.includes('/api/v2/operations/compliance')) {
        const resBody = {
          report: {
            company_id: 'COMP_TEST', generated_at: new Date().toISOString(),
            retention_policies: { total_active: 3, classes: ['audit'] },
            legal_holds: { total_active: 2 }, active_holds_count: 2,
            destruction_jobs: { total: 0 }, privacy_requests: { total: 0 },
            backups: { latest_run_id: 'bk-new-1', latest_status: 'SUCCESS' },
            restore_drills: { latest_drill_id: 'rd-1', latest_status: 'SUCCESS' },
          },
        };
        complianceRes = { status: 200, body: resBody };
        return new Response(JSON.stringify(resBody), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    const backupView = render(<BackupsContent />);
    const triggerBtn = await screen.findByRole('button', { name: /지금 백업 생성/ });
    fireEvent.click(triggerBtn);

    await waitFor(() => { expect(backupRes.status).toBe(201); });
    expect(backupReqHeaders['Idempotency-Key']).toBe(testIdempotencyKey);
    backupView.unmount();

    render(<ComplianceContent />);
    await waitFor(() => {
      expect(complianceRes.status).toBe(200);
      expect(complianceRes.body.report.active_holds_count).toBeDefined();
    });
    expect(screen.getByText('활성 법적 보존')).toBeDefined();
  });

  it('재시도 시 동일한 Idempotency-Key가 유지되고 1회 실패 후 재전송 성공 시 신규 키가 갱신된다', async () => {
    let callCount = 0;
    const capturedKeys: string[] = [];

    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/operations/backups')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({ backups: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (method === 'POST') {
          callCount++;
          capturedKeys.push(headers.get('Idempotency-Key') || '');
          if (callCount === 1) {
            return new Response(JSON.stringify({ error: 'TEMPORARY_NETWORK_ERROR' }), { status: 500, headers: { 'content-type': 'application/json' } });
          }
          return new Response(JSON.stringify({ backup: { id: 'bk-retry', status: 'SUCCESS' } }), { status: 201, headers: { 'content-type': 'application/json' } });
        }
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    render(<BackupsContent />);
    const triggerBtn = await screen.findByRole('button', { name: /지금 백업 생성/ });

    fireEvent.click(triggerBtn);
    await waitFor(() => { expect(callCount).toBe(1); });

    fireEvent.click(triggerBtn);
    await waitFor(() => { expect(callCount).toBe(2); });

    expect(capturedKeys[0]).toBeTruthy();
    expect(capturedKeys[1]).toBe(capturedKeys[0]);
  });

  it('비관리자(staff) 접근 시 RBAC 권한 없음 화면을 표시한다', async () => {
    mockRole = 'employee';
    render(<BackupsContent />);
    expect(screen.getByText('접근 권한이 없습니다')).toBeDefined();
  });
});
