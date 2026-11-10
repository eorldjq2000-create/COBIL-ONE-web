// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { apiFetch } from '@/lib/apiClient';
import { useParcelIssue } from './parcel/useParcelIssue';
import {
  validateWaybillForm,
  buildWaybillPayload,
  waybillErrorMessage,
  getDisplayWaybills,
  MSG_SELECT_CARRIER,
  MSG_ENTER_TRACKING_NO,
  MSG_INVALID_TRACKING_NO,
  MSG_DUPLICATE_CLIENT,
  MSG_INVALID_BOXES,
} from './waybillForm.logic';

describe('waybillForm.logic - validateWaybillForm', () => {
  it('택배사 미선택 (빈값/공백) 시 에러 반환', () => {
    expect(validateWaybillForm({ carrier: '', tracking_number: '12345678', boxes: 1 }).errors.carrier).toBe(MSG_SELECT_CARRIER);
    expect(validateWaybillForm({ carrier: '   ', tracking_number: '12345678', boxes: 1 }).errors.carrier).toBe(MSG_SELECT_CARRIER);
  });

  describe('번호 변형 입력 테스트', () => {
    it('번호 빈값 및 공백', () => {
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '', boxes: 1 }).errors.tracking_number).toBe(MSG_ENTER_TRACKING_NO);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '    ', boxes: 1 }).errors.tracking_number).toBe(MSG_ENTER_TRACKING_NO);
    });

    it('번호 하이픈만 있는 경우', () => {
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '-', boxes: 1 }).errors.tracking_number).toBe(MSG_INVALID_TRACKING_NO);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '----', boxes: 1 }).errors.tracking_number).toBe(MSG_INVALID_TRACKING_NO);
    });

    it('번호 한글 포함', () => { expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '송장번호12345', boxes: 1 }).errors.tracking_number).toBe(MSG_INVALID_TRACKING_NO); });
    it('번호 7자 (8자 미만)', () => { expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '1234567', boxes: 1 }).errors.tracking_number).toBe(MSG_INVALID_TRACKING_NO); });
    it('번호 21자 (20자 초과)', () => { expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '123456789012345678901', boxes: 1 }).errors.tracking_number).toBe(MSG_INVALID_TRACKING_NO); });

    it('번호 하이픈 포함 정상 입력은 허용 및 유효 판정', () => {
      const r = validateWaybillForm({ carrier: 'CJ', tracking_number: '1234-5678-90', boxes: 1 });
      expect(r.valid).toBe(true);
      expect(r.errors.tracking_number).toBeUndefined();
    });

    it('이미 등록된 번호(클라 중복) 방어', () => {
      const existing = [{ tracking_number: '1234-5678-90' }];
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '1234567890', boxes: 1 }, existing).errors.tracking_number).toBe(MSG_DUPLICATE_CLIENT);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '1234-5678-90', boxes: 1 }, existing).errors.tracking_number).toBe(MSG_DUPLICATE_CLIENT);
    });
  });

  describe('boxes 변형 입력 테스트', () => {
    it('boxes 빈값/공백/undefined', () => {
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: '' }).errors.boxes).toBe(MSG_INVALID_BOXES);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: '   ' }).errors.boxes).toBe(MSG_INVALID_BOXES);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: undefined }).errors.boxes).toBe(MSG_INVALID_BOXES);
    });

    it('boxes 0 (숫자 또는 문자열)', () => {
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: 0 }).errors.boxes).toBe(MSG_INVALID_BOXES);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: '0' }).errors.boxes).toBe(MSG_INVALID_BOXES);
    });
    it('boxes 소수 (숫자 또는 문자열)', () => {
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: 1.5 }).errors.boxes).toBe(MSG_INVALID_BOXES);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: '2.5' }).errors.boxes).toBe(MSG_INVALID_BOXES);
    });
    it('boxes 정상 정수 (1~99)', () => {
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: 1 }).valid).toBe(true);
      expect(validateWaybillForm({ carrier: 'CJ', tracking_number: '12345678', boxes: '10' }).valid).toBe(true);
    });
  });
});

describe('waybillForm.logic - buildWaybillPayload', () => {
  it('하이픈 제거 및 정상 payload 생성', () => {
    const payload = buildWaybillPayload({ carrier: 'CJ', tracking_number: '1234-5678-90', boxes: '2' });
    expect(payload).toEqual({ carrier: 'CJ', carrier_code: 'CJ', number: '1234567890', boxes: 2 });
  });
});

