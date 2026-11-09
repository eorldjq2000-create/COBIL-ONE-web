import { randomUUID } from 'node:crypto';
import { createAttendanceEnv, destroyAttendanceEnv, type AttendanceEnv } from './pgr5_attendance_fixture';
import { makeReq } from './pgr3_0_fixture';
import { initDefaultResources } from '../../../src/server/resources';

export type W4Env = AttendanceEnv;
export async function createW4Env() {
  initDefaultResources();
  return createAttendanceEnv();
}
export const destroyW4Env = destroyAttendanceEnv;
export function hrRequest(env: W4Env, path: string, body?: unknown, options: {
  token?: string; company?: string; branch?: string; key?: string; method?: string;
} = {}) {
  const request = makeReq({ method: options.method ?? (body === undefined ? 'GET' : 'POST'),
    url: `/api/v2/${path}`, token: options.token ?? env.token,
    companyId: options.company ?? env.seed.companyAId, body, idemKey: options.key ?? randomUUID() });
  if (options.branch !== undefined) request.headers.set('x-branch-id', options.branch);
  return request;
}
