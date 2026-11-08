import { describe, it, expect, vi } from 'vitest';
import { DashboardContent } from '../DashboardContent';
import LocalAiDashboardTab from '@/components/LocalAiDashboardTab';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { role: 'admin', company_code: 'COMP_A', company_name: 'Test Corp' },
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: vi.fn() }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
}));

describe('DashboardContent and LocalAiDashboardTab Boundary', () => {
  it('DashboardContent 컴포넌트가 정상 export된다', () => {
    expect(DashboardContent).toBeDefined();
    expect(typeof DashboardContent).toBe('function');
  });

  it('LocalAiDashboardTab 컴포넌트가 클라이언트 컴포넌트로 분리 정의된다', () => {
    expect(LocalAiDashboardTab).toBeDefined();
    expect(typeof LocalAiDashboardTab).toBe('function');
  });
});
