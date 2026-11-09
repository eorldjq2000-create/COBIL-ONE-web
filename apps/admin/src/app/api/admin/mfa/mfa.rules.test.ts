import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { decryptMfaSecret } from '@/lib/auth/adminMfa';
import { deriveMfaUiState } from '@/hooks/useAdminMfa';
import { authRequest } from '../../../../lib/auth/operatorProfile';

describe('Admin MFA rules and pure functions', () => {
  it('rejects unsupported auth paths without an outbound request', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://auth.operator.test');
    vi.stubEnv('SUPABASE_ANON_KEY', 'test-public-anon');
    const provider = vi.spyOn(globalThis, 'fetch');
    try {
      await expect(authRequest('/admin/users')).rejects.toMatchObject({ status: 400 });
      expect(provider).not.toHaveBeenCalled();
    } finally { provider.mockRestore(); vi.unstubAllEnvs(); }
  });
  it('7. 허용목록 & 규칙 & 태그길이 & 게이트판정 순수함수 검증', () => {
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = '0123456789abcdef0123456789abcdef';
    const root = fileURLToPath(new URL('../../../../../', import.meta.url));
    const scanDir = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      return e.isDirectory() && !['node_modules', '.next'].includes(e.name) ? scanDir(full) : e.isFile() && e.name.endsWith('.ts') ? [full] : [];
    });
    const pendingIdentityRoute = path.join(root, 'src/app/api/v2/operator/me/route.ts');
    const violating = scanDir(path.join(root, 'src/app')).filter((f) => fs.readFileSync(f, 'utf8').includes('mfaPending') && f !== pendingIdentityRoute && !f.replace(/\\/g, '/').includes('/api/admin/mfa/'));
    expect(violating).toEqual([]);
    const rulesPath = fs.existsSync(path.join(root, 'firestore.rules'))
      ? path.join(root, 'firestore.rules')
      : path.join(root, '../../firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');
    const adminsBlockMatch = rules.match(/match\s+\/Admins\/\{userId\}\s*\{([\s\S]*?)\}/);
    expect(adminsBlockMatch).toBeDefined();
    expect(adminsBlockMatch![1].includes('match /')).toBe(false);

    expect(() => decryptMfaSecret('0123456789abcdef0123456789abcdef:0123456789abcdef:0123')).toThrow('ADMIN_MFA_DECRYPT_FAILED');

    expect(deriveMfaUiState(null, 'Network error')).toBe('error');
    expect(deriveMfaUiState({ configured: false, outcome: 'ok', enrolled: true, grace: null, backupCodesLeft: null })).toBe('not_configured');
    expect(deriveMfaUiState({ configured: false, outcome: 'enroll', enrolled: false, grace: null, backupCodesLeft: null })).toBe('not_configured');
  });
});
