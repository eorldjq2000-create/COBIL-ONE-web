import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CompanyDocAiPilotToggle from './CompanyDocAiPilotToggle';

vi.mock('@/lib/firebase', () => ({
  auth: {
    currentUser: null,
  },
}));

describe('CompanyDocAiPilotToggle', () => {
  it('renders initial loading state with aria-label, disabled button, and status text', () => {
    const html = renderToStaticMarkup(
      <CompanyDocAiPilotToggle companyCode="COMP001" companyName="테스트회사" />
    );

    expect(html).toContain('상태 확인 중...');
    expect(html).toContain('aria-label="사내 문서 AI 시범 토글"');
    expect(html).toMatch(/<button[^>]*disabled(=|[\s/>])[^>]*>/);
    expect(html).toContain('사내 문서 AI 시범 회사 — 이 회사에서 문서 AI 동의 화면이 열립니다');
  });
});
