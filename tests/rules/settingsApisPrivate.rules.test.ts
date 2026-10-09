import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

describe('Firestore Rules - Settings/APIs isolation (SEC-APIS1)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-cobil-rules',
      firestore: {
        rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
        host: envHost || '127.0.0.1',
        port: Number(envPort || 8080),
      },
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('Users').doc('user_master_a').set({
        role: 'master',
        company_code: 'COMPANY_A',
        is_approved: true,
      });
      await db.collection('Users').doc('user_staff_a').set({
        role: 'staff',
        company_code: 'COMPANY_A',
        is_approved: true,
      });
      await db.collection('Users').doc('user_other_company').set({
        role: 'staff',
        company_code: 'COMPANY_B',
        is_approved: true,
      });

      const settingsCol = db.collection('Companies').doc('COMPANY_A').collection('Settings');
      await settingsCol.doc('APIs').set({ popbill: 'secret_key', codef: 'secret_key' });
      await settingsCol.doc('FeatureFlags').set({ enabled: true });
      await settingsCol.doc('approval_policy').set({ enabled: true });
      await settingsCol.doc('Payroll').set({ enabled: true });
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  it('같은 회사 master·staff 모두 Settings/APIs 읽기 assertFails', async () => {
    const masterContext = testEnv.authenticatedContext('user_master_a');
    const masterDb = masterContext.firestore();
    const masterApisRef = masterDb.collection('Companies').doc('COMPANY_A').collection('Settings').doc('APIs');
    await assertFails(masterApisRef.get());

    const staffContext = testEnv.authenticatedContext('user_staff_a');
    const staffDb = staffContext.firestore();
    const staffApisRef = staffDb.collection('Companies').doc('COMPANY_A').collection('Settings').doc('APIs');
    await assertFails(staffApisRef.get());
  });

  it('같은 회사 staff 가 Settings/FeatureFlags·Settings/approval_policy·Settings/Payroll 읽기 assertSucceeds', async () => {
    const staffContext = testEnv.authenticatedContext('user_staff_a');
    const staffDb = staffContext.firestore();
    const settingsCol = staffDb.collection('Companies').doc('COMPANY_A').collection('Settings');

    await assertSucceeds(settingsCol.doc('FeatureFlags').get());
    await assertSucceeds(settingsCol.doc('approval_policy').get());
    await assertSucceeds(settingsCol.doc('Payroll').get());
  });

  it('다른 회사 사용자 FeatureFlags 읽기 assertFails', async () => {
    const otherContext = testEnv.authenticatedContext('user_other_company');
    const otherDb = otherContext.firestore();
    const otherFlagsRef = otherDb.collection('Companies').doc('COMPANY_A').collection('Settings').doc('FeatureFlags');

    await assertFails(otherFlagsRef.get());
  });

  it('포털 토큰(portal: true) Settings/FeatureFlags 읽기 assertFails', async () => {
    const portalContext = testEnv.authenticatedContext('user_staff_a', { portal: true });
    const portalDb = portalContext.firestore();
    const flagsRef = portalDb.collection('Companies').doc('COMPANY_A').collection('Settings').doc('FeatureFlags');

    await assertFails(flagsRef.get());
  });

  it('누구든 Settings/APIs 쓰기 assertFails', async () => {
    const masterContext = testEnv.authenticatedContext('user_master_a');
    const masterApisRef = masterContext.firestore().collection('Companies').doc('COMPANY_A').collection('Settings').doc('APIs');
    await assertFails(masterApisRef.set({ test: 'forbidden' }));
    await assertFails(masterApisRef.update({ test: 'forbidden' }));
    await assertFails(masterApisRef.delete());

    const staffContext = testEnv.authenticatedContext('user_staff_a');
    const staffApisRef = staffContext.firestore().collection('Companies').doc('COMPANY_A').collection('Settings').doc('APIs');
    await assertFails(staffApisRef.set({ test: 'forbidden' }));
    await assertFails(staffApisRef.update({ test: 'forbidden' }));
    await assertFails(staffApisRef.delete());

    const unauthContext = testEnv.unauthenticatedContext();
    const unauthApisRef = unauthContext.firestore().collection('Companies').doc('COMPANY_A').collection('Settings').doc('APIs');
    await assertFails(unauthApisRef.set({ test: 'forbidden' }));
    await assertFails(unauthApisRef.get());
  });
});
