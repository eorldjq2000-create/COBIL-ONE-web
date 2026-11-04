import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ParcelProviderCard from './ParcelProviderCard';
import * as useParcelProviderModule from '@/hooks/useParcelProvider';

vi.mock('@/hooks/useParcelProvider', () => ({
  useParcelProvider: vi.fn(),
}));

describe('ParcelProviderCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1: regular admin renders all inputs disabled and shows superAdmin restriction notice', () => {
    vi.mocked(useParcelProviderModule.useParcelProvider).mockReturnValue({
      form: {
        tracking_provider: 'taekbae',
        parcel_mode: 'test',
        sweettracker_api_key: '',
        goodsflow_api_key: '',
        epost_service_key: '',
        has_sweettracker_key: false,
        has_goodsflow_key: false,
        has_epost_key: false,
        tracking_enabled: true,
      },
      isSuperAdmin: false,
      loading: false,
      saving: false,
      error: null,
      warnings: [],
      canSubmit: false,
      updateField: vi.fn(),
      save: vi.fn(),
      fetchConfig: vi.fn(),
    });

    const html = renderToStaticMarkup(<ParcelProviderCard />);

    // Restriction notice must be visible
    expect(html).toContain('최고관리자만 바꿀 수 있습니다');

    // All select and input elements must have disabled attribute
    const disabledCount = (html.match(/disabled=""/g) || []).length;
    // 2 selects + 3 inputs + 1 button = 6 disabled elements
    expect(disabledCount).toBe(6);
  });

  it('2: superAdmin renders inputs enabled and password fields have type="password"', () => {
    vi.mocked(useParcelProviderModule.useParcelProvider).mockReturnValue({
      form: {
        tracking_provider: 'sweettracker',
        parcel_mode: 'live',
        sweettracker_api_key: '',
        goodsflow_api_key: '',
        epost_service_key: '',
        has_sweettracker_key: true,
        has_goodsflow_key: true,
        has_epost_key: true,
        tracking_enabled: true,
      },
      isSuperAdmin: true,
      loading: false,
      saving: false,
      error: null,
      warnings: [],
      canSubmit: true,
      updateField: vi.fn(),
      save: vi.fn(),
      fetchConfig: vi.fn(),
    });

    const html = renderToStaticMarkup(<ParcelProviderCard />);

    // Restriction notice must NOT be visible
    expect(html).not.toContain('최고관리자만 바꿀 수 있습니다');

    // Inputs must be active (not disabled)
    expect(html).not.toContain('disabled=""');

    // Password type check for all 3 secret fields
    const passwordTypeCount = (html.match(/type="password"/g) || []).length;
    expect(passwordTypeCount).toBe(3);

    // Placeholder check: since has_*_key are true, placeholder shows '설정됨'
    expect(html).toContain('설정됨 (비워두면 기존 키 유지)');
  });

  it('3: displays warning messages when warnings exist', () => {
    vi.mocked(useParcelProviderModule.useParcelProvider).mockReturnValue({
      form: {
        tracking_provider: 'sweettracker',
        parcel_mode: 'test',
        sweettracker_api_key: '',
        goodsflow_api_key: '',
        epost_service_key: '',
        has_sweettracker_key: false,
        has_goodsflow_key: false,
        has_epost_key: false,
        tracking_enabled: false,
      },
      isSuperAdmin: true,
      loading: false,
      saving: false,
      error: null,
      warnings: [
        '배송조회가 꺼져 있어 업체 설정이 쓰이지 않습니다',
        '키를 먼저 넣으세요',
      ],
      canSubmit: false,
      updateField: vi.fn(),
      save: vi.fn(),
      fetchConfig: vi.fn(),
    });

    const html = renderToStaticMarkup(<ParcelProviderCard />);
    expect(html).toContain('배송조회가 꺼져 있어 업체 설정이 쓰이지 않습니다');
    expect(html).toContain('키를 먼저 넣으세요');
  });
});
