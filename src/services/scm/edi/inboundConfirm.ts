import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc, isCompanyWide, allowedBranchUids, normalizeBranchValue } from '@/lib/branch/branchScope';
import { toKstDateString } from '@/lib/kst';
import { SalesService } from '@/services/sales.service';
import { canEdiConfirm } from './ediPermissions';
import { EdiServiceError, type ActorContext } from './partnerService';

export interface ConfirmInboundResult {
  sales_order_id: string;
  order_status: string;
}

export function edi850Key(docId: string): string {
  const h = crypto.createHash('sha256').update(`edi850:${docId}`).digest('hex').slice(0, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export async function confirmInbound850(
  db: Firestore | any,
  actor: ActorContext,
  docId: string,
  nowMs: number
): Promise<ConfirmInboundResult> {
  if (!(await canEdiConfirm(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

  const cc = actor.userData.company_code;
  const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
  const switchOn = await readBranchSwitch(db, cc);

  // 1. Transaction A: Validate document, partner, branch, and acquire confirming lease
  const { docData, partnerData, branchForOrder } = await db.runTransaction(async (tx: any) => {
    const docSnap = await tx.get(docRef);
    if (!docSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    const d = docSnap.data();

    if (!canSeeDoc(actor.userData, switchOn, d, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');

    if (d.status === 'CONFIRMED') throw new EdiServiceError(409, 'ALREADY_CONFIRMED', { sales_order_id: d.sales_order_id });
    if (d.status === 'CONFIRMING' && typeof d.confirm_lease_until === 'number' && d.confirm_lease_until > nowMs) {
      throw new EdiServiceError(409, 'CONFIRM_IN_PROGRESS');
    }
    if (d.status === 'PARSE_FAILED' || d.status === 'REJECTED') {
      throw new EdiServiceError(409, 'INVALID_STATUS');
    }

    const lines = Array.isArray(d.parsed?.lines) ? d.parsed.lines : [];
    const unmapped = lines.filter((l: any) => l.match !== 'OK');
    if (unmapped.length > 0) throw new EdiServiceError(409, 'LINES_UNMAPPED', { count: unmapped.length });

    if (d.status !== 'DRAFTED' && d.status !== 'CONFIRMING') {
      throw new EdiServiceError(409, 'INVALID_STATUS');
    }

    const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(d.partner_id);
    const partnerSnap = await tx.get(partnerRef);
    if (!partnerSnap.exists || partnerSnap.data()?.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const p = partnerSnap.data();

    if (switchOn && !isCompanyWide(actor.userData)) {
      const allowed = allowedBranchUids(actor.userData);
      const defaultBranch = normalizeBranchValue(p.default_branch_uid);
      if (defaultBranch !== null && !allowed.includes(defaultBranch)) throw new EdiServiceError(403, 'BRANCH_FORBIDDEN');
    }

    const defaultBranch = p.default_branch_uid ?? (actor.userData.branch_uid as string | null) ?? null;
    const branchVal = defaultBranch ? String(defaultBranch) : (actor.userData.branch_uid ? String(actor.userData.branch_uid) : 'HQ');

    tx.update(docRef, {
      status: 'CONFIRMING',
      confirm_lease_until: nowMs + 2 * 60 * 1000,
      confirmed_by: actor.uid,
      updated_at: nowMs,
      updated_by: actor.uid,
    });

    return { docData: d, partnerData: p, branchForOrder: branchVal };
  });

  // 2. Step 2': Check idempotency log for existing order_id
  const idempotencyKey = edi850Key(docId);
  const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(idempotencyKey);

  let salesOrderId: string | null = null;
  const idemSnap = await idemRef.get();
  if (idemSnap.exists && idemSnap.data()?.order_id) {
    salesOrderId = idemSnap.data()!.order_id;
  }

  // 3. Step 2: Create sales order if not already created
  if (!salesOrderId) {
    const lines = Array.isArray(docData.parsed?.lines) ? docData.parsed.lines : [];
    const orderItems = lines.map((l: any) => ({
      item_id: l.item_id,
      item_name: l.item_name || l.sku_code || l.partner_sku || l.item_id || 'EDI Item',
      quantity: Number(l.qty),
      price: Math.trunc(Number(l.unit_price ?? 0)),
    }));

    let deliveryDate = docData.parsed?.delivery_date;
    if (!deliveryDate || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) {
      deliveryDate = toKstDateString(new Date(nowMs));
    }

    const orderPayload = {
      idempotency_key: idempotencyKey,
      client_id: partnerData.client_id || '',
      client_name: partnerData.client_name || '',
      items: orderItems,
      delivery_date: deliveryDate,
      branch_id: branchForOrder,
      memo: `EDI 850 ${docData.po_number || ''}`.trim(),
    };

    const userContextWithBranch = { ...actor.userData, branch_uid: branchForOrder };

    try {
      salesOrderId = await SalesService.createOrder(
        cc, orderPayload, actor.uid, userContextWithBranch as any,
        {
          userData: userContextWithBranch as any,
          external_ref: {
            type: 'EDI_850', doc_id: docId,
            partner_id: docData.partner_id, po_number: docData.po_number || '',
          },
        }
      );
    } catch (err: any) {
      if (String(err?.message || '').includes('Idempotency collision')) {
        const retrySnap = await idemRef.get();
        if (retrySnap.exists && retrySnap.data()?.order_id) {
          salesOrderId = retrySnap.data()!.order_id;
        } else {
          throw err;
        }
      } else {
        await docRef.update({
          status: 'DRAFTED', confirm_lease_until: null, confirmed_by: null,
          updated_at: nowMs, updated_by: actor.uid,
        });
        throw err;
      }
    }
  }

  // 4. Transaction B: Update document to CONFIRMED and clear lease
  const orderStatus = await db.runTransaction(async (tx: any) => {
    const currentSnap = await tx.get(docRef);
    if (!currentSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');

    let status = 'PENDING';
    if (salesOrderId) {
      const orderRef = db.collection('Companies').doc(cc).collection('SalesOrders').doc(salesOrderId);
      const orderSnap = await tx.get(orderRef);
      if (orderSnap.exists) status = orderSnap.data()?.status || 'PENDING';
    }

    tx.update(docRef, {
      status: 'CONFIRMED', sales_order_id: salesOrderId, confirmed_at: nowMs,
      confirm_lease_until: null, updated_at: nowMs, updated_by: actor.uid,
    });
    return status;
  });

  return { sales_order_id: salesOrderId!, order_status: orderStatus };
}
