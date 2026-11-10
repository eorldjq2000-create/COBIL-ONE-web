import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useWorkflowEngine } from '@/hooks/useWorkflowEngine';
import { toast } from 'sonner';

const fixtures = vi.hoisted(() => ({
  companyId: '11111111-1111-4111-8111-111111111111',
  memberId: '22222222-2222-4222-8222-222222222222',
  instanceId: '33333333-3333-4333-8333-333333333333',
  definitionId: '44444444-4444-4444-8444-444444444444',
  documentId: '55555555-5555-4555-8555-555555555555',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: fixtures.memberId, member_id: fixtures.memberId,
      company_id: fixtures.companyId, company_code: 'fixture-company' },
    currentViewBranchId: null,
  }),
}));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), query: vi.fn(), where: vi.fn(), doc: vi.fn(),
  updateDoc: vi.fn(), serverTimestamp: vi.fn(),
  // 기존 구독도 로딩을 끝내게 하여 API 단언 자체가 실패하는지 확인한다.
  onSnapshot: (_query: unknown, next: (value: unknown) => void) => {
    next({ docs: [{ id: fixtures.instanceId, data: () => ({
      company_code: 'fixture-company', doc_title: '자동전결 회귀 문서',
      requester_uid: fixtures.memberId, requester_name: '시험 기안자',
      total_amount: 5000000, current_step_order: 1, total_steps: 2,
      approval_line: [], status: 'IN_PROGRESS',
    }) }] });
    return vi.fn();
  },
}));
vi.mock('@/lib/v2/auth', () => ({
  getAccessSession: vi.fn(async () => ({ token: 'unit-fixture', userId: fixtures.memberId })),
  assertCurrentSession: vi.fn(async () => undefined),
  expireAccessSession: vi.fn(), refreshAccessSession: vi.fn(),
}));

const instance = {
  id: fixtures.instanceId, company_id: fixtures.companyId, branch_id: null,
  definition_id: fixtures.definitionId, document_type: 'PURCHASE_ORDER',
  document_id: fixtures.documentId, requester_id: fixtures.memberId,
  status: 'IN_PROGRESS', row_version: 7,
};

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input), 'http://localhost');
  const headers = new Headers(init?.headers);
  const mismatch = () => new Response(JSON.stringify({ error: 'TEST_REQUEST_MISMATCH' }), { status: 400 });
  if (headers.get('x-company-id') !== fixtures.companyId) return mismatch();
  if (url.pathname === '/api/v2/r/approval-instances' && init?.method === 'GET') {
    return new Response(JSON.stringify({ rows: [instance], limit: 50, offset: 0 }));
  }
  if (url.pathname === '/api/v2/engines/approval/act' && init?.method === 'POST') {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (body?.instance_id !== fixtures.instanceId || body.action !== 'APPROVE'
      || body.expected_version !== instance.row_version || !headers.get('Idempotency-Key')) return mismatch();
    return new Response(JSON.stringify({ id: instance.id, status: 'APPROVED', row_version: 8 }));
  }
  return mismatch();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('enterprise approval v2 connection', () => {
  it('should fetch enterprise workflow instances from v2 r/approval-instances', async () => {
    const { result } = renderHook(() => useWorkflowEngine());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/r/approval-instances'), expect.anything());
    expect(result.current.docs).toEqual(expect.arrayContaining([expect.objectContaining({ id: fixtures.instanceId })]));
  });

  it('should approve an enterprise instance through v2 with its current version', async () => {
    const { result } = renderHook(() => useWorkflowEngine());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.processApprovalStep(fixtures.instanceId, 'APPROVE'); });
    expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({
      method: 'POST', body: expect.stringContaining('"action":"APPROVE"'),
    }));
    expect(toast.success).toHaveBeenCalledWith('성공적으로 승인 처리되었습니다.');
    expect(toast.error).not.toHaveBeenCalled();
  });
});
