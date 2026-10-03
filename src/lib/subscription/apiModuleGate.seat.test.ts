import { describe, it, expect } from 'vitest';
import { modulesForApiPath } from './apiModuleGate';

describe('apiModuleGate seat & QMS tests', () => {
  it('maps /api/hr/staff-invites to all 8 modules (QMS REVIEW #14)', () => {
    const required = modulesForApiPath('/api/hr/staff-invites/import');
    expect(Array.isArray(required)).toBe(true);
    expect(required).toEqual(['core', 'scm', 'production', 'sales', 'finance', 'hr', 'approval', 'qms']);
  });

  it('exempts /api/company and /api/companies routes', () => {
    expect(modulesForApiPath('/api/company/seat-status')).toBe('EXEMPT');
    expect(modulesForApiPath('/api/companies/staff-modules')).toBe('EXEMPT');
  });
});
