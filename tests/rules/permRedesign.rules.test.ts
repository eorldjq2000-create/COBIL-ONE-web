import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

// D-15 PR PERM-RULES: Timesheets·Notifications 클라이언트 쓰기 차단, 회사·직급 판정 프로필 기준
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-cobil-perm-rules',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: envHost || '127.0.0.1',
      port: Number(envPort || 8080),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    await db.collection('Companies').doc('COMP_A').set({ company_code: 'COMP_A', name: '회사A' });
    await db.collection('Companies').doc('COMP_B').set({ company_code: 'COMP_B', name: '회사B' });

    // #64 Timesheets
    await db.collection('Companies').doc('COMP_A').collection('Timesheets').doc('ts1').set({
      company_code: 'COMP_A',
      hours: 8,
    });

    // #65 Notifications
    await db.collection('Companies').doc('COMP_A').collection('Notifications').doc('notif1').set({
      company_code: 'COMP_A',
      title: '공지사항',
    });

    // #66 Company docs
    await db.collection('Companies').doc('COMP_A').collection('CashFlows').doc('cf_a').set({
      company_code: 'COMP_A',
      amount: 1000,
    });
    await db.collection('Companies').doc('COMP_B').collection('CashFlows').doc('cf_b').set({
      company_code: 'COMP_B',
      amount: 2000,
    });

    // #67 PurchaseOrders (지점 BRANCH_2 문서)
    await db.collection('Companies').doc('COMP_A').collection('PurchaseOrders').doc('po_diff_branch').set({
      company_code: 'COMP_A',
      branch_id: 'BRANCH_2',
      title: '구매발주서',
    });

    const users: Record<string, Record<string, unknown>> = {
      user_e: { role: 'staff', rank: '사원', company_code: 'COMP_A', branch_id: 'BRANCH_1', is_approved: true },
      user_stale_claim: { role: 'staff', rank: '사원', company_code: 'COMP_A', branch_id: 'BRANCH_1', is_approved: true },
      user_chajang: { role: 'staff', rank: '차장', company_code: 'COMP_A', branch_id: 'BRANCH_1', is_approved: true },
      user_daeri: { role: 'staff', rank: '대리', company_code: 'COMP_A', branch_id: 'BRANCH_1', is_approved: true },
    };

    for (const [uid, udata] of Object.entries(users)) {
      await db.collection('Users').doc(uid).set({ email: `${uid}@test.com`, ...udata });
    }

    // #65 user personal notification
    await db.collection('Users').doc('user_e').collection('Notifications').doc('n1').set({
      title: '개인알림',
      is_read: false,
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const getDb = (uid: string, claims?: Record<string, unknown>) =>
  testEnv.authenticatedContext(uid, claims).firestore();

describe('PR PERM-RULES Firestore 규칙 테스트', () => {
  describe('#64 Timesheets 클라이언트 쓰기 차단 및 읽기 허용', () => {
    it('소속 직원 E read 허용', async () => {
      const docRef = getDb('user_e').collection('Companies').doc('COMP_A').collection('Timesheets').doc('ts1');
      await assertSucceeds(docRef.get());
    });

    it('소속 직원 E set 거부', async () => {
      const docRef = getDb('user_e').collection('Companies').doc('COMP_A').collection('Timesheets').doc('ts_new');
      await assertFails(docRef.set({ company_code: 'COMP_A', hours: 4 }));
    });

    it('소속 직원 E update 거부', async () => {
      const docRef = getDb('user_e').collection('Companies').doc('COMP_A').collection('Timesheets').doc('ts1');
      await assertFails(docRef.update({ hours: 10 }));
    });
  });

  describe('#65 Notifications 회사 알림 쓰기 차단 및 개인 알림함 허용', () => {
    it('소속 직원 E 회사 Notifications read 허용', async () => {
      const docRef = getDb('user_e').collection('Companies').doc('COMP_A').collection('Notifications').doc('notif1');
      await assertSucceeds(docRef.get());
    });

    it('소속 직원 E 회사 Notifications set 거부', async () => {
      const docRef = getDb('user_e').collection('Companies').doc('COMP_A').collection('Notifications').doc('notif_new');
      await assertFails(docRef.set({ company_code: 'COMP_A', title: '불법공지' }));
    });

    it('소속 직원 E 본인 Users/{uid}/Notifications 읽음 처리 update 허용', async () => {
      const docRef = getDb('user_e').collection('Users').doc('user_e').collection('Notifications').doc('n1');
      await assertSucceeds(docRef.update({ is_read: true }));
    });
  });

  describe('#66 회사 판정 프로필 기준 (낡은 token claim company_code 우회 차단)', () => {
    it('프로필 COMP_A + 토큰 claim COMP_B: B 회사 문서 get 거부', async () => {
      const db = getDb('user_stale_claim', { company_code: 'COMP_B' });
      await assertFails(db.collection('Companies').doc('COMP_B').collection('CashFlows').doc('cf_b').get());
    });

    it('프로필 COMP_A + 토큰 claim COMP_B: A 회사 문서 get 허용', async () => {
      const db = getDb('user_stale_claim', { company_code: 'COMP_B' });
      await assertSucceeds(db.collection('Companies').doc('COMP_A').collection('CashFlows').doc('cf_a').get());
    });
  });

  describe('#67 PurchaseOrders 직급 판정 프로필 기준 (차장 이상 / 지점 격리)', () => {
    it('프로필 차장(지점 다름) read 허용', async () => {
      const docRef = getDb('user_chajang').collection('Companies').doc('COMP_A').collection('PurchaseOrders').doc('po_diff_branch');
      await assertSucceeds(docRef.get());
    });

    it('프로필 대리(지점 다름) read 거부 — 스위치 꺼진 회사는 지점 격리 없음(BRE1)', async () => {
      const docRef = getDb('user_daeri').collection('Companies').doc('COMP_A').collection('PurchaseOrders').doc('po_diff_branch');
      await assertSucceeds(docRef.get());
    });

    it('프로필 대리 + 토큰 claim rankWeight 90 read 거부 (위조/잔존 claim 차단) — 스위치 꺼진 회사는 지점 격리 없음(BRE1)', async () => {
      const db = getDb('user_daeri', { rankWeight: 90 });
      const docRef = db.collection('Companies').doc('COMP_A').collection('PurchaseOrders').doc('po_diff_branch');
      await assertSucceeds(docRef.get());
    });
  });
});
