import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

import { modulesForApiPath } from './apiModuleGate';

describe('apiModuleGate export route mapping', () => {
  it('maps all 6 export routes correctly', () => {
    expect(modulesForApiPath('/api/export')).toEqual(['core']);
    expect(modulesForApiPath('/api/export/items')).toEqual(['core']);
    expect(modulesForApiPath('/api/export/clients')).toEqual(['core', 'sales', 'scm']);
    expect(modulesForApiPath('/api/export/sales-orders')).toEqual(['sales', 'scm']);
    expect(modulesForApiPath('/api/export/purchase-orders')).toEqual(['sales', 'scm']);
    expect(modulesForApiPath('/api/export/journal-entries')).toEqual(['finance']);
  });

  it('falls back to core for unknown subpath under /api/export', () => {
    expect(modulesForApiPath('/api/export/unknown')).toEqual(['core']);
  });

  it('does not match prefix boundary without slash (/api/exportx)', () => {
    const res = modulesForApiPath('/api/exportx');
    expect(res).not.toEqual(['core']);
    expect(res).toBeNull();
  });
});
