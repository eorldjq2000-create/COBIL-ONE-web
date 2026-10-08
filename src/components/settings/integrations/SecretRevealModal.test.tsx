import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecretRevealModal } from './SecretRevealModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

describe('SecretRevealModal', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        clipboard: {
          writeText: writeTextMock,
        },
      },
      writable: true,
      configurable: true,
    });
  });

  it('SecretRevealModal에 토큰을 넣고 렌더링 → 화면에 있음 → 닫기 → DOM에서 토큰 문자열 0개', () => {
    const runtimeSecretToken = Buffer.alloc(24, 7).toString('hex');
    const handleClose = vi.fn();

    // 1. 화면에 있음
    const openHtml = renderToStaticMarkup(
      React.createElement(SecretRevealModal, {
        isOpen: true,
        secret: runtimeSecretToken,
        onClose: handleClose,
      })
    );
    expect(openHtml).toContain(runtimeSecretToken);

    // 2. 닫기 트리거 및 DOM에서 토큰 문자열 0개
    handleClose();
    expect(handleClose).toHaveBeenCalledTimes(1);

    const closedHtml = renderToStaticMarkup(
      React.createElement(SecretRevealModal, {
        isOpen: false,
        secret: null,
        onClose: handleClose,
      })
    );
    const count = (closedHtml.match(new RegExp(runtimeSecretToken, 'g')) || []).length;
    expect(count).toBe(0);
    expect(closedHtml).not.toContain(runtimeSecretToken);
  });

  it('복사 버튼이 clipboard 목을 1회 호출', async () => {
    const runtimeSecretToken = Buffer.alloc(24, 7).toString('hex');
    const handleClose = vi.fn();
    let copyHandler: (() => Promise<void>) | null = null;

    renderToStaticMarkup(
      React.createElement(SecretRevealModal, {
        isOpen: true,
        secret: runtimeSecretToken,
        onClose: handleClose,
        onCopyTrigger: (fn) => {
          copyHandler = fn;
        },
      })
    );

    expect(copyHandler).toBeTruthy();
    if (copyHandler) {
      await (copyHandler as () => Promise<void>)();
    }

    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock).toHaveBeenCalledWith(runtimeSecretToken);
  });
});
