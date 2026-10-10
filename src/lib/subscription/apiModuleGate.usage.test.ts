import { describe, it, expect } from 'vitest';
import { modulesForApiPath } from './apiModuleGate';

describe('apiModuleGate usage route exemption', () => {
  it('marks /api/usage/monthly as EXEMPT', () => {
    expect(modulesForApiPath('/api/usage/monthly')).toBe('EXEMPT');
  });

  it('marks /api/usage as EXEMPT', () => {
    expect(modulesForApiPath('/api/usage')).toBe('EXEMPT');
  });

  it('does not exempt /api/usagex (returns null or non-exempt)', () => {
    const result = modulesForApiPath('/api/usagex');
    expect(result).toBeNull();
  });

  it('preserves module requirements for /api/logistics/parcel/issue regression', () => {
    expect(modulesForApiPath('/api/logistics/parcel/issue')).toEqual(['sales', 'scm']);
  });
});
