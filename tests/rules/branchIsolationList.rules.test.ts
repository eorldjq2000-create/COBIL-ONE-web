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

beforeAll(async () => {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-cobil-branch-list',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: envHost || '127.0.0.1',
      port: Number(envPort || 8080),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // 회사 C_ON (격리 스위치 ON)
    await db.collection('Companies').doc('C_ON').set({
      company_code: 'C_ON',
      name: '회사ON',
      branch_isolation: true,
    });

    await db.collection('Companies').doc('C_ON').collection('Branches').doc('B1').set({ name: '지점1' });
    await db.collection('Companies').doc('C_ON').collection('Branches').doc('B2').set({ name: '지점2' });

    // 사용자 b1
    await db.collection('Users').doc('user_b1').set({
      role: 'staff',
      rank: '사원',
      company_code: 'C_ON',
      branch_uid: 'B1',
      is_approved: true,
    });

    // Projects 샘플
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('prj_b1').set({
      company_code: 'C_ON', branch_uid: 'B1', name: 'B1 프로젝트',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('prj_common').set({
      company_code: 'C_ON', branch_uid: '공통', name: '공통 프로젝트',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('prj_b2').set({
      company_code: 'C_ON', branch_uid: 'B2', name: 'B2 프로젝트',
    });

    // Approvals 샘플
    await db.collection('Companies').doc('C_ON').collection('Approvals').doc('appr_b2_part').set({
      company_code: 'C_ON', branch_uid: 'B2', participant_uids: ['user_b1'],
    });

    // PurchaseOrders & SalesOrders & Items 샘플
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b1').set({
      company_code: 'C_ON', branch_uid: 'B1', title: 'B1 발주',
    });
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2').set({
      company_code: 'C_ON', branch_uid: 'B2', title: 'B2 발주',
    });
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b1').collection('Items').doc('item_1').set({
      name: '부품1',
    });
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2').collection('Items').doc('item_2').set({
      name: '부품2',
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const getDb = (uid: string) => testEnv.authenticatedContext(uid).firestore();

describe('BRE1 작업 0 & 변형 3, 8, 10, 13: 목록 쿼리 검증', () => {
  describe('작업 0 & 변형 3: ON list(b1) in / == / 필터 없음', () => {
    it("where('branch_uid', 'in', ['B1', '공통']) 허용", async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('Projects')
        .where('branch_uid', 'in', ['B1', '공통']);
      await assertSucceeds(q.get());
    });

    it("where('branch_uid', 'in', ['B1', 'B2']) 남의 지점 포함 거부", async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('Projects')
        .where('branch_uid', 'in', ['B1', 'B2']);
      await assertFails(q.get());
    });

    it("where('branch_uid', '==', 'B1') 허용", async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('Projects')
        .where('branch_uid', '==', 'B1');
      await assertSucceeds(q.get());
    });

    it('필터 없는 전체 list get 거부', async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('Projects');
      await assertFails(q.get());
    });
  });

  describe('변형 8: Approvals ON list(b1)', () => {
    it("participant_uids array-contains uid list 허용", async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('Approvals')
        .where('participant_uids', 'array-contains', 'user_b1');
      await assertSucceeds(q.get());
    });
  });

  describe('변형 10: Items ON list(b1)', () => {
    it('B1 발주 하위 Items list 허용', async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('PurchaseOrders')
        .doc('po_b1').collection('Items');
      await assertSucceeds(q.get());
    });

    it('B2 발주 하위 Items list 거부', async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('PurchaseOrders')
        .doc('po_b2').collection('Items');
      await assertFails(q.get());
    });
  });

  describe('변형 13: get 한도', () => {
    it('ON b1 의 발주 list limit <= 100 허용', async () => {
      const q = getDb('user_b1').collection('Companies').doc('C_ON').collection('PurchaseOrders')
        .where('branch_uid', '==', 'B1')
        .limit(50);
      await assertSucceeds(q.get());
    });
  });
});
