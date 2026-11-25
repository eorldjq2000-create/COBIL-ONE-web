import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hashLocalPassword,
  verifyLocalPassword,
  signLocalAccessToken,
} from '../localAuthToken';
import { verifyAccessToken } from '../verifyAccessToken';

test('hashLocalPassword and verifyLocalPassword validate matching and reject wrong passwords', () => {
  const hash = hashLocalPassword('CorrectHorse99!');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(verifyLocalPassword('CorrectHorse99!', hash), true);
  assert.equal(verifyLocalPassword('WrongPassword!', hash), false);
  assert.equal(verifyLocalPassword('CorrectHorse99!', 'invalid-format'), false);
});

test('verifyAccessToken accepts HS256 local JWT only when COBIL_LOCAL_MODE=true', async () => {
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
    assert.equal(verified.id, '0195a000-0000-7000-8000-000000000001');
    assert.equal(verified.email, 'owner@cobil.local');
    assert.equal(verified.payload.aal, 'aal2');

    process.env.COBIL_LOCAL_MODE = 'false';
    await assert.rejects(() => verifyAccessToken(signed.token));
  } finally {
    if (prevLocal === undefined) delete process.env.COBIL_LOCAL_MODE;
    else process.env.COBIL_LOCAL_MODE = prevLocal;
    if (prevSecret === undefined) delete process.env.LOCAL_SESSION_SECRET;
    else process.env.LOCAL_SESSION_SECRET = prevSecret;
    if (prevSupa === undefined) delete process.env.SUPABASE_JWT_ISSUER;
    else process.env.SUPABASE_JWT_ISSUER = prevSupa;
  }
});
