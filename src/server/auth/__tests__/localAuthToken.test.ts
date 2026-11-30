import { it, expect } from 'vitest';
import {
  hashLocalPassword,
  verifyLocalPassword,
  signLocalAccessToken,
  generateRecoveryCode,
} from '../localAuthToken';
import { verifyAccessToken } from '../verifyAccessToken';

it('hashLocalPassword and verifyLocalPassword validate matching and reject wrong passwords', () => {
  const hash = hashLocalPassword('CorrectHorse99!');
  expect(hash.startsWith('scrypt$')).toBe(true);
  expect(verifyLocalPassword('CorrectHorse99!', hash)).toBe(true);
  expect(verifyLocalPassword('WrongPassword!', hash)).toBe(false);
  expect(verifyLocalPassword('CorrectHorse99!', 'invalid-format')).toBe(false);
});

it('verifyAccessToken accepts HS256 local JWT only when COBIL_LOCAL_MODE=true', async () => {
  const prevLocal = process.env.COBIL_LOCAL_MODE;
  const prevSecret = process.env.LOCAL_SESSION_SECRET;
  const prevSupa = process.env.SUPABASE_JWT_ISSUER;
  process.env.COBIL_LOCAL_MODE = 'true';
  process.env.LOCAL_SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  delete process.env.SUPABASE_JWT_ISSUER;

  try {
    const signed = await signLocalAccessToken({
      id: '0195a000-0000-7000-8000-000000000001',
      email: 'owner@cobil.local',
    });
    const verified = await verifyAccessToken(signed.token);
    expect(verified.id).toBe('0195a000-0000-7000-8000-000000000001');
    expect(verified.email).toBe('owner@cobil.local');
    expect(verified.payload.aal).toBe('aal2');

    const aal1 = await signLocalAccessToken(
      { id: '0195a000-0000-7000-8000-000000000001', email: 'owner@cobil.local' },
      { aal: 'aal1', jti: 'jti-123' },
    );
    const verifiedAal1 = await verifyAccessToken(aal1.token);
    expect(verifiedAal1.payload.aal).toBe('aal1');
    expect(verifiedAal1.payload.jti).toBe('jti-123');

    expect(generateRecoveryCode()).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);

    process.env.COBIL_LOCAL_MODE = 'false';
    await expect(verifyAccessToken(signed.token)).rejects.toThrow();
  } finally {
    if (prevLocal === undefined) delete process.env.COBIL_LOCAL_MODE;
    else process.env.COBIL_LOCAL_MODE = prevLocal;
    if (prevSecret === undefined) delete process.env.LOCAL_SESSION_SECRET;
    else process.env.LOCAL_SESSION_SECRET = prevSecret;
    if (prevSupa === undefined) delete process.env.SUPABASE_JWT_ISSUER;
    else process.env.SUPABASE_JWT_ISSUER = prevSupa;
  }
});
