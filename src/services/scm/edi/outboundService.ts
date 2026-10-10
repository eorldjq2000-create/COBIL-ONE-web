import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { hashRequestBody, validateIdempotencyKey } from '@/lib/qms/inspectionService';
import { buildAsn856 } from '@/lib/scm/edi/x12Asn856';
import { validateX12Envelope } from '@/lib/scm/edi/x12Envelope';
import type { EdiItemMapEntry } from '@/lib/scm/edi/linkLines';
import { canEdiShip } from './ediPermissions';
import { EDI_RAW_RETENTION_DAYS } from '@/lib/scm/edi/ediRetention';
import { EdiServiceError, type ActorContext } from './partnerService';
import { planAsn, toShipmentInput, toPartnerInput, type PlanAsnResult } from './outboundPlan';

const ALLOWED_SHIPMENT_STATUSES = ['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'];
const RETURNABLE_STATUSES = ['GENERATED', 'FAILED', 'GIVE_UP', 'PORTAL_EXPORTED'];

export interface GenerateAsnInput {
  shipmentId: string;
  plan_hash: string;
}

export interface GenerateAsnResult {
  doc_id: string;
  control_no: { isa: string; gs: string; st: string };
  preview_text: string;
}

export async function previewAsn(
  db: Firestore | any,
  actor: ActorContext,
  shipmentId: string,
  nowMs: number
): Promise<PlanAsnResult & { shipment_id: string; partner_id: string }> {
  if (!(await canEdiShip(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  const cc = actor.userData.company_code;
  const shipmentRef = db.collection('Companies').doc(cc).collection('Shipments').doc(shipmentId);
  const shipmentSnap = await shipmentRef.get();
  if (!shipmentSnap.exists) throw new EdiServiceError(404, 'SHIPMENT_NOT_FOUND');
  const shipment = { id: shipmentSnap.id, ...shipmentSnap.data() };

  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, shipment, actor.uid)) {
    throw new EdiServiceError(404, 'SHIPMENT_NOT_FOUND');
  }
  if (!ALLOWED_SHIPMENT_STATUSES.includes(shipment.status)) {
    throw new EdiServiceError(409, 'SHIPMENT_NOT_SHIPPED');
  }
  if (!shipment.client_id) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');

  const partnerQuery = db.collection('Companies').doc(cc).collection('EdiPartners').where('client_id', '==', shipment.client_id);
  const partnerSnap = await partnerQuery.get();
  const active = partnerSnap.docs ? partnerSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })).filter((p: any) => !p.archived_at) : [];
  if (active.length === 0) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const partner = active[0];
  if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  if (partner.status === 'PAUSED') throw new EdiServiceError(409, 'PARTNER_PAUSED');
  if (partner.status === 'SETUP') throw new EdiServiceError(409, 'EDI_PARTNER_NOT_LIVE');

  const mapSnap = await db.collection('Companies').doc(cc).collection('EdiPartners').doc(partner.id).collection('ItemMap').limit(5000).get();
  const mapEntries: EdiItemMapEntry[] = mapSnap.docs ? mapSnap.docs.map((d: any) => d.data()) : [];

  const plan = planAsn(shipment, partner, mapEntries, { nowMs });
  return { shipment_id: shipmentId, partner_id: partner.id, ...plan };
}

