import { describe, it, expect, vi } from 'vitest';
import CommandPalette from '../CommandPalette';
import LocalAiCommandPalette from '../LocalAiCommandPalette';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { role: 'admin', company_code: 'COMP_A' } }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: vi.fn() }),
}));

describe('CommandPalette Lazy Dynamic Boundary', () => {
  it('CommandPalette는 dynamic 래퍼 컴포넌트로 정상 export된다', () => {
    expect(CommandPalette).toBeDefined();
    expect(typeof CommandPalette).toBe('function');
  });

  it('LocalAiCommandPalette는 독립 클라이언트 컴포넌트로 분리되어 정의된다', () => {
    expect(LocalAiCommandPalette).toBeDefined();
    expect(typeof LocalAiCommandPalette).toBe('function');
  });
});
