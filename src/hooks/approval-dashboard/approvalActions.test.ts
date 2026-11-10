import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApprovalDocAction, type ApprovalFormData } from './approvalActions';
import type { AppUser } from '@/contexts/AuthContext';
import type { ApprovalStep } from '../usePurchaseOrders';
import { toast } from 'sonner';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}));

describe('approvalActions - createApprovalDocAction', () => {
  const mockUser: AppUser = {
    uid: 'user_123', company_code: 'COMP_001', user_name: '홍길동',
    branch: '본사', role: 'member', rank: '대리'
  } as unknown as AppUser;

  const mockApprovalLine: ApprovalStep[] = [
    { uid: 'user_999', name: '팀장', rank: '팀장', status: 'PENDING' }
  ];

  let fetchCalls: { url: string; options: any }[] = [];

  const createMock = (customFn?: (count: number) => { ok: boolean; status: number; json: () => Promise<any> }) => {
    let callCount = 0;
    return vi.fn(async (url: string, options: any) => {
      callCount++;
      fetchCalls.push({ url, options });
      const headers = options?.headers || {};
      if (url !== '/api/v2/engines/approval/submit' || options?.method !== 'POST' || headers['x-company-id'] !== 'COMP_001') {
        return { ok: false, status: 400, json: async () => ({ error: 'INVALID_REQUEST' }) };
      }
      return customFn ? customFn(callCount) : { ok: true, status: 200, json: async () => ({ success: true }) };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    fetchCalls = [];
    vi.stubGlobal('fetch', createMock());
  });

  it('일반 기안(지출결의서): payload에 account_code "830"과 idempotency_key가 포함됨', async () => {
    const formData: ApprovalFormData = {
      doc_type: '지출결의서', title: '사무용품 구입', content: '키보드 및 마우스 구매 건',
      amount: '50000', account_code: '830', idempotency_key: 'idemp-uuid-12345',
      attached_file_url: 'https://cdn.example.com/receipt.pdf',
      requester_stamp_url: 'https://cdn.example.com/stamp.png', is_enterprise_auto: false
    };

    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    expect(fetchCalls).toHaveLength(1);
    const call = fetchCalls[0];
    expect(call.url).toBe('/api/v2/engines/approval/submit');
    expect(call.options.headers['x-company-id']).toBe('COMP_001');
    const body = JSON.parse(call.options.body);
    expect(body.document_type).toBe('EXPENSE_REPORT');
    const payload = body.payload;
    expect(payload.doc_type).toBe('지출결의서');
    expect(payload.title).toBe('사무용품 구입');
    expect(payload.content).toBe('키보드 및 마우스 구매 건');
    expect(payload.amount).toBe(50000);
    expect(payload.account_code).toBe('830');
    expect(payload.idempotency_key).toBe('idemp-uuid-12345');
    expect(payload.attached_file_url).toBe('https://cdn.example.com/receipt.pdf');
    expect(payload.requester_stamp_url).toBe('https://cdn.example.com/stamp.png');
    expect(payload.is_enterprise_auto).toBe(false);
    expect(payload.requester_uid).toBe('user_123');
    expect(payload.requester_name).toBe('홍길동');
    expect(payload.branch).toBe('본사');
  });

  it('일반 기안: 선택 필드 값이 없는 경우 payload에 포함되지 않음', async () => {
    const formData: ApprovalFormData = { doc_type: '기안서', title: '일반 기안', content: '내용만 있음', amount: '' };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    const payload = JSON.parse(fetchCalls[0].options.body).payload;
    expect(payload.doc_type).toBe('기안서');
    expect(payload.title).toBe('일반 기안');
    expect(payload.content).toBe('내용만 있음');
    expect(payload.amount).toBeNull();
    expect(payload).not.toHaveProperty('account_code');
    expect(payload).not.toHaveProperty('idempotency_key');
    expect(payload).not.toHaveProperty('attached_file_url');
    expect(payload).not.toHaveProperty('requester_stamp_url');
  });

  it('휴가 분기 본문: 기존 스펙대로 type, start_date, end_date, reason 등 유지', async () => {
    const formData: ApprovalFormData = {
      doc_type: '휴가신청서', leave_type: '연차', start_date: '2026-10-01',
      end_date: '2026-10-02', reason: '개인 사정', leave_hours: 16
    };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    const payload = JSON.parse(fetchCalls[0].options.body).payload;
    expect(payload.doc_type).toBe('휴가신청서');
    expect(payload.employee_name).toBe('홍길동');
    expect(payload.uid).toBe('user_123');
    expect(payload.type).toBe('연차');
    expect(payload.start_date).toBe('2026-10-01');
    expect(payload.end_date).toBe('2026-10-02');
    expect(payload.reason).toBe('개인 사정');
    expect(payload.leave_hours).toBe(16);
    expect(payload).not.toHaveProperty('account_code');
    expect(payload).not.toHaveProperty('idempotency_key');
  });

  it('approvalActions 휴가 분기 본문에 idempotency_key', async () => {
    const formData: ApprovalFormData = {
      doc_type: '휴가신청서', leave_type: '오전반차', start_date: '2026-10-05', end_date: '2026-10-05',
      reason: '병원 진료', leave_hours: 4, idempotency_key: 'idemp-leave-key-999',
      attached_file_url: 'https://cdn.example.com/receipt.jpg', requester_stamp_url: 'https://cdn.example.com/stamp.png',
    };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    const payload = JSON.parse(fetchCalls[0].options.body).payload;
    expect(payload.doc_type).toBe('휴가신청서');
    expect(payload.idempotency_key).toBe('idemp-leave-key-999');
    expect(payload.attached_file_url).toBe('https://cdn.example.com/receipt.jpg');
    expect(payload.requester_stamp_url).toBe('https://cdn.example.com/stamp.png');
  });

  it('엔터프라이즈 자동전결 기안: idempotency_key, attached_file_url, requester_stamp_url 포함', async () => {
    const formData: ApprovalFormData = {
      is_enterprise_auto: true, title: '자동전결 결재', amount: '1000000',
      idempotency_key: 'idemp-auto-key-888', attached_file_url: 'https://cdn.example.com/spec.pdf',
      requester_stamp_url: 'https://cdn.example.com/stamp.png',
    };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    const payload = JSON.parse(fetchCalls[0].options.body).payload;
    expect(payload.is_enterprise_auto).toBe(true);
    expect(payload.idempotency_key).toBe('idemp-auto-key-888');
    expect(payload.attached_file_url).toBe('https://cdn.example.com/spec.pdf');
    expect(payload.requester_stamp_url).toBe('https://cdn.example.com/stamp.png');
  });

  it('지출결의서 payload에 date와 department_id가 포함됨', async () => {
    const formData: ApprovalFormData = {
      doc_type: '지출결의서', title: '영업부 접대비 지출', amount: '100000',
      account_code: '813', date: '2026-10-15', department_id: 'dept_sales', idempotency_key: 'idemp-uuid-dept-date',
    };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    const payload = JSON.parse(fetchCalls[0].options.body).payload;
    expect(payload.date).toBe('2026-10-15');
    expect(payload.department_id).toBe('dept_sales');
  });

  it('409 예산 차단 시 confirm 예 선택하면 budget_override_request:true로 1회 재전송', async () => {
    const confirmMock = vi.fn(() => true);
    vi.stubGlobal('confirm', confirmMock);
    if (typeof window !== 'undefined') window.confirm = confirmMock;
    vi.stubGlobal('fetch', createMock((count) => count === 1
      ? { ok: false, status: 409, json: async () => ({ error: '예산 차단: 영업부 계정 한도 초과' }) }
      : { ok: true, status: 200, json: async () => ({ success: true }) }));
    const formData: ApprovalFormData = {
      doc_type: '지출결의서', title: '한도 초과 지출', amount: '5000000', account_code: '813', department_id: 'dept_sales',
    };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    expect(confirmMock).toHaveBeenCalled();
    expect(fetchCalls).toHaveLength(2);
    expect(JSON.parse(fetchCalls[1].options.body).payload.budget_override_request).toBe(true);
  });

  it('409 예산 차단 시 confirm 아니오 선택하면 재전송 0회 및 false 반환', async () => {
    const confirmMock = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmMock);
    if (typeof window !== 'undefined') window.confirm = confirmMock;
    vi.stubGlobal('fetch', createMock(() => ({ ok: false, status: 409, json: async () => ({ error: '예산 차단' }) })));
    const formData: ApprovalFormData = {
      doc_type: '지출결의서', title: '한도 초과 지출', amount: '5000000', account_code: '813', department_id: 'dept_sales',
    };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(false);
    expect(confirmMock).toHaveBeenCalled();
    expect(fetchCalls).toHaveLength(1);
  });

  it('200 응답 budget_check.level이 WARN이면 경고 토스트 표시', async () => {
    vi.stubGlobal('fetch', createMock(() => ({
      ok: true, status: 200, json: async () => ({ success: true, budget_check: { level: 'WARN', scope: 'DEPARTMENT', projected_pct: 104.5 } })
    })));
    const formData: ApprovalFormData = { doc_type: '지출결의서', title: '예산 경고 지출', amount: '200000', account_code: '813' };
    const result = await createApprovalDocAction(formData, mockApprovalLine, mockUser);
    expect(result).toBe(true);
    expect(toast.warning).toHaveBeenCalled();
  });
});
