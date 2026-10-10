import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { logAuditAction } from '@/utils/auditLogger';
import { canEdiConfirm, canEdiShip, canEdiSettings } from './ediPermissions';
import { EdiServiceError, type ActorContext } from './partnerService';

const DELETABLE_STATUSES = ['CONFIRMED', 'REJECTED', 'SENT', 'GIVE_UP'];

export async function downloadRaw(
  db: Firestore | any,
  actor: ActorContext,
  docId: string
): Promise<{ text: string; filename: string }> {
  const [canW, canX] = await Promise.all([
    canEdiConfirm(actor, db),
    canEdiShip(actor, db),
  ]);
  if (!canW && !canX) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

  const cc = actor.userData.company_code;
  const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
  const docSnap = await docRef.get();
  if (!docSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  const docData = docSnap.data();

  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, docData, actor.uid)) {
    throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  }
  if (docData.raw_purged_at) {
    throw new EdiServiceError(410, 'RAW_PURGED', { raw_purge_type: docData.raw_purge_type ?? null });
  }

  const payloadRef = docRef.collection('Payload').doc('raw');
  const payloadSnap = await payloadRef.get();
  if (!payloadSnap.exists) {
    throw new EdiServiceError(410, 'RAW_PURGED', { raw_purge_type: docData.raw_purge_type ?? null });
  }

  return {
    text: payloadSnap.data()?.text || '',
    filename: `${docId}.edi`,
  };
}

export async function deleteRaw(
  db: Firestore | any,
  actor: ActorContext,
  docId: string,
  reason: string,
  nowMs = Date.now()
): Promise<{ success: boolean; doc_id: string }> {
  if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  if (!reason || typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 200) {
    throw new EdiServiceError(400, 'INVALID_REASON');
  }

  const cc = actor.userData.company_code;
  return db.runTransaction(async (tx: any) => {
    const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
    const docSnap = await tx.get(docRef);
    if (!docSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    const docData = docSnap.data();

    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, docData, actor.uid)) {
      throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    }
    if (!DELETABLE_STATUSES.includes(docData.status)) {
      throw new EdiServiceError(409, 'INVALID_STATUS');
    }
    if (docData.raw_purged_at) {
      throw new EdiServiceError(410, 'RAW_PURGED', { raw_purge_type: docData.raw_purge_type ?? null });
    }

    const payloadRef = docRef.collection('Payload').doc('raw');
    const payloadSnap = await tx.get(payloadRef);
    if (!payloadSnap.exists) {
      throw new EdiServiceError(410, 'RAW_PURGED', { raw_purge_type: docData.raw_purge_type ?? null });
    }

    tx.delete(payloadRef);
    tx.update(docRef, {
      raw_purged_at: nowMs,
      raw_purge_type: 'MANUAL',
      raw_expires_at: null,
      updated_at: nowMs,
      updated_by: actor.uid,
    });

    logAuditAction(tx, db, {
      company_code: cc,
      branchCode: docData.branch_uid || '',
      uid: actor.uid,
      name: (actor.userData as any)?.name || '',
      rank: (actor.userData as any)?.rank || '',
      module: 'EdiDocuments',
      action: 'DELETE',
      documentId: docId,
      beforeData: { event: 'EDI_RAW_DELETE', reason },
    });

    return { success: true, doc_id: docId };
  });
}
