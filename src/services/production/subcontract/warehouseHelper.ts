import { FieldValue } from 'firebase-admin/firestore';
import { docBranchUid } from '@/lib/branch/docBranch';

/**
 * 외주처 전용 가상 창고(kind: 'SUBCONTRACTOR') 조회 또는 자동 생성 헬퍼
 */
export async function getOrCreateSubcontractorWarehouse(
  db: any,
  company_code: string,
  subcontractorId: string,
  subcontractorName: string,
  actor?: any
): Promise<string> {
  const companyRef = db.collection('Companies').doc(company_code);
  const invListsRef = companyRef.collection('Inventory_Lists');

  // 1. 이미 존재하는 외주처 창고 검색
  const snap = await invListsRef
    .where('subcontractor_id', '==', subcontractorId)
    .where('kind', '==', 'SUBCONTRACTOR')
    .where('is_deleted', '==', false)
    .limit(1)
    .get();

  if (!snap.empty) {
    return snap.docs[0].id;
  }

  // 2. 없으면 신규 생성
  const newRef = invListsRef.doc();
  const warehouseId = newRef.id;
  const branchUid = docBranchUid({ actor, common: true });

  const warehouseData = {
    name: `${subcontractorName} 외주창고`,
    kind: 'SUBCONTRACTOR',
    subcontractor_id: subcontractorId,
    subcontractor_name: subcontractorName,
    is_deleted: false,
    created_at: FieldValue.serverTimestamp(),
    updated_at: FieldValue.serverTimestamp(),
    branch_uid: branchUid,
  };

  await newRef.set(warehouseData);

  // Lists doc 생성 (Items 하위 컬렉션 상위 루트 문서)
  const listRef = companyRef.collection('Lists').doc(warehouseId);
  await listRef.set({
    ...warehouseData,
    id: warehouseId,
  });

  return warehouseId;
}
