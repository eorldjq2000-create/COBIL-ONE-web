import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateTimeString } from '@/lib/kst';
import {
  RiskAssessmentItem,
  RiskAssessmentStatus,
  CountermeasureStatus,
  EhsAttachment,
} from '@/lib/ehs/types';
import { assertValidRiskTransition } from '@/lib/ehs/transitions';
import { scopeEhsQuery, filterEhsByScope } from '@/lib/ehs/branchScope';

export interface CreateRiskParams {
  workplace: string;
  risk_factor: string;
  severity: number;
  probability: number;
  countermeasure?: string;
  countermeasure_status?: CountermeasureStatus;
  action_due_date: string;
  reassessment_date: string;
  branch_uid?: string;
  attachments?: EhsAttachment[];
}

export interface UpdateRiskParams {
  workplace?: string;
  risk_factor?: string;
  severity?: number;
  probability?: number;
  countermeasure?: string;
  countermeasure_status?: CountermeasureStatus;
  action_due_date?: string;
  reassessment_date?: string;
  status?: RiskAssessmentStatus;
  attachments?: EhsAttachment[];
  comment?: string;
}

export async function getRiskAssessments(
  company_code: string,
  branchScope: 'ALL' | string[]
): Promise<RiskAssessmentItem[]> {
  const db = getAdminDb();
  const coll = db.collection('Companies').doc(company_code).collection('ehs_risk_assessments');
  const q = scopeEhsQuery(coll, branchScope);
  const snap = await q.get();
  const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as RiskAssessmentItem));
  return filterEhsByScope(items, branchScope).sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export async function getRiskAssessmentById(
  company_code: string,
  id: string
): Promise<RiskAssessmentItem | null> {
  const db = getAdminDb();
  const docSnap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_risk_assessments')
    .doc(id)
    .get();
  if (!docSnap.exists) return null;
  return { id: docSnap.id, ...docSnap.data() } as RiskAssessmentItem;
}

export async function createRiskAssessment(
  company_code: string,
  params: CreateRiskParams,
  operator: { uid: string; name?: string; branch_uid?: string }
): Promise<RiskAssessmentItem> {
  const db = getAdminDb();
  const now = toKstDateTimeString();
  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_risk_assessments')
    .doc();

  const riskLevel = params.severity * params.probability;
  const initialStatus: RiskAssessmentStatus = 'ASSESSED';
  const branchUid = params.branch_uid || operator.branch_uid || 'HQ';

  const newItem: RiskAssessmentItem = {
    id: docRef.id,
    company_code,
    branch_uid: branchUid,
    workplace: params.workplace,
    risk_factor: params.risk_factor,
    severity: params.severity,
    probability: params.probability,
    risk_level: riskLevel,
    countermeasure: params.countermeasure || '',
    countermeasure_status: params.countermeasure_status || 'PENDING',
    action_due_date: params.action_due_date,
    reassessment_date: params.reassessment_date,
    status: initialStatus,
    assessor_id: operator.uid,
    assessor_name: operator.name || '담당자',
    attachments: params.attachments || [],
    history: [
      {
        at: now,
        by: operator.uid,
        by_name: operator.name,
        action: 'CREATE',
        to_status: initialStatus,
        comment: '위험성 평가 최초 등록',
      },
    ],
    created_at: now,
    updated_at: now,
  };

  await docRef.set(newItem);
  return newItem;
}

export async function updateRiskAssessment(
  company_code: string,
  id: string,
  params: UpdateRiskParams,
  operator: { uid: string; name?: string }
): Promise<RiskAssessmentItem> {
  const db = getAdminDb();
  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_risk_assessments')
    .doc(id);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error('위험성 평가 기록을 찾을 수 없습니다.');
    }
    const current = snap.data() as RiskAssessmentItem;
    const now = toKstDateTimeString();

    const newSeverity = params.severity ?? current.severity;
    const newProbability = params.probability ?? current.probability;
    const newRiskLevel = newSeverity * newProbability;

    const fromStatus = current.status;
    const toStatus = params.status ?? fromStatus;

    if (toStatus !== fromStatus) {
      assertValidRiskTransition(fromStatus, toStatus);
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

    const updated: RiskAssessmentItem = {
      ...current,
      workplace: params.workplace ?? current.workplace,
      risk_factor: params.risk_factor ?? current.risk_factor,
      severity: newSeverity,
      probability: newProbability,
      risk_level: newRiskLevel,
      countermeasure: params.countermeasure ?? current.countermeasure,
      countermeasure_status: params.countermeasure_status ?? current.countermeasure_status,
      action_due_date: params.action_due_date ?? current.action_due_date,
      reassessment_date: params.reassessment_date ?? current.reassessment_date,
      status: toStatus,
      attachments: params.attachments ?? current.attachments,
      history: updatedHistory,
      updated_at: now,
    };

    tx.set(docRef, updated);
    return updated;
  });
}
