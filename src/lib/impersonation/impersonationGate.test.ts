import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { enforceImpersonationGate } from './impersonationGate';
import { isImpersonationAllowedRoute, IMPERSONATION_ALLOWED_PATTERNS } from './impersonationPolicy';
import fs from 'fs';
import path from 'path';

describe('AUDFIXC Task 2: Impersonation policy allowlist & read-only gate', () => {
  const dummyDecoded = {
    imp: true,
    sid: 'sess_123',
    target_uid: 'target_cust',
    admin: 'adm_1',
  };

  const createMockDb = (status = 'ACTIVE', expiresAt = Date.now() + 3600000) => {
    return {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({
              status,
              expires_at: new Date(expiresAt),
              admin_uid: 'adm_1',
            }),
          }),
          collection: vi.fn(() => ({
            add: vi.fn().mockResolvedValue({}),
          })),
        })),
      })),
    } as any;
  };

  describe('isImpersonationAllowedRoute', () => {
    it('사실 2의 세 경로(HR 연말정산/보험/급여설정)는 허용 목록에 없어 차단되어야 한다', () => {
      expect(isImpersonationAllowedRoute('/api/hr/year-end/settlements')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/hr/insurance/ledger')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/hr/payroll-settings')).toBe(false);
    });

    it('없는 경로는 허용 목록에 없어 차단되어야 한다', () => {
      expect(isImpersonationAllowedRoute('/api/nonexistent/unknown')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/random/hack')).toBe(false);
    });

    it('명시 허용된 조회 경로는 true를 반환해야 한다', () => {
      expect(isImpersonationAllowedRoute('/api/dashboard')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/finance/initial-data')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/analytics/bi')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/inventory/items')).toBe(true);
    });

    it('전표·원장·재무제표·companies/* 경로는 허용되어야 한다', () => {
      expect(isImpersonationAllowedRoute('/api/finance/journal-entries')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/finance/journal/status')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/finance/ledger')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/finance/statements')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/companies/branch-isolation')).toBe(true);
      expect(isImpersonationAllowedRoute('/api/companies/profile')).toBe(true);
    });

    it('급여·주민번호·MFA·비밀키 경로는 차단되어야 한다', () => {
      expect(isImpersonationAllowedRoute('/api/payroll')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/payroll/summary')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/hr/team-payroll')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/auth/mfa/setup')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/settings/api-keys')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/settings/rank-permissions')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/scm/edi/partners/p1/secret')).toBe(false);
      expect(isImpersonationAllowedRoute('/api/hr/rrn/check')).toBe(false);
    });

    it('허용 항목마다 실제 route.ts 가 파일 시스템에 1개 이상 존재해야 한다', () => {
      const apiDir = path.resolve(process.cwd(), 'src/app/api');
      const routes: string[] = [];
      function walk(dir: string) {
        for (const file of fs.readdirSync(dir)) {
          const full = path.join(dir, file);
          if (fs.statSync(full).isDirectory()) walk(full);
          else if (file === 'route.ts' || file === 'route.js') {
            routes.push(full.split(path.sep).join('/'));
          }
        }
      }
      walk(apiDir);
      for (const pattern of IMPERSONATION_ALLOWED_PATTERNS) {
        const matches = routes.filter((r) => {
          const apiPath = r.slice(r.indexOf('/api/')).replace(/\/route\.(ts|js)$/, '');
          return pattern.test(apiPath);
        });
        expect(matches.length, `Pattern ${pattern} should match at least 1 route`).toBeGreaterThan(0);
      }
    });
  });

  describe('enforceImpersonationGate', () => {
    it('POST 요청은 어느 경로든 403 IMPERSONATION_READ_ONLY로 거부되어야 한다', async () => {
      const mockDb = createMockDb();
      const req = new NextRequest('http://localhost:3000/api/dashboard', { method: 'POST' });
      const res = await enforceImpersonationGate(req, dummyDecoded, mockDb);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(403);
        expect(res.error).toBe('IMPERSONATION_READ_ONLY');
      }
    });

    it('사실 2의 세 경로 GET 요청은 403 IMPERSONATION_ROUTE_BLOCKED로 거부되어야 한다', async () => {
      const mockDb = createMockDb();
      const routes = [
        '/api/hr/year-end/settlements',
        '/api/hr/insurance/ledger',
        '/api/hr/payroll-settings',
      ];
      for (const route of routes) {
        const req = new NextRequest(`http://localhost:3000${route}`, { method: 'GET' });
        const res = await enforceImpersonationGate(req, dummyDecoded, mockDb);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.status).toBe(403);
          expect(res.error).toBe('IMPERSONATION_ROUTE_BLOCKED');
        }
      }
    });

    it('없는 경로 GET 요청은 403 IMPERSONATION_ROUTE_BLOCKED로 거부되어야 한다', async () => {
      const mockDb = createMockDb();
      const req = new NextRequest('http://localhost:3000/api/unknown-service/xyz', { method: 'GET' });
      const res = await enforceImpersonationGate(req, dummyDecoded, mockDb);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(403);
        expect(res.error).toBe('IMPERSONATION_ROUTE_BLOCKED');
      }
    });

    it('명시 허용된 경로의 GET 요청은 ok: true 이어야 한다', async () => {
      const mockDb = createMockDb();
      const req = new NextRequest('http://localhost:3000/api/finance/initial-data', { method: 'GET' });
      const res = await enforceImpersonationGate(req, dummyDecoded, mockDb);
      expect(res.ok).toBe(true);
    });
  });
});
