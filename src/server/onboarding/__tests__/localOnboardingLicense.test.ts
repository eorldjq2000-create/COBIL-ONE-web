import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const dbQueryMock = vi.hoisted(() => vi.fn());
const activateLicenseMock = vi.hoisted(() => vi.fn());

vi.mock('@/server/db/pool', () => ({ getPool: () => ({ query: dbQueryMock }) }));
vi.mock('@/server/local/licenseClient', async (orig) => ({
  ...(await orig<typeof import('@/server/local/licenseClient')>()),
  activateLicenseCode: activateLicenseMock,
}));

import { LicenseClientError } from '@/server/local/licenseClient';
import { createCompany, joinCompany } from '../service';

const identity = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test' };
const key = '22222222-2222-4222-8222-222222222222';
const baseInput = {
  agree_terms: true as const,
  agree_privacy: true as const,
  agree_marketing: false,
  agree_dpa: true as const,
  company_name: 'COBIL Test',
  display_name: 'Owner',
};

describe('Local signup license activation enforcement', () => {
  const prevMode = process.env.COBIL_LOCAL_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.COBIL_LOCAL_MODE = 'true';
  });

  afterEach(() => {
    process.env.COBIL_LOCAL_MODE = prevMode;
  });

  it('rejects 400 LICENSE_CODE_REQUIRED when license_code is missing in local mode', async () => {
    await expect(createCompany(baseInput, identity, key)).rejects.toMatchObject({
      status: 400,
      code: 'LICENSE_CODE_REQUIRED',
    });
    expect(activateLicenseMock).not.toHaveBeenCalled();
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it('rejects 409 CODE_ALREADY_ACTIVATED when code was already registered', async () => {
    activateLicenseMock.mockRejectedValueOnce(
      new LicenseClientError('CODE_ALREADY_ACTIVATED', 409, '이미 사용된 라이선스 코드입니다'),
    );
    await expect(
      createCompany({ ...baseInput, license_code: 'ABCD-EFGH-2345-6789' }, identity, key),
    ).rejects.toMatchObject({
      status: 409,
      code: 'CODE_ALREADY_ACTIVATED',
    });
    expect(dbQueryMock).not.toHaveBeenCalled();
  });

  it('activates unused code via license server before creating company', async () => {
    activateLicenseMock.mockResolvedValueOnce({ enabled: true, status: 'ACTIVE', remainingDays: 1095 });
    dbQueryMock.mockResolvedValueOnce({
      rows: [{ result: { ok: true, company_id: 'c1', member_id: 'm1', membership_id: 'ms1' } }],
    });

    const res = await createCompany({ ...baseInput, license_code: 'ABCD-EFGH-2345-6789' }, identity, key);
    expect(res.ok).toBe(true);
    expect(activateLicenseMock).toHaveBeenCalledWith({
      user_id: identity.id,
      code: 'ABCD-EFGH-2345-6789',
      companyHint: 'COBIL Test',
    });
    expect(dbQueryMock).toHaveBeenCalledTimes(1);
  });

  it('allows invited staff joinCompany without license_code in local mode', async () => {
    dbQueryMock.mockResolvedValueOnce({
      rows: [{ result: { ok: true, company_id: 'c1', member_id: 'm2', membership_id: 'ms2' } }],
    });
    const res = await joinCompany(
      {
        agree_terms: true,
        agree_privacy: true,
        agree_marketing: false,
        display_name: 'Staff',
        token: 'A'.repeat(43),
      },
      identity,
      key,
    );
    expect(res.ok).toBe(true);
    expect(activateLicenseMock).not.toHaveBeenCalled();
    expect(dbQueryMock).toHaveBeenCalledTimes(1);
  });
});
