import { describe, expect, it } from 'vitest';
import { buildSeed, DETERMINISTIC_TOTP_SECRET } from './buildSeed';

describe('buildSeed pure seed generation tests', () => {
  it('generates standard E2E-HQ seed with all required entities', () => {
    const seed = buildSeed();

    expect(seed.company.company_code).toBe('E2E-HQ');
    expect(seed.company.subscriptionStatus).toBe('ACTIVE');
    expect(seed.company.isDemoMode).toBe(false);
    expect(seed.company.modules).toHaveLength(9);

    expect(seed.branches).toHaveLength(1);
    expect(seed.branches[0].branch_code).toBe('BR1');

    expect(seed.users).toHaveLength(6);
    expect(seed.users.map((u) => u.role)).toEqual(
      expect.arrayContaining(['master', 'admin', 'staff', 'portal'])
    );
    for (const u of seed.users) {
      expect(u.mfa_enabled).toBe(true);
      expect(u.mfa_secret).toBe(DETERMINISTIC_TOTP_SECRET);
      expect(u.password).toBeTruthy();
      expect(u.company_code).toBe('E2E-HQ');
    }

    expect(seed.warehouses).toHaveLength(2);
    expect(seed.warehouses[0].list_id).toBe('WH-MAIN');
    expect(seed.warehouses[1].list_id).toBe('WH-BR1');

    expect(seed.items).toHaveLength(30);
    const lotItems = seed.items.filter((item) => item.is_lot_managed);
    expect(lotItems).toHaveLength(5);
    for (const lot of lotItems) {
      expect(lot.has_lot).toBe(true);
      expect(lot.lot_number).toMatch(/^LOT-/);
    }

    expect(seed.partners).toHaveLength(10);
    expect(seed.suppliers).toHaveLength(5);
    expect(seed.boms).toHaveLength(2);
    expect(seed.routings).toHaveLength(1);
    expect(seed.accounts.length).toBeGreaterThanOrEqual(10);
    expect(seed.employees).toHaveLength(6);
    expect(seed.leavePolicy.mode).toBe('FISCAL_JAN1');
    expect(seed.approvalLine.default_line).toHaveLength(2);
  });

  it('supports demo mode with custom DEMO- company code', () => {
    const seed = buildSeed({ companyCode: 'DEMO-261104-ABCD', isDemoMode: true });

    expect(seed.company.company_code).toBe('DEMO-261104-ABCD');
    expect(seed.company.isDemoMode).toBe(true);
    expect(seed.company.subscriptionStatus).toBe('TRIAL');
    expect(seed.company.demo_expires_at).toBeGreaterThan(Date.now());

    expect(seed.users[0].email).toContain('demo+DEMO-261104-ABCD');
    expect(seed.users[0].uid).toContain('DEMO-261104-ABCD');
    for (const u of seed.users) {
      expect(u.company_code).toBe('DEMO-261104-ABCD');
    }
  });

  it('generates random credentials for demo mode and distinct across users', () => {
    const seed = buildSeed({ companyCode: 'DEMO-261105-ABCD', isDemoMode: true });

    // 1. Not using fixed constants
    for (const u of seed.users) {
      expect(u.password).not.toBe('Password123!@#');
      expect(u.mfa_secret).not.toBe(DETERMINISTIC_TOTP_SECRET);
    }

    // 2. Distinct passwords and secrets across users in same demo company
    const passwords = seed.users.map((u) => u.password);
    const secrets = seed.users.map((u) => u.mfa_secret);
    expect(new Set(passwords).size).toBe(seed.users.length);
    expect(new Set(secrets).size).toBe(seed.users.length);

    // 3. Distinct across separate demo seed calls
    const seed2 = buildSeed({ companyCode: 'DEMO-261105-EFGH', isDemoMode: true });
    expect(seed.users[0].password).not.toBe(seed2.users[0].password);
    expect(seed.users[0].mfa_secret).not.toBe(seed2.users[0].mfa_secret);
  });
});
