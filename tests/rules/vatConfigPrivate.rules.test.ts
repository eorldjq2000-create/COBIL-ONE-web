import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

describe('Firestore Rules - Settings/VatApiConfig private isolation (TI-S1)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-cobil-vatconfig-private',
      firestore: {
        rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
        host: envHost || '127.0.0.1',
        port: Number(envPort || 8080),
      },
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      await db.collection('Companies').doc('COMP_VAT').set({
        company_code: 'COMP_VAT',
        name: '부가세테스트회사',
      });

      await db.collection('Users').doc('u_staff_vat').set({
        role: 'staff',
        company_code: 'COMP_VAT',
        is_approved: true,
      });

      await db.collection('Users').doc('u_master_vat').set({
        role: 'master',
        company_code: 'COMP_VAT',
        is_approved: true,
      });

      const settings = db.collection('Companies').doc('COMP_VAT').collection('Settings');
      await settings.doc('VatApiConfig').set({ enabled: true, provider: 'POPBILL' });
      await settings.doc('FeatureFlags').set({ enabled: true });
      await settings.doc('Payroll').set({ enabled: true });
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  it('일반 직원 및 master 모두 Settings/VatApiConfig 직접 읽기 실패', async () => {
    const staffCtx = testEnv.authenticatedContext('u_staff_vat');
    const staffRef = staffCtx.firestore().collection('Companies').doc('COMP_VAT').collection('Settings').doc('VatApiConfig');
    await assertFails(staffRef.get());

    const masterCtx = testEnv.authenticatedContext('u_master_vat');
    const masterRef = masterCtx.firestore().collection('Companies').doc('COMP_VAT').collection('Settings').doc('VatApiConfig');
    await assertFails(masterRef.get());
  });

  it('다른 Settings 문서(FeatureFlags, Payroll)는 기존처럼 정상 읽기 성공', async () => {
    const staffCtx = testEnv.authenticatedContext('u_staff_vat');
    const settings = staffCtx.firestore().collection('Companies').doc('COMP_VAT').collection('Settings');
    await assertSucceeds(settings.doc('FeatureFlags').get());
    await assertSucceeds(settings.doc('Payroll').get());

    const masterCtx = testEnv.authenticatedContext('u_master_vat');
    const masterSettings = masterCtx.firestore().collection('Companies').doc('COMP_VAT').collection('Settings');
    await assertSucceeds(masterSettings.doc('FeatureFlags').get());
  });

  it('미인증 사용자는 Settings/VatApiConfig 읽기 실패', async () => {
    const unauthCtx = testEnv.unauthenticatedContext();
    const ref = unauthCtx.firestore().collection('Companies').doc('COMP_VAT').collection('Settings').doc('VatApiConfig');
    await assertFails(ref.get());
  });
});
