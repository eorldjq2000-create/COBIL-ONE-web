import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  modulesForApiPath,
  SCM_ACTION_MODULES,
  checkCompanyModules,
} from './apiModuleGate';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

describe('apiModuleGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('modulesForApiPath - longest prefix matching', () => {
    it('matches longest prefix for /api/trade/production-orders to production', () => {
      const result = modulesForApiPath('/api/trade/production-orders');
      expect(result).toEqual(['production']);
    });

    it('matches prefix for /api/trade/quotations to sales|scm', () => {
      const result = modulesForApiPath('/api/trade/quotations');
      expect(result).toEqual(['sales', 'scm']);
    });

    it('matches longest prefix for /api/finance/weather to EXEMPT', () => {
      const result = modulesForApiPath('/api/finance/weather');
      expect(result).toBe('EXEMPT');
    });

    it('returns null for unknown paths not in table', () => {
      expect(modulesForApiPath('/api/unregistered/random/path')).toBeNull();
      expect(modulesForApiPath('')).toBeNull();
    });
  });

  describe('SCM_ACTION_MODULES', () => {
    it('covers all 17 handlers in scm.service.ts exactly', () => {
      const scmServiceFile = path.resolve(process.cwd(), 'src/services/scm/scm.service.ts');
      const content = fs.readFileSync(scmServiceFile, 'utf-8');
      const handlerMatches = [...content.matchAll(/"([A-Z_]+)":\s*handle/g)].map(m => m[1]);

      expect(handlerMatches.length).toBe(17);
      const actionModuleKeys = Object.keys(SCM_ACTION_MODULES);
      expect(actionModuleKeys.length).toBe(17);

      expect(actionModuleKeys.sort()).toEqual(handlerMatches.sort());
    });
  });

  describe('checkCompanyModules', () => {
    it('returns true for admin role without reading DB', async () => {
      const result = await checkCompanyModules('COMP1', ['production'], 'admin');
      expect(result).toBe(true);
      expect(mocks.getAdminDb).not.toHaveBeenCalled();
    });

    it('returns false when company_code is missing', async () => {
      const result = await checkCompanyModules(null, ['core']);
      expect(result).toBe(false);
      expect(mocks.getAdminDb).not.toHaveBeenCalled();
    });

    it('returns false when company document does not exist', async () => {
      const getDocMock = vi.fn().mockResolvedValue({ exists: false });
      mocks.getAdminDb.mockReturnValue({
        collection: () => ({ doc: () => ({ get: getDocMock }) }),
      });

      const result = await checkCompanyModules('COMP_NOT_FOUND', ['core']);
      expect(result).toBe(false);
    });

    it('returns true when at least one required module is active', async () => {
      const getDocMock = vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          subscriptionStatus: 'ACTIVE',
          activeModules: {
            sales: { status: 'ACTIVE' },
          },
        }),
      });
      mocks.getAdminDb.mockReturnValue({
        collection: () => ({ doc: () => ({ get: getDocMock }) }),
      });

      const result = await checkCompanyModules('COMP1', ['sales', 'scm']);
      expect(result).toBe(true);
      expect(getDocMock).toHaveBeenCalledTimes(1);
    });

    it('returns false when none of required modules is active', async () => {
      const getDocMock = vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          subscriptionStatus: 'ACTIVE',
          activeModules: {
            hr: { status: 'ACTIVE' },
          },
        }),
      });
      mocks.getAdminDb.mockReturnValue({
        collection: () => ({ doc: () => ({ get: getDocMock }) }),
      });

      const result = await checkCompanyModules('COMP1', ['sales', 'scm']);
      expect(result).toBe(false);
      expect(getDocMock).toHaveBeenCalledTimes(1);
    });
  });
});
