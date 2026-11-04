import { canSeeApproval } from '@/services/approval/approvalDocVisibility';
import { resolveTradeAccess } from '@/lib/trade/tradeAccess';

export interface VerifyLinkResult {
  ok: boolean;
  code?: 'SOURCE_NOT_FOUND' | 'FORBIDDEN';
  title?: string;
  sourceUrl?: string;
}

export async function verifyAndResolveLink(
  db: any,
  cc: string,
  user: { uid: string; userData: any },
  linkType: 'APPROVAL' | 'TRADE',
  sourceId: string
): Promise<VerifyLinkResult> {
  if (linkType === 'APPROVAL') {
    const colNames = ['Approvals', 'Workflow_Docs', 'LeaveRequests'];
    let foundDoc: any = null;

    for (const col of colNames) {
      const snap = await db.collection('Companies').doc(cc).collection(col).doc(sourceId).get();
      if (snap.exists) {
        foundDoc = snap.data();
        break;
      }
    }

    if (!foundDoc) {
      return { ok: false, code: 'SOURCE_NOT_FOUND' };
    }

    const viewer = {
      uid: user.uid,
      role: user.userData?.role,
      rank: user.userData?.rank,
      branch_id: user.userData?.branch_code || user.userData?.branch || null,
      canViewHR: true,
    };

    const authorized = canSeeApproval(viewer, foundDoc);
    if (!authorized) {
      return { ok: false, code: 'FORBIDDEN' };
    }

    const fileUrl =
      foundDoc.attached_file_url ||
      foundDoc.file_url ||
      foundDoc.attachment_url ||
      foundDoc.receipt_url ||
      '';

    return {
      ok: true,
      title: foundDoc.title || foundDoc.document_title || `결재문서-${sourceId}`,
      sourceUrl: fileUrl,
    };
  }

  if (linkType === 'TRADE') {
    const tradeAccess = await resolveTradeAccess(db, user);
    if (!tradeAccess.v) {
      return { ok: false, code: 'FORBIDDEN' };
    }

    const snap = await db
      .collection('Companies')
      .doc(cc)
      .collection('TradeDocuments')
      .doc(sourceId)
      .get();

    if (!snap.exists) {
      return { ok: false, code: 'SOURCE_NOT_FOUND' };
    }

    const data = snap.data();
    return {
      ok: true,
      title: data?.title || data?.bl_number || `무역서류-${sourceId}`,
      sourceUrl: data?.file_url || '',
    };
  }

  return { ok: false, code: 'SOURCE_NOT_FOUND' };
}
