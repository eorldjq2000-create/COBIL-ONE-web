import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

let testEnv: RulesTestEnvironment;

const COLLECTIONS = [
  { name: 'MicroStops', perm: 'canViewProduction' },
  { name: 'Production_Routings', perm: 'canViewProduction' },
  { name: 'ShiftSchedules', perm: 'canViewProduction' },
  { name: 'BankTransactions', perm: 'canViewFinance' },
  { name: 'PriceContracts', perm: 'canViewSales' },
] as const;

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
    await db.collection('Companies').doc('RD_COMP_A').set({
      company_code: 'RD_COMP_A',
      name: '회사A',
      rankPermissionMatrix: {
        사원: {
          canViewProduction: true,
          canViewFinance: true,
          canViewSales: true,
        },
        대리: {
          canViewProduction: false,
          canViewFinance: false,
          canViewSales: false,
        },
      },
    });

    await db.collection('Companies').doc('RD_COMP_B').set({
      company_code: 'RD_COMP_B',
      name: '회사B',
      rankPermissionMatrix: {
        사원: {
          canViewProduction: false,
          canViewFinance: false,
          canViewSales: false,
        },
      },
    });

    await db.collection('Companies').doc('RD_COMP_OTHER').set({
      company_code: 'RD_COMP_OTHER',
      name: '회사OTHER',
    });

    const users: Record<string, Record<string, unknown>> = {
      rd_staff_a: { role: 'staff', rank: '사원', company_code: 'RD_COMP_A', is_approved: true },
      rd_staff_b: { role: 'staff', rank: '대리', company_code: 'RD_COMP_A', is_approved: true },
      rd_other: { role: 'staff', rank: '사원', company_code: 'RD_COMP_OTHER', is_approved: true },
    };

    for (const [uid, udata] of Object.entries(users)) {
      await db.collection('Users').doc(uid).set({ email: `${uid}@test.com`, ...udata });
    }

    for (const item of COLLECTIONS) {
      await db.collection('Companies').doc('RD_COMP_A').collection(item.name).doc('doc1').set({ test: true });
    }

    await db.collection('Companies').doc('RD_COMP_A').collection('Lists').doc('L1').collection('Items').doc('i1').set({
      company_code: 'RD_COMP_A',
      item_name: 'x',
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const getDb = (uid: string) => testEnv.authenticatedContext(uid).firestore();

describe('FIX-READ-DENY rules tests (5 collections)', () => {
  for (const { name } of COLLECTIONS) {
    describe(name, () => {
      it('권한표 true 사원 get 허용', async () => {
        const docRef = getDb('rd_staff_a').collection('Companies').doc('RD_COMP_A').collection(name).doc('doc1');
        await assertSucceeds(docRef.get());
      });

      it('권한표 true 사원 list 쿼리 허용', async () => {
        const collRef = getDb('rd_staff_a').collection('Companies').doc('RD_COMP_A').collection(name);
        await assertSucceeds(collRef.get());
      });

      it('권한표 false 사원 get 거부', async () => {
        const docRef = getDb('rd_staff_b').collection('Companies').doc('RD_COMP_A').collection(name).doc('doc1');
        await assertFails(docRef.get());
      });

      it('권한표 false 사원 list 쿼리 거부', async () => {
        const collRef = getDb('rd_staff_b').collection('Companies').doc('RD_COMP_A').collection(name);
        await assertFails(collRef.get());
      });

      it('타 회사 사용자 get 거부', async () => {
        const docRef = getDb('rd_other').collection('Companies').doc('RD_COMP_A').collection(name).doc('doc1');
        await assertFails(docRef.get());
      });

      it('타 회사 사용자 list 쿼리 거부', async () => {
        const collRef = getDb('rd_other').collection('Companies').doc('RD_COMP_A').collection(name);
        await assertFails(collRef.get());
      });

      it('클라이언트 쓰기(create/set) 거부', async () => {
        const newRef = getDb('rd_staff_a').collection('Companies').doc('RD_COMP_A').collection(name).doc('new_doc');
        await assertFails(newRef.set({ created: true }));
      });
    });
  }

  describe('Items collectionGroup', () => {
    it('동일 회사 사원 collectionGroup Items 쿼리 허용', async () => {
      const q = getDb('rd_staff_a').collectionGroup('Items').where('company_code', '==', 'RD_COMP_A').limit(300);
      await assertSucceeds(q.get());
    });

    it('타 회사 사용자 collectionGroup Items 쿼리 거부', async () => {
      const q = getDb('rd_other').collectionGroup('Items').where('company_code', '==', 'RD_COMP_A').limit(300);
      await assertFails(q.get());
    });
  });
});
