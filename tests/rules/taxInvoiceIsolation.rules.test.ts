import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

describe('Firestore Rules - TaxInvoices branch isolation (TI-S1)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-cobil-taxinvoice-iso',
      firestore: {
        rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
        host: envHost || '127.0.0.1',
        port: Number(envPort || 8080),
      },
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      // 회사 1: 지점 격리 ON
      await db.collection('Companies').doc('C_ON').set({
        company_code: 'C_ON',
        name: '격리회사ON',
        branch_isolation: true,
      });

      // 회사 2: 지점 격리 OFF
      await db.collection('Companies').doc('C_OFF').set({
        company_code: 'C_OFF',
        name: '격리회사OFF',
      });

      // 사용자 등록
      await db.collection('Users').doc('u_b1_fin').set({
        role: 'staff',
        company_code: 'C_ON',
        branch_uid: 'B1',
        is_approved: true,
        custom_permissions: { canViewFinance: true },
      });
      await db.collection('Users').doc('u_master').set({
        role: 'master',
        company_code: 'C_ON',
        is_approved: true,
      });
      await db.collection('Users').doc('u_off_b1_fin').set({
        role: 'staff',
        company_code: 'C_OFF',
        branch_uid: 'B1',
        is_approved: true,
        custom_permissions: { canViewFinance: true },
      });

      // C_ON 세금계산서 문서
      const taxOn = db.collection('Companies').doc('C_ON').collection('TaxInvoices');
      await taxOn.doc('inv_b1').set({ branch_uid: 'B1', type: '매출', supply_amount: 10000 });
      await taxOn.doc('inv_b2').set({ branch_uid: 'B2', type: '매출', supply_amount: 10000 });
      await taxOn.doc('inv_nobranch').set({ type: '매출', supply_amount: 10000 });

      // C_OFF 세금계산서 문서
      const taxOff = db.collection('Companies').doc('C_OFF').collection('TaxInvoices');
      await taxOff.doc('inv_off_b2').set({ branch_uid: 'B2', type: '매출', supply_amount: 10000 });
      await taxOff.doc('inv_off_nobranch').set({ type: '매출', supply_amount: 10000 });
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  it('지점 격리 켠 회사: A지점 직원이 A지점 문서 읽기 성공', async () => {
    const ctx = testEnv.authenticatedContext('u_b1_fin');
    const ref = ctx.firestore().collection('Companies').doc('C_ON').collection('TaxInvoices').doc('inv_b1');
    await assertSucceeds(ref.get());
  });

  it('지점 격리 켠 회사: A지점 직원이 B지점 문서 읽기 실패', async () => {
    const ctx = testEnv.authenticatedContext('u_b1_fin');
    const ref = ctx.firestore().collection('Companies').doc('C_ON').collection('TaxInvoices').doc('inv_b2');
    await assertFails(ref.get());
  });

  it('지점 격리 켠 회사: A지점 직원이 branch_uid 없는 문서 읽기 실패', async () => {
    const ctx = testEnv.authenticatedContext('u_b1_fin');
    const ref = ctx.firestore().collection('Companies').doc('C_ON').collection('TaxInvoices').doc('inv_nobranch');
    await assertFails(ref.get());
  });

  it('지점 격리 켠 회사: master는 A지점·B지점·미지정 문서 모두 읽기 성공', async () => {
    const ctx = testEnv.authenticatedContext('u_master');
    const taxCol = ctx.firestore().collection('Companies').doc('C_ON').collection('TaxInvoices');
    await assertSucceeds(taxCol.doc('inv_b1').get());
    await assertSucceeds(taxCol.doc('inv_b2').get());
    await assertSucceeds(taxCol.doc('inv_nobranch').get());
  });

  it('지점 격리 끈 회사: 기존처럼 타지점 및 branch_uid 없는 문서도 읽기 성공', async () => {
    const ctx = testEnv.authenticatedContext('u_off_b1_fin');
    const taxCol = ctx.firestore().collection('Companies').doc('C_OFF').collection('TaxInvoices');
    await assertSucceeds(taxCol.doc('inv_off_b2').get());
    await assertSucceeds(taxCol.doc('inv_off_nobranch').get());
  });
});
