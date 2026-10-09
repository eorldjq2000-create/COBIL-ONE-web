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
    projectId: 'demo-cobil-portal-rules',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: envHost || '127.0.0.1',
      port: Number(envPort || 8080),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // 1. 회사 및 하위 컬렉션 (C1)
    await db.collection('Companies').doc('C1').set({ company_code: 'C1', name: '회사C1' });
    await db.collection('Companies').doc('C1').collection('Clients').doc('client_1').set({ company_code: 'C1', name: '거래처1' });
    await db.collection('Companies').doc('C1').collection('SalesOrders').doc('so_1').set({ company_code: 'C1', order_no: 'SO-1' });
    await db.collection('Companies').doc('C1').collection('clientReceivables').doc('rec_1').set({ company_code: 'C1', amount: 1000 });

    // 2. 내부 직원 및 타겟 사용자
    await db.collection('Users').doc('staff_a').set({
      role: 'staff',
      company_code: 'C1',
      is_approved: true,
      email: 'staff_a@cobil.com',
      dashboard_widgets: ['w1'],
    });
    await db.collection('Users').doc('staff_a').collection('Notifications').doc('notif_staff').set({
      type: 'notice',
      title: '직원공지',
      message: '공지내용',
    });
    await db.collection('Users').doc('user_target').set({
      role: 'staff',
      company_code: 'C1',
      is_approved: true,
      email: 'portal_user@cobil.com',
    });

    // 3. 포털 사용자 하위 컬렉션 (포털 사용자 본인 Users 문서는 없음)
    await db.collection('Users').doc('portal_user').collection('Notifications').doc('notif_1').set({
      type: 'notice',
      title: '알림',
      message: '내용',
    });
    await db.collection('Users').doc('portal_user').collection('fcmTokens').doc('tok_1').set({
      token: 'tok_1',
      userAgent: 'test-ua',
      updated_at: 1000,
    });
    await db.collection('Users').doc('portal_user').collection('Private').doc('p_1').set({ secret: 'data' });

    // 4. DocumentLocks Presences
    await db.collection('DocumentLocks').doc('C1~doc1').collection('Presences').doc('portal_user').set({ uid: 'portal_user' });

    // 5. 기타 컬렉션 시드
    await db.collection('system_config').doc('maintenance').set({ enabled: false });
    await db.collection('public_config').doc('x').set({ key: 'val' });
    await db.collection('SystemNotices').doc('x').set({ title: '공지' });
    await db.collection('PendingPayments').doc('pp_1').set({ uid: 'portal_user', amount: 10000 });
    await db.collection('Admins').doc('portal_user').set({ role: 'admin' });
    await db.collection('PortalUsers').doc('portal_user').set({ email: 'portal_user@cobil.com' });
    await db.collection('PortalUsers').doc('portal_user').collection('Private').doc('credential').set({ hash: 'h' });
    await db.collection('PortalInvites').doc('inv_1').set({ token: 't' });
    await db.collection('PortalEmailClaims').doc('claim_1').set({ email: 'e' });
    await db.collection('SystemSettings').doc('FeatureFlags').set({ portal_enabled: true });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('포털 계정 격리 규칙 시험 (R1 ~ R24)', () => {
  const getPortalDb = () =>
    testEnv.authenticatedContext('portal_user', { portal: true, email: 'portal_user@cobil.com' }).firestore();
  const getStaffDb = () =>
    testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
  const getUnauthDb = () =>
    testEnv.unauthenticatedContext().firestore();

  it('R1: Users/{자기} get 거부', async () => {
    await assertFails(getPortalDb().collection('Users').doc('portal_user').get());
  });

  it('R2: Users/{자기} update {dashboard_widgets} 거부', async () => {
    await assertFails(getPortalDb().collection('Users').doc('portal_user').update({ dashboard_widgets: ['w2'] }));
  });

  it('R3: Users/{자기}/Notifications/x create·get·update·delete 4개 모두 거부', async () => {
    const col = getPortalDb().collection('Users').doc('portal_user').collection('Notifications');
    await assertFails(col.doc('new_n').set({ type: 'notice', title: 't', message: 'm' }));
    await assertFails(col.doc('notif_1').get());
    await assertFails(col.doc('notif_1').update({ is_read: true }));
    await assertFails(col.doc('notif_1').delete());
  });

  it('R4: Users/{자기}/fcmTokens/t create·delete 거부', async () => {
    const col = getPortalDb().collection('Users').doc('portal_user').collection('fcmTokens');
    await assertFails(col.doc('tok_new').set({ token: 'tok_new', userAgent: 'ua', updated_at: 2000 }));
    await assertFails(col.doc('tok_1').delete());
  });

  it('R5: Users/{자기}/Private/x get 거부', async () => {
    await assertFails(getPortalDb().collection('Users').doc('portal_user').collection('Private').doc('p_1').get());
  });

  it('R6: DocumentLocks/C1~x/Presences/{자기} create·delete 거부', async () => {
    const pres = getPortalDb().collection('DocumentLocks').doc('C1~doc1').collection('Presences').doc('portal_user');
    await assertFails(pres.set({ uid: 'portal_user', userEmail: 'portal_user@cobil.com' }));
    await assertFails(pres.delete());
  });

  it('R7: system_config/maintenance get 거부', async () => {
    await assertFails(getPortalDb().collection('system_config').doc('maintenance').get());
  });

  it('R8: public_config/x 및 SystemNotices/x get 거부', async () => {
    await assertFails(getPortalDb().collection('public_config').doc('x').get());
    await assertFails(getPortalDb().collection('SystemNotices').doc('x').get());
  });

  it('R9: SupportTickets/x create(uid = 자기) 거부', async () => {
    await assertFails(getPortalDb().collection('SupportTickets').doc('st_1').set({ uid: 'portal_user', title: 't' }));
  });

  it('R10: PendingPayments/x get(uid = 자기) 거부', async () => {
    await assertFails(getPortalDb().collection('PendingPayments').doc('pp_1').get());
  });

  it('R11: Companies/C1/SalesOrders·clientReceivables·Clients get 및 Clients list 거부', async () => {
    const c1 = getPortalDb().collection('Companies').doc('C1');
    await assertFails(c1.collection('SalesOrders').doc('so_1').get());
    await assertFails(c1.collection('clientReceivables').doc('rec_1').get());
    await assertFails(c1.collection('Clients').doc('client_1').get());
    await assertFails(c1.collection('Clients').limit(10).get());
  });

  it('R12: Users/{다른 uid}(이메일이 토큰 이메일과 같음) get 거부', async () => {
    await assertFails(getPortalDb().collection('Users').doc('user_target').get());
  });

  it('R13: PortalUsers, Private/credential, PortalInvites, PortalEmailClaims get·write 거부', async () => {
    const db = getPortalDb();
    await assertFails(db.collection('PortalUsers').doc('portal_user').get());
    await assertFails(db.collection('PortalUsers').doc('portal_user').set({ email: 'p' }));
    await assertFails(db.collection('PortalUsers').doc('portal_user').collection('Private').doc('credential').get());
    await assertFails(db.collection('PortalUsers').doc('portal_user').collection('Private').doc('credential').set({ hash: 'h' }));
    await assertFails(db.collection('PortalInvites').doc('inv_1').get());
    await assertFails(db.collection('PortalInvites').doc('inv_1').set({ token: 't' }));
    await assertFails(db.collection('PortalEmailClaims').doc('claim_1').get());
    await assertFails(db.collection('PortalEmailClaims').doc('claim_1').set({ email: 'e' }));
  });

  it('R14: Admins/{자기} get 거부', async () => {
    await assertFails(getPortalDb().collection('Admins').doc('portal_user').get());
  });

  it('R15: R1·R3·R7 을 {portal:"true"}·{portal:false} 변형 토큰으로 거부', async () => {
    const variants = [{ portal: 'true' }, { portal: false }];
    for (const claim of variants) {
      const vDb = testEnv.authenticatedContext('portal_var', claim).firestore();
      await assertFails(vDb.collection('Users').doc('portal_var').get());
      const notifs = vDb.collection('Users').doc('portal_var').collection('Notifications');
      await assertFails(notifs.doc('n_var').set({ type: 'notice', title: 't', message: 'm' }));
      await assertFails(notifs.doc('notif_1').get());
      await assertFails(notifs.doc('notif_1').update({ is_read: true }));
      await assertFails(notifs.doc('notif_1').delete());
      await assertFails(vDb.collection('system_config').doc('maintenance').get());
    }
  });

  it('R16: 비로그인으로 R7·R13 거부', async () => {
    const unauth = getUnauthDb();
    await assertFails(unauth.collection('system_config').doc('maintenance').get());
    await assertFails(unauth.collection('PortalUsers').doc('portal_user').get());
    await assertFails(unauth.collection('PortalUsers').doc('portal_user').set({ email: 'x' }));
    await assertFails(unauth.collection('PortalInvites').doc('inv_1').get());
    await assertFails(unauth.collection('PortalInvites').doc('inv_1').set({ token: 't' }));
    await assertFails(unauth.collection('PortalEmailClaims').doc('claim_1').get());
    await assertFails(unauth.collection('PortalEmailClaims').doc('claim_1').set({ email: 'e' }));
  });

  describe('내부 직원 토큰 회귀 (R17 ~ R24 허용)', () => {
    it('R17: Users/{자기} get·update(dashboard_widgets) 허용', async () => {
      const uRef = getStaffDb().collection('Users').doc('staff_a');
      await assertSucceeds(uRef.get());
      await assertSucceeds(uRef.update({ dashboard_widgets: ['widget_new'] }));
    });

    it('R18: Notifications create·get·update 허용', async () => {
      const notifCol = getStaffDb().collection('Users').doc('staff_a').collection('Notifications');
      await assertSucceeds(notifCol.doc('staff_n_new').set({
        type: 'notice',
        title: '직원 공지',
        message: '내용',
      }));
      await assertSucceeds(notifCol.doc('notif_staff').get());
      await assertSucceeds(notifCol.doc('notif_staff').update({ is_read: true }));
    });

    it('R19: fcmTokens create 허용', async () => {
      await assertSucceeds(getStaffDb().collection('Users').doc('staff_a').collection('fcmTokens').doc('tok_new').set({
        token: 'tok_new',
        userAgent: 'test-agent',
        updated_at: 2000,
      }));
    });

    it('R20: system_config/maintenance get 허용', async () => {
      await assertSucceeds(getStaffDb().collection('system_config').doc('maintenance').get());
    });

    it('R21: Companies/C1/Clients/x get(같은 회사) 허용', async () => {
      await assertSucceeds(getStaffDb().collection('Companies').doc('C1').collection('Clients').doc('client_1').get());
    });

    it('R22: SupportTickets create 허용', async () => {
      await assertSucceeds(getStaffDb().collection('SupportTickets').doc('st_staff').set({
        uid: 'staff_a',
        title: '지원 요청',
      }));
    });

    it('R23: Presences create(같은 회사) 허용', async () => {
      await assertSucceeds(getStaffDb().collection('DocumentLocks').doc('C1~doc1').collection('Presences').doc('staff_a').set({
        uid: 'staff_a',
        userEmail: 'staff_a@cobil.com',
      }));
    });

    it('R24: FeatureFlags 비로그인 get 허용', async () => {
      await assertSucceeds(getUnauthDb().collection('SystemSettings').doc('FeatureFlags').get());
    });
  });
});
