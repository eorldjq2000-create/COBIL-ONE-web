// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { V2Error } from '@/lib/v2/client';
import { chargeTokensV2, fetchTokenQuote, runV2TokenPurchase } from './v2TokenPurchase';

const { mockV2Fetch } = vi.hoisted(() => ({ mockV2Fetch: vi.fn() }));
vi.mock('@/lib/v2/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/v2/client')>()),
  v2Fetch: mockV2Fetch,
}));
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

describe('v2TokenPurchase', () => {
  const PREP = { paymentId: 'cbl_x', amountKrw: '4500', orderName: 'AI 토큰 300개' };
  const t = (k: string) => k;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  it('T1: 정상 결제 준비 -> 카드 결제 -> 검증 성공', async () => {
    mockV2Fetch.mockResolvedValueOnce(PREP).mockResolvedValueOnce({ status: 'PAID' });
    const requestCardPayment = vi.fn().mockResolvedValue({});
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment, t });

    expect(mockV2Fetch.mock.calls[0][0]).toBe('/api/v2/billing/tokens/prepare');
    expect(mockV2Fetch.mock.calls[0][1]).toEqual({
      method: 'POST',
      headers: { 'Idempotency-Key': 'k1' },
      body: JSON.stringify({ quantity: 300 }),
    });
    expect(requestCardPayment).toHaveBeenCalledWith('cbl_x', 'AI 토큰 300개', 4500);
    expect(mockV2Fetch.mock.calls[1][0]).toBe('/api/v2/billing/payments/verify');
    expect(mockV2Fetch.mock.calls[1][1]).toEqual({
      method: 'POST',
      body: JSON.stringify({ paymentId: 'cbl_x' }),
    });
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(attemptKeyRef.current).toBeNull();
  });

  it('T2: 수량 유효성 오류(400) 시 에러 토스트 후 중단', async () => {
    mockV2Fetch.mockRejectedValueOnce(new V2Error(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요'));
    const requestCardPayment = vi.fn();
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment, t });

    expect(toast.error).toHaveBeenCalledWith('수량은 100개 단위로 100개 이상 입력해 주세요');
    expect(requestCardPayment).not.toHaveBeenCalled();
    expect(mockV2Fetch).toHaveBeenCalledTimes(1);
  });

  it('T3: confirm 취소 시 결제 중단', async () => {
    mockV2Fetch.mockResolvedValueOnce(PREP);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const requestCardPayment = vi.fn();
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment, t });

    expect(requestCardPayment).not.toHaveBeenCalled();
    expect(mockV2Fetch).toHaveBeenCalledTimes(1);
    expect(attemptKeyRef.current).toBeNull();
  });

  it('T4: 카드 결제 실패 응답 시 에러 토스트', async () => {
    mockV2Fetch.mockResolvedValueOnce(PREP);
    const requestCardPayment = vi.fn().mockResolvedValue({ code: 'FAIL', message: '한도 초과' });
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment, t });

    expect(toast.error).toHaveBeenCalledWith('결제 실패: 한도 초과');
    expect(mockV2Fetch).toHaveBeenCalledTimes(1);
  });

  it('T5: 금액이 0 이하이거나 잘못된 준비 데이터인 경우 중단', async () => {
    mockV2Fetch.mockResolvedValueOnce({ ...PREP, amountKrw: '0' });
    const confirmSpy = vi.spyOn(window, 'confirm');
    const requestCardPayment = vi.fn();
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment, t });

    expect(toast.error).toHaveBeenCalledWith('결제 정보를 준비하지 못했습니다.');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(requestCardPayment).not.toHaveBeenCalled();
  });

  it('T6: 멱등성 충돌(409) 시 attemptKeyRef 초기화 후 토스트', async () => {
    mockV2Fetch.mockRejectedValueOnce(new V2Error(409, 'IDEMPOTENCY_CONFLICT', '충돌'));
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment: vi.fn(), t });

    expect(attemptKeyRef.current).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('충돌');
  });

  it('T7: 결제 상태 PENDING 시 info 토스트 및 키 보존', async () => {
    mockV2Fetch.mockResolvedValueOnce(PREP).mockResolvedValueOnce({ status: 'PENDING' });
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment: vi.fn().mockResolvedValue({}), t });

    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(attemptKeyRef.current).toBe('k1');
  });

  it('T8: 결제창 취소(null 반환) 시 토스트 없이 종료', async () => {
    mockV2Fetch.mockResolvedValueOnce(PREP);
    const attemptKeyRef = { current: 'k1' as string | null };

    await runV2TokenPurchase({ quantity: 300, idempotencyKey: 'k1', attemptKeyRef, requestCardPayment: vi.fn().mockResolvedValue(null), t });

    expect(mockV2Fetch).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('Q1: fetchTokenQuote 호출 인자 정확성', async () => {
    mockV2Fetch.mockResolvedValueOnce({ totalKrw: '450' });
    await fetchTokenQuote(500);

    expect(mockV2Fetch).toHaveBeenCalledWith('/api/v2/billing/tokens/quote?quantity=500');
    expect(mockV2Fetch.mock.calls[0].length).toBe(1);
  });

  it('C1: chargeTokensV2 로딩 상태 전환 및 Idempotency-Key 검증', async () => {
    mockV2Fetch.mockRejectedValueOnce(new V2Error(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요'));
    const setIsChargingTokens = vi.fn();
    const keyRef = { current: null as string | null };

    await chargeTokensV2({ quantity: 300, keyRef, setIsChargingTokens, requestCardPayment: vi.fn(), t });

    expect(setIsChargingTokens.mock.calls[0][0]).toBe(true);
    expect(setIsChargingTokens.mock.calls[1][0]).toBe(false);
    const prepHeaders = mockV2Fetch.mock.calls[0][1]?.headers;
    expect(typeof prepHeaders?.['Idempotency-Key']).toBe('string');
    expect(prepHeaders['Idempotency-Key'].length).toBeGreaterThanOrEqual(1);
  });
});
