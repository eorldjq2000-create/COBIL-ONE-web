import { assertMonthOpen } from '@/lib/finance/monthLock';
import { assertCertificationTransition } from '@/lib/qms/certifications/transitions';
import { logAuditAction } from '@/utils/auditLogger';
import type { CreateCertInput, UpdateCertInput } from './certValidation';
import type { CertificationRecord, CertificationStatus, UserContext } from '@/lib/qms/certifications/types';

export async function createCertification(
  adminDb: any,
  company_code: string,
  input: CreateCertInput,
  user: UserContext
): Promise<CertificationRecord> {
  if (input.cost_won > 0) {
    await assertMonthOpen(adminDb, company_code, input.issued);
  }

  const collRef = adminDb.collection('Companies').doc(company_code).collection('qms_certifications');
  const docRef = collRef.doc();
  const now = new Date();
  const nowIso = now.toISOString();

  const record: CertificationRecord = {
    id: docRef.id,
    company_code,
    branch_uid: input.branch_uid ?? user.branch_uid ?? null,
    type: input.type,
    name: input.name,
    body: input.body,
    cert_no: input.cert_no,
    issued: input.issued,
    expires: input.expires,
    surveillance_dates: input.surveillance_dates || [],
    doc_ids: input.doc_ids || [],
    ncr_ids: input.ncr_ids || [],
    status: input.status,
    cost_won: input.cost_won,
    notes: input.notes || '',
    created_at: nowIso,
    created_by: user.uid,
    updated_at: nowIso,
    updated_by: user.uid,
  };

  await adminDb.runTransaction(async (tx: any) => {
    tx.set(docRef, record);

    const historyRef = docRef.collection('history').doc();
    tx.set(historyRef, {
      id: historyRef.id,
      certification_id: docRef.id,
      action: 'CREATE',
      to_status: record.status,
      reason: '최초 등록',
      recorded_at: nowIso,
      recorded_by: user.uid,
      recorded_by_name: user.user_name || '담당자',
    });

    logAuditAction(tx, adminDb, {
      company_code,
      branchCode: record.branch_uid || 'HQ',
      uid: user.uid,
      name: user.user_name || '담당자',
      rank: user.role || 'user',
      module: 'qms_certifications',
      action: 'CREATE',
      documentId: docRef.id,
      afterData: { name: record.name, cert_no: record.cert_no, status: record.status },
    });
  });

  return record;
}

export async function transitionCertification(
  adminDb: any,
  company_code: string,
  id: string,
  nextStatus: CertificationStatus,
  reason: string,
  user: UserContext
): Promise<CertificationRecord> {
  const docRef = adminDb.collection('Companies').doc(company_code).collection('qms_certifications').doc(id);
  const nowIso = new Date().toISOString();

  return adminDb.runTransaction(async (tx: any) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error('CERTIFICATION_NOT_FOUND');
    }
    const current = snap.data() as CertificationRecord;
    assertCertificationTransition(current.status, nextStatus);

    const patch: Partial<CertificationRecord> = {
      status: nextStatus,
      updated_at: nowIso,
      updated_by: user.uid,
    };
    tx.update(docRef, patch);

    const historyRef = docRef.collection('history').doc();
    tx.set(historyRef, {
      id: historyRef.id,
      certification_id: id,
      action: 'TRANSITION',
      from_status: current.status,
      to_status: nextStatus,
      reason: reason || '상태 전이',
      recorded_at: nowIso,
      recorded_by: user.uid,
      recorded_by_name: user.user_name || '담당자',
    });

    logAuditAction(tx, adminDb, {
      company_code,
      branchCode: current.branch_uid || 'HQ',
      uid: user.uid,
      name: user.user_name || '담당자',
      rank: user.role || 'user',
      module: 'qms_certifications',
      action: 'UPDATE',
      documentId: id,
      beforeData: { status: current.status },
      afterData: { status: nextStatus, reason },
    });

    return { ...current, ...patch };
  });
}

export async function updateCertification(
  adminDb: any,
  company_code: string,
  id: string,
  input: UpdateCertInput,
  user: UserContext
): Promise<CertificationRecord> {
  const docRef = adminDb.collection('Companies').doc(company_code).collection('qms_certifications').doc(id);
  const nowIso = new Date().toISOString();

  return adminDb.runTransaction(async (tx: any) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error('CERTIFICATION_NOT_FOUND');
    }
    const current = snap.data() as CertificationRecord;

    const effectiveCostWon = input.cost_won !== undefined ? input.cost_won : current.cost_won;
    const effectiveIssued = input.issued || current.issued;
    if (effectiveCostWon > 0) {
      await assertMonthOpen(adminDb, company_code, effectiveIssued, tx);
    }

    const patch: Partial<CertificationRecord> = {
      ...input,
      updated_at: nowIso,
      updated_by: user.uid,
    };
    tx.update(docRef, patch);

    const historyRef = docRef.collection('history').doc();
    tx.set(historyRef, {
      id: historyRef.id,
      certification_id: id,
      action: 'UPDATE',
      note: '정보 수정',
      recorded_at: nowIso,
      recorded_by: user.uid,
      recorded_by_name: user.user_name || '담당자',
    });

    logAuditAction(tx, adminDb, {
      company_code,
      branchCode: current.branch_uid || 'HQ',
      uid: user.uid,
      name: user.user_name || '담당자',
      rank: user.role || 'user',
      module: 'qms_certifications',
      action: 'UPDATE',
      documentId: id,
      beforeData: { name: current.name },
      afterData: { name: input.name ?? current.name },
    });

    return { ...current, ...patch };
  });
}
