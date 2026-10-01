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

const TARGETS = [
  {
    name: 'qms_ncrs',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A').collection('qms_ncrs').doc('doc1'),
  },
  {
    name: 'qms_capas',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A').collection('qms_capas').doc('doc1'),
  },
  {
    name: 'qms_inspection_results',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A').collection('qms_inspection_results').doc('doc1'),
  },
  {
    name: 'qms_inspection_results/defects',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A')
        .collection('qms_inspection_results').doc('doc1')
        .collection('defects').doc('d1'),
  },
  {
    name: 'qms_inspection_results/dispositions',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A')
        .collection('qms_inspection_results').doc('doc1')
        .collection('dispositions').doc('d1'),
  },
  {
    name: 'qms_coas',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A').collection('qms_coas').doc('doc1'),
  },
  {
    name: 'InventoryLots/holds',
    getRef: (db: any) =>
      db.collection('Companies').doc('QR_COMP_A')
        .collection('InventoryLots').doc('lot1')
        .collection('holds').doc('h1'),
  },
];

beforeAll(async () => {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-cobil-rules-qms',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: envHost || '127.0.0.1',
      port: Number(envPort || 8080),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await db.collection('Companies').doc('QR_COMP_A').set({
      company_code: 'QR_COMP_A',
      name: '회사A',
      rankPermissionMatrix: {
        사원: {
          canViewProduction: true,
        },
        대리: {
          canViewProduction: false,
        },
      },
    });

    await db.collection('Companies').doc('QR_COMP_OTHER').set({
      company_code: 'QR_COMP_OTHER',
      name: '회사OTHER',
    });

    const users: Record<string, Record<string, unknown>> = {
      qr_staff_a: { role: 'staff', rank: '사원', company_code: 'QR_COMP_A', is_approved: true },
      qr_staff_b: { role: 'staff', rank: '대리', company_code: 'QR_COMP_A', is_approved: true },
      qr_master_a: { role: 'master', rank: '대표', company_code: 'QR_COMP_A', is_approved: true },
      qr_other: { role: 'staff', rank: '사원', company_code: 'QR_COMP_OTHER', is_approved: true },
    };

    for (const [uid, udata] of Object.entries(users)) {
      await db.collection('Users').doc(uid).set({ email: `${uid}@test.com`, ...udata });
    }

    const compRef = db.collection('Companies').doc('QR_COMP_A');
    await compRef.collection('qms_ncrs').doc('doc1').set({ test: true });
    await compRef.collection('qms_capas').doc('doc1').set({ test: true });
    await compRef.collection('qms_inspection_results').doc('doc1').set({ test: true });
    await compRef.collection('qms_inspection_results').doc('doc1').collection('defects').doc('d1').set({ test: true });
    await compRef.collection('qms_inspection_results').doc('doc1').collection('dispositions').doc('d1').set({ test: true });
    await compRef.collection('qms_coas').doc('doc1').set({ test: true });
    await compRef.collection('InventoryLots').doc('lot1').set({ test: true });
    await compRef.collection('InventoryLots').doc('lot1').collection('holds').doc('h1').set({ test: true });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const getDb = (uid: string) => testEnv.authenticatedContext(uid).firestore();

describe('QMS read permission rules tests (7 paths)', () => {
  for (const target of TARGETS) {
    describe(target.name, () => {
      it('사원(권한 true) get 허용', async () => {
        const docRef = target.getRef(getDb('qr_staff_a'));
        await assertSucceeds(docRef.get());
      });

      it('대리(권한 false) get 거부', async () => {
        const docRef = target.getRef(getDb('qr_staff_b'));
        await assertFails(docRef.get());
      });

      it('master get 허용', async () => {
        const docRef = target.getRef(getDb('qr_master_a'));
        await assertSucceeds(docRef.get());
      });

      it('다른 회사 사원 get 거부', async () => {
        const docRef = target.getRef(getDb('qr_other'));
        await assertFails(docRef.get());
      });
    });
  }
});
