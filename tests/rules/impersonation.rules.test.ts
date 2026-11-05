import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

let testEnv: RulesTestEnvironment | null = null;
let emulatorReachable = false;

beforeAll(async () => {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  const host = envHost || '127.0.0.1';
  const port = Number(envPort || 8080);

  try {
    const res = await fetch(`http://${host}:${port}/`);
    if (res.ok || res.status === 404) {
      emulatorReachable = true;
    }
  } catch {
    emulatorReachable = false;
  }

  if (!emulatorReachable) {
    return;
  }

  testEnv = await initializeTestEnvironment({
    projectId: 'demo-cobil-rules',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host,
      port,
    },
  });

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const companyCode = 'RD_COMP_A';
    const targetUid = 'target_user_uid';

    await db.collection('Companies').doc(companyCode).set({
      company_code: companyCode,
      name: '회사A',
    });

    await db.collection('Companies').doc(companyCode).collection('Payrolls').doc('p1').set({
      employee_uid: targetUid,
      company_code: companyCode,
      base_salary: 3000000,
    });

    await db.collection('Companies').doc(companyCode).collection('Notices').doc('n1').set({
      title: '공지사항',
      company_code: companyCode,
      created_at: new Date(),
    });

    await db.collection('Users').doc(targetUid).set({
      email: 'target@test.com',
      role: 'staff',
      company_code: companyCode,
      is_approved: true,
    });

    await db.collection('Users').doc(targetUid).collection('Private').doc('secret').set({
      ssn: '900101-1234567',
    });
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

describe('AUDFIXC Task 1: Impersonation token rules isolation (Payrolls, Private, Notices)', () => {
  function ensureEmulator() {
    if (!emulatorReachable || !testEnv) {
      expect.fail('Firestore emulator is required for impersonation rules test, but emulator is not reachable.');
    }
    return testEnv;
  }

  const getImpDb = () => {
    const env = ensureEmulator();
    return env.authenticatedContext('imp_session_123', {
      imp: true,
      target_uid: 'target_user_uid',
      cc: 'RD_COMP_A',
      admin: 'adm_99',
    }).firestore();
  };

  it('대리접속 토큰(imp_${sessionId})은 Payrolls 읽기 및 쓰기가 거부되어야 한다', async () => {
    const db = getImpDb();
    const docRef = db.collection('Companies').doc('RD_COMP_A').collection('Payrolls').doc('p1');
    await assertFails(docRef.get());
    await assertFails(docRef.set({ base_salary: 99999999 }));
  });

  it('대리접속 토큰(imp_${sessionId})은 Users/{대상}/Private 읽기 및 쓰기가 거부되어야 한다', async () => {
    const db = getImpDb();
    const docRef = db.collection('Users').doc('target_user_uid').collection('Private').doc('secret');
    await assertFails(docRef.get());
    await assertFails(docRef.set({ ssn: '000000-0000000' }));
  });

  it('대리접속 토큰(imp_${sessionId})은 Notices 읽기 및 쓰기가 거부되어야 한다', async () => {
    const db = getImpDb();
    const docRef = db.collection('Companies').doc('RD_COMP_A').collection('Notices').doc('n1');
    await assertFails(docRef.get());
    await assertFails(docRef.set({ title: '변조된 공지사항' }));
  });
});
