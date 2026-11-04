import { describe, it, expect, vi, beforeEach } from 'vitest';
import { approveTokenRefund, rejectTokenRefund } from './tokenRefund';
import * as portone from '@/lib/portone';
let writeOccurred = false, writesCount = 0, lastReqUpdated: any = {}, overrideReqGet: any = null;
const mockReqGet = vi.fn(), mockReqUpdate = vi.fn(), mockCompGet = vi.fn(), mockCompUpdate = vi.fn();
const mockLotGet = vi.fn(), mockLotUpdate = vi.fn(), mockLedgerSet = vi.fn(), mockActiveLotsGet = vi.fn();
const mockReqDoc = { get: mockReqGet, update: vi.fn((d: any) => { writeOccurred = true; lastReqUpdated = { ...lastReqUpdated, ...d }; return mockReqUpdate(d); }) };
const mockLedgerDoc = { id: 'mock_ledger_id', set: vi.fn((d: any) => { writeOccurred = true; return mockLedgerSet(d); }) };
const mockLotDoc = { get: mockLotGet, update: vi.fn((d: any) => { writeOccurred = true; return mockLotUpdate(d); }) };
const mockCompanyDoc = { get: mockCompGet, update: vi.fn((d: any) => { writeOccurred = true; return mockCompUpdate(d); }), collection: vi.fn((col: string) => (col === 'TokenLots' ? { doc: () => mockLotDoc, where: () => ({ get: mockActiveLotsGet }) } : col === 'CoinTransactions' ? { doc: () => mockLedgerDoc } : {})) };
const mockTransactionGet = vi.fn(async (ref: any) => {
  if (writeOccurred) throw new Error('Firestore Error: Reads cannot follow writes in a transaction.');
  if (ref === mockReqDoc && overrideReqGet) return overrideReqGet();
  const snap = ref && typeof ref.get === 'function' ? await ref.get() : { exists: false, data: () => ({}) };
  return (ref === mockReqDoc && lastReqUpdated.pg_attempt_id) ? { ...snap, exists: true, data: () => ({ ...(snap.exists ? snap.data() : {}), ...lastReqUpdated }) } : snap;
});
const mockTransactionSet = vi.fn((ref: any, d: any) => { writeOccurred = true; writesCount++; return ref?.set ? ref.set(d) : mockLedgerSet(d); });
const mockTransactionUpdate = vi.fn((ref: any, d: any) => { writeOccurred = true; writesCount++; return ref?.update ? ref.update(d) : mockReqUpdate(d); });
vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((n: string) => (n === 'TokenRefundRequests' ? { doc: () => mockReqDoc, where: () => ({ get: vi.fn() }) } : n === 'Companies' ? { doc: () => mockCompanyDoc } : {})),
    runTransaction: vi.fn(async (fn: any) => { writeOccurred = false; return await fn({ get: mockTransactionGet, set: mockTransactionSet, update: mockTransactionUpdate }); }),
  },
}));
vi.mock('@/lib/auth/verifyAdmin', () => ({ logAuditEvent: vi.fn() }));
vi.mock('@/lib/portone', () => ({ getPaymentInfoV2: vi.fn(), cancelPaymentV2: vi.fn() }));

