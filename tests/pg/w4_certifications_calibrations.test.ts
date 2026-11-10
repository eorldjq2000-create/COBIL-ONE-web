import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as resourceGet, POST as resourcePost } from '../../src/app/api/v2/r/[resource]/route';
import { closeW4, initW4, request, type W4Env } from './fixtures/w4_n_env';

describe('W4 Certifications & Calibrations PG Integration', () => {
  let env: W4Env;

  beforeAll(async () => {
    env = await initW4();
  });

  afterAll(async () => {
    await closeW4(env);
  });

  it('should load certificates and calibrations from v2 resources and register new record', async () => {
    const certListRes = await resourceGet(
      request(env, 'r/quality-certificates', undefined, { method: 'GET' }),
      { params: Promise.resolve({ resource: 'quality-certificates' }) }
    );
    expect(certListRes.status).toBe(200);

    const certPayload = {
      certificate_no: `CERT-ISO-${Date.now()}`,
      source_type: 'QMS',
      source_id: randomUUID(),
      issued_on: '2026-01-01',
    };
    const createCertRes = await resourcePost(
      request(env, 'r/quality-certificates', certPayload),
      { params: Promise.resolve({ resource: 'quality-certificates' }) }
    );
    expect(createCertRes.status).toBe(201);

    const equipRes = await resourceGet(
      request(env, 'r/equipment', undefined, { method: 'GET' }),
      { params: Promise.resolve({ resource: 'equipment' }) }
    );
    expect(equipRes.status).toBe(200);

    const calibRes = await resourceGet(
      request(env, 'r/calibrations', undefined, { method: 'GET' }),
      { params: Promise.resolve({ resource: 'calibrations' }) }
    );
    expect(calibRes.status).toBe(200);

    const calibPayload = {
      instrument_code: 'INST-CAL-01',
      calibrated_on: '2026-01-01',
      due_on: '2026-12-31',
      result: 'PASS',
    };
    const createCalibRes = await resourcePost(
      request(env, 'r/calibrations', calibPayload),
      { params: Promise.resolve({ resource: 'calibrations' }) }
    );
    expect(createCalibRes.status).toBe(201);
  });
});
