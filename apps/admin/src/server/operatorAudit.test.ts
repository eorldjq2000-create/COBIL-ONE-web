import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logAuditEvent, recordOperatorAudit, SYSTEM_ACTOR } from './operatorAudit';
import { getAdminPool } from '../../../../src/server/db/adminPool';
import { resolveIdentity } from '../../../../src/server/auth/resolveIdentity';

vi.mock('../../../../src/server/db/adminPool', () => ({
  getAdminPool: vi.fn(),
}));

vi.mock('../../../../src/server/auth/resolveIdentity', () => ({
  resolveIdentity: vi.fn(),
}));

describe('operatorAudit unit tests', () => {
  const validOperatorId = '11111111-1111-1111-1111-111111111111';
  const validCompanyId = '22222222-2222-2222-2222-222222222222';
  const validAuthUserId = '33333333-3333-3333-3333-333333333333';

  let mockClient: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = {
      query: vi.fn().mockImplementation((queryText: string) => {
        if (queryText.includes('app.record_operator_audit')) {
          return Promise.resolve({ rows: [{ recorded: true }] });
        }
        return Promise.resolve({ rows: [] });
      }),
      release: vi.fn(),
    };
    vi.mocked(getAdminPool).mockReturnValue({
      connect: vi.fn().mockResolvedValue(mockClient),
    } as any);
  });

  describe('recordOperatorAudit', () => {
    it('succeeds for valid operator and company UUIDs', async () => {
      const res = await recordOperatorAudit(mockClient, validOperatorId, validCompanyId, 'USER_UPDATE', true);
      expect(res).toBe(true);
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('app.record_operator_audit'),
        [validOperatorId, validCompanyId, 'USER_UPDATE', true],
      );
    });

    it('succeeds for NULL operatorId (system audit)', async () => {
      const res = await recordOperatorAudit(mockClient, null, validCompanyId, 'CRON_JOB', true);
      expect(res).toBe(true);
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('app.record_operator_audit'),
        [null, validCompanyId, 'CRON_JOB', true],
      );
    });

    it('rejects invalid action format', async () => {
      expect(await recordOperatorAudit(mockClient, validOperatorId, null, 'invalid_lower', true)).toBe(false);
      expect(await recordOperatorAudit(mockClient, validOperatorId, null, '123_START', true)).toBe(false);
      expect(mockClient.query).not.toHaveBeenCalled();
    });

    it('rejects invalid UUID formats', async () => {
      expect(await recordOperatorAudit(mockClient, 'invalid-uuid', null, 'USER_UPDATE', true)).toBe(false);
      expect(await recordOperatorAudit(mockClient, null, 'invalid-company', 'USER_UPDATE', true)).toBe(false);
      expect(mockClient.query).not.toHaveBeenCalled();
    });
  });

  describe('logAuditEvent', () => {
    it('records SYSTEM_ACTOR cron audit successfully without identity lookup', async () => {
      const res = await logAuditEvent('CRON_EXPIRE_SUBSCRIPTIONS', SYSTEM_ACTOR, {
        companyId: validCompanyId,
        processedCount: 10,
      });
      expect(res).toBe(true);
      expect(resolveIdentity).not.toHaveBeenCalled();
      expect(mockClient.query).toHaveBeenCalledWith('BEGIN');
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('app.record_operator_audit'),
        [null, validCompanyId, 'CRON_EXPIRE_SUBSCRIPTIONS', true],
      );
      expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
    });

    it('rejects forged system object with identical contents but different reference', async () => {
      const forged = { uid: 'system', email: null };
      const res = await logAuditEvent('CRON_JOB', forged as any, {});
      expect(res).toBe(false);
      expect(getAdminPool().connect).not.toHaveBeenCalled();
    });

    it('records active operator audit with identity lookup', async () => {
      vi.mocked(resolveIdentity).mockResolvedValue({
        operator: { id: validOperatorId, status: 'ACTIVE' },
      } as any);

      const res = await logAuditEvent('OPERATOR_LOGIN', { uid: validAuthUserId, email: null }, {
        companyId: validCompanyId,
      });
      expect(res).toBe(true);
      expect(resolveIdentity).toHaveBeenCalledWith(mockClient, validAuthUserId);
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining('app.record_operator_audit'),
        [validOperatorId, validCompanyId, 'OPERATOR_LOGIN', true],
      );
      expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
    });

    it('rolls back and rejects if operator is not ACTIVE', async () => {
      vi.mocked(resolveIdentity).mockResolvedValue({
        operator: { id: validOperatorId, status: 'SUSPENDED' },
      } as any);

      const res = await logAuditEvent('OPERATOR_ACTION', { uid: validAuthUserId, email: null }, {});
      expect(res).toBe(false);
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    });
  });
});
