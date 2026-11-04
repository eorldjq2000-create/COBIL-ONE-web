import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateTimeString } from '@/lib/kst';
import {
  IncidentEhsItem,
  IncidentStatus,
  IncidentType,
  EhsAttachment,
} from '@/lib/ehs/types';
import { assertValidIncidentTransition } from '@/lib/ehs/transitions';
import { scopeEhsQuery, filterEhsByScope } from '@/lib/ehs/branchScope';

export interface CreateIncidentParams {
  title: string;
  incident_date: string;
  incident_type: IncidentType;
  location: string;
  description: string;
  immediate_action?: string;
  root_cause?: string;
  recurrence_prevention?: string;
  branch_uid?: string;
  attachments?: EhsAttachment[];
}

export interface UpdateIncidentParams {
  title?: string;
  incident_date?: string;
  incident_type?: IncidentType;
  location?: string;
  description?: string;
  immediate_action?: string;
  root_cause?: string;
  recurrence_prevention?: string;
  status?: IncidentStatus;
  attachments?: EhsAttachment[];
  comment?: string;
}

export async function getIncidents(
  company_code: string,
  branchScope: 'ALL' | string[]
): Promise<IncidentEhsItem[]> {
  const db = getAdminDb();
  const coll = db.collection('Companies').doc(company_code).collection('ehs_incidents');
  const q = scopeEhsQuery(coll, branchScope);
  const snap = await q.get();
  const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as IncidentEhsItem));
  return filterEhsByScope(items, branchScope).sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export async function getIncidentById(
  company_code: string,
  id: string
): Promise<IncidentEhsItem | null> {
  const db = getAdminDb();
  const docSnap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_incidents')
    .doc(id)
    .get();
  if (!docSnap.exists) return null;
  return { id: docSnap.id, ...docSnap.data() } as IncidentEhsItem;
}

export async function createIncident(
  company_code: string,
  params: CreateIncidentParams,
  operator: { uid: string; name?: string; branch_uid?: string }
): Promise<IncidentEhsItem> {
  const db = getAdminDb();
  const now = toKstDateTimeString();
  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_incidents')
    .doc();

  const branchUid = params.branch_uid || operator.branch_uid || 'HQ';
  const initialStatus: IncidentStatus = 'REPORTED';

  const newItem: IncidentEhsItem = {
    id: docRef.id,
    company_code,
    branch_uid: branchUid,
    title: params.title,
    incident_date: params.incident_date,
    incident_type: params.incident_type,
    location: params.location,
    description: params.description,
    immediate_action: params.immediate_action || '',
    root_cause: params.root_cause || '',
    recurrence_prevention: params.recurrence_prevention || '',
    reporter_id: operator.uid,
    reporter_name: operator.name || '보고자',
    status: initialStatus,
    attachments: params.attachments || [],
    history: [
      {
        at: now,
        by: operator.uid,
        by_name: operator.name,
        action: 'CREATE',
        to_status: initialStatus,
        comment: '사고/아차사고 최초 접수',
      },
    ],
    created_at: now,
    updated_at: now,
  };

  await docRef.set(newItem);
  return newItem;
}

export async function updateIncident(
  company_code: string,
  id: string,
  params: UpdateIncidentParams,
  operator: { uid: string; name?: string }
): Promise<IncidentEhsItem> {
  const db = getAdminDb();
  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('ehs_incidents')
    .doc(id);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error('사고 보고 기록을 찾을 수 없습니다.');
    }
    const current = snap.data() as IncidentEhsItem;
    const now = toKstDateTimeString();

    const fromStatus = current.status;
    const toStatus = params.status ?? fromStatus;

    if (toStatus !== fromStatus) {
      assertValidIncidentTransition(fromStatus, toStatus);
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

    const updated: IncidentEhsItem = {
      ...current,
      title: params.title ?? current.title,
      incident_date: params.incident_date ?? current.incident_date,
      incident_type: params.incident_type ?? current.incident_type,
      location: params.location ?? current.location,
      description: params.description ?? current.description,
      immediate_action: params.immediate_action ?? current.immediate_action,
      root_cause: params.root_cause ?? current.root_cause,
      recurrence_prevention: params.recurrence_prevention ?? current.recurrence_prevention,
      status: toStatus,
      attachments: params.attachments ?? current.attachments,
      history: updatedHistory,
      updated_at: now,
    };

    tx.set(docRef, updated);
    return updated;
  });
}
