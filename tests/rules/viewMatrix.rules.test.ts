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
    await db.collection('Companies').doc('VM_COMP_A').set({
      company_code: 'VM_COMP_A', name: '회사A', rankPermissionMatrix: { 사원: { canViewFinance: true } },
    });
    await db.collection('Companies').doc('VM_COMP_B').set({
      company_code: 'VM_COMP_B', name: '회사B', permissionSettings: { defaultWriteRankLevel: 4 },
    });
    await db.collection('Companies').doc('VM_COMP_C').set({ company_code: 'VM_COMP_C', name: '회사C' });
    await db.collection('Companies').doc('VM_COMP_OTHER').set({ company_code: 'VM_COMP_OTHER', name: '회사O' });
    await db.collection('Companies').doc('VM_COMP_D').set({
      company_code: 'VM_COMP_D',
      name: '회사D',
      rankPermissionMatrix: {
        부장: { canViewFinance: false, canViewHR: false },
        사원: { canViewFinance: false, canViewHR: false },
      },
    });
    await db.collection('Companies').doc('VM_COMP_ZERO').set({
      company_code: 'VM_COMP_ZERO',
      name: '회사ZERO',
      permissionSettings: { defaultWriteRankLevel: 0 },
    });
    await db.collection('Companies').doc('VM_COMP_ARR').set({
      company_code: 'VM_COMP_ARR',
      name: '회사ARR',
      rankPermissionMatrix: [],
    });
    await db.collection('Companies').doc('VM_COMP_HR').set({
      company_code: 'VM_COMP_HR',
      name: '회사HR',
      rankPermissionMatrix: {
        사원: { canViewHR: true },
      },
    });

    const users: Record<string, any> = {
      vm_staff_a: { role: 'staff', rank: '사원', company_code: 'VM_COMP_A' },
      vm_staff_a_custom_false: { role: 'staff', rank: '사원', company_code: 'VM_COMP_A', custom_permissions: { canViewFinance: false } },
      vm_chief_a_custom_false: { role: 'staff', rank: '부장', company_code: 'VM_COMP_A', custom_permissions: { canViewFinance: false } },
      vm_intern_a: { role: 'staff', rank: '인턴', company_code: 'VM_COMP_A' },
      vm_mgr_b: { role: 'staff', rank: '과장', company_code: 'VM_COMP_B' },
      vm_staff_b: { role: 'staff', rank: '사원', company_code: 'VM_COMP_B' },
      vm_mgr_c: { role: 'staff', rank: '과장', company_code: 'VM_COMP_C' },
      vm_chief_c_perm1: { role: 'staff', rank: '부장', permission_level: 1, company_code: 'VM_COMP_C' },
      vm_staff_c_perm80: { role: 'staff', rank: '사원', permission_level: 80, company_code: 'VM_COMP_C' },
      vm_intern_c: { role: 'staff', rank: '인턴', company_code: 'VM_COMP_C' },
      vm_chief_d: { role: 'staff', rank: '부장', company_code: 'VM_COMP_D' },
      vm_staff_d: { role: 'staff', rank: '사원', company_code: 'VM_COMP_D' },
      vm_staff_order_fin: { role: 'staff', rank: '사원', company_code: 'VM_COMP_D', custom_permissions: { canWriteFinance: true } },
      vm_staff_order_hr: { role: 'staff', rank: '사원', company_code: 'VM_COMP_D', custom_permissions: { canViewAllPayroll: true } },
      vm_staff_zero: { role: 'staff', rank: '사원', company_code: 'VM_COMP_ZERO' },
      vm_mgr_arr: { role: 'staff', rank: '과장', company_code: 'VM_COMP_ARR' },
      vm_pending_user: { role: 'staff', rank: '사원', company_code: 'VM_COMP_A', is_approved: false },
      vm_other_user: { role: 'staff', rank: '사원', company_code: 'VM_COMP_OTHER' },
      vm_master_a: { role: 'master', company_code: 'VM_COMP_A' },
      vm_staff_hr_view: { role: 'staff', rank: '사원', company_code: 'VM_COMP_HR' },
      vm_staff_hr_other: { role: 'staff', rank: '사원', company_code: 'VM_COMP_HR' },
    };
    for (const [uid, udata] of Object.entries(users)) {
      await db.collection('Users').doc(uid).set({ email: `${uid}@test.com`, ...udata });
    }

    await db.collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').set({ title: 'A세금계산서' });
    await db.collection('Companies').doc('VM_COMP_B').collection('TaxInvoices').doc('inv_b').set({ title: 'B세금계산서' });
    await db.collection('Companies').doc('VM_COMP_C').collection('TaxInvoices').doc('inv_c').set({ title: 'C세금계산서' });
    await db.collection('Companies').doc('VM_COMP_C').collection('Budgets').doc('bgt_c').set({ title: 'C예산' });
    await db.collection('Companies').doc('VM_COMP_D').collection('TaxInvoices').doc('inv_d').set({ title: 'D세금계산서' });
    await db.collection('Companies').doc('VM_COMP_D').collection('Budgets').doc('bgt_d').set({ title: 'D예산' });
    await db.collection('Companies').doc('VM_COMP_D').collection('Attendance').doc('att_d').set({ uid: 'vm_staff_d', name: 'D사원' });
    await db.collection('Companies').doc('VM_COMP_D').collection('LeaveRequests').doc('lr_d').set({ uid: 'vm_staff_d', name: 'D사원' });
    await db.collection('Companies').doc('VM_COMP_HR').collection('LeaveRequests').doc('lr_hr').set({ uid: 'vm_staff_hr_other', name: 'HR대상' });
    await db.collection('Companies').doc('VM_COMP_ZERO').collection('finance_snapshots').doc('snap_zero').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_ARR').collection('TaxInvoices').doc('inv_arr').set({ title: 'ARR세금계산서' });
    await db.collection('Companies').doc('VM_COMP_A').collection('Items').doc('item_a').set({ company_code: 'VM_COMP_A', name: 'A품목' });
    await db.collection('Companies').doc('VM_COMP_A').collection('Branches').doc('branch_a').set({ name: 'A지점' });
    await db.collection('Companies').doc('VM_COMP_A').collection('CoinTransactions').doc('tx_a').set({ amount: 10 });
    await db.collection('Companies').doc('VM_COMP_A').collection('finance_snapshots').doc('snap_fin').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_A').collection('hr_snapshots').doc('snap_hr').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_A').collection('inventory_snapshots').doc('snap_inv').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_exist').set({
      staff_uid: 'vm_staff_a_custom_false', staff_name: '직원1', from_branch: 'HQ', to_branch: 'B1', status: 'PENDING', requested_at: '2026-09-28', requested_by_name: '신청자', requested_by_uid: 'vm_staff_a',
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const getDb = (uid: string) => testEnv.authenticatedContext(uid).firestore();