describe('tokenRefund tests (src/lib/tokens/tokenRefund.ts)', () => {
  const adminSession = { uid: 'admin_test', email: 'admin@cobil.kr', superAdmin: true, role: 'admin' as const, sessionToken: 'tok_test' };
  beforeEach(() => { vi.clearAllMocks(); writeOccurred = false; writesCount = 0; lastReqUpdated = {}; overrideReqGet = null; });

  it('S6: 승인 성공 -> PG 1회 호출, 묶음 REFUNDED, 원장 REFUND_PAID, 모든 get이 쓰기 선행', async () => {
    mockReqGet.mockResolvedValueOnce({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'REQUESTED' }) }).mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'PG_REQUESTED' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [] });
    vi.mocked(portone.cancelPaymentV2).mockResolvedValue({ cancellation: { id: 'canc_pg_1', cancelledAt: '2026-09-26T00:00:00Z' } });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 5000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 1000, status: 'REFUND_PENDING', refund_request_id: 'req_001' }) });
    const res = await approveTokenRefund(adminSession, 'req_001');
    expect(res.success).toBe(true);
    expect(portone.getPaymentInfoV2).toHaveBeenCalledWith('PAY1');
    expect(portone.cancelPaymentV2).toHaveBeenCalledWith('PAY1', 'TOKEN_REFUND:req_001', { amount: 9000, currentCancellableAmount: 10000 });
    expect(mockReqUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED', pg_cancellation_id: 'canc_pg_1' }));
    expect(mockLotUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'REFUNDED', remaining: 0, refund_won: 9000 }));
    expect(mockLedgerSet).toHaveBeenCalledWith(expect.objectContaining({ type: 'REFUND_PAID', amount: 0 }));
  });
  it('재시도 시 이력 존재 -> PG cancel 추가 호출 0회 및 COMPLETED 전이', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'PG_REQUESTED' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 9000 }, cancellations: [{ id: 'canc_exist_99', reason: 'TOKEN_REFUND:req_retry_01', status: 'SUCCEEDED', cancelledAt: '2026-09-26T01:00:00Z' }] });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 5000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 1000, status: 'REFUND_PENDING', refund_request_id: 'req_retry_01' }) });
    const res = await approveTokenRefund(adminSession, 'req_retry_01');
    expect(res.success).toBe(true);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
    expect(mockReqUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED', pg_cancellation_id: 'canc_exist_99' }));
  });
  it('취소가능액 부족 시 502 CANCELLABLE_MISMATCH 반환 및 상태 PG_REQUESTED 유지', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'REQUESTED' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 5000 }, cancellations: [] });
    const res = await approveTokenRefund(adminSession, 'req_mismatch');
    expect(res.status).toBe(502);
    expect(res.error).toContain('CANCELLABLE_MISMATCH');
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
    expect(mockReqUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'PG_REQUESTED' }));
  });
  it('1단계 직전 요청이 CANCELLED 로 바뀜 -> 409 REFUND_STATE_CHANGED 및 PG 호출 0회', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'CANCELLED' }) });
    const res = await approveTokenRefund(adminSession, 'req_cancelled');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_STATE_CHANGED');
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(0);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });
  it('PG 뒤 묶음이 ACTIVE 로 바뀜 -> 최종 쓰기 0, 409 REFUND_STATE_MISMATCH, 감사로그 1회', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'PG_REQUESTED' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [] });
    vi.mocked(portone.cancelPaymentV2).mockResolvedValue({ cancellation: { id: 'canc_pg_2', cancelledAt: '2026-09-26T00:00:00Z' } });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 5000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 1000, status: 'ACTIVE', refund_request_id: null }) });
    const res = await approveTokenRefund(adminSession, 'req_mismatch_state');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_STATE_MISMATCH');
    expect(writesCount).toBe(1);
    const { logAuditEvent } = await import('@/lib/auth/verifyAdmin');
    expect(logAuditEvent).toHaveBeenCalledWith('TOKEN_REFUND_STATE_MISMATCH', adminSession, expect.objectContaining({ requestId: 'req_mismatch_state' }));
  });
  it('승인 최종에서 pg_attempt_id 불일치 -> 최종 쓰기 0, 감사로그 1회, 409 REFUND_STATE_MISMATCH', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'PG_REQUESTED' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [] });
    vi.mocked(portone.cancelPaymentV2).mockResolvedValue({ cancellation: { id: 'canc_pg_mismatch', cancelledAt: '2026-09-26T00:00:00Z' } });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 5000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 1000, status: 'REFUND_PENDING', refund_request_id: 'req_att_mismatch' }) });
    overrideReqGet = () => ({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'PG_REQUESTED', pg_attempt_id: 'diff_id' }) });
    const res = await approveTokenRefund(adminSession, 'req_att_mismatch');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_STATE_MISMATCH');
    expect(writesCount).toBe(1);
    const { logAuditEvent } = await import('@/lib/auth/verifyAdmin');
    expect(logAuditEvent).toHaveBeenCalledWith('TOKEN_REFUND_STATE_MISMATCH', adminSession, expect.objectContaining({ requestId: 'req_att_mismatch' }));
  });
  it('반려 -> 묶음 ACTIVE 복귀, 회사 잔액 재계산, 원장 REFUND_CANCEL', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', tokens: 800, status: 'REQUESTED' }) });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 2000, token_lots_migrated_at: new Date() }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 0 }) });
    mockActiveLotsGet.mockResolvedValue({ docs: [] });
    const res = await rejectTokenRefund(adminSession, 'req_rej_01', '단순 변심 요청');
    expect(res.success).toBe(true);
    expect(mockReqUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'REJECTED', reject_reason: '단순 변심 요청' }));
    expect(mockReqUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ history: expect.anything() }));
    expect(mockLotUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'ACTIVE', remaining: 800 }));
    expect(mockCompUpdate).toHaveBeenCalledWith({ ai_token_balance: 800 });
    expect(mockLedgerSet).toHaveBeenCalledWith(expect.objectContaining({ type: 'REFUND_CANCEL', amount: 800, balance_after: 800 }));
  });
  it('반려: REQUESTED 로 읽은 뒤 트랜잭션 안에서 PG_REQUESTED 로 바뀜 -> 409 REFUND_STATE_CHANGED 및 쓰기 0', async () => {
    mockReqGet.mockResolvedValueOnce({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', tokens: 800, status: 'REQUESTED' }) });
    overrideReqGet = () => ({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', tokens: 800, status: 'PG_REQUESTED', pg_attempt_id: 'raced_att' }) });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 2000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ remaining: 0 }) });
    mockActiveLotsGet.mockResolvedValue({ docs: [] });
    const res = await rejectTokenRefund(adminSession, 'req_race_1', '경합 반려 시도');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_STATE_CHANGED');
    expect(writesCount).toBe(0);
  });
  it('반려: PG_REQUESTED 반려 중 승인 재시도가 pg_attempt_id 를 바꿈 -> 409 REFUND_STATE_CHANGED 및 쓰기 0', async () => {
    const past11m = new Date(Date.now() - 11 * 60 * 1000);
    mockReqGet.mockResolvedValueOnce({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 500, status: 'PG_REQUESTED', pg_attempt_id: 'att_orig', pg_attempt_at: past11m }) });
    overrideReqGet = () => ({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 500, status: 'PG_REQUESTED', pg_attempt_id: 'att_renewed', pg_attempt_at: new Date() }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [] });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 2000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ remaining: 0 }) });
    mockActiveLotsGet.mockResolvedValue({ docs: [] });
    const res = await rejectTokenRefund(adminSession, 'req_race_2', '재시도 경합');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_STATE_CHANGED');
    expect(writesCount).toBe(0);
  });
  it('반려: PG_REQUESTED·10분 이내 -> 409 REFUND_IN_PROGRESS 및 쓰기 0', async () => {
    const past5m = new Date(Date.now() - 5 * 60 * 1000);
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 500, status: 'PG_REQUESTED', pg_attempt_id: 'att_5m', pg_attempt_at: past5m }) });
    const res = await rejectTokenRefund(adminSession, 'req_in_progress', '10분이내 반려 시도');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_IN_PROGRESS');
    expect(writesCount).toBe(0);
  });
  it('반려: PG_REQUESTED·11분 경과·이력 없음 -> 반려 성공', async () => {
    const past11m = new Date(Date.now() - 11 * 60 * 1000);
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 500, status: 'PG_REQUESTED', pg_attempt_id: 'att_11m', pg_attempt_at: past11m }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [] });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 1000, token_lots_migrated_at: new Date() }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 0, status: 'REFUND_PENDING' }) });
    mockActiveLotsGet.mockResolvedValue({ docs: [] });
    const res = await rejectTokenRefund(adminSession, 'req_pg_11m', '11분 후 반려');
    expect(res.success).toBe(true);
    expect(mockReqUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'REJECTED', reject_reason: '11분 후 반려' }));
    expect(mockReqUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ history: expect.anything() }));
    expect(mockLotUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'ACTIVE', remaining: 500 }));
    expect(mockCompUpdate).toHaveBeenCalledWith({ ai_token_balance: 500 });
  });
  it('PG_REQUESTED + PG 취소 이력 있음 -> 409 ALREADY_CANCELLED_AT_PG 및 쓰기 0회', async () => {
    const past15m = new Date(Date.now() - 15 * 60 * 1000);
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 500, status: 'PG_REQUESTED', pg_attempt_at: past15m }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 5000 }, cancellations: [{ id: 'canc_exist', reason: 'TOKEN_REFUND:req_already_canc', status: 'SUCCEEDED' }] });
    const res = await rejectTokenRefund(adminSession, 'req_already_canc', '반려 시도');
    expect(res.status).toBe(409);
    expect(res.error).toContain('ALREADY_CANCELLED_AT_PG');
    expect(writesCount).toBe(0);
  });
  it('취소 이력 판정: FAILED 취소 이력만 있으면 승인은 PG 취소 재호출', async () => {
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 1000, quote_won: 9000, status: 'PG_REQUESTED' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [{ id: 'canc_failed_1', reason: 'TOKEN_REFUND:req_failed_test', status: 'FAILED' }] });
    vi.mocked(portone.cancelPaymentV2).mockResolvedValue({ cancellation: { id: 'canc_new', cancelledAt: '2026-09-26T00:00:00Z' } });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 5000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ kind: 'PAID', remaining: 1000, status: 'REFUND_PENDING', refund_request_id: 'req_failed_test' }) });
    const res = await approveTokenRefund(adminSession, 'req_failed_test');
    expect(res.success).toBe(true);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(1);
  });
  it('취소 이력 판정: FAILED 취소 이력만 있으면 반려는 허용(11분 경과)', async () => {
    const past11m = new Date(Date.now() - 11 * 60 * 1000);
    mockReqGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', payment_id: 'PAY1', tokens: 500, status: 'PG_REQUESTED', pg_attempt_at: past11m, pg_attempt_id: 'att_fail' }) });
    vi.mocked(portone.getPaymentInfoV2).mockResolvedValue({ amount: { total: 10000, cancelled: 0 }, cancellations: [{ id: 'canc_failed_2', reason: 'TOKEN_REFUND:req_failed_rej', status: 'FAILED' }] });
    mockCompGet.mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 2000 }) });
    mockLotGet.mockResolvedValue({ exists: true, data: () => ({ remaining: 0 }) });
    mockActiveLotsGet.mockResolvedValue({ docs: [] });
    const res = await rejectTokenRefund(adminSession, 'req_failed_rej', '실패건 반려');
    expect(res.success).toBe(true);
    expect(mockReqUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'REJECTED' }));
  });
  it('반려 거부 시 쓰기 0회: 사유 없음 또는 REQUESTED/PG_REQUESTED 상태 아님', async () => {
    const res1 = await rejectTokenRefund(adminSession, 'req_no_reason', '');
    expect(res1.status).toBe(400);
    expect(writesCount).toBe(0);
    mockReqGet.mockResolvedValueOnce({ exists: true, data: () => ({ company_code: 'CC1', lot_id: 'LOT1', status: 'COMPLETED' }) });
    const res2 = await rejectTokenRefund(adminSession, 'req_completed', '사유');
    expect(res2.status).toBe(400);
    expect(writesCount).toBe(0);
  });
});
