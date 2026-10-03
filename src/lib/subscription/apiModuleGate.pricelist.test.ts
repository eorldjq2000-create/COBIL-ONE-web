import { describe, it, expect } from 'vitest';
import { modulesForApiPath } from './apiModuleGate';

describe('apiModuleGate — 단가표 API 최장 접두어 게이트 검증 (Review #12)', () => {
  it('/api/sales/price-list 는 sales 전용 모듈 요구', () => {
    expect(modulesForApiPath('/api/sales/price-list')).toEqual(['sales']);
    expect(modulesForApiPath('/api/sales/price-list/')).toEqual(['sales']);
  });

  it('/api/sales/price-list 하위 경로도 sales 전용 적용', () => {
    expect(modulesForApiPath('/api/sales/price-list/resolve')).toEqual(['sales']);
    expect(modulesForApiPath('/api/sales/price-list/import')).toEqual(['sales']);
    expect(modulesForApiPath('/api/sales/price-list/clients')).toEqual(['sales']);
    expect(modulesForApiPath('/api/sales/price-list/client_1|item_1/history')).toEqual(['sales']);
  });

  it('기존 /api/sales 경로는 여전히 sales 또는 scm 허용', () => {
    expect(modulesForApiPath('/api/sales/orders')).toEqual(['sales', 'scm']);
    expect(modulesForApiPath('/api/sales')).toEqual(['sales', 'scm']);
  });
});
