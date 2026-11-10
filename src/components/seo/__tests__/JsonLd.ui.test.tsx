import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import JsonLd, { serializeJsonLd } from '../JsonLd';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({
            priceCore: 99000,
            contact: '+82-10-0000-0000',
            email: 'admin@test.com',
          }),
        }),
      })),
    })),
  })),
}));

describe('JsonLd & serializeJsonLd', () => {
  it('escapes all "<" characters to "\\u003c" for XSS defense against </script> injection', () => {
    const maliciousPayload = {
      description: '</script><script>alert("XSS")</script>',
      nested: {
        tag: '<b>bold</b>',
      },
    };

    const serialized = serializeJsonLd(maliciousPayload);

    // 출력에 '<' 문자가 0건이어야 함
    expect(serialized).not.toContain('<');
    expect((serialized.match(/</g) || []).length).toBe(0);
    expect(serialized).toContain('\\u003c/script>');

    // JSON.parse로 되돌렸을 때 원문과 정확히 동일해야 함
    const parsed = JSON.parse(serialized);
    expect(parsed).toEqual(maliciousPayload);
  });

  it('renders script tag with sanitized ld+json payload', async () => {
    const jsx = await JsonLd({ lang: 'ko' });
    expect(jsx.type).toBe('script');
    expect(jsx.props.type).toBe('application/ld+json');
    expect(jsx.props.dangerouslySetInnerHTML?.__html).toBeDefined();

    const htmlContent = jsx.props.dangerouslySetInnerHTML.__html;
    expect(htmlContent).not.toContain('<');
    const parsed = JSON.parse(htmlContent);
    expect(parsed['@context']).toBe('https://schema.org');
  });
});
