import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EdiRelayCard } from './EdiRelayCard';
import * as hookModule from '@/hooks/useEdiRelaySettings';

vi.mock('@/hooks/useEdiRelaySettings');

describe('EdiRelayCard', () => {
  it('disables all inputs and displays notice when not superAdmin', () => {
    vi.spyOn(hookModule, 'useEdiRelaySettings').mockReturnValue({
      server: { enabled: false, hasUrl: false, hasSecret: false },
      form: { enabled: false, urlInput: '', secretInput: '' },
      setForm: vi.fn(),
      isSuperAdmin: false,
      loading: false,
      saving: false,
      canSave: false,
      save: vi.fn(),
      reload: vi.fn(),
    });

    const html = renderToStaticMarkup(<EdiRelayCard />);
    expect(html).toContain('최고 관리자만 바꿀 수 있습니다');
    const inputs = html.match(/<input[^>]*>/g) || [];
    expect(inputs.length).toBe(3);
    for (const input of inputs) {
      expect(/\sdisabled(=|[\s/>])/.test(input)).toBe(true);
    }
  });

  it('enables inputs for superAdmin', () => {
    vi.spyOn(hookModule, 'useEdiRelaySettings').mockReturnValue({
      server: { enabled: false, hasUrl: false, hasSecret: false },
      form: { enabled: false, urlInput: '', secretInput: '' },
      setForm: vi.fn(),
      isSuperAdmin: true,
      loading: false,
      saving: false,
      canSave: false,
      save: vi.fn(),
      reload: vi.fn(),
    });

    const html = renderToStaticMarkup(<EdiRelayCard />);
    expect(html).not.toContain('최고 관리자만 바꿀 수 있습니다');
    const inputs = html.match(/<input[^>]*>/g) || [];
    for (const input of inputs) {
      expect(/\sdisabled(=|[\s/>])/.test(input)).toBe(false);
    }
  });

  it('renders secret input with type="password"', () => {
    vi.spyOn(hookModule, 'useEdiRelaySettings').mockReturnValue({
      server: { enabled: false, hasUrl: false, hasSecret: false },
      form: { enabled: false, urlInput: '', secretInput: '' },
      setForm: vi.fn(),
      isSuperAdmin: true,
      loading: false,
      saving: false,
      canSave: false,
      save: vi.fn(),
      reload: vi.fn(),
    });

    const html = renderToStaticMarkup(<EdiRelayCard />);
    expect(html).toContain('type="password"');
  });

  it('shows "설정됨" badge when server has URL, without leaking URL in markup', () => {
    vi.spyOn(hookModule, 'useEdiRelaySettings').mockReturnValue({
      server: { enabled: true, hasUrl: true, hasSecret: true },
      form: { enabled: true, urlInput: '', secretInput: '' },
      setForm: vi.fn(),
      isSuperAdmin: true,
      loading: false,
      saving: false,
      canSave: false,
      save: vi.fn(),
      reload: vi.fn(),
    });

    const html = renderToStaticMarkup(<EdiRelayCard />);
    expect(html).toContain('설정됨');
    // Ensure raw URLs like 'https://edi-relay.example.com' are not rendered
    expect(html).not.toContain('https://edi-relay.example.com');
  });

  it('shows red error text when invalid URL is typed in form', () => {
    vi.spyOn(hookModule, 'useEdiRelaySettings').mockReturnValue({
      server: { enabled: false, hasUrl: false, hasSecret: false },
      form: { enabled: false, urlInput: 'http://insecure.example.com', secretInput: '' },
      setForm: vi.fn(),
      isSuperAdmin: true,
      loading: false,
      saving: false,
      canSave: false,
      save: vi.fn(),
      reload: vi.fn(),
    });

    const html = renderToStaticMarkup(<EdiRelayCard />);
    expect(html).toContain('https 주소만 쓸 수 있습니다');
    expect(html).toContain('text-red-500');
  });
});
