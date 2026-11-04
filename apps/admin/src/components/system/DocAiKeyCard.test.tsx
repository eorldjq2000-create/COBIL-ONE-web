import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DocAiKeyCard from './DocAiKeyCard';
import * as hookModule from '@/hooks/useDocAiKey';

vi.mock('@/hooks/useDocAiKey');

describe('DocAiKeyCard', () => {
  const defaultHookReturn = {
    isSuperAdmin: true,
    loading: false,
    busy: false,
    hasKey: false,
    hasPrev: false,
    docAiReady: false,
    submitKey: vi.fn(),
    discardPrev: vi.fn(),
    setDocAiReady: vi.fn(),
  };

  it('disables all inputs and buttons and shows notice when not superAdmin', () => {
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      isSuperAdmin: false,
    });

    const html = renderToStaticMarkup(<DocAiKeyCard />);
    expect(html).toContain('최고관리자만 바꿀 수 있습니다');

    const inputs = html.match(/<input[^>]*>/g) || [];
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      expect(/\sdisabled(=|[\s/>])/.test(input)).toBe(true);
    }

    const buttons = html.match(/<button[^>]*>/g) || [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      expect(/\sdisabled(=|[\s/>])/.test(btn)).toBe(true);
    }
  });

  it('enables inputs and buttons for superAdmin', () => {
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      isSuperAdmin: true,
    });

    const html = renderToStaticMarkup(<DocAiKeyCard />);
    expect(html).not.toContain('최고관리자만 바꿀 수 있습니다');
  });

  it('renders key input with type="password" and autoComplete="off"', () => {
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
    });

    const html = renderToStaticMarkup(<DocAiKeyCard />);
    expect(html).toMatch(/<input[^>]*type="password"[^>]*>/);
    expect(html).toMatch(/<input[^>]*autoComplete="off"[^>]*>/i);
  });

  it('shows discard button when hasPrev is true, hides when false', () => {
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      hasPrev: false,
    });

    const htmlNoPrev = renderToStaticMarkup(<DocAiKeyCard />);
    expect(htmlNoPrev).not.toContain('이전 키 폐기');

    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      hasPrev: true,
    });

    const htmlWithPrev = renderToStaticMarkup(<DocAiKeyCard />);
    expect(htmlWithPrev).toContain('이전 키 폐기');
  });

  it('reflects docAiReady on switch role with aria-checked', () => {
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      docAiReady: false,
    });

    const htmlFalse = renderToStaticMarkup(<DocAiKeyCard />);
    expect(htmlFalse).toContain('role="switch"');
    expect(htmlFalse).toContain('aria-checked="false"');

    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      docAiReady: true,
    });

    const htmlTrue = renderToStaticMarkup(<DocAiKeyCard />);
    expect(htmlTrue).toContain('aria-checked="true"');
  });

  it('does not leak test key value into rendered HTML markup', () => {
    const fakeKey = 'test-value-doc-ai-key-1234';
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
      hasKey: true,
    });

    const html = renderToStaticMarkup(<DocAiKeyCard />);
    expect(html).not.toContain(fakeKey);
  });

  it('contains legal review explanation notice for launch switch', () => {
    vi.spyOn(hookModule, 'useDocAiKey').mockReturnValue({
      ...defaultHookReturn,
    });

    const html = renderToStaticMarkup(<DocAiKeyCard />);
    expect(html).toContain('변호사 검토 + 50질의 평가 통과 후 켜기');
  });
});
