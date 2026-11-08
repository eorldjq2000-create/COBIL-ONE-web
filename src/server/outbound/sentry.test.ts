import { describe, it, expect } from 'vitest';
import { sanitizeSentryEvent, sanitizeSentryBreadcrumb } from './sentry';

describe('Sentry Event & Breadcrumb Sanitizer', () => {
  it('요청 본문(data), 쿠키(cookies), Authorization 헤더가 이벤트에서 완전히 제거된다', () => {
    const rawEvent = {
      message: 'Payment processing error',
      request: {
        url: 'https://api.example.com/pay',
        method: 'POST',
        data: '{"secret_payload":"sensitive_value"}',
        cookies: 'session_id=abcdef123456; token=jwt_here',
        headers: {
          authorization: 'Bearer secret-jwt-token-123',
          cookie: 'session_id=abcdef123456',
          'x-custom-header': 'normal-value',
        },
      },
    };

    const sanitized = sanitizeSentryEvent(rawEvent);
    expect(sanitized).toBeDefined();
    expect(sanitized?.request?.data).toBeUndefined();
    expect(sanitized?.request?.cookies).toBeUndefined();
    expect(sanitized?.request?.headers?.authorization).toBeUndefined();
    expect(sanitized?.request?.headers?.cookie).toBeUndefined();
    expect(sanitized?.request?.headers?.['x-custom-header']).toBe('normal-value');
  });

  it('사용자 정보에서 ip_address와 email이 제거된다', () => {
    const rawEvent = {
      user: {
        id: 'usr_123',
        ip_address: '123.45.67.89',
        email: 'victim@company.com',
        username: 'victim_user',
      },
    };

    const sanitized = sanitizeSentryEvent(rawEvent);
    expect(sanitized?.user?.id).toBe('usr_123');
    expect(sanitized?.user?.ip_address).toBeUndefined();
    expect(sanitized?.user?.email).toBeUndefined();
  });

  it('메시지나 extra, breadcrumb에 든 주민번호 형식은 마스킹된다', () => {
    const rawEvent = {
      message: 'Failed to process RRN 850101-1234567 for user',
      extra: {
        detail: 'Phone 010-9876-5432 and card 1234-5678-9876-5432',
      },
    };

    const sanitized = sanitizeSentryEvent(rawEvent);
    expect(sanitized?.message).not.toContain('850101-1234567');
    expect(sanitized?.message).toContain('*');
    expect(sanitized?.extra?.detail).not.toContain('010-9876-5432');
    expect(sanitized?.extra?.detail).not.toContain('1234-5678-9876-5432');
  });

  it('Breadcrumb에서도 Authorization 헤더 및 쿠키, PII가 정화된다', () => {
    const breadcrumb = {
      category: 'xhr',
      data: {
        url: 'https://api.example.com/v2/items',
        headers: {
          Authorization: 'Bearer test-token',
        },
        body: 'customer with 920202-2345678',
      },
    };

    const sanitized = sanitizeSentryBreadcrumb(breadcrumb);
    expect(sanitized?.data?.headers?.Authorization).toBeUndefined();
    expect(sanitized?.data?.body).not.toContain('920202-2345678');
    expect(sanitized?.data?.body).toContain('*');
  });
});
