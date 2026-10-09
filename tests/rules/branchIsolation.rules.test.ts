import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { ISOLATED_COLLECTIONS } from '../../src/lib/branch/docBranch';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-cobil-branch-iso',
    firestore: {
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: envHost || '127.0.0.1',
      port: Number(envPort || 8080),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // 1. 회사 설정
    await db.collection('Companies').doc('C_ON').set({
      company_code: 'C_ON', name: '회사ON', branch_isolation: true,
    });
    await db.collection('Companies').doc('C_OFF').set({
      company_code: 'C_OFF', name: '회사OFF',
    });
    await db.collection('Companies').doc('C_STR').set({
      company_code: 'C_STR', name: '회사STR', branch_isolation: 'true',
    });

    // 지점 등록
    await db.collection('Companies').doc('C_ON').collection('Branches').doc('B1').set({ name: '지점1' });
    await db.collection('Companies').doc('C_ON').collection('Branches').doc('B2').set({ name: '지점2' });
    await db.collection('Companies').doc('C_ON').collection('Branches').doc('HQ').set({ name: '본사' });

    // 2. 사용자 프로필 등록
    const users: Record<string, Record<string, unknown>> = {
      u_b1: {
        role: 'staff',
        rank: '사원',
        company_code: 'C_ON',
        branch_uid: 'B1',
        is_approved: true,
        custom_permissions: { canManageWarehouse: true },
      },
      u_b1_daeri: { role: 'staff', rank: '대리', company_code: 'C_ON', branch_uid: 'B1', is_approved: true },
      u_b1_chajang: { role: 'staff', rank: '차장', company_code: 'C_ON', branch_uid: 'B1', is_approved: true },
      u_b2: { role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B2', is_approved: true },
      u_off_b1: {
        role: 'staff', rank: '사원', company_code: 'C_OFF', branch_uid: 'B1', is_approved: true,
        custom_permissions: { canViewFinance: true },
      },
      u_off_hq: {
        role: 'staff', rank: '사원', company_code: 'C_OFF', branch_uid: 'HQ', is_approved: true,
        custom_permissions: { canViewFinance: true },
      },
      u_hq: { role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'HQ', is_approved: true },
      u_nobranch: { role: 'staff', rank: '사원', company_code: 'C_ON', is_approved: true },
      u_old_b1: { role: 'staff', rank: '사원', company_code: 'C_ON', branch_id: 'B1', is_approved: true },
      u_admin: { role: 'admin', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: true },
      u_master: { role: 'master', company_code: 'C_ON', is_approved: true },
      u_director: { role: 'staff', rank: '이사', company_code: 'C_ON', branch_uid: 'B1', is_approved: true },
      u_viewall: {
        role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: true,
        custom_permissions: { canViewAllBranches: true },
      },
      u_allowed_b2: {
        role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: true,
        allowed_branch_uids: ['B2'],
      },
      u_allowed_str: {
        role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: true,
        allowed_branch_uids: 'B2',
      },
      u_allowed_null: {
        role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: true,
        allowed_branch_uids: [null, 'B2'],
      },
      u_custom_null: {
        role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: true,
        custom_permissions: null,
      },
      u_nodoc_master: { role: 'master', company_code: 'C_NODOC', is_approved: true },
      u_nodoc_hq: { role: 'staff', rank: '사원', company_code: 'C_NODOC', branch_uid: 'HQ', is_approved: true },
      u_nodoc_b1: { role: 'staff', rank: '사원', company_code: 'C_NODOC', branch_uid: 'B1', is_approved: true },
      u_str_b1: { role: 'staff', rank: '사원', company_code: 'C_STR', branch_uid: 'B1', is_approved: true },
      u_unapproved: { role: 'staff', rank: '사원', company_code: 'C_ON', branch_uid: 'B1', is_approved: false },
      u_other_co: { role: 'staff', rank: '사원', company_code: 'OTHER_CO', branch_uid: 'B1', is_approved: true },
    };

    for (const [uid, udata] of Object.entries(users)) {
      await db.collection('Users').doc(uid).set({ email: `${uid}@test.com`, ...udata });
    }

    // 3. 27개 컬렉션 C_OFF 샘플 문서 생성
    for (const col of ISOLATED_COLLECTIONS) {
      await db.collection('Companies').doc('C_OFF').collection(col).doc('doc_b2').set({
        company_code: 'C_OFF', branch_uid: 'B2', title: 'B2문서',
      });
      await db.collection('Companies').doc('C_OFF').collection(col).doc('doc_nofield').set({
        company_code: 'C_OFF', title: '필드없는문서',
      });
    }

    // 4. C_ON Projects 문서 샘플
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('doc_b1').set({
      company_code: 'C_ON', branch_uid: 'B1', name: 'B1',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('doc_common').set({
      company_code: 'C_ON', branch_uid: '공통', name: '공통',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2').set({
      company_code: 'C_ON', branch_uid: 'B2', name: 'B2',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('doc_hq').set({
      company_code: 'C_ON', branch_uid: 'HQ', name: 'HQ',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('doc_nofield').set({
      company_code: 'C_ON', name: '필드없음',
    });
    await db.collection('Companies').doc('C_ON').collection('Projects').doc('doc_old_branch_id').set({
      company_code: 'C_ON', branch_id: 'B1', name: '옛 branch_id만 있음',
    });

    // C_NODOC / C_STR 문서 샘플
    await db.collection('Companies').doc('C_NODOC').collection('Projects').doc('doc_p').set({
      company_code: 'C_NODOC', branch_uid: 'B2', name: 'P',
    });
    await db.collection('Companies').doc('C_STR').collection('Projects').doc('doc_b2').set({
      company_code: 'C_STR', branch_uid: 'B2', name: 'B2',
    });

    // Approvals 샘플
    await db.collection('Companies').doc('C_ON').collection('Approvals').doc('appr_b2_part').set({
      company_code: 'C_ON', branch_uid: 'B2', participant_uids: ['u_b1'],
    });
    await db.collection('Companies').doc('C_ON').collection('Approvals').doc('appr_b2_nonpart').set({
      company_code: 'C_ON', branch_uid: 'B2', participant_uids: ['u_other'],
    });

    // PurchaseOrders & Items 샘플
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b1').set({
      company_code: 'C_ON', branch_uid: 'B1', title: 'PO B1',
    });
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2').set({
      company_code: 'C_ON', branch_uid: 'B2', title: 'PO B2',
    });
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b1').collection('Items').doc('it1').set({
      name: 'Item 1',
    });
    await db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2').collection('Items').doc('it2').set({
      name: 'Item 2',
    });

    // SalesOrders & Items 샘플
    await db.collection('Companies').doc('C_ON').collection('SalesOrders').doc('so_b1').set({
      company_code: 'C_ON', branch_uid: 'B1', title: 'SO B1',
    });
    await db.collection('Companies').doc('C_ON').collection('SalesOrders').doc('so_b2').set({
      company_code: 'C_ON', branch_uid: 'B2', title: 'SO B2',
    });
    await db.collection('Companies').doc('C_ON').collection('SalesOrders').doc('so_b1').collection('Items').doc('it1').set({
      name: 'Item SO 1',
    });
    await db.collection('Companies').doc('C_ON').collection('SalesOrders').doc('so_b2').collection('Items').doc('it2').set({
      name: 'Item SO 2',
    });

    // Inventory_Transactions B2 샘플
    await db.collection('Companies').doc('C_ON').collection('Inventory_Transactions').doc('tx_b2').set({
      company_code: 'C_ON', branch_uid: 'B2', type: 'IN',
    });

    // Inventory_Lists 기존 문서
    await db.collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('list_b1').set({
      company_code: 'C_ON', branch_uid: 'B1', name: '자재목록',
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

const getDb = (uid: string, claims?: Record<string, unknown>) =>
  testEnv.authenticatedContext(uid, claims).firestore();

describe('BRE1 Firestore 규칙 단위 테스트 (branchIsolation)', () => {
  describe('변형 1: OFF 매트릭스 (27경로 x {지점, 본사} x {B2문서, 필드없는문서} 전부 허용)', () => {
    for (const col of ISOLATED_COLLECTIONS) {
      it(`C_OFF ${col}: 지점/본사 직원 B2 문서 및 필드 없는 문서 get 허용`, async () => {
        const docB2 = getDb('u_off_b1').collection('Companies').doc('C_OFF').collection(col).doc('doc_b2');
        const docNoField = getDb('u_off_hq').collection('Companies').doc('C_OFF').collection(col).doc('doc_nofield');
        await assertSucceeds(docB2.get());
        await assertSucceeds(docNoField.get());
      });
    }
  });

  describe('변형 2: ON get(b1)', () => {
    it('B1 문서 및 공통 문서 허용', async () => {
      const b1Doc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b1');
      const comDoc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Projects').doc('doc_common');
      await assertSucceeds(b1Doc.get());
      await assertSucceeds(comDoc.get());
    });

    it('B2, HQ, 필드 없음, 옛 branch_id B1만 있는 문서 거부', async () => {
      const b2Doc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2');
      const hqDoc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Projects').doc('doc_hq');
      const noDoc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Projects').doc('doc_nofield');
      const oldDoc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Projects').doc('doc_old_branch_id');
      await assertFails(b2Doc.get());
      await assertFails(hqDoc.get());
      await assertFails(noDoc.get());
      await assertFails(oldDoc.get());
    });
  });

  describe('변형 4: allowed_branch_uids 판정', () => {
    it("allowed ['B2'] 사용자 B2 허용", async () => {
      const doc = getDb('u_allowed_b2').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2');
      await assertSucceeds(doc.get());
    });

    it("allowed 'B2'(문자열) 사용자 B2 거부", async () => {
      const doc = getDb('u_allowed_str').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2');
      await assertFails(doc.get());
    });

    it("allowed [null, 'B2'] 사용자 B2 허용", async () => {
      const doc = getDb('u_allowed_null').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2');
      await assertSucceeds(doc.get());
    });

    it('custom_permissions null 사용자 B1 허용 / B2 거부', async () => {
      const docB1 = getDb('u_custom_null').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b1');
      const docB2 = getDb('u_custom_null').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2');
      await assertSucceeds(docB1.get());
      await assertFails(docB2.get());
    });
  });

  describe('변형 5: 전사 권한 사용자 ON에서 B2 허용', () => {
    it('canViewAllBranches, 이사, master, role admin, branch_uid 없음, HQ, 옛 branch_id B1 -> B2 허용', async () => {
      const users = ['u_viewall', 'u_director', 'u_master', 'u_admin', 'u_nobranch', 'u_hq', 'u_old_b1'];
      for (const u of users) {
        const doc = getDb(u).collection('Companies').doc('C_ON').collection('Projects').doc('doc_b2');
        await assertSucceeds(doc.get());
      }
    });
  });

  describe('변형 6: C_NODOC 단락 증명', () => {
    it('master 및 HQ 사용자는 회사 get 미평가로 허용', async () => {
      const docMaster = getDb('u_nodoc_master').collection('Companies').doc('C_NODOC').collection('Projects').doc('doc_p');
      const docHq = getDb('u_nodoc_hq').collection('Companies').doc('C_NODOC').collection('Projects').doc('doc_p');
      await assertSucceeds(docMaster.get());
      await assertSucceeds(docHq.get());
    });

    it('지점 직원 b1은 branchSwitchOff 평가 시 회사 문서 없어 거부', async () => {
      const docB1 = getDb('u_nodoc_b1').collection('Companies').doc('C_NODOC').collection('Projects').doc('doc_p');
      await assertFails(docB1.get());
    });
  });

  describe('변형 7: C_STR 문자열 "true"는 OFF 취급', async () => {
    it('b1 직원이 B2 문서 get 허용', async () => {
      const doc = getDb('u_str_b1').collection('Companies').doc('C_STR').collection('Projects').doc('doc_b2');
      await assertSucceeds(doc.get());
    });
  });

  describe('변형 8: Approvals ON get', () => {
    it('participant 인 B2 결재 문서 get 허용', async () => {
      const doc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Approvals').doc('appr_b2_part');
      await assertSucceeds(doc.get());
    });

    it('participant 아닌 B2 결재 문서 get 거부', async () => {
      const doc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Approvals').doc('appr_b2_nonpart');
      await assertFails(doc.get());
    });
  });

  describe('변형 9: 구멍 회귀 방지', () => {
    it('Inventory_Transactions B2 ON b1 거부', async () => {
      const doc = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Transactions').doc('tx_b2');
      await assertFails(doc.get());
    });

    it('토큰 claim rankWeight 50/90 가진 b1 의 B2 발주 get 거부', async () => {
      const db = getDb('u_b1', { rankWeight: 90 });
      const doc = db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2');
      await assertFails(doc.get());
    });
  });

  describe('변형 10: 하위 Items ON get', () => {
    it('B1 발주 및 수주 하위 Items get 허용', async () => {
      const poItem = getDb('u_b1').collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b1').collection('Items').doc('it1');
      const soItem = getDb('u_b1').collection('Companies').doc('C_ON').collection('SalesOrders').doc('so_b1').collection('Items').doc('it1');
      await assertSucceeds(poItem.get());
      await assertSucceeds(soItem.get());
    });

    it('B2 발주 및 수주 하위 Items get 거부', async () => {
      const poItem = getDb('u_b1').collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2').collection('Items').doc('it2');
      const soItem = getDb('u_b1').collection('Companies').doc('C_ON').collection('SalesOrders').doc('so_b2').collection('Items').doc('it2');
      await assertFails(poItem.get());
      await assertFails(soItem.get());
    });
  });

  describe('변형 11: 쓰기 검증 (Lists & Folders)', () => {
    it('List create: b1의 B1 허용, B2/공통 거부, 필드 없음 허용', async () => {
      const refB1 = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('new_b1');
      await assertSucceeds(refB1.set({ company_code: 'C_ON', name: '품목1', branch_uid: 'B1' }));

      const refB2 = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('new_b2');
      await assertFails(refB2.set({ company_code: 'C_ON', name: '품목2', branch_uid: 'B2' }));

      const refCom = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('new_com');
      await assertFails(refCom.set({ company_code: 'C_ON', name: '품목공통', branch_uid: '공통' }));

      const refNoField = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('new_nofield');
      await assertSucceeds(refNoField.set({ company_code: 'C_ON', name: '품목무지점' }));
    });

    it('List create: master의 B2/HQ/공통 허용, 미등록 NOPE 거부', async () => {
      const refB2 = getDb('u_master').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('m_b2');
      await assertSucceeds(refB2.set({ company_code: 'C_ON', name: '품목B2', branch_uid: 'B2' }));

      const refHq = getDb('u_master').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('m_hq');
      await assertSucceeds(refHq.set({ company_code: 'C_ON', name: '품목HQ', branch_uid: 'HQ' }));

      const refCom = getDb('u_master').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('m_com');
      await assertSucceeds(refCom.set({ company_code: 'C_ON', name: '품목공통', branch_uid: '공통' }));

      const refNope = getDb('u_master').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('m_nope');
      await assertFails(refNope.set({ company_code: 'C_ON', name: '품목NOPE', branch_uid: 'NOPE' }));
    });

    it('List update: branch_uid 변경 거부, 동일 유지 허용', async () => {
      const ref = getDb('u_master').collection('Companies').doc('C_ON').collection('Inventory_Lists').doc('list_b1');
      await assertFails(ref.update({ branch_uid: 'B2' }));
      await assertSucceeds(ref.update({ name: '수정된이름', branch_uid: 'B1' }));
    });

    it('Folder create: branch_uid 포함 허용, 미허용 추가 키 거부', async () => {
      const refOk = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Folders').doc('f_ok');
      await assertSucceeds(refOk.set({ company_code: 'C_ON', folder_name: '폴더1', branch_uid: 'B1' }));

      const refBad = getDb('u_b1').collection('Companies').doc('C_ON').collection('Inventory_Folders').doc('f_bad');
      await assertFails(refBad.set({ company_code: 'C_ON', folder_name: '폴더2', branch_uid: 'B1', invalid_extra: 123 }));
    });
  });

  describe('변형 12: 기타 보안 방어', () => {
    it('미승인 사용자 및 타 회사 사용자 거부', async () => {
      const unappDoc = getDb('u_unapproved').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b1');
      await assertFails(unappDoc.get());

      const otherDoc = getDb('u_other_co').collection('Companies').doc('C_ON').collection('Projects').doc('doc_b1');
      await assertFails(otherDoc.get());
    });

    it('Users 자기 문서 branch_uid 및 allowed_branch_uids 수정 거부', async () => {
      const userRef = getDb('u_b1').collection('Users').doc('u_b1');
      await assertFails(userRef.update({ branch_uid: 'HQ' }));
      await assertFails(userRef.update({ allowed_branch_uids: ['B2'] }));
    });

    it('BranchCodes 읽기 및 BranchTransfers 생성 거부', async () => {
      const codeRef = getDb('u_b1').collection('BranchCodes').doc('code1');
      await assertFails(codeRef.get());

      const transferRef = getDb('u_b1').collection('Companies').doc('C_ON').collection('BranchTransfers').doc('t1');
      await assertFails(transferRef.set({ status: 'PENDING' }));
    });
  });

  describe('변형 14: PurchaseOrders 직급 및 지점 격리 (#67 이관 — 스위치 켠 회사 C_ON)', () => {
    it('대리(B1)가 B2 발주 get -> 거부', async () => {
      const doc = getDb('u_b1_daeri').collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2');
      await assertFails(doc.get());
    });

    it('대리(B1) + 토큰 claim rankWeight 90 B2 발주 get -> 거부 (프로필 기준 / 위조 claim 차단)', async () => {
      const db = getDb('u_b1_daeri', { rankWeight: 90 });
      const doc = db.collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b2');
      await assertFails(doc.get());
    });

    it('차장(B1) 자기 지점 B1 발주 get -> 허용 (기존 발주 규칙)', async () => {
      const doc = getDb('u_b1_chajang').collection('Companies').doc('C_ON').collection('PurchaseOrders').doc('po_b1');
      await assertSucceeds(doc.get());
    });
  });
});