export async function generateAsn(
  db: Firestore | any,
  actor: ActorContext,
  body: GenerateAsnInput,
  idemKey: string,
  nowMs: number,
  retentionDays = EDI_RAW_RETENTION_DAYS
): Promise<GenerateAsnResult> {
  if (!(await canEdiShip(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  if (!validateIdempotencyKey(idemKey)) throw new EdiServiceError(400, 'INVALID_IDEMPOTENCY_KEY');
  const cc = actor.userData.company_code;
  const shipmentId = body.shipmentId;
  const docId = `OUT856_${shipmentId}`;

  return db.runTransaction(async (tx: any) => {
    const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(`edi-asn-${idemKey}`);
    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) return idemSnap.data().response;

    const shipmentRef = db.collection('Companies').doc(cc).collection('Shipments').doc(shipmentId);
    const shipmentSnap = await tx.get(shipmentRef);
    if (!shipmentSnap.exists) throw new EdiServiceError(404, 'SHIPMENT_NOT_FOUND');
    const shipment = { id: shipmentSnap.id, ...shipmentSnap.data() };

    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, shipment, actor.uid)) {
      throw new EdiServiceError(404, 'SHIPMENT_NOT_FOUND');
    }
    if (!ALLOWED_SHIPMENT_STATUSES.includes(shipment.status)) {
      throw new EdiServiceError(409, 'SHIPMENT_NOT_SHIPPED');
    }

    const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
    const docSnap = await tx.get(docRef);
    const rawPayloadRef = docRef.collection('Payload').doc('raw');
    const rawSnap = await tx.get(rawPayloadRef);

    if (docSnap.exists) {
      const existing = docSnap.data();
      if (existing.status === 'SENT') {
        throw new EdiServiceError(409, 'ASN_ALREADY_SENT', { doc_id: docId });
      }
      if (RETURNABLE_STATUSES.includes(existing.status)) {
        const text = rawSnap.exists ? rawSnap.data()?.text || '' : '';
        return { doc_id: docId, control_no: existing.control_no, preview_text: text.slice(0, 2000) };
      }
    }

    if (!shipment.client_id) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const pQuery = db.collection('Companies').doc(cc).collection('EdiPartners').where('client_id', '==', shipment.client_id);
    const pSnap = await tx.get(pQuery);
    const active = pSnap.docs ? pSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })).filter((p: any) => !p.archived_at) : [];
    if (active.length === 0) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = active[0];
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (partner.status === 'PAUSED') throw new EdiServiceError(409, 'PARTNER_PAUSED');
    if (partner.status === 'SETUP') throw new EdiServiceError(409, 'EDI_PARTNER_NOT_LIVE');

    const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partner.id);
    const mapSnap = await tx.get(partnerRef.collection('ItemMap').limit(5000));
    const mapEntries: EdiItemMapEntry[] = mapSnap.docs ? mapSnap.docs.map((d: any) => d.data()) : [];

    const plan = planAsn(shipment, partner, mapEntries, { nowMs });
    if (plan.plan_hash !== body.plan_hash) throw new EdiServiceError(409, 'PREVIEW_STALE');
    if (!plan.can_generate || plan.missing.length > 0) {
      throw new EdiServiceError(409, 'ASN_BLOCKED', { missing: plan.missing });
    }

    const cur = partner.counters || { isa: 0, gs: 0, st: 0 };
    const nextCounters = { isa: (cur.isa || 0) + 1, gs: (cur.gs || 0) + 1, st: (cur.st || 0) + 1 };
    const usageIndicator = partner.status === 'TEST' ? 'T' : 'P';
    const build = buildAsn856(toShipmentInput(shipment), toPartnerInput(partner), mapEntries, {
      controlNumbers: nextCounters,
      nowMs,
      usageIndicator,
    });
    if (!build.ok || !build.ediText) throw new EdiServiceError(500, 'BUILD_FAILED', { missing: build.missing });
    const envVal = validateX12Envelope(build.ediText);
    if (!envVal.ok) throw new EdiServiceError(500, 'ENVELOPE_INVALID');

    const bytes = Buffer.byteLength(build.ediText, 'utf8');
    const sha256 = crypto.createHash('sha256').update(build.ediText, 'utf8').digest('hex');
    const expiresAt = nowMs + retentionDays * 86400000;

    tx.update(partnerRef, { counters: nextCounters, updated_at: nowMs, updated_by: actor.uid });
    tx.set(docRef, {
      partner_id: partner.id, client_id: partner.client_id, direction: 'OUT', doc_type: '856',
      status: 'GENERATED', control_no: build.controlNumbers, shipment_id: shipmentId,
      shipment_no: shipment.shipment_no || shipment.id || '', sales_order_id: shipment.sales_order_id || null,
      payload_sha256: sha256, payload_bytes: bytes, raw_expires_at: expiresAt, raw_purged_at: null,
      source: 'GENERATED', branch_uid: shipment.branch_uid || null, attempts: 0,
      created_at: nowMs, created_by: actor.uid, updated_at: nowMs, updated_by: actor.uid,
    });
    tx.set(rawPayloadRef, { text: build.ediText, bytes, sha256 });
    tx.update(shipmentRef, {
      edi_856: { doc_id: docId, status: 'GENERATED', control_no: build.controlNumbers, at: nowMs },
      updated_at: nowMs,
    });
    const responsePayload: GenerateAsnResult = {
      doc_id: docId,
      control_no: build.controlNumbers as any,
      preview_text: build.ediText.slice(0, 2000),
    };
    tx.set(idemRef, {
      request_hash: hashRequestBody({ shipment_id: shipmentId, plan_hash: body.plan_hash }),
      response: responsePayload,
      created_at: nowMs,
      uid: actor.uid,
    });
    return responsePayload;
  });
}
