import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import LocalAiCommandPalette from '../LocalAiCommandPalette';

const mockAskLocalAi = vi.fn();
const mockToggleAi = vi.fn();
const mockSetResponse = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { role: 'admin', company_code: 'COMP_A' } }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/hooks/useLocalAi', () => ({
  useLocalAi: () => ({
    isAiActive: true,
    isDownloading: false,
    progress: 0,
    statusText: '',
    isSupported: true,
    isGenerating: false,
    response: '',
    setResponse: mockSetResponse,
    toggleAi: mockToggleAi,
    askLocalAi: mockAskLocalAi,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('LocalAiCommandPalette UI & Accessibility (F9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('1. 모달이 열리면 transition-all이 배제되고 입력 및 버튼의 접근성(aria/name/label) 속성이 온전히 존재한다', () => {
    const { container } = render(<LocalAiCommandPalette />);

    act(() => {
      window.dispatchEvent(new CustomEvent('open-command-palette'));
    });

    // F9: transition-all 금지 확인
    const modalBox = container.querySelector('.rounded-2xl');
    expect(modalBox).not.toBeNull();
    expect(modalBox?.className).not.toContain('transition-all');
    expect(modalBox?.className).toContain('transition-opacity');
    expect(modalBox?.className).toContain('transition-transform');

    // F9: input name, autocomplete, aria-label, label 연동 확인
    const input = screen.getByRole('textbox', { name: /로컬 AI 질문 및 메뉴 검색/i });
    expect(input).toBeDefined();
    expect(input.getAttribute('name')).toBe('query');
    expect(input.getAttribute('autocomplete')).toBe('off');

    const label = container.querySelector('label[for="command-palette-search-input"]');
    expect(label).not.toBeNull();

    // F9: 버튼 aria-label 확인
    const submitBtn = screen.getByRole('button', { name: '로컬 AI 질문 전송' });
    expect(submitBtn).toBeDefined();
    const closeBtn = screen.getByRole('button', { name: '닫기' });
    expect(closeBtn).toBeDefined();
  });

  it('2. 한글 조합 중(isComposing) Enter 키 입력 시 AI 질문이 중복/조기 제출되지 않는다', () => {
    render(<LocalAiCommandPalette />);

    act(() => {
      window.dispatchEvent(new CustomEvent('open-command-palette'));
    });

    const input = screen.getByRole('textbox', { name: /로컬 AI 질문 및 메뉴 검색/i });

    // 검색어 입력
    fireEvent.change(input, { target: { value: '재고 현황' } });

    // 한글 조합 시작 (IME composition start)
    fireEvent.compositionStart(input);

    // 조합 중 Enter 누름 -> submit 방어되어 askLocalAi 호출되지 않아야 함
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(mockAskLocalAi).not.toHaveBeenCalled();

    // 한글 조합 완료 (IME composition end)
    fireEvent.compositionEnd(input);

    // 조합 완료 후 Enter -> 정상 전송
    fireEvent.submit(input.closest('form')!);
    expect(mockAskLocalAi).toHaveBeenCalledTimes(1);
    expect(mockAskLocalAi).toHaveBeenCalledWith('재고 현황', expect.any(String));
  });
});
