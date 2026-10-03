import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Sentry from '@sentry/nextjs';
import { apiError } from './apiErrorResponse';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}));

describe('apiError - Sentry error capture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('500 error triggers Sentry.captureException once and returns masked fallback message', async () => {
    const err = new Error('Sensitive DB connection failed');
    const response = apiError(err);

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(err);

    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data).toEqual({ error: '서버 오류가 발생했습니다.' });
  });

  it('custom 500+ error triggers Sentry.captureException once and preserves fallback masking', async () => {
    const err = new Error('Database deadlocked');
    const response = apiError(err, '서버 내부 오류', 503);

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(err);

    const data = await response.json();
    expect(response.status).toBe(500);
    expect(data).toEqual({ error: '서버 내부 오류' });
  });

  it('400 error does NOT trigger Sentry.captureException and returns client error message', async () => {
    const err = new Error('Invalid input parameter');
    const response = apiError(err, '잘못된 요청입니다.', 400);

    expect(Sentry.captureException).not.toHaveBeenCalled();

    const data = await response.json();
    expect(response.status).toBe(400);
    expect(data).toEqual({ error: 'Invalid input parameter' });
  });

  it('404 error does NOT trigger Sentry.captureException and returns client status', async () => {
    const response = apiError(new Error('Resource not found'), '찾을 수 없음', 404);

    expect(Sentry.captureException).not.toHaveBeenCalled();

    const data = await response.json();
    expect(response.status).toBe(404);
    expect(data).toEqual({ error: 'Resource not found' });
  });
});
