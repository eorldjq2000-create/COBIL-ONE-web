import { vi, expect } from 'vitest';
import { companyId, memberId, branchId, fixtures } from './hrFixtures';

const account = vi.hoisted(() => ({ uid: 'legacy-user', branch: '22222222-2222-4222-8222-222222222222' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({
  appUser: { uid: account.uid, company_code: 'OLD-COMPANY' }, currentViewBranchId: account.branch,
}) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: async () => 'v2-test-token',
  getAccessSession: async () => ({ user_id: account.uid, token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  assertCurrentSession: async () => undefined,
  refreshAccessSession: async () => ({ user_id: account.uid, token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  expireAccessSession: async (_session: unknown, cb?: () => void) => { cb?.(); },
  signOut: async () => undefined,
}));

export function network(rows = fixtures()) {
  account.uid = 'legacy-user';
  account.branch = branchId;
  const fail = { resource: '', writesOnly: false, status: 403 };
  const fetcher = vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/me') return Response.json({ memberships: [{
      companyId, memberId, status: 'ACTIVE', validFrom: '2026-01-01', validTo: null,
    }] });
    const match = url.pathname.match(/^\/api\/v2\/r\/([a-z-]+)(?:\/([^/]+))?(?:\/(transition|cancel))?$/);
    if (!match) throw new Error('Unexpected API: ' + url.pathname);
    const [, resource, itemId, action] = match;
    const method = init?.method ?? 'GET';
    if (fail.resource === resource && (!fail.writesOnly || method !== 'GET')) {
      return Response.json({ error: { code: 'FORBIDDEN' } }, { status: fail.status });
    }
    if (method === 'GET') {
      const offset = Number(url.searchParams.get('offset'));
      return Response.json({ rows: (rows[resource] ?? []).slice(offset, offset + 200), limit: 200, offset });
    }
    const body = JSON.parse(String(init?.body));
    if (itemId) rows[resource] = (rows[resource] ?? []).map(item => item.id === itemId
      ? { ...item, ...(action === 'transition' ? { status: body.to } : body) } : item);
    return Response.json(rows[resource]?.[0] ?? {});
  });
  vi.stubGlobal('fetch', fetcher);
  const writes = () => fetcher.mock.calls.filter(([, init]) => init?.method !== 'GET');
  const expectWrite = (path: string, body: Record<string, unknown>, method = 'POST') => {
    expect(writes()).toHaveLength(1);
    const [url, init] = writes()[0];
    expect(url).toBe(path);
    expect(init?.method).toBe(method);
    expect(JSON.parse(String(init?.body))).toEqual(body);
    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(headers.get('Authorization')).toBe('Bearer v2-test-token');
    expect(headers.get('x-company-id')).toBe(companyId);
    expect(headers.get('x-branch-id')).toBe(branchId);
  };
  return { rows, fetcher, writes, expectWrite, fail };
}
