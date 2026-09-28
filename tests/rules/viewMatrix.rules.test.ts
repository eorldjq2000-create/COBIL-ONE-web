import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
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

    const users: Record<string, any> = {
      vm_staff_a: { role: 'staff', rank: '사원', company_code: 'VM_COMP_A' },
      vm_staff_a_custom_false: { role: 'staff', rank: '사원', company_code: 'VM_COMP_A', custom_permissions: { canViewFinance: false } },
      vm_mgr_b: { role: 'staff', rank: '과장', company_code: 'VM_COMP_B' },
      vm_staff_b: { role: 'staff', rank: '사원', company_code: 'VM_COMP_B' },
      vm_mgr_c: { role: 'staff', rank: '과장', company_code: 'VM_COMP_C' },
      vm_chief_c_perm1: { role: 'staff', rank: '부장', permission_level: 1, company_code: 'VM_COMP_C' },
      vm_staff_c_perm80: { role: 'staff', rank: '사원', permission_level: 80, company_code: 'VM_COMP_C' },
      vm_pending_user: { role: 'staff', rank: '사원', company_code: 'VM_COMP_A', is_approved: false },
      vm_other_user: { role: 'staff', rank: '사원', company_code: 'VM_COMP_OTHER' },
      vm_master_a: { role: 'master', company_code: 'VM_COMP_A' },
    };
    for (const [uid, udata] of Object.entries(users)) {
      await db.collection('Users').doc(uid).set({ email: `${uid}@test.com`, ...udata });
    }

    await db.collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').set({ title: 'A세금계산서' });
    await db.collection('Companies').doc('VM_COMP_B').collection('TaxInvoices').doc('inv_b').set({ title: 'B세금계산서' });
    await db.collection('Companies').doc('VM_COMP_C').collection('TaxInvoices').doc('inv_c').set({ title: 'C세금계산서' });
    await db.collection('Companies').doc('VM_COMP_C').collection('Budgets').doc('bgt_c').set({ title: 'C예산' });
    await db.collection('Companies').doc('VM_COMP_A').collection('Items').doc('item_a').set({ name: 'A품목' });
    await db.collection('Companies').doc('VM_COMP_A').collection('CoinTransactions').doc('tx_a').set({ amount: 10 });
    await db.collection('Companies').doc('VM_COMP_A').collection('finance_snapshots').doc('snap_fin').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_A').collection('hr_snapshots').doc('snap_hr').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_A').collection('inventory_snapshots').doc('snap_inv').set({ m: '2026-08' });
    await db.collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_exist').set({
      staff_uid: 'u1', staff_name: '직원1', from_branch: 'HQ', to_branch: 'B1', status: 'PENDING', requested_at: '2026-09-28', requested_by_name: '신청자',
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

  it('승인 대기(is_approved false) 사원 → 회사 Items·CoinTransactions 읽기 실패, 본인 Users·Companies/{cc} 문서 읽기 성공', async () => {
    const db = getDb('vm_pending_user');
    await assertFails(db.collection('Companies').doc('VM_COMP_A').collection('Items').doc('item_a').get());
    await assertFails(db.collection('Companies').doc('VM_COMP_A').collection('CoinTransactions').doc('tx_a').get());
    await assertSucceeds(db.collection('Users').doc('vm_pending_user').get());
    await assertSucceeds(db.collection('Companies').doc('VM_COMP_A').get());
  });

  it('다른 회사 사용자 → A 의 TaxInvoices 실패(권한표에서 켜져 있어도)', async () => {
    await assertFails(getDb('vm_other_user').collection('Companies').doc('VM_COMP_A').collection('TaxInvoices').doc('inv_a').get());
  });

  it('BranchTransfers: 정상 PENDING 생성 성공', async () => {
    await assertSucceeds(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_new').set({
      staff_uid: 'u2', staff_name: '직원2', from_branch: 'HQ', to_branch: 'B2', status: 'PENDING', requested_at: '2026-09-28', requested_by_name: '신청자',
    }));
  });

  it('BranchTransfers: status APPROVED 생성 실패 및 DB 불변 검증', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_appr').set({
      staff_uid: 'u3', staff_name: '직원3', from_branch: 'HQ', to_branch: 'B3', status: 'APPROVED', requested_at: '2026-09-28', requested_by_name: '신청자',
    }));
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_appr').get();
      expect(snap.exists).toBe(false);
    });
  });

  it('BranchTransfers: 추가 키 생성 실패 및 DB 불변 검증', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_extra').set({
      staff_uid: 'u4', staff_name: '직원4', from_branch: 'HQ', to_branch: 'B4', status: 'PENDING', requested_at: '2026-09-28', requested_by_name: '신청자', extra_key: 123,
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
