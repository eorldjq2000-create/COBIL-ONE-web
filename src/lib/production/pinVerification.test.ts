import { describe, expect, it, vi } from 'vitest';
import { hashPin, generatePinSalt, resolveAndVerifyPin } from './pinVerification';

describe('production/pinVerification unit tests', () => {
  describe('hashPin & generatePinSalt', () => {
    it('generates consistent scrypt hash with user-provided salt', () => {
      const salt = 'salt_abc_123';
      const hash1 = hashPin('1234', salt);
      const hash2 = hashPin('1234', salt);
      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64);
    });

    it('falls back to global salt when userSalt is undefined (legacy migration support)', () => {
      const hashLegacy1 = hashPin('1234');
      const hashLegacy2 = hashPin('1234', undefined);
      expect(hashLegacy1).toBe(hashLegacy2);
    });

    it('generates different hashes for same PIN with different salts (mitigating precomputation attacks)', () => {
      const salt1 = generatePinSalt();
      const salt2 = generatePinSalt();
      expect(salt1).not.toBe(salt2);
      expect(salt1).toHaveLength(32); // 16 bytes hex

      const hash1 = hashPin('1234', salt1);
      const hash2 = hashPin('1234', salt2);
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('resolveAndVerifyPin', () => {
    const buildMockDb = (userDocData: any, secDocData: any, secExists = true) => {
      const secGet = vi.fn().mockResolvedValue({
        exists: secExists,
        data: () => secDocData,
      });
      const secDoc = vi.fn(() => ({ get: secGet }));
      const privCol = vi.fn(() => ({ doc: secDoc }));

      const userDoc = {
        id: 'uid-user-1',
        data: () => userDocData,
      };

      const usersGet = vi.fn().mockResolvedValue({
        empty: !userDocData,
        docs: userDocData ? [userDoc] : [],
      });

      return {
        collection: vi.fn((col: string) => {
          if (col === 'Users') {
            return {
              where: vi.fn(() => ({
                where: vi.fn(() => ({
                  limit: vi.fn(() => ({ get: usersGet })),
                })),
              })),
              doc: vi.fn(() => ({ collection: privCol })),
            };
          }
          return {};
        }),
      } as any;
    };

    it('[시험 3] verifies successfully when document has valid pin_salt and pin_hash', async () => {
      const salt = generatePinSalt();
      const pinHash = hashPin('1234', salt);
      const db = buildMockDb(
        { is_approved: true, company_code: 'COMP_A', employee_id: 'EMP001' },
        { pin_hash: pinHash, pin_salt: salt }
      );

      const res = await resolveAndVerifyPin('COMP_A', 'EMP001', '1234', db);
      expect(res).toEqual({ ok: true, uid: 'uid-user-1' });
    });

    it('[시험 5] rejects with NO_PIN_SET when security doc has pin_hash but missing pin_salt', async () => {
      const legacyHash = hashPin('1234'); // global salt hash
      const db = buildMockDb(
        { is_approved: true, company_code: 'COMP_A', employee_id: 'EMP001' },
        { pin_hash: legacyHash } // pin_salt missing!
      );

      const res = await resolveAndVerifyPin('COMP_A', 'EMP001', '1234', db);
      expect(res).toEqual({ ok: false, reason: 'NO_PIN_SET' });
    });

    it('rejects with INVALID_PIN when PIN does not match', async () => {
      const salt = generatePinSalt();
      const pinHash = hashPin('1234', salt);
      const db = buildMockDb(
        { is_approved: true, company_code: 'COMP_A', employee_id: 'EMP001' },
        { pin_hash: pinHash, pin_salt: salt }
      );

      const res = await resolveAndVerifyPin('COMP_A', 'EMP001', '9999', db);
      expect(res).toEqual({ ok: false, reason: 'INVALID_PIN' });
    });

    it('rejects with NOT_APPROVED when user is not approved', async () => {
      const db = buildMockDb(
        { is_approved: false, company_code: 'COMP_A', employee_id: 'EMP001' },
        {}
      );

      const res = await resolveAndVerifyPin('COMP_A', 'EMP001', '1234', db);
      expect(res).toEqual({ ok: false, reason: 'NOT_APPROVED' });
    });

    it('rejects with NOT_FOUND when employee is not found or params missing', async () => {
      const db = buildMockDb(null, {});
      const res = await resolveAndVerifyPin('COMP_A', 'EMP_NONE', '1234', db);
      expect(res).toEqual({ ok: false, reason: 'NOT_FOUND' });

      const resMissing = await resolveAndVerifyPin('', '', '', db);
      expect(resMissing).toEqual({ ok: false, reason: 'NOT_FOUND' });
    });
  });
});
