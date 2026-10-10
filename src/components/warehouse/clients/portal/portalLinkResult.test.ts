import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { PortalLinkResult } from './PortalLinkResult';

describe('PortalLinkResult Component', () => {
  const identityT = (key: string) => key;

  it('renders separated code, does not expose 6-digit consecutive code in links or copy button', () => {
    const html = renderToStaticMarkup(
      React.createElement(PortalLinkResult, {
        result: {
          link: 'https://example.com/portal/invite?id=abc',
          code: '482917',
          expiresAt: 1760000000000,
          mailSubject: '초대 안내',
          mailBody: '가입을 환영합니다.',
          email: 'test@example.com',
        },
        t: identityT,
        onClose: () => {},
      })
    );

    // 1. 공백 분리된 코드 포함
    expect(html).toContain('4 8 2 9 1 7');

    // 2. 6자리 연속 코드 '482917'가 href 속성에 절대 포함되지 않음
    expect(html).not.toMatch(/href="[^"]*482917[^"]*"/);

    // 3. 코드 옆에 복사 버튼 없음 (링크 복사 버튼만 있고 코드 복사 버튼 없음)
    expect(html).not.toContain('코드 복사');
    expect(html).not.toMatch(/aria-label="[^"]*코드[^"]*복사[^"]*"/i);

    // 4. 경고 및 안내 문구 확인
    expect(html).toContain('코드는 링크와 다른 방법(전화·문자)으로 알려 주세요. 링크와 같은 메시지에 넣으면 보호가 되지 않습니다.');
    expect(html).toContain('링크와 코드는 지금만 보입니다. 닫으면 다시 볼 수 없어요.');

    // 5. 메일 앱으로 보내기 버튼 존재
    expect(html).toContain('메일 앱으로 보내기');
  });

  it('does not render mailto link when mailBody contains the code', () => {
    const html = renderToStaticMarkup(
      React.createElement(PortalLinkResult, {
        result: {
          link: 'https://example.com/portal/invite?id=abc',
          code: '482917',
          expiresAt: 1760000000000,
          mailSubject: '초대 안내',
          mailBody: '확인 코드 482917 를 입력하세요.',
          email: 'test@example.com',
        },
        t: identityT,
        onClose: () => {},
      })
    );

    // 본문에 코드가 들어가면 buildMailto 가 null 을 반환하여 메일 앱 버튼이 렌더되지 않아야 함
    expect(html).not.toContain('메일 앱으로 보내기');
    expect(html).not.toContain('mailto:');
  });
});
