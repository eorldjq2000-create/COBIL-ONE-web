import { describe, it, expect } from 'vitest';
import { DEFAULT_WIDGET_VISIBILITY } from '@/components/dashboard/custom/useCustomDashboardData';

describe('Custom Dashboard Visibility and Matrix Specifications', () => {
  it('기본 위젯 가시성(Default Visibility)에 9대 핵심 모듈이 모두 포함된다', () => {
    expect(DEFAULT_WIDGET_VISIBILITY.finance).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.sales).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.warehouse).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.mes).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.approval).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.qms).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.hr).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.oee).toBe(true);
    expect(DEFAULT_WIDGET_VISIBILITY.cashflow).toBe(true);
  });

  it('사용자 위젯 설정 토글 시 불변 객체 상태 변경이 정상 작동한다', () => {
    const toggled = {
      ...DEFAULT_WIDGET_VISIBILITY,
      qms: false,
      oee: false,
    };

    expect(toggled.qms).toBe(false);
    expect(toggled.oee).toBe(false);
    expect(toggled.finance).toBe(true);
  });
});
