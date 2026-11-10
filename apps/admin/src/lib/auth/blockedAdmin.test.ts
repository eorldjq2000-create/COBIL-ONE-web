import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyAdmin as resultEntry } from '../api-auth';
import { verifyAdmin as sessionEntry } from './verifyAdmin';
const db = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), release: vi.fn() }));
vi.mock('../../../../../src/server/db/adminPool', () => ({ getAdminPool: () => ({ connect: db.connect }) }));
vi.mock('../../../../../src/server/auth/verifyAccessToken', () => ({ verifyAccessToken: async () => ({
  id: '7ce67bb3-d87e-4199-b2b1-af58be569410', payload: { aal: 'aal2', session_id: 'ee68d920-6624-4baf-8608-a3b8fe1425b5', role: 'admin', superAdmin: true },
}) }));
const operatorId = '1b26b3c4-e6e5-4cec-8042-9e5141ece13b';
const request = () => new Request('http://localhost/api/admin/system', { headers: { authorization: 'Bearer signed.payload.signature' } });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('SUPABASE_JWT_ISSUER', 'https://auth.operator.test');
  vi.stubEnv('AUTH_PUBLIC_KEY_PEM', 'configured-by-test');
  db.connect.mockResolvedValue(db);
});
afterEach(() => vi.unstubAllEnvs());
describe('PG operator status is authoritative at both entrances', () => {
  it.each(['SUSPENDED', 'WITHDRAWN', 'active', null])('rejects blocked/unknown status %j in result entrance', async (status) => {
    db.query.mockResolvedValue({ rows: [{ identity: { operator: { id: operatorId, status } } }] });
    expect(await resultEntry(request())).toMatchObject({ status: 403, error: 'AUTH_FORBIDDEN' });
  });
  it.each(['SUSPENDED', 'WITHDRAWN', 'active', null])('rejects blocked/unknown status %j in session entrance', async (status) => {
    db.query.mockResolvedValue({ rows: [{ identity: { operator: { id: operatorId, status } } }] });
    await expect(sessionEntry(request())).rejects.toMatchObject({ status: 403, message: 'AUTH_FORBIDDEN' });
  });
  it('never grants access from a forged role or missing operator record', async () => {
    db.query.mockResolvedValue({ rows: [{ identity: { operator: null, memberships: [{ role: 'admin' }] } }] });
    expect((await resultEntry(request())).status).toBe(403);
    await expect(sessionEntry(request())).rejects.toMatchObject({ status: 403 });
  });
  it('returns the same active UUID identity from both entrances', async () => {
    db.query.mockResolvedValue({ rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' } }, verified_at: Date.now() / 1000 }] });
    const result = await resultEntry(request());
    expect(result.status).toBe(200);
    expect(result.userData).toEqual({ uid: '7ce67bb3-d87e-4199-b2b1-af58be569410', role: 'admin', operatorId });
    expect((await sessionEntry(request())).operatorId).toBe(operatorId);
  });
});
