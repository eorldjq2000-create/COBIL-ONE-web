import ExcelJS from 'exceljs';
import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { portalRows } from '@/lib/scm/edi/portalRows';
import { DEFAULT_EDI_MAPPING } from '@/lib/scm/edi/ediMapping';
import { planAsn } from './outboundPlan';
import { EdiServiceError, ActorContext } from './partnerService';

export interface ExportPortalResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

export async function exportPortal(
  db: Firestore | any,
  actor: ActorContext,
  docId: string,
  format: 'xlsx' | 'csv',
  deps?: { nowMs?: number }
): Promise<ExportPortalResult> {
  if (format !== 'xlsx' && format !== 'csv') throw new EdiServiceError(400, 'INVALID_FORMAT');
  const cc = actor.userData?.company_code || (actor as any).company_code;
  const switchOn = await readBranchSwitch(db, cc);
  const nowMs = deps?.nowMs ?? Date.now();

  const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
  const docSnap = await docRef.get();
  if (!docSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  const doc = { id: docSnap.id, ...docSnap.data() };
  if (!canSeeDoc(actor.userData, switchOn, doc, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  if (doc.direction !== 'OUT' || doc.doc_type !== '856') throw new EdiServiceError(400, 'INVALID_DOC_TYPE');

  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(doc.partner_id);
  const partnerSnap = await partnerRef.get();
  if (!partnerSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const partner = { id: partnerSnap.id, ...partnerSnap.data() };
  if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  if (partner.transport !== 'PORTAL') throw new EdiServiceError(400, 'NOT_PORTAL');

  const shipmentRef = db.collection('Companies').doc(cc).collection('Shipments').doc(doc.shipment_id);
  const sSnap = await shipmentRef.get();
  if (!sSnap.exists) throw new EdiServiceError(404, 'SHIPMENT_NOT_FOUND');
  const shipment = { id: sSnap.id, ...sSnap.data() };
  if (!canSeeDoc(actor.userData, switchOn, shipment, actor.uid)) throw new EdiServiceError(404, 'SHIPMENT_NOT_FOUND');

  const mapSnap = await partnerRef.collection('ItemMap').limit(5000).get();
  const mapEntries = mapSnap.docs ? mapSnap.docs.map((d: any) => d.data()) : [];
  const plan = planAsn(shipment, partner, mapEntries, { nowMs });

  const items = Array.isArray(shipment.items) ? shipment.items : [];
  const lines = plan.lines.map((l) => {
    const raw = items.find((it: any) => String(it.item_id || it.id) === l.item_id);
    return {
      line_no: l.line_no,
      item_id: l.item_id,
      partner_sku: l.partner_sku,
      item_name: raw?.item_name || '',
      qty: l.qty,
      uom: raw?.uom || 'EA',
      unit_price: raw?.unit_price ?? '',
      po_number: shipment.sales_order_no || shipment.po_number || '',
      delivery_date: shipment.delivery_date || shipment.ship_date || '',
      lots: l.lots,
    };
  });

  const portalDoc = {
    ...doc,
    po_number: shipment.sales_order_no || shipment.po_number || '',
    delivery_date: shipment.delivery_date || shipment.ship_date || '',
    lines,
  };
  const columns = (partner.mapping?.portal_columns && partner.mapping.portal_columns.length > 0)
    ? partner.mapping.portal_columns : DEFAULT_EDI_MAPPING.portal_columns;
  const pRows = portalRows(portalDoc, columns);

  if (doc.status === 'GENERATED') {
    await db.runTransaction(async (tx: any) => {
      const freshSnap = await tx.get(docRef);
      if (freshSnap.exists && freshSnap.data().status === 'GENERATED') {
        await tx.get(shipmentRef);
        tx.update(docRef, {
          status: 'PORTAL_EXPORTED', exported_at: nowMs, exported_by: actor.uid,
          updated_at: nowMs, updated_by: actor.uid,
        });
        tx.update(shipmentRef, {
          'edi_856.status': 'PORTAL_EXPORTED', 'edi_856.at': nowMs, updated_at: nowMs,
        });
      }
    });
  }

  const baseName = `${partner.receiver_id || 'EDI'}_856_${docId}`;
  if (format === 'csv') {
    const buffer = Buffer.from('\uFEFF' + pRows.csv, 'utf8');
    return { buffer, contentType: 'text/csv; charset=utf-8', filename: `${baseName}.csv` };
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('EDI_PORTAL');
  worksheet.addRow(pRows.headers);
  for (const row of pRows.rows) {
    worksheet.addRow(row.map((c) => String(c)));
  }
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return { buffer, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename: `${baseName}.xlsx` };
}

export async function markPortalDone(
  db: Firestore | any,
  actor: ActorContext,
  docId: string,
  deps?: { nowMs?: number }
): Promise<{ status: 'SENT'; sent_via: 'PORTAL_MANUAL' }> {
  const cc = actor.userData?.company_code || (actor as any).company_code;
  const switchOn = await readBranchSwitch(db, cc);
  const nowMs = deps?.nowMs ?? Date.now();

  return await db.runTransaction(async (tx: any) => {
    const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
    const docSnap = await tx.get(docRef);
    if (!docSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    const doc = { id: docSnap.id, ...docSnap.data() };
    if (!canSeeDoc(actor.userData, switchOn, doc, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    if (doc.direction !== 'OUT' || doc.doc_type !== '856') throw new EdiServiceError(400, 'INVALID_DOC_TYPE');

    const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(doc.partner_id);
    const partnerSnap = await tx.get(partnerRef);
    if (!partnerSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = { id: partnerSnap.id, ...partnerSnap.data() };
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (partner.transport !== 'PORTAL') throw new EdiServiceError(400, 'NOT_PORTAL');

    let sRef: any = null;
    if (doc.shipment_id) {
      sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(doc.shipment_id);
      await tx.get(sRef);
    }

    if (doc.status !== 'PORTAL_EXPORTED') {
      throw new EdiServiceError(409, 'INVALID_STATUS');
    }

    tx.update(docRef, {
      status: 'SENT', sent_at: nowMs, sent_via: 'PORTAL_MANUAL',
      updated_at: nowMs, updated_by: actor.uid,
    });
    if (sRef) {
      tx.update(sRef, {
        'edi_856.status': 'SENT', 'edi_856.at': nowMs, updated_at: nowMs,
      });
    }
    return { status: 'SENT', sent_via: 'PORTAL_MANUAL' };
  });
}
