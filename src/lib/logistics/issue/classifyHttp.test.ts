import { describe, expect, it } from 'vitest';
import { classifyHttp } from './classifyHttp';

describe('classifyHttp (§11 시험 18 - 응답 분류표 9행 1:1)', () => {
  it('1. 200 + 정상 송장번호 파싱 성공 -> ok: true', () => {
    const res = classifyHttp({
      phase: 'sent',
      status: 200,
      bodyText: '{"transNo":"601234567890"}',
      parsedTrackingNo: '601234567890',
      issueRef: 'REF_001',
    });
    expect(res).toEqual({
      ok: true,
      trackingNumber: '601234567890',
      issueRef: 'REF_001',
      raw: undefined,
    });
  });

  it('2. 200 + 빈 본문 -> ok: unknown', () => {
    const res = classifyHttp({
      phase: 'sent',
      status: 200,
      bodyText: '',
      parsedTrackingNo: '601234567890',
    });
    expect(res.ok).toBe('unknown');
  });

  it('3. 200 + 송장번호 누락 -> ok: unknown', () => {
    const res = classifyHttp({
      phase: 'sent',
      status: 200,
      bodyText: '{"result":"OK"}',
      parsedTrackingNo: null,
    });
    expect(res.ok).toBe('unknown');
  });

  it('4. 200 + 21자 이상 송장번호(F3 규칙 밖) -> ok: unknown, code: VENDOR_NUMBER_INVALID', () => {
    const res = classifyHttp({
      phase: 'sent',
      status: 200,
      bodyText: '{"transNo":"601234567890123456789"}',
      parsedTrackingNo: '601234567890123456789', // 21자리
    });
    expect(res.ok).toBe('unknown');
    if (res.ok === 'unknown') {
      expect(res.code).toBe('VENDOR_NUMBER_INVALID');
    }
  });

  it('5. 400/422 + 업체 오류코드 파싱 -> ok: false, retryable: false', () => {
    const res400 = classifyHttp({
      phase: 'sent',
      status: 400,
      vendorErrorCode: 'ERR_INVALID_PARAM',
      vendorErrorMessage: '파라미터 형식 오류',
    });
    expect(res400).toEqual({
      ok: false,
      retryable: false,
      code: 'ERR_INVALID_PARAM',
      message: '파라미터 형식 오류',
    });

    const res422 = classifyHttp({
      phase: 'sent',
      status: 422,
      vendorErrorCode: 'UNPROCESSABLE_ENTITY',
      vendorErrorMessage: '처리 불가한 데이터',
    });
    expect(res422).toEqual({
      ok: false,
      retryable: false,
      code: 'UNPROCESSABLE_ENTITY',
      message: '처리 불가한 데이터',
    });
  });

  it('6. 401 인증 실패(서비스키 오류) -> ok: false, retryable: false, code: AUTH', () => {
    const res = classifyHttp({
      phase: 'sent',
      status: 401,
      vendorErrorMessage: '인증키 만료',
    });
    expect(res).toEqual({
      ok: false,
      retryable: false,
      code: 'AUTH',
      message: '인증키 만료',
    });
  });

  it('7. 429 속도 제한 -> ok: false, retryable: true, code: RATE_LIMITED', () => {
    const res = classifyHttp({
      phase: 'sent',
      status: 429,
      vendorErrorMessage: 'Too Many Requests',
    });
    expect(res).toEqual({
      ok: false,
      retryable: true,
      code: 'RATE_LIMITED',
      message: 'Too Many Requests',
    });
  });

  it('8. 500/502/503 서버 오류 -> ok: unknown', () => {
    for (const status of [500, 502, 503]) {
      const res = classifyHttp({
        phase: 'sent',
        status,
        vendorErrorMessage: '내부 서버 오류',
      });
      expect(res.ok).toBe('unknown');
    }
  });

  it('9. 전송 뒤 연결 종료/리셋/타임아웃 -> ok: unknown', () => {
    const resTimeout = classifyHttp({
      phase: 'sent',
      status: undefined,
      vendorErrorCode: 'TIMEOUT',
      vendorErrorMessage: '응답 대기 시간 초과',
    });
    expect(resTimeout.ok).toBe('unknown');
    if (resTimeout.ok === 'unknown') {
      expect(resTimeout.code).toBe('TIMEOUT');
    }

    const resReset = classifyHttp({
      phase: 'sent',
      status: undefined,
      vendorErrorCode: 'ECONNRESET',
      vendorErrorMessage: '연결 리셋',
    });
    expect(resReset.ok).toBe('unknown');
    if (resReset.ok === 'unknown') {
      expect(resReset.code).toBe('ECONNRESET');
    }
  });

  it('10. 전송 전 연결 거부/DNS 실패 -> ok: false, retryable: true, code: NETWORK', () => {
    const res = classifyHttp({
      phase: 'not_sent',
      vendorErrorMessage: 'DNS lookup failed',
    });
    expect(res).toEqual({
      ok: false,
      retryable: true,
      code: 'NETWORK',
      message: 'DNS lookup failed',
    });
  });
});