describe('viewMatrix & BUNDLE-C rules tests', () => {
  it('A 사원 → TaxInvoices 읽기 성공', async () => {
    await assertSucceeds(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').get());
  });

  it('A 사원 개인 canViewFinance false → 실패', async () => {
    await assertFails(getDb('vm_staff_a_custom_false').collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').get());
  });

  it('B 과장(짝 쓰기 레거시 허용) → 성공', async () => {
    await assertSucceeds(getDb('vm_mgr_b').collection('Companies').doc('VM_COMP_B').collection('TaxInvoices').doc('inv_b').get());
  });

  it('B 사원 → 실패', async () => {
    await assertFails(getDb('vm_staff_b').collection('Companies').doc('VM_COMP_B').collection('TaxInvoices').doc('inv_b').get());
  });

  it('C 과장(기본 40) → 성공', async () => {
    await assertSucceeds(getDb('vm_mgr_c').collection('Companies').doc('VM_COMP_C').collection('TaxInvoices').doc('inv_c').get());
  });

  it('부장(저장 permission_level 1, 권한표 없음) → Budgets 성공(직급 7)', async () => {
    await assertSucceeds(getDb('vm_chief_c_perm1').collection('Companies').doc('VM_COMP_C').collection('Budgets').doc('bgt_c').get());
  });

  it('사원(저장 permission_level 80) → Budgets 실패(저장값 무시)', async () => {
    await assertFails(getDb('vm_staff_c_perm80').collection('Companies').doc('VM_COMP_C').collection('Budgets').doc('bgt_c').get());
  });

  // 1. 부장 우회 차단 테스트
  it('부장 우회 차단: 권한표 부장 canViewFinance false 인 회사의 부장 → TaxInvoices·Budgets 거부', async () => {
    const db = getDb('vm_chief_d');
    await assertFails(db.collection('Companies').doc('VM_COMP_D').collection('TaxInvoices').doc('inv_d').get());
    await assertFails(db.collection('Companies').doc('VM_COMP_D').collection('Budgets').doc('bgt_d').get());
  });

  it('부장 우회 차단: 개인 canViewFinance false 부장 → TaxInvoices 거부', async () => {
    const db = getDb('vm_chief_a_custom_false');
    await assertFails(db.collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').get());
  });

  it('부장 우회 차단: 권한표 부장 canViewHR false → 타인 Attendance 거부', async () => {
    const db = getDb('vm_chief_d');
    await assertFails(db.collection('Companies').doc('VM_COMP_D').collection('Attendance').doc('att_d').get());
  });

  it('부장(권한표 인사 보기 false)은 타인 LeaveRequests 거부', async () => {
    const db = getDb('vm_chief_d');
    await assertFails(db.collection('Companies').doc('VM_COMP_D').collection('LeaveRequests').doc('lr_d').get());
  });

  it('권한표 인사 보기 true 인 사원은 타인 LeaveRequests 허용', async () => {
    const db = getDb('vm_staff_hr_view');
    await assertSucceeds(db.collection('Companies').doc('VM_COMP_HR').collection('LeaveRequests').doc('lr_hr').get());
  });

  // 2. 판정 순서 테스트
  it('판정 순서: 권한표 사원 canViewFinance false + 개인 canWriteFinance true → TaxInvoices 허용', async () => {
    const db = getDb('vm_staff_order_fin');
    await assertSucceeds(db.collection('Companies').doc('VM_COMP_D').collection('TaxInvoices').doc('inv_d').get());
  });

  it('판정 순서: 권한표 canViewHR false + 개인 canViewAllPayroll true → 타인 Attendance 허용', async () => {
    const db = getDb('vm_staff_order_hr');
    await assertSucceeds(db.collection('Companies').doc('VM_COMP_D').collection('Attendance').doc('att_d').get());
  });

  // 3. 승인 대기 차단 강화
  it('승인 대기: 승인 확인 없으면 통과할 동료 Users·Branches·Items(collectionGroup) 읽기 거부, 승인 사원은 허용', async () => {
    const pendingDb = getDb('vm_pending_user');
    const approvedDb = getDb('vm_staff_a');

    // 1) 같은 회사 동료 Users 문서
    await assertFails(pendingDb.collection('Users').doc('vm_staff_a').get());
    await assertSucceeds(approvedDb.collection('Users').doc('vm_staff_a_custom_false').get());

    // 2) Branches 문서
    await assertFails(pendingDb.collection('Companies').doc('VM_COMP_A').collection('Branches').doc('branch_a').get());
    await assertSucceeds(approvedDb.collection('Companies').doc('VM_COMP_A').collection('Branches').doc('branch_a').get());

    // 3) company_code 가 일치하는 Items (collectionGroup)
    await assertFails(pendingDb.collectionGroup('Items').where('company_code', '==', 'VM_COMP_A').get());
    await assertSucceeds(approvedDb.collectionGroup('Items').where('company_code', '==', 'VM_COMP_A').get());

    // 4) 본인 Users 문서 및 회사 기본 문서는 대기자도 허용
    await assertSucceeds(pendingDb.collection('Users').doc('vm_pending_user').get());
    await assertSucceeds(pendingDb.collection('Companies').doc('VM_COMP_A').get());
  });

  it('다른 회사 사용자 → A 의 TaxInvoices 실패(권한표에서 켜져 있어도)', async () => {
    await assertFails(getDb('vm_other_user').collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').get());
  });

  // 4. 판정 일치 테스트
  it('판정 일치: 기준값 0 인 회사 사원 → 재무 스냅샷 거부', async () => {
    await assertFails(getDb('vm_staff_zero').collection('Companies').doc('VM_COMP_ZERO').collection('finance_snapshots').doc('snap_zero').get());
  });

  it('판정 일치: 권한표가 배열인 회사 과장(기본 40) → TaxInvoices 허용', async () => {
    await assertSucceeds(getDb('vm_mgr_arr').collection('Companies').doc('VM_COMP_ARR').collection('TaxInvoices').doc('inv_arr').get());
  });

  it('판정 일치: rank "인턴" → 사원 취급 (VM_COMP_A 권한표 사원 행 읽기 허용, VM_COMP_C 레벨 1 Budgets 거부)', async () => {
    // VM_COMP_A 권한표 사원 canViewFinance true -> 인턴도 사원 행 적용되어 허용
    await assertSucceeds(getDb('vm_intern_a').collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').get());
    // VM_COMP_C 권한표 없음 -> 인턴은 레벨 1이므로 Budgets(관리자 이상) 거부
    await assertFails(getDb('vm_intern_c').collection('Companies').doc('VM_COMP_C').collection('Budgets').doc('bgt_c').get());
  });

  // 5. 인사이동 신청서 테스트
  it('BranchTransfers: requested_by_uid 가 본인 아님 → 거부', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_wrong_req').set({
      staff_uid: 'vm_staff_a_custom_false',
      staff_name: '직원',
      from_branch: 'HQ',
      to_branch: 'B2',
      status: 'PENDING',
      requested_at: firebase.firestore.FieldValue.serverTimestamp(),
      requested_by_name: '신청자',
      requested_by_uid: 'vm_other_user',
    }));
  });

  it('BranchTransfers: requested_at 이 문자열 → 거부', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_str_time').set({
      staff_uid: 'vm_staff_a_custom_false',
      staff_name: '직원',
      from_branch: 'HQ',
      to_branch: 'B2',
      status: 'PENDING',
      requested_at: '2026-09-28',
      requested_by_name: '신청자',
      requested_by_uid: 'vm_staff_a',
    }));
  });

  it('BranchTransfers: 다른 회사 staff_uid → 거부', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_other_staff').set({
      staff_uid: 'vm_other_user',
      staff_name: '타사직원',
      from_branch: 'HQ',
      to_branch: 'B2',
      status: 'PENDING',
      requested_at: firebase.firestore.FieldValue.serverTimestamp(),
      requested_by_name: '신청자',
      requested_by_uid: 'vm_staff_a',
    }));
  });

  it('거부: 직원의 BranchTransfers 직접 생성(서버 API 전용)', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_new').set({
      staff_uid: 'vm_staff_a_custom_false',
      staff_name: '직원',
      from_branch: 'HQ',
      to_branch: 'B2',
      status: 'PENDING',
      requested_at: firebase.firestore.FieldValue.serverTimestamp(),
      requested_by_name: '신청자',
      requested_by_uid: 'vm_staff_a',
    }));
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_new').get();
      expect(snap.exists).toBe(false);
    });
  });

  it('BranchTransfers: status APPROVED 생성 실패 및 DB 불변 검증', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_appr').set({
      staff_uid: 'vm_staff_a_custom_false',
      staff_name: '직원3',
      from_branch: 'HQ',
      to_branch: 'B3',
      status: 'APPROVED',
      requested_at: firebase.firestore.FieldValue.serverTimestamp(),
      requested_by_name: '신청자',
      requested_by_uid: 'vm_staff_a',
    }));
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_appr').get();
      expect(snap.exists).toBe(false);
    });
  });

  it('BranchTransfers: 추가 키 생성 실패 및 DB 불변 검증', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_extra').set({
      staff_uid: 'vm_staff_a_custom_false',
      staff_name: '직원4',
      from_branch: 'HQ',
      to_branch: 'B4',
      status: 'PENDING',
      requested_at: firebase.firestore.FieldValue.serverTimestamp(),
      requested_by_name: '신청자',
      requested_by_uid: 'vm_staff_a',
      extra_key: 123,
    }));
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_extra').get();
      expect(snap.exists).toBe(false);
    });
  });

  it('BranchTransfers: update 실패 및 기존 데이터 불변 검증', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_exist').update({ status: 'APPROVED' }));
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_exist').get();
      expect(snap.data()?.status).toBe('PENDING');
    });
  });

  it('BranchTransfers: delete 실패 및 기존 데이터 불변 검증', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_exist').delete());
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_exist').get();
      expect(snap.exists).toBe(true);
    });
  });

  it('스냅샷: master finance 성공, 사원 hr 실패, 사원 inventory 성공', async () => {
    await assertSucceeds(getDb('vm_master_a').collection('Companies').doc('VM_COMP_A').collection('finance_snapshots').doc('snap_fin').get());
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('hr_snapshots').doc('snap_hr').get());
    await assertSucceeds(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('inventory_snapshots').doc('snap_inv').get());
  });
});
