import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';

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

    // 전사 관리자 (Admins 컬렉션 등록 - superAdmin: true)
    await db.collection('Users').doc('admin_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'admin@cobil.com',
    });
    await db.collection('Admins').doc('admin_user').set({
      superAdmin: true,
    });

    // 일반 관리자 (superAdmin: false)
    await db.collection('Users').doc('admin_non_super').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'admin_non_super@cobil.com',
    });
    await db.collection('Admins').doc('admin_non_super').set({
      superAdmin: false,
    });

    // 일반 관리자 (superAdmin 필드 없음 -> 기본값 false)
    await db.collection('Users').doc('admin_no_super_field').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'admin_no_super_field@cobil.com',
    });
    await db.collection('Admins').doc('admin_no_super_field').set({
      role: 'admin',
    });

    // AdminLogs 시드
    await db.collection('AdminLogs').doc('log_1').set({
      action: 'LOGIN',
      target: 'system',
      timestamp: Date.now(),
    });

    // system_config 시드
    await db.collection('system_config').doc('global_apis').set({
      api_key: 'test_key',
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

    // SEC-7 테스트 계정 (정지 / 탈퇴 / 활성)
    await db.collection('Users').doc('blocked_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'blocked@cobil.com',
      is_blocked: true,
      dashboard_widgets: ['widget_1'],
    });
    await db.collection('Users').doc('withdrawn_status_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'withdrawn_status@cobil.com',
      status: 'WITHDRAWN',
    });
    await db.collection('Users').doc('withdrawn_flag_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'withdrawn_flag@cobil.com',
      is_withdrawn: true,
    });
    await db.collection('Users').doc('active_unblocked_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'active_unblocked@cobil.com',
      is_blocked: false,
    });
    await db.collection('Users').doc('active_status_user').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'active_status@cobil.com',
      status: 'ACTIVE',
    });

    // Companies & Subcollections for SEC-7
    await db.collection('Companies').doc('COMPANY_A').set({
      company_name: 'A회사',
      company_code: 'COMPANY_A',
    });
    await db.collection('Companies').doc('COMPANY_A').collection('Notifications').doc('notif_1').set({
      title: '공지1',
      content: '공지 내용',
      company_code: 'COMPANY_A',
    });
    await db.collection('Companies').doc('COMPANY_A').collection('Items').doc('item_1').set({
      name: '아이템1',
      company_code: 'COMPANY_A',
    });
    await db.collection('Companies').doc('COMPANY_A').collection('Workflow_Docs').doc('wf_1').set({
      title: '기안서1',
      status: 'IN_PROGRESS',
      company_code: 'COMPANY_A',
    });

    // PAY-10 결제 테스트용 계정 및 문서
    // 결제 0건 회사 C 대표
    await db.collection('Users').doc('master_c').set({
      role: 'master',
      company_code: 'COMPANY_C',
      email: 'master_c@cobil.com',
    });

    // payments 시드
    await db.collection('payments').doc('payment_a').set({
      company_code: 'COMPANY_A',
      amount: 50000,
      plan_type: 'PRO',
      billing_cycle: 'MONTHLY',
      status: 'success',
      portone_data: { imp_uid: 'imp_123', pay_method: 'card' },
      created_at: Date.now(),
    });
    await db.collection('payments').doc('payment_b').set({
      company_code: 'COMPANY_B',
      amount: 50000,
      plan_type: 'PRO',
      billing_cycle: 'MONTHLY',
      status: 'success',
      portone_data: { imp_uid: 'imp_456', pay_method: 'card' },
      created_at: Date.now(),
    });
    await db.collection('payments').doc('payment_legacy').set({
      amount: 30000,
      plan_type: 'BASIC',
      status: 'success',
      created_at: Date.now(),
      // company_code 필드 부재
    });

    // SEC-10 테스트용 계정 및 문서
    // COMPANY_A: 이사
    await db.collection('Users').doc('director_a').set({
      role: 'staff',
      rank: '이사',
      company_code: 'COMPANY_A',
      email: 'director_a@cobil.com',
    });
    // COMPANY_A: 직급 대표
    await db.collection('Users').doc('rep_staff_a').set({
      role: 'staff',
      rank: '대표',
      company_code: 'COMPANY_A',
      email: 'rep_staff_a@cobil.com',
    });
    // COMPANY_A: canViewEvaluations true 직원
    await db.collection('Users').doc('eval_staff_a').set({
      role: 'staff',
      rank: '과장',
      company_code: 'COMPANY_A',
      email: 'eval_staff_a@cobil.com',
      custom_permissions: { canViewEvaluations: true },
    });
    // COMPANY_A: canViewHR true 직원
    await db.collection('Users').doc('hr_staff_a').set({
      role: 'staff',
      rank: '과장',
      company_code: 'COMPANY_A',
      email: 'hr_staff_a@cobil.com',
      custom_permissions: { canViewHR: true },
    });
    // COMPANY_A: 일반 직원 (rank 과장, 권한 없음)
    await db.collection('Users').doc('manager_staff_a').set({
      role: 'staff',
      rank: '과장',
      company_code: 'COMPANY_A',
      email: 'manager_staff_a@cobil.com',
    });
    // COMPANY_A: permission_level 80 인데 rank 과장·권한 없음
    await db.collection('Users').doc('high_perm_staff_a').set({
      role: 'staff',
      rank: '과장',
      permission_level: 80,
      company_code: 'COMPANY_A',
      email: 'high_perm_staff_a@cobil.com',
    });
    // COMPANY_B: 이사
    await db.collection('Users').doc('director_b').set({
      role: 'staff',
      rank: '이사',
      company_code: 'COMPANY_B',
      email: 'director_b@cobil.com',
    });

    // SEC-10 컬렉션 및 문서 시드
    await db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').set({
      title: '2026 하반기 인사평가',
      company_code: 'COMPANY_A',
    });
    await db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').set({
      title: '프론트엔드 개발자 채용',
      company_code: 'COMPANY_A',
    });
    await db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').collection('Candidates').doc('cand_1').set({
      name: '홍길동',
      email: 'hong@cobil.com',
      company_code: 'COMPANY_A',
    });

    // 창고 관리 권한 직원 (canManageWarehouse)
    await db.collection('Users').doc('warehouse_staff_a').set({
      role: 'staff',
      company_code: 'COMPANY_A',
      email: 'warehouse_staff_a@cobil.com',
      custom_permissions: { canManageWarehouse: true },
    });

    // 회의 시드 (meeting_1)
    await db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_1').set({
      title: '주간 전략 회의',
      company_code: 'COMPANY_A',
      host_uid: 'master_a',
    });

    // staff_a 모바일 알림 시드 (notif_1)
    await db.collection('Users').doc('staff_a').collection('Notifications').doc('notif_1').set({
      type: 'dlq_alert',
      title: '오프라인 전표 등록 실패',
      message: '권한 문제 또는 에러로 기안이 취소되었습니다.',
      is_read: false,
      status: 'unread',
    });

    // Messenger 시드 (global 방 및 1:1 대화방)
    await db.collection('Companies').doc('COMPANY_A').collection('Messenger').doc('msg_global').set({
      text: '전체 공지 메시지',
      chatId: 'global',
      sender_uid: 'master_a',
      readBy: ['master_a'],
      created_at: firebase.firestore.FieldValue.serverTimestamp(),
    });
    await db.collection('Companies').doc('COMPANY_A').collection('Messenger').doc('msg_1on1').set({
      text: '비밀 1:1 메시지',
      chatId: 'staff_a_user_a_target',
      participants: ['staff_a', 'user_a_target'],
      sender_uid: 'staff_a',
      readBy: ['staff_a'],
      created_at: firebase.firestore.FieldValue.serverTimestamp(),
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

    it('거부: 같은 회사 사용자의 BranchCodes get(서버 API 전용)', async () => {
      const aMasterDb = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(aMasterDb.collection('BranchCodes').doc('code_a').get());
    });
  });

  describe('SEC-4 Users Self-Update Whitelist (C3/C4)', () => {
    it('거부: 자기 mfa_enabled false 로 변경 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({ mfa_enabled: false }));
    });

    it('거부: 자기 custom_permissions.canApproveOrders true 로 변경 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({
        'custom_permissions.canApproveOrders': true,
      }));
    });

    it('거부: 자기 serviceCredits 1e9 로 변경 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({ serviceCredits: 1e9 }));
    });

    it('거부: 자기 is_approved true 로 변경 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({ is_approved: true }));
    });

    it('거부: 자기 branch_id 변경 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({ branch_id: 'BRANCH_MALICIOUS' }));
    });

    it('정상: 자기 dashboard_widgets 변경', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(db.collection('Users').doc('staff_a').update({
        dashboard_widgets: ['widget_revenue', 'widget_orders'],
      }));
    });

    it('정상: 자기 email 을 토큰 이메일과 같은 값으로 변경', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'new_staff_a@cobil.com' }).firestore();
      await assertSucceeds(db.collection('Users').doc('staff_a').update({
        email: 'new_staff_a@cobil.com',
      }));
    });

    it('변형: 허용 필드 + 금지 필드를 한 번에 변경 -> 전체 거부', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({
        dashboard_widgets: ['widget_revenue'],
        mfa_enabled: false,
      }));
    });

    it('변형: email 을 토큰과 다른 값으로 변경 -> 거부', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('staff_a').update({
        email: 'attacker@cobil.com',
      }));
    });

    it('변형: 남의 문서 dashboard_widgets 변경 -> 거부', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('user_a_target').update({
        dashboard_widgets: ['widget_revenue'],
      }));
    });
  });

  describe('SEC-5 PendingPayments & DocumentLocks Isolation', () => {
    const docId = 'COMPANY_A~collab-x';
    const otherCompanyDocId = 'COMPANY_B~collab-x';
    const noPrefixDocId = 'collaboration-x';

    it('거부: 로그인 사용자가 PendingPayments 를 자기 uid 로 create 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('PendingPayments').doc('pay_attempt_1').set({
        uid: 'staff_a',
        amount: 50000,
        created_at: Date.now(),
      }));
    });

    it('거부: DocumentLocks 부모 문서 쓰기 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).set({
        locked: true,
        company_code: 'COMPANY_A',
      }));
    });

    it('거부: DocumentLocks 부모 문서 읽기 시도', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).get());
    });

    it('거부: 접두어 없는 collaboration-x/Presences/{자기uid} 쓰기', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(noPrefixDocId).collection('Presences').doc('staff_a').set({
        uid: 'staff_a',
        userName: 'staff_a',
        userEmail: 'staff_a@cobil.com',
        editingTarget: noPrefixDocId,
        lastActive: Date.now(),
      }));
    });

    it('거부: 다른 회사 사용자가 A~collab-x/Presences/* 읽기', async () => {
      const bDb = testEnv.authenticatedContext('master_b', { email: 'master_b@cobil.com' }).firestore();
      await assertFails(bDb.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').get());
    });

    it('거부: 다른 회사 사용자가 A~collab-x/Presences 컬렉션 목록 읽기', async () => {
      const bDb = testEnv.authenticatedContext('master_b', { email: 'master_b@cobil.com' }).firestore();
      await assertFails(bDb.collection('DocumentLocks').doc(docId).collection('Presences').get());
    });

    it('거부: 비로그인 Presences 읽기', async () => {
      const unauthedDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(unauthedDb.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').get());
    });

    it('거부: 같은 회사 사용자가 남의 uid Presences 문서 쓰기', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('user_a_target').set({
        uid: 'user_a_target',
        userName: 'target',
        userEmail: 'user_a_target@cobil.com',
        editingTarget: docId,
        lastActive: Date.now(),
      }));
    });

    it('거부: 같은 회사 사용자가 남의 uid Presences 문서 삭제', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('user_a_target').delete());
    });

    it('거부: 회사 A 사용자가 B~collab-x/Presences/{자기uid} 에 쓰기', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(otherCompanyDocId).collection('Presences').doc('staff_a').set({
        uid: 'staff_a',
        userName: 'staff_a',
        userEmail: 'staff_a@cobil.com',
        editingTarget: otherCompanyDocId,
        lastActive: Date.now(),
      }));
    });

    it('변형 거부: 자기 uid 경로에 본문 uid 를 남의 uid 로 쓰기', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').set({
        uid: 'user_a_target',
        userName: 'staff_a',
        userEmail: 'staff_a@cobil.com',
        editingTarget: docId,
        lastActive: Date.now(),
      }));
    });

    it('변형 거부: userEmail 을 토큰과 다른 값으로 쓰기', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').set({
        uid: 'staff_a',
        userName: 'staff_a',
        userEmail: 'attacker@cobil.com',
        editingTarget: docId,
        lastActive: Date.now(),
      }));
    });

    it('정상: 자기 uid Presences 문서 create', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').set({
        uid: 'staff_a',
        userName: 'staff_a',
        userEmail: 'staff_a@cobil.com',
        editingTarget: docId,
        lastActive: Date.now(),
      }));
    });

    it('정상: 자기 uid Presences 문서 update', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').update({
        lastActive: Date.now() + 1000,
      }));
    });

    it('정상: 같은 회사 사용자가 A~collab-x/Presences 컬렉션 목록 읽기', async () => {
      const masterDb = testEnv.authenticatedContext('master_a', { email: 'master_a@cobil.com' }).firestore();
      await assertSucceeds(masterDb.collection('DocumentLocks').doc(docId).collection('Presences').get());
    });

    it('정상: 자기 uid Presences 문서 delete', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('staff_a').delete());
    });
  });

  describe('SEC-7 Blocked / Withdrawn Account Isolation (C10)', () => {
    const docId = 'COMPANY_A~collab-x';

    it('거부: is_blocked: true 사용자의 자기 회사 컬렉션 read', async () => {
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertFails(db.collection('Companies').doc('COMPANY_A').collection('Notifications').doc('notif_1').get());
    });

    it('거부: is_blocked: true 사용자의 자기 회사 컬렉션 write', async () => {
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertFails(db.collection('Companies').doc('COMPANY_A').collection('Notifications').doc('notif_new').set({
        title: '신규 공지',
        content: '신규 내용',
        company_code: 'COMPANY_A',
      }));
    });

    it('거부: status: WITHDRAWN 사용자의 collectionGroup 쿼리', async () => {
      const db = testEnv.authenticatedContext('withdrawn_status_user', { email: 'withdrawn_status@cobil.com' }).firestore();
      await assertFails(db.collectionGroup('Items').where('company_code', '==', 'COMPANY_A').get());
    });

    it('거부: is_withdrawn: true 만 있는 사용자의 회사 문서 read', async () => {
      const db = testEnv.authenticatedContext('withdrawn_flag_user', { email: 'withdrawn_flag@cobil.com' }).firestore();
      await assertFails(db.collection('Companies').doc('COMPANY_A').get());
    });

    it('거부: 정지 사용자의 자기 dashboard_widgets update', async () => {
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertFails(db.collection('Users').doc('blocked_user').update({
        dashboard_widgets: ['widget_revenue'],
      }));
    });

    it('정상: 탈퇴·정지 사용자의 자기 Users get', async () => {
      const blockedDb = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertSucceeds(blockedDb.collection('Users').doc('blocked_user').get());

      const withdrawnStatusDb = testEnv.authenticatedContext('withdrawn_status_user', { email: 'withdrawn_status@cobil.com' }).firestore();
      await assertSucceeds(withdrawnStatusDb.collection('Users').doc('withdrawn_status_user').get());

      const withdrawnFlagDb = testEnv.authenticatedContext('withdrawn_flag_user', { email: 'withdrawn_flag@cobil.com' }).firestore();
      await assertSucceeds(withdrawnFlagDb.collection('Users').doc('withdrawn_flag_user').get());
    });

    it('정상: is_blocked 필드 없는 사용자의 회사 read', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(db.collection('Companies').doc('COMPANY_A').get());
    });

    it('변형 정상: is_blocked: false 명시 사용자 회사 read', async () => {
      const db = testEnv.authenticatedContext('active_unblocked_user', { email: 'active_unblocked@cobil.com' }).firestore();
      await assertSucceeds(db.collection('Companies').doc('COMPANY_A').get());
    });

    it('변형 정상: status: ACTIVE 명시 사용자 회사 read', async () => {
      const db = testEnv.authenticatedContext('active_status_user', { email: 'active_status@cobil.com' }).firestore();
      await assertSucceeds(db.collection('Companies').doc('COMPANY_A').get());
    });

    it('추가 거부: 정지 사용자의 자기 Presences create', async () => {
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertFails(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('blocked_user').set({
        uid: 'blocked_user',
        userName: 'blocked',
        userEmail: 'blocked@cobil.com',
        editingTarget: docId,
        lastActive: Date.now(),
      }));
    });

    it('추가 정상: 정지 사용자의 자기 Presences delete', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('DocumentLocks').doc(docId).collection('Presences').doc('blocked_user').set({
          uid: 'blocked_user',
          userName: 'blocked',
          userEmail: 'blocked@cobil.com',
          editingTarget: docId,
          lastActive: Date.now(),
        });
      });
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertSucceeds(db.collection('DocumentLocks').doc(docId).collection('Presences').doc('blocked_user').delete());
    });
  });

  describe('SEC-9 AdminLogs Access Control', () => {
    it('거부: superAdmin: false 인 관리자의 AdminLogs read', async () => {
      const db = testEnv.authenticatedContext('admin_non_super').firestore();
      await assertFails(db.collection('AdminLogs').doc('log_1').get());
    });

    it('거부: 관리자 아닌 일반 사용자의 AdminLogs read', async () => {
      const db = testEnv.authenticatedContext('staff_a').firestore();
      await assertFails(db.collection('AdminLogs').doc('log_1').get());
    });

    it('정상: superAdmin: true 관리자의 AdminLogs read', async () => {
      const db = testEnv.authenticatedContext('admin_user').firestore();
      await assertSucceeds(db.collection('AdminLogs').doc('log_1').get());
    });

    it('거부: superAdmin 필드 없는 관리자의 AdminLogs read (기본값 false 확인)', async () => {
      const db = testEnv.authenticatedContext('admin_no_super_field').firestore();
      await assertFails(db.collection('AdminLogs').doc('log_1').get());
    });

    it('거부: 최고관리자라도 AdminLogs write (기존 allow write: if false 유지 확인)', async () => {
      const db = testEnv.authenticatedContext('admin_user').firestore();
      await assertFails(db.collection('AdminLogs').doc('log_new').set({
        action: 'MANUAL_WRITE',
        timestamp: Date.now(),
      }));
    });
  });

  describe('SEC-9 system_config/global_apis Access Control', () => {
    it('거부: superAdmin 필드 없는 관리자의 system_config/global_apis read', async () => {
      const db = testEnv.authenticatedContext('admin_no_super_field').firestore();
      await assertFails(db.collection('system_config').doc('global_apis').get());
    });

    it('정상: superAdmin: true 관리자의 system_config/global_apis read', async () => {
      const db = testEnv.authenticatedContext('admin_user').firestore();
      await assertSucceeds(db.collection('system_config').doc('global_apis').get());
    });
  });

  describe('PAY-10 payments Access Control', () => {
    it('정상: 회사 A 대표가 where company_code == A 로 payments list', async () => {
      const db = testEnv.authenticatedContext('master_a').firestore();
      const snapshot = await assertSucceeds(
        db.collection('payments').where('company_code', '==', 'COMPANY_A').get()
      );
      expect(snapshot.empty).toBe(false);
    });

    it('정상: 회사 A 대표가 A 결제 get', async () => {
      const db = testEnv.authenticatedContext('master_a').firestore();
      await assertSucceeds(db.collection('payments').doc('payment_a').get());
    });

    it('정상: 관리자(isAdmin) read', async () => {
      const db = testEnv.authenticatedContext('admin_user').firestore();
      await assertSucceeds(db.collection('payments').doc('payment_a').get());
      await assertSucceeds(db.collection('payments').get());
    });

    it('거부: 회사 A 일반 직원의 A 결제 get', async () => {
      const db = testEnv.authenticatedContext('staff_a').firestore();
      await assertFails(db.collection('payments').doc('payment_a').get());
    });

    it('거부: 회사 A 대표의 B 결제 get', async () => {
      const db = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(db.collection('payments').doc('payment_b').get());
    });

    it('거부: 회사 A 대표의 B 결제 list', async () => {
      const db = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(
        db.collection('payments').where('company_code', '==', 'COMPANY_B').get()
      );
    });

    it('거부: company_code 없는 레거시 결제 문서를 대표가 get', async () => {
      const db = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(db.collection('payments').doc('payment_legacy').get());
    });

    it('거부: 대표의 payments write', async () => {
      const db = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(
        db.collection('payments').doc('payment_new').set({
          company_code: 'COMPANY_A',
          amount: 10000,
        })
      );
    });

    it('변형: 결제 0건 회사 대표의 list → 허용(빈 결과, 에러 아님)', async () => {
      const db = testEnv.authenticatedContext('master_c').firestore();
      const snapshot = await assertSucceeds(
        db.collection('payments').where('company_code', '==', 'COMPANY_C').get()
      );
      expect(snapshot.empty).toBe(true);
    });
  });

  describe('FCM Tokens Access Control', () => {
    it('정상: 자기 fcmTokens/tokA 에 { token: "tokA", userAgent: "x", updated_at: serverTimestamp() } set(merge)', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(
        db.collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').set(
          {
            token: 'tokA',
            userAgent: 'x',
            updated_at: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      );
    });

    it('정상: 자기 토큰 delete', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').set({
          token: 'tokA',
          userAgent: 'x',
          updated_at: Date.now(),
        });
      });
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(
        db.collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').delete()
      );
    });

    it('정상: 정지(is_blocked) 사용자의 자기 토큰 delete', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('Users').doc('blocked_user').collection('fcmTokens').doc('tokBlocked').set({
          token: 'tokBlocked',
          userAgent: 'x',
          updated_at: Date.now(),
        });
      });
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertSucceeds(
        db.collection('Users').doc('blocked_user').collection('fcmTokens').doc('tokBlocked').delete()
      );
    });

    it('거부: 남의 uid fcmTokens 쓰기', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(
        db.collection('Users').doc('user_a_target').collection('fcmTokens').doc('tokA').set(
          {
            token: 'tokA',
            userAgent: 'x',
            updated_at: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      );
    });

    it('거부: 문서 ID 와 다른 token 값', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(
        db.collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').set(
          {
            token: 'different_token',
            userAgent: 'x',
            updated_at: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      );
    });

    it('거부: 허용 밖 필드(uid) 포함', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(
        db.collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').set(
          {
            token: 'tokA',
            userAgent: 'x',
            updated_at: firebase.firestore.FieldValue.serverTimestamp(),
            uid: 'staff_a',
          },
          { merge: true }
        )
      );
    });

    it('거부: 정지 사용자의 자기 토큰 create', async () => {
      const db = testEnv.authenticatedContext('blocked_user', { email: 'blocked@cobil.com' }).firestore();
      await assertFails(
        db.collection('Users').doc('blocked_user').collection('fcmTokens').doc('tokBlockedNew').set(
          {
            token: 'tokBlockedNew',
            userAgent: 'x',
            updated_at: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      );
    });

    it('거부: 자기 토큰 read', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').set({
          token: 'tokA',
          userAgent: 'x',
          updated_at: Date.now(),
        });
      });
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(
        db.collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').get()
      );
    });

    it('거부: 비로그인 쓰기', async () => {
      const db = testEnv.unauthenticatedContext().firestore();
      await assertFails(
        db.collection('Users').doc('staff_a').collection('fcmTokens').doc('tokA').set(
          {
            token: 'tokA',
            userAgent: 'x',
            updated_at: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        )
      );
    });
  });

  describe('SEC-10: 인사평가 및 채용 지원자 개인정보 열람 권한 분리', () => {
    describe('HrEvaluations 열람 권한', () => {
      it('허용: master 계정', async () => {
        const db = testEnv.authenticatedContext('master_a', { email: 'master_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });

      it('허용: rank 이사 직원', async () => {
        const db = testEnv.authenticatedContext('director_a', { email: 'director_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });

      it('허용: rank 대표 직원', async () => {
        const db = testEnv.authenticatedContext('rep_staff_a', { email: 'rep_staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });

      it('허용: canViewEvaluations true 직원', async () => {
        const db = testEnv.authenticatedContext('eval_staff_a', { email: 'eval_staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });

      it('거부: 일반 직원 (rank 과장, 권한 없음)', async () => {
        const db = testEnv.authenticatedContext('manager_staff_a', { email: 'manager_staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });

      it('거부: permission_level 80 인데 rank 과장·권한 없음', async () => {
        const db = testEnv.authenticatedContext('high_perm_staff_a', { email: 'high_perm_staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });

      it('거부: 다른 회사 이사', async () => {
        const db = testEnv.authenticatedContext('director_b', { email: 'director_b@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('HrEvaluations').doc('eval_1').get()
        );
      });
    });

    describe('Candidates 열람 권한', () => {
      it('허용: canViewHR true 직원', async () => {
        const db = testEnv.authenticatedContext('hr_staff_a', { email: 'hr_staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').collection('Candidates').doc('cand_1').get()
        );
      });

      it('허용: 이사 계정', async () => {
        const db = testEnv.authenticatedContext('director_a', { email: 'director_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').collection('Candidates').doc('cand_1').get()
        );
      });

      it('거부: 일반 직원', async () => {
        const db = testEnv.authenticatedContext('manager_staff_a', { email: 'manager_staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').collection('Candidates').doc('cand_1').get()
        );
      });

      it('거부: 다른 회사 master', async () => {
        const db = testEnv.authenticatedContext('master_b', { email: 'master_b@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').collection('Candidates').doc('cand_1').get()
        );
      });
    });

    describe('JobPostings 열람 회귀 검증', () => {
      it('허용(회귀): 같은 회사 일반 직원 read', async () => {
        const db = testEnv.authenticatedContext('manager_staff_a', { email: 'manager_staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('JobPostings').doc('job_1').get()
        );
      });
    });
  });

  describe('Workflow_Docs: 클라이언트 직접 쓰기 차단 및 읽기 허용', () => {
    it('허용: 같은 회사 직원의 Workflow_Docs read', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertSucceeds(
        db.collection('Companies').doc('COMPANY_A').collection('Workflow_Docs').doc('wf_1').get()
      );
    });

    it('거부: 같은 회사 직원의 Workflow_Docs create (status COMPLETED)', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(
        db.collection('Companies').doc('COMPANY_A').collection('Workflow_Docs').doc('wf_new').set({
          status: 'COMPLETED',
          title: '임의완료 기안',
        })
      );
    });

    it('거부: 같은 회사 직원의 Workflow_Docs update (status COMPLETED)', async () => {
      const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
      await assertFails(
        db.collection('Companies').doc('COMPANY_A').collection('Workflow_Docs').doc('wf_1').update({
          status: 'COMPLETED',
        })
      );
    });

    it('거부: 다른 회사 직원의 Workflow_Docs read', async () => {
      const db = testEnv.authenticatedContext('master_b', { email: 'master_b@cobil.com' }).firestore();
      await assertFails(
        db.collection('Companies').doc('COMPANY_A').collection('Workflow_Docs').doc('wf_1').get()
      );
    });
  });

  describe('기능 전수검사(2026-09-25) 저장 실패 4곳 규칙 검증', () => {
    describe('1. 창고 (Inventory_Lists)', () => {
      it('허용: canManageWarehouse 직원이 {company_code, list_name, branch_id} create', async () => {
        const db = testEnv.authenticatedContext('warehouse_staff_a', { email: 'warehouse_staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Inventory_Lists').doc('list_new').set({
            company_code: 'COMPANY_A',
            list_name: '신규 자재창고',
            branch_id: 'HQ',
          })
        );
      });

      it('거부: 이름 없음 (name도 list_name도 없음) create', async () => {
        const db = testEnv.authenticatedContext('warehouse_staff_a', { email: 'warehouse_staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Inventory_Lists').doc('list_no_name').set({
            company_code: 'COMPANY_A',
            branch_id: 'HQ',
          })
        );
      });

      it('거부: 다른 회사 company_code create', async () => {
        const db = testEnv.authenticatedContext('warehouse_staff_a', { email: 'warehouse_staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Inventory_Lists').doc('list_wrong_comp').set({
            company_code: 'COMPANY_B',
            list_name: '타사 창고',
            branch_id: 'HQ',
          })
        );
      });

      it('거부: 권한 없는 직원 (canManageWarehouse 없음) create', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Inventory_Lists').doc('list_unauthorized').set({
            company_code: 'COMPANY_A',
            list_name: '무권한 창고',
            branch_id: 'HQ',
          })
        );
      });
    });

    describe('2. 재고 폴더 (Inventory_Folders)', () => {
      it('허용: 새 payload {folder_name, order, company_code, branch_id, created_at} create', async () => {
        const db = testEnv.authenticatedContext('warehouse_staff_a', { email: 'warehouse_staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Inventory_Folders').doc('folder_new').set({
            folder_name: '원자재 폴더',
            order: 0,
            company_code: 'COMPANY_A',
            branch_id: 'HQ',
            created_at: firebase.firestore.FieldValue.serverTimestamp(),
          })
        );
      });

      it('거부: company_code 없음 create', async () => {
        const db = testEnv.authenticatedContext('warehouse_staff_a', { email: 'warehouse_staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Inventory_Folders').doc('folder_no_company').set({
            folder_name: '회사코드 없는 폴더',
            order: 0,
            created_at: firebase.firestore.FieldValue.serverTimestamp(),
          })
        );
      });
    });

    describe('3. 회의 채팅 (Meetings/{id}/Messages)', () => {
      it('허용: 본인 text 메시지 create', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_1').collection('Messages').doc('msg_text').set({
            text: '안녕하세요, 회의 참석했습니다.',
            sender_id: 'staff_a',
            sender_name: '직원A',
            created_at: firebase.firestore.FieldValue.serverTimestamp(),
          })
        );
      });

      it('거부: sender_id 가 남인 메시지 create', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_1').collection('Messages').doc('msg_impersonate').set({
            text: '사칭 메시지',
            sender_id: 'master_a',
            sender_name: '대표A',
            created_at: firebase.firestore.FieldValue.serverTimestamp(),
          })
        );
      });

      it('허용: 이미지 메시지 create', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_1').collection('Messages').doc('msg_img').set({
            text: '[이미지 업로드됨]',
            image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            sender_id: 'staff_a',
            sender_name: '직원A',
            created_at: firebase.firestore.FieldValue.serverTimestamp(),
          })
        );
      });

      it('거부: 다른 회사 사용자가 회의 메시지 create', async () => {
        const db = testEnv.authenticatedContext('master_b', { email: 'master_b@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_1').collection('Messages').doc('msg_b').set({
            text: '타사 침입 메시지',
            sender_id: 'master_b',
            created_at: firebase.firestore.FieldValue.serverTimestamp(),
          })
        );
      });
    });

    describe('4. 모바일 알림함 (Users/{uid}/Notifications)', () => {
      it('허용: 본인 알림 read', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Users').doc('staff_a').collection('Notifications').doc('notif_1').get()
        );
      });

      it('거부: 남의 알림 read', async () => {
        const db = testEnv.authenticatedContext('master_b', { email: 'master_b@cobil.com' }).firestore();
        await assertFails(
          db.collection('Users').doc('staff_a').collection('Notifications').doc('notif_1').get()
        );
      });

      it('허용: 본인 읽음 update', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Users').doc('staff_a').collection('Notifications').doc('notif_1').update({
            is_read: true,
          })
        );
      });

      it('거부: 본인 알림 title 변경 update', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Users').doc('staff_a').collection('Notifications').doc('notif_1').update({
            title: '해킹된 알림 제목',
          })
        );
      });
    });

    describe('5. 회의 host_uid 및 협업 Tasks·Events 클라 쓰기 차단 규칙 검증', () => {
      it('허용: Meetings create 시 본인 host_uid 포함', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_by_staff_a').set({
            title: '신규 전략 회의',
            company_code: 'COMPANY_A',
            host_uid: 'staff_a',
            host: '직원A',
          })
        );
      });

      it('거부: Meetings create 시 남의 host_uid 로 생성', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_impersonate').set({
            title: '사칭 회의',
            company_code: 'COMPANY_A',
            host_uid: 'master_a',
            host: '대표A',
          })
        );
      });

      it('거부: Meetings create 시 host_uid 누락', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Meetings').doc('meeting_no_host').set({
            title: '주최자 없는 회의',
            company_code: 'COMPANY_A',
          })
        );
      });

      it('거부: 클라이언트에서 Tasks 문서 직접 create (allow write: if false)', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Tasks').doc('task_direct_write').set({
            title: '클라이언트 직접 등록 작업',
            company_code: 'COMPANY_A',
          })
        );
      });

      it('거부: 클라이언트에서 Tasks 문서 직접 update (allow write: if false)', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Tasks').doc('task_1').update({
            status: 'COMPLETED',
          })
        );
      });

      it('거부: 클라이언트에서 Events 문서 직접 create (allow write: if false)', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Events').doc('event_direct_write').set({
            title: '클라이언트 직접 등록 일정',
            company_code: 'COMPANY_A',
          })
        );
      });

      it('거부: 클라이언트에서 Events 문서 직접 delete (allow write: if false)', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Events').doc('event_1').delete()
        );
      });

      it('허용: 같은 회사 사용자의 Tasks 및 Events 문서 읽기(read)는 유지', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Tasks').get()
        );
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Events').get()
        );
      });
    });

    describe('6. 협업 Messenger 1:1 대화 격리 규칙 (participants 방식)', () => {
      it('허용: 1:1 메시지 참여자의 get 조회', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger').doc('msg_1on1').get()
        );
      });

      it('허용: 1:1 메시지 참여자의 list 쿼리 (chatId 등호 + participants array-contains)', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger')
            .where('chatId', '==', 'staff_a_user_a_target')
            .where('participants', 'array-contains', 'staff_a')
            .get()
        );
      });

      it('거부: 1:1 대화 외부인의 get 조회', async () => {
        const db = testEnv.authenticatedContext('master_a', { email: 'master_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger').doc('msg_1on1').get()
        );
      });

      it('거부: 1:1 대화 외부인의 list 쿼리 (chatId 만으로 조회 시도)', async () => {
        const db = testEnv.authenticatedContext('master_a', { email: 'master_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger')
            .where('chatId', '==', 'staff_a_user_a_target')
            .get()
        );
      });

      it('거부: 1:1 대화 외부인의 같은 쿼리 (참여자 uid 로 array-contains 쿼리 시도)', async () => {
        const db = testEnv.authenticatedContext('master_a', { email: 'master_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger')
            .where('chatId', '==', 'staff_a_user_a_target')
            .where('participants', 'array-contains', 'staff_a')
            .get()
        );
      });

      it('거부: 1:1 대화 외부인의 readBy 수정 update', async () => {
        const db = testEnv.authenticatedContext('master_a', { email: 'master_a@cobil.com' }).firestore();
        await assertFails(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger').doc('msg_1on1').update({
            readBy: ['staff_a', 'master_a'],
          })
        );
      });

      it('허용: 1:1 대화 참여자의 readBy 수정 update', async () => {
        const db = testEnv.authenticatedContext('user_a_target', { email: 'target@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger').doc('msg_1on1').update({
            readBy: ['staff_a', 'user_a_target'],
          })
        );
      });

      it('허용: 전체 공지 메시지(global)는 회사원 누구나 list(chatId==global) 조회 가능', async () => {
        const db = testEnv.authenticatedContext('staff_a', { email: 'staff_a@cobil.com' }).firestore();
        await assertSucceeds(
          db.collection('Companies').doc('COMPANY_A').collection('Messenger')
            .where('chatId', '==', 'global')
            .get()
        );
      });
    });
  });
});


