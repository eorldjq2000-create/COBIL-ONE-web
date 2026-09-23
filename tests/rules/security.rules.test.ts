import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

export async function setupRulesTestEnvironment(): Promise<RulesTestEnvironment> {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  const host = envHost || '127.0.0.1';
  const port = Number(envPort || 8080);

  return await initializeTestEnvironment({
    projectId: 'demo-cobil-rules',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host,
      port,
    },
  });
}

export async function seedRulesTestData(testEnv: RulesTestEnvironment): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    // A회사 사용자
    await db.collection('Users').doc('master_a').set({
      role: 'master',
      company_code: 'COMPANY_A',
      email: 'master_a@cobil.com',
    });
    await db.collection('Users').doc('staff_a').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'staff_a@cobil.com',
    });
    await db.collection('Users').doc('user_a_target').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'user_a_target@cobil.com',
    });

    // B회사 사용자
    await db.collection('Users').doc('master_b').set({
      role: 'master',
      company_code: 'COMPANY_B',
      email: 'master_b@cobil.com',
    });

    // 고아 master (company_code 부재/null)
    await db.collection('Users').doc('orphan_master').set({
      role: 'master',
      email: 'orphan_master@cobil.com',
    });

    // Users 문서에 company_code 필드가 없는 경우
    await db.collection('Users').doc('user_no_company').set({
      role: 'staff',
      email: 'no_company@cobil.com',
    });

    // 전사 관리자 (Admins 컬렉션 등록)
    await db.collection('Users').doc('admin_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'admin@cobil.com',
    });
    await db.collection('Admins').doc('admin_user').set({
      superAdmin: true,
    });

    // BranchCodes
    await db.collection('BranchCodes').doc('code_a').set({
      company_code: 'COMPANY_A',
      branch_name: 'A지점',
    });
    await db.collection('BranchCodes').doc('code_b').set({
      company_code: 'COMPANY_B',
      branch_name: 'B지점',
    });
  });
}

describe('SEC-2 Firestore Security Rules', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await setupRulesTestEnvironment();
    await seedRulesTestData(testEnv);
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  describe('Users Collection Tenant Isolation (C1)', () => {
    it('거부: B회사 master 가 A회사 Users/{uid} get', async () => {
      const bMasterDb = testEnv.authenticatedContext('master_b').firestore();
      await assertFails(bMasterDb.collection('Users').doc('user_a_target').get());
    });

    it('거부: B회사 master 가 Users 에 where(company_code == A) list', async () => {
      const bMasterDb = testEnv.authenticatedContext('master_b').firestore();
      await assertFails(bMasterDb.collection('Users').where('company_code', '==', 'COMPANY_A').get());
    });

    it('거부: B회사 master 가 조건 없는 collection(Users) 조회', async () => {
      const bMasterDb = testEnv.authenticatedContext('master_b').firestore();
      await assertFails(bMasterDb.collection('Users').get());
    });

    it('정상: A회사 master 가 A회사 Users/{uid} get', async () => {
      const aMasterDb = testEnv.authenticatedContext('master_a').firestore();
      await assertSucceeds(aMasterDb.collection('Users').doc('user_a_target').get());
    });

    it('정상: A회사 master 가 where(company_code == A) list', async () => {
      const aMasterDb = testEnv.authenticatedContext('master_a').firestore();
      await assertSucceeds(aMasterDb.collection('Users').where('company_code', '==', 'COMPANY_A').get());
    });

    it('정상: 전사 관리자(Admins 등록)가 A회사 Users get', async () => {
      const adminDb = testEnv.authenticatedContext('admin_user').firestore();
      await assertSucceeds(adminDb.collection('Users').doc('user_a_target').get());
    });

    it('변형: company_code 가 null 인 master(고아)가 A회사 Users get -> 거부', async () => {
      const orphanDb = testEnv.authenticatedContext('orphan_master').firestore();
      await assertFails(orphanDb.collection('Users').doc('user_a_target').get());
    });

    it('변형: Users 문서에 company_code 필드가 없는 경우 master get -> 거부', async () => {
      const aMasterDb = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(aMasterDb.collection('Users').doc('user_no_company').get());
    });

    it('변형: 같은 회사 staff 가 자기 회사 Users get -> 기존대로 허용', async () => {
      const aStaffDb = testEnv.authenticatedContext('staff_a').firestore();
      await assertSucceeds(aStaffDb.collection('Users').doc('user_a_target').get());
    });
  });

  describe('BranchCodes Collection Access Control', () => {
    it('거부: 비로그인 BranchCodes get', async () => {
      const unauthedDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(unauthedDb.collection('BranchCodes').doc('code_a').get());
    });

    it('거부: 다른 회사 사용자의 BranchCodes get', async () => {
      const bMasterDb = testEnv.authenticatedContext('master_b').firestore();
      await assertFails(bMasterDb.collection('BranchCodes').doc('code_a').get());
    });

    it('정상: 같은 회사 사용자의 BranchCodes get', async () => {
      const aMasterDb = testEnv.authenticatedContext('master_a').firestore();
      await assertSucceeds(aMasterDb.collection('BranchCodes').doc('code_a').get());
    });
  });
});
