import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import fs from 'fs';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { _resetRateLimitStore } from '@/lib/rateLimit';

const mockReleaseRuleset = vi.fn();

vi.mock('fs', () => ({
  default: {
    readFileSync: vi.fn(),
  },
  readFileSync: vi.fn(),
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn(),
  constantTimeCompare: (a: string, b: string) => a === b,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(() => ({})),
}));

vi.mock('firebase-admin/security-rules', () => ({
  getSecurityRules: vi.fn(() => ({
    releaseFirestoreRulesetFromSource: mockReleaseRuleset,
  })),
}));

describe('Deploy Rules API Route (POST /api/admin/deploy-rules)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    process.env = { ...originalEnv, ADMIN_DEPLOY_SECRET: 'test-secret-token' };
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'valid_session_token',
      superAdmin: true,
    });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('1. should return 401 when verifyAdmin fails (unauthenticated)', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Authorization Bearer token is required.'));

    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockReleaseRuleset).not.toHaveBeenCalled();
  });

  it('2. should return 500 when ADMIN_DEPLOY_SECRET is not configured', async () => {
    delete process.env.ADMIN_DEPLOY_SECRET;

    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
      headers: { 'x-deploy-token': 'any-token' },
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toContain('CONFIG_ERROR: ADMIN_DEPLOY_SECRET not configured');
    expect(mockReleaseRuleset).not.toHaveBeenCalled();
  });

  it('3. should return 400 when body contains rules (custom rules forbidden)', async () => {
    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
      headers: {
        'x-deploy-token': 'test-secret-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        rules: 'rules_version = "2"; service cloud.firestore { match /{doc} { allow read, write: if true; } }',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('INVALID_REQUEST');
    expect(data.error).toContain('custom rules in request body is strictly forbidden');
    expect(mockReleaseRuleset).not.toHaveBeenCalled();
  });

  it('4. should successfully deploy committed repository rules when request is valid', async () => {
    const repoRules = 'rules_version = "2"; service cloud.firestore { match /{doc} { allow write: if false; function isSuperAdmin() { return true; } } }';
    vi.mocked(fs.readFileSync).mockReturnValue(repoRules);

    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
      headers: {
        'x-deploy-token': 'test-secret-token',
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.rulesSha256).toBeDefined();
    expect(data.deployedBy).toBe('admin@cobil.kr');
    expect(mockReleaseRuleset).toHaveBeenCalledTimes(1);
    expect(mockReleaseRuleset).toHaveBeenCalledWith(repoRules);
  });

  it('5. should reject with 400 if repository rules lack isSuperAdmin()', async () => {
    const rulesMissingSuperAdmin = 'rules_version = "2"; service cloud.firestore { match /{doc} { allow write: if false; } }';
    vi.mocked(fs.readFileSync).mockReturnValue(rulesMissingSuperAdmin);

    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
      headers: {
        'x-deploy-token': 'test-secret-token',
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('SECURITY_VIOLATION');
    expect(data.error).toContain('isSuperAdmin()');
    expect(mockReleaseRuleset).not.toHaveBeenCalled();
  });

  it('6. should return 500 when rules file cannot be read', async () => {
    vi.mocked(fs.readFileSync).mockImplementation(() => {
      throw new Error('ENOENT: no such file or directory');
    });

    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
      headers: {
        'x-deploy-token': 'test-secret-token',
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toContain('CONFIG_ERROR: Failed to read firestore.rules');
    expect(mockReleaseRuleset).not.toHaveBeenCalled();
  });

  it('7. should return 403 when admin is not superAdmin even with valid deploy token', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'valid_session_token',
      superAdmin: false,
    });

    const req = new Request('http://localhost:3000/api/admin/deploy-rules', {
      method: 'POST',
      headers: {
        'x-deploy-token': 'test-secret-token',
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockReleaseRuleset).not.toHaveBeenCalled();
  });
});
