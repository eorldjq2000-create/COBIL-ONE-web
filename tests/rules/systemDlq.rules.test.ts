import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

// 최상위 System_DLQ: 같은 회사 master·대표만 읽기, relay(company_code null)는 회사 사용자 누구도 못 읽음, 쓰기는 전부 서버
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-cobil-dlq',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: envHost || '127.0.0.1',
      port: Number(envPort || 8080),
    },
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const users: Record<string, Record<string, unknown>> = {
      dlq_master: { role: 'master', rank: '대표', company_code: 'DLQ_A', is_approved: true },
      dlq_ceo: { role: 'staff', rank: '대표', company_code: 'DLQ_A', is_approved: true },
      dlq_bujang: { role: 'staff', rank: '부장', company_code: 'DLQ_A', is_approved: true },
      dlq_sawon: { role: 'staff', rank: '사원', company_code: 'DLQ_A', is_approved: true },
      dlq_other_ceo: { role: 'staff', rank: '대표', company_code: 'DLQ_B', is_approved: true },
      dlq_nocc_master: { role: 'master', rank: '대표', is_approved: true },
      dlq_platform: { role: 'staff', rank: '사원', company_code: 'DLQ_Z' },
    };
    for (const [uid, u] of Object.entries(users)) await db.collection('Users').doc(uid).set(u);
    await db.collection('Admins').doc('dlq_platform').set({ email: 'p@test.com' });
    await db.collection('System_DLQ').doc('a1').set({ company_code: 'DLQ_A', resolved: false, created_at: new Date() });
    await db.collection('System_DLQ').doc('relay1').set({ company_code: null, resolved: false, created_at: new Date() });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const fs = (uid: string) => testEnv.authenticatedContext(uid).firestore();
const listQuery = (uid: string, cc: string) =>
  fs(uid).collection('System_DLQ').where('company_code', '==', cc).where('resolved', '==', false)
    .orderBy('created_at', 'desc').limit(50);

describe('System_DLQ 규칙', () => {
  it('같은 회사 master list 허용', async () => { await assertSucceeds(listQuery('dlq_master', 'DLQ_A').get()); });
  it('같은 회사 대표 list 허용', async () => { await assertSucceeds(listQuery('dlq_ceo', 'DLQ_A').get()); });
  it('같은 회사 부장 list 거부', async () => { await assertFails(listQuery('dlq_bujang', 'DLQ_A').get()); });
  it('같은 회사 사원 get 거부', async () => { await assertFails(fs('dlq_sawon').collection('System_DLQ').doc('a1').get()); });
  it('다른 회사 대표 get·list 거부', async () => {
    await assertFails(fs('dlq_other_ceo').collection('System_DLQ').doc('a1').get());
    await assertFails(listQuery('dlq_other_ceo', 'DLQ_A').get());
  });
  it('relay(company_code null) 문서는 대표도 get 거부', async () => {
    await assertFails(fs('dlq_master').collection('System_DLQ').doc('relay1').get());
  });
  it('company_code 없는 master 는 relay1 get 거부', async () => {
    await assertFails(fs('dlq_nocc_master').collection('System_DLQ').doc('relay1').get());
  });
  it('platform 관리자(Admins)는 relay1 get 허용', async () => {
    await assertSucceeds(fs('dlq_platform').collection('System_DLQ').doc('relay1').get());
  });
  it('클라이언트 쓰기 거부(대표 포함)', async () => {
    await assertFails(fs('dlq_master').collection('System_DLQ').doc('a1').update({ resolved: true }));
    await assertFails(fs('dlq_master').collection('System_DLQ').doc('new').set({ company_code: 'DLQ_A' }));
  });
});
