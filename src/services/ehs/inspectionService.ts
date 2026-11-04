import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateTimeString } from '@/lib/kst';
import {
  SafetyInspectionItem,
  InspectionStatus,
  InspectionType,
  InspectionResult,
  InspectionChecklistItem,
  EhsAttachment,
} from '@/lib/ehs/types';
import { assertValidInspectionTransition } from '@/lib/ehs/transitions';
import { scopeEhsQuery, filterEhsByScope } from '@/lib/ehs/branchScope';

export interface CreateInspectionParams {
  title: string;
  inspection_date: string;
  inspection_type: InspectionType;
  target_area: string;
  checklist?: InspectionChecklistItem[];
  result?: InspectionResult;
  action_required_note?: string;
  branch_uid?: string;
  attachments?: EhsAttachment[];
}

export interface UpdateInspectionParams {
  title?: string;
  inspection_date?: string;
  inspection_type?: InspectionType;
  target_area?: string;
  checklist?: InspectionChecklistItem[];
  result?: InspectionResult;
  action_required_note?: string;
  status?: InspectionStatus;
  attachments?: EhsAttachment[];
  comment?: string;
}

export async function getSafetyInspections(
  company_code: string,
  branchScope: 'ALL' | string[]
): Promise<SafetyInspectionItem[]> {
  const db = getAdminDb();
  const coll = db.collection('Companies').doc(company_code).collection('ehs_safety_inspections');
  const q = scopeEhsQuery(coll, branchScope);
  const snap = await q.get();
  const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as SafetyInspectionItem));
  return filterEhsByScope(items, branchScope).sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export async function getSafetyInspectionById(
  company_code: string,
  id: string
): Promise<SafetyInspectionItem | null> {
  const db = getAdminDb();
  const docSnap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_safety_inspections')
    .doc(id)
    .get();
  if (!docSnap.exists) return null;
  return { id: docSnap.id, ...docSnap.data() } as SafetyInspectionItem;
}

export async function createSafetyInspection(
  company_code: string,
  params: CreateInspectionParams,
  operator: { uid: string; name?: string; branch_uid?: string }
): Promise<SafetyInspectionItem> {
  const db = getAdminDb();
  const now = toKstDateTimeString();
  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_safety_inspections')
    .doc();

  const branchUid = params.branch_uid || operator.branch_uid || 'HQ';
  const initialStatus: InspectionStatus =
    params.result === 'ACTION_NEEDED' || params.result === 'FAIL'
      ? 'ACTION_PENDING'
      : 'COMPLETED';

  const newItem: SafetyInspectionItem = {
    id: docRef.id,
    company_code,
    branch_uid: branchUid,
    title: params.title,
    inspection_date: params.inspection_date,
    inspection_type: params.inspection_type,
    target_area: params.target_area,
    inspector_id: operator.uid,
    inspector_name: operator.name || '점검자',
    checklist: params.checklist || [],
    result: params.result || 'PASS',
    action_required_note: params.action_required_note || '',
    status: initialStatus,
    attachments: params.attachments || [],
    history: [
      {
        at: now,
        by: operator.uid,
        by_name: operator.name,
        action: 'CREATE',
        to_status: initialStatus,
        comment: '안전점검 결과 등록',
      },
    ],
    created_at: now,
    updated_at: now,
  };

  await docRef.set(newItem);
  return newItem;
}

export async function updateSafetyInspection(
  company_code: string,
  id: string,
  params: UpdateInspectionParams,
  operator: { uid: string; name?: string }
): Promise<SafetyInspectionItem> {
  const db = getAdminDb();
  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_safety_inspections')
    .doc(id);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error('안전점검 기록을 찾을 수 없습니다.');
    }
    const current = snap.data() as SafetyInspectionItem;
    const now = toKstDateTimeString();

    const fromStatus = current.status;
    const toStatus = params.status ?? fromStatus;

    if (toStatus !== fromStatus) {
      assertValidInspectionTransition(fromStatus, toStatus);
    }

    const updatedHistory = [
      ...(current.history || []),
      {
        at: now,
        by: operator.uid,
        by_name: operator.name,
        action: toStatus !== fromStatus ? 'STATUS_CHANGE' : 'UPDATE',
        from_status: fromStatus,
        to_status: toStatus,
        comment: params.comment || (toStatus !== fromStatus ? `상태 변경: ${fromStatus} -> ${toStatus}` : '내용 수정'),
      },
    ];

    const updated: SafetyInspectionItem = {
      ...current,
      title: params.title ?? current.title,
      inspection_date: params.inspection_date ?? current.inspection_date,
      inspection_type: params.inspection_type ?? current.inspection_type,
      target_area: params.target_area ?? current.target_area,
      checklist: params.checklist ?? current.checklist,
      result: params.result ?? current.result,
      action_required_note: params.action_required_note ?? current.action_required_note,
      status: toStatus,
      attachments: params.attachments ?? current.attachments,
      history: updatedHistory,
      updated_at: now,
    };

    tx.set(docRef, updated);
    return updated;
  });
}
