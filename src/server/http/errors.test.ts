import { describe, it, expect } from 'vitest';
import { HttpError, formatErrorResponse, httpErrorResponse } from './errors';

describe('src/server/http/errors: 오류 응답 공통화', () => {
  it('HttpError 인스턴스는 상태·코드·메시지를 그대로 응답에 반영한다', async () => {
    const error = new HttpError(404, 'NOT_FOUND', '요청한 리소스를 찾을 수 없습니다');
    const res = httpErrorResponse(error);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: '요청한 리소스를 찾을 수 없습니다',
      },
    });
  });

  it('일반 Error 인스턴스는 원문 메시지가 노출되지 않고 500 고정 오류로 처리된다', async () => {
    const leakDetail = 'sensitive db password connection error at 10.0.0.1:5432';
    const error = new Error(leakDetail);
    const res = httpErrorResponse(error);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: '서버 내부 오류가 발생했습니다',
      },
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(leakDetail);
  });

  it('Error 객체가 아닌 임의의 예외(문자열/객체/null)도 500 고정 오류로 반환한다', async () => {
    const res = httpErrorResponse({ secret: 'random-leak' });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: '서버 내부 오류가 발생했습니다',
      },
    });
  });

  it('formatErrorResponse는 주어진 상태·코드·메시지로 규격에 맞는 JSON 응답을 만든다', async () => {
    const res = formatErrorResponse(400, 'BAD_REQUEST', '잘못된 요청입니다');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({
      error: {
        code: 'BAD_REQUEST',
        message: '잘못된 요청입니다',
      },
    });
  });
});
