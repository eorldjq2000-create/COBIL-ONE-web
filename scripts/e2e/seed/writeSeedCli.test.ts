import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

const mockWriteSeed = vi.fn();
vi.mock('./writeSeed', () => ({
  writeSeed: (...args: any[]) => mockWriteSeed(...args),
}));

import { runWriteSeedCli, assertDemoProjectId } from './writeSeedCli';

describe('writeSeedCli safety guard tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects production project IDs immediately and performs 0 DB writes', async () => {
    const mockDb = {
      collection: vi.fn(),
      batch: vi.fn(),
    };
    const mockAuth = {
      createUser: vi.fn(),
      updateUser: vi.fn(),
    };

    // 1. Rejects real project ID
    await expect(
      runWriteSeedCli({ projectId: 'my-db-e82f3', deps: { db: mockDb, auth: mockAuth } })
    ).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');

    // 2. Rejects empty project ID
    await expect(
      runWriteSeedCli({ projectId: '', deps: { db: mockDb, auth: mockAuth } })
    ).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');

    // 3. Rejects other non-demo project ID
    await expect(
      runWriteSeedCli({ projectId: 'cobil-prod-main', deps: { db: mockDb, auth: mockAuth } })
    ).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');

    // 0 DB and 0 Auth writes
    expect(mockWriteSeed).not.toHaveBeenCalled();
    expect(mockDb.collection).not.toHaveBeenCalled();
    expect(mockDb.batch).not.toHaveBeenCalled();
    expect(mockAuth.createUser).not.toHaveBeenCalled();
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });

  it('allows demo project ID and executes writeSeed', async () => {
    mockWriteSeed.mockResolvedValue({ companyCode: 'DEMO-261105-ABCD' });
    const result = await runWriteSeedCli({ projectId: 'demo-cobil-e2e' });
    expect(result.companyCode).toBe('DEMO-261105-ABCD');
    expect(mockWriteSeed).toHaveBeenCalledTimes(1);
  });

  it('rejects when cli passes demo projectId but real db.projectId is production', async () => {
    const prodDb = {
      projectId: 'my-db-e82f3',
      collection: vi.fn(),
      batch: vi.fn(),
    };
    await expect(
      runWriteSeedCli({ projectId: 'demo-fake-flag', deps: { db: prodDb } })
    ).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');
    expect(mockWriteSeed).not.toHaveBeenCalled();
    expect(prodDb.collection).not.toHaveBeenCalled();
  });

  it('assertDemoProjectId throws for non-demo projects and succeeds for demo- projects', () => {
    expect(() => assertDemoProjectId('my-db-e82f3')).toThrow('CRITICAL_SAFETY_VIOLATION');
    expect(() => assertDemoProjectId('cobil-production')).toThrow('CRITICAL_SAFETY_VIOLATION');
    expect(() => assertDemoProjectId('')).toThrow('CRITICAL_SAFETY_VIOLATION');
    expect(() => assertDemoProjectId('demo-cobil-local')).not.toThrow();
    expect(() => assertDemoProjectId('DEMO-261105')).not.toThrow();
  });
});
