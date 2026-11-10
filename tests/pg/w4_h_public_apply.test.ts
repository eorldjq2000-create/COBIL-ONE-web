import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as publicRead } from '../../src/app/api/v2/recruiting/public/[token]/route';
import { POST as uploadIntent } from '../../src/app/api/v2/recruiting/public/[token]/upload-intent/route';
import { POST as publicSubmit } from '../../src/app/api/v2/recruiting/public/[token]/submit/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';

describe('W4 H public recruiting endpoints integration', () => {
  let env: W4Env;
  const validToken = randomBytes(32).toString('base64url');

  beforeAll(async () => {
    env = await createW4Env();
  });

  afterAll(async () => {
    await destroyW4Env(env);
  });

  it('validates public recruiting token format on read', async () => {
    const invalid = await publicRead(
      hrRequest(env, 'recruiting/public/invalid-short'),
      { params: Promise.resolve({ token: 'invalid-short' }) }
    );
    expect(invalid.status).toBe(404);

    const valid = await publicRead(
      hrRequest(env, `recruiting/public/${validToken}`),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(valid.status).toBe(503);
    const body = await valid.json();
    expect(body.error?.code).toBe('W4_RECRUITING_PUBLIC_PRINCIPAL_UNAVAILABLE');
  });

  it('validates upload-intent request payload and checks recruiting principal', async () => {
    const badMime = await uploadIntent(
      hrRequest(env, `recruiting/public/${validToken}/upload-intent`, {
        mime_type: 'image/png',
        size_bytes: 100,
        sha256: 'a'.repeat(64),
      }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(badMime.status).toBe(400);

    const validIntent = await uploadIntent(
      hrRequest(env, `recruiting/public/${validToken}/upload-intent`, {
        mime_type: 'application/pdf',
        size_bytes: 2048,
        sha256: 'a'.repeat(64),
      }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(validIntent.status).toBe(503);
    const body = await validIntent.json();
    expect(body.error?.code).toBe('W4_RECRUITING_PUBLIC_PRINCIPAL_UNAVAILABLE');
  });

  it('validates public submit payload and requires privacy consent', async () => {
    const badConsent = await publicSubmit(
      hrRequest(env, `recruiting/public/${validToken}/submit`, {
        company_code: 'COMP_A',
        name: 'Applicant',
        email: 'applicant@example.com',
        file_id: randomUUID(),
        consent: { accepted: false, privacy_notice_version: 'v1' },
      }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(badConsent.status).toBe(400);

    const validSubmit = await publicSubmit(
      hrRequest(env, `recruiting/public/${validToken}/submit`, {
        company_code: 'COMP_A',
        name: 'Applicant',
        email: 'applicant@example.com',
        file_id: randomUUID(),
        consent: { accepted: true, privacy_notice_version: 'v1' },
      }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(validSubmit.status).toBe(503);
    const body = await validSubmit.json();
    expect(body.error?.code).toBe('W4_RECRUITING_PUBLIC_PRINCIPAL_UNAVAILABLE');
  });
});