describe('waybillForm.logic - waybillErrorMessage', () => {
  it('서버 코드 매핑 - DUPLICATE_TRACKING', () => {
    expect(waybillErrorMessage('DUPLICATE_TRACKING')).toBe('이미 다른 출하서에 등록된 운송장 번호입니다.');
  });
  it('서버 코드 매핑 - INVALID_STATUS', () => {
    expect(waybillErrorMessage('INVALID_STATUS')).toBe('현재 상태에서는 운송장을 변경할 수 없습니다.');
  });
  it('알 수 없는 코드 → 일반 문구 또는 serverError', () => {
    expect(waybillErrorMessage('UNKNOWN_CODE', '서버 예외 발생')).toBe('서버 예외 발생');
    expect(waybillErrorMessage(undefined)).toBe('처리에 실패했습니다.');
    expect(waybillErrorMessage('SOME_RANDOM_CODE')).toBe('처리에 실패했습니다.');
  });
});

describe('waybillForm.logic - getDisplayWaybills (구형 문서 표시)', () => {
  it('신규 문서 waybills 배열 우선 반환', () => {
    const shipment = { id: 'ship-1', waybills: [{ carrier_code: 'CJ', tracking_number: '12345678', boxes: 2 }] };
    expect(getDisplayWaybills(shipment)).toEqual([{ carrier_code: 'CJ', tracking_number: '12345678', boxes: 2 }]);
  });
  it('구형 문서 (tracking_number, carrier_name만 있는 경우)', () => {
    const res = getDisplayWaybills({ id: 'ship-2', tracking_number: '9876543210', carrier_name: '한진택배' });
    expect(res).toHaveLength(1);
    expect(res[0].tracking_number).toBe('9876543210');
    expect(res[0].carrier_code).toBe('HANJIN');
    expect(res[0].boxes).toBe(1);
  });
  it('구형 문서 (invoice_no, carrier만 있는 경우)', () => {
    const res = getDisplayWaybills({ id: 'ship-3', invoice_no: '88887777', carrier: '우체국택배' });
    expect(res).toHaveLength(1);
    expect(res[0].tracking_number).toBe('88887777');
    expect(res[0].carrier_code).toBe('EPOST');
    expect(res[0].boxes).toBe(1);
  });
  it('운송장 정보가 전혀 없는 문서', () => {
    expect(getDisplayWaybills({})).toEqual([]);
    expect(getDisplayWaybills(null)).toEqual([]);
  });
});

vi.mock('@/lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

describe('useParcelIssue (v2 endpoints)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('useParcelIssue가 GET /api/v2/r/parcel-contracts를 호출하여 유효한 택배 계약 목록을 불러온다', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        rows: [{ id: 'contract-1', carrier_code: 'CJ', status: 'ACTIVE', approval: 'APPROVED' }],
      }),
    } as any);

    renderHook(() => useParcelIssue({ id: 'ship-123' }, { role: 'admin' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/api/v2/r/parcel-contracts');
    });
  });

  it('택배 발행 클릭 시 POST /api/v2/logistics/parcel로 요청하여 202 Accepted를 반환받는다', async () => {
    vi.mocked(apiFetch).mockImplementation(async (url: string) => {
      if (url === '/api/v2/r/parcel-contracts') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rows: [{ id: 'c-uuid-1', carrier_code: 'CJ', status: 'ACTIVE', approval: 'APPROVED' }],
          }),
        } as any;
      }
      if (url.startsWith('/api/v2/r/parcel-issues')) {
        return { ok: true, status: 200, json: async () => ({ rows: [{ id: 'i-1', status: 'RESOLVED' }] }) } as any;
      }
      if (url === '/api/v2/logistics/parcel') {
        return {
          ok: true,
          status: 202,
          json: async () => ({ success: true, message: 'ACCEPTED' }),
        } as any;
      }
      return { ok: true, status: 200, json: async () => ({}) } as any;
    });

    const { result } = renderHook(() =>
      useParcelIssue({ id: 'ship-123' }, { role: 'admin' })
    );

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });

    const sampleForm = {
      carrier_code: 'CJ',
      recipient: { name: '홍길동', phone: '010-1234-5678', zip: '12345', address: '서울시 강남구', address_detail: '101호' },
      boxes: '1', size: 'S' as const, weight_kg: '', item_name: '테스트 품목', fare_type: 'CREDIT' as const, memo: '',
    };

    await act(async () => {
      await result.current.issue(sampleForm);
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/api/v2/logistics/parcel',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('contract_id'),
      })
    );
  });
});

