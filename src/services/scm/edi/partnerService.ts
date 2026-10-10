import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { canSeeDoc, branchScope } from '@/lib/branch/branchScope';
import { docBranchUid } from '@/lib/branch/docBranch';
import { hashRequestBody, validateIdempotencyKey } from '@/lib/qms/inspectionService';
import { nextPartnerStatus } from '@/lib/scm/edi/partnerStatus';
import { resolveEdiMapping } from '@/lib/scm/edi/ediMapping';
import { canEdiSettings, canEdiView } from './ediPermissions';
import { CreatePartnerInput, UpdatePartnerInput, PartnerInputError } from './partnerInput';

export class EdiServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;
  constructor(status: number, code: string, details?: Record<string, unknown>) {
    super(code);
    this.name = 'EdiServiceError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ActorContext {
  uid: string;
  userData: {
    company_code: string;
    role?: string;
    branch_uid?: unknown;
    rank?: unknown;
    allowed_branch_uids?: unknown;
    custom_permissions?: Record<string, unknown> | null;
    [key: string]: unknown;
  };
}

function projectPartner(d: any): any {
  const sftp = d.sftp ? {
    host: d.sftp.host, port: d.sftp.port, user: d.sftp.user,
    path_in: d.sftp.path_in, path_out: d.sftp.path_out, host_key_sha256: d.sftp.host_key_sha256,
  } : null;
  return {
    partner_id: d.id || d.partner_id, client_id: d.client_id, client_name: d.client_name,
    transport: d.transport, sender_id: d.sender_id, receiver_id: d.receiver_id,
    format: d.format, require_lot: d.require_lot ?? false, default_branch_uid: d.default_branch_uid ?? null,
    mapping: d.mapping, mapping_version: d.mapping_version || 1, carrier_map: d.carrier_map || {},
    sftp, van: d.van || null, status: d.status,
    setup_fee: d.setup_fee ? { amount: d.setup_fee.amount ?? null, state: d.setup_fee.state } : null,
    counters: d.counters,
    last_test: d.last_test || null, has_secret: Boolean(d.has_secret), archived_at: d.archived_at ?? null,
    branch_uid: d.branch_uid, rev: d.rev, created_at: d.created_at, created_by: d.created_by,
    updated_at: d.updated_at, updated_by: d.updated_by,
  };
}

export async function createPartner(
  db: Firestore | any,
  actor: ActorContext,
  body: CreatePartnerInput,
  idemKey: string,
  nowMs: number
): Promise<{ status: 200 | 201; body: { partner_id: string } }> {
  if (!idemKey || !validateIdempotencyKey(idemKey)) throw new EdiServiceError(400, 'INVALID_IDEMPOTENCY_KEY');
  const cc = actor.userData.company_code;
  const bodyHash = hashRequestBody(body);
  const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(`edi-partner-${idemKey}`);
  const clientRef = db.collection('Companies').doc(cc).collection('Clients').doc(body.client_id);
  const partnersColl = db.collection('Companies').doc(cc).collection('EdiPartners');
  const existingQuery = partnersColl.where('client_id', '==', body.client_id).where('archived_at', '==', null).limit(1);

  return db.runTransaction(async (tx: any) => {
    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) {
      const d = idemSnap.data();
      if (d.request_hash === bodyHash) return { status: 200, body: d.response };
      throw new EdiServiceError(409, 'IDEMPOTENCY_KEY_REUSED');
    }
    const clientSnap = await tx.get(clientRef);
    if (!clientSnap.exists) throw new EdiServiceError(404, 'CLIENT_NOT_FOUND');
    const cData = clientSnap.data();
    if (cData.is_deleted === true || cData.status === 'DELETED' || cData.status === 'INACTIVE' || (cData.company_code && cData.company_code !== cc)) {
      throw new EdiServiceError(404, 'CLIENT_NOT_FOUND');
    }
    const existingSnap = await tx.get(existingQuery);
    if (existingSnap.docs && existingSnap.docs.length > 0) throw new EdiServiceError(409, 'PARTNER_EXISTS');

    const partnerRef = partnersColl.doc();
    const branchUid = docBranchUid({ actor: actor.userData, source: cData });
    const newPartner = {
      partner_id: partnerRef.id, client_id: body.client_id, client_name: cData.client_name || cData.name || '',
      transport: body.transport, sender_id: body.sender_id, receiver_id: body.receiver_id, format: body.format,
      require_lot: body.require_lot ?? false, default_branch_uid: body.default_branch_uid ?? null,
      mapping: resolveEdiMapping(body.format, body.mapping), mapping_version: 1, carrier_map: body.carrier_map || {},
      sftp: body.transport === 'SFTP' ? body.sftp : null, van: body.transport === 'VAN' ? body.van : null,
      status: 'SETUP', setup_fee: { state: 'UNBILLED', note: '', changed_at: nowMs, changed_by: 'system' },
      counters: { isa: 0, gs: 0, st: 0 }, has_secret: false, archived_at: null, branch_uid: branchUid, rev: 1,
      created_at: nowMs, created_by: actor.uid, updated_at: nowMs, updated_by: actor.uid,
    };
    tx.set(partnerRef, newPartner);
    tx.set(idemRef, { request_hash: bodyHash, response: { partner_id: partnerRef.id }, created_at: nowMs, uid: actor.uid });
    return { status: 201, body: { partner_id: partnerRef.id } };
  });
}

export async function updatePartner(
  db: Firestore | any,
  actor: ActorContext,
  id: string,
  body: UpdatePartnerInput,
  nowMs: number
): Promise<{ rev: number }> {
  const cc = actor.userData.company_code;
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(id);

  return db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = pSnap.data();
    if (partner.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
    if (body.rev !== partner.rev) throw new EdiServiceError(409, 'REV_CONFLICT', { rev: partner.rev });

    let nextStatus = partner.status;
    if (body.action) nextStatus = nextPartnerStatus(partner, body.action);
    const transport = body.transport ?? partner.transport;
    if (transport === 'SFTP' && !body.sftp && !partner.sftp) throw new PartnerInputError('INVALID_INPUT', 'sftp');

    const updates: Record<string, unknown> = { rev: partner.rev + 1, updated_at: nowMs, updated_by: actor.uid };
    if (body.action) updates.status = nextStatus;
    if (body.transport) updates.transport = body.transport;
    if (body.sender_id) updates.sender_id = body.sender_id;
    if (body.receiver_id) updates.receiver_id = body.receiver_id;
    if (body.format) updates.format = body.format;
    if (body.require_lot !== undefined) updates.require_lot = body.require_lot;
    if (body.default_branch_uid !== undefined) updates.default_branch_uid = body.default_branch_uid;
    if (body.carrier_map !== undefined) updates.carrier_map = body.carrier_map;
    if (body.sftp !== undefined) updates.sftp = body.sftp;
    if (body.van !== undefined) updates.van = body.van;
    if (body.mapping !== undefined) {
      updates.mapping = body.mapping;
      if (JSON.stringify(body.mapping) !== JSON.stringify(partner.mapping)) {
        updates.mapping_version = (partner.mapping_version || 1) + 1;
      }
    }
    tx.update(partnerRef, updates);
    return { rev: updates.rev as number };
  });
}

export async function archivePartner(
  db: Firestore | any,
  actor: ActorContext,
  id: string,
  rev: number,
  nowMs: number
): Promise<{ rev: number }> {
  const cc = actor.userData.company_code;
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(id);

  return db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = pSnap.data();
    if (partner.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
    if (rev !== partner.rev) throw new EdiServiceError(409, 'REV_CONFLICT', { rev: partner.rev });
    if (partner.status === 'LIVE') throw new EdiServiceError(409, 'PARTNER_LIVE');

    const newRev = partner.rev + 1;
    tx.update(partnerRef, { archived_at: nowMs, rev: newRev, updated_at: nowMs, updated_by: actor.uid });
    return { rev: newRev };
  });
}

export async function listPartners(db: Firestore | any, actor: ActorContext): Promise<{ partners: any[] }> {
  const cc = actor.userData.company_code;
  const snap = await db.collection('Companies').doc(cc).collection('EdiPartners').where('archived_at', '==', null).limit(500).get();
  const docs = (snap.docs && Array.isArray(snap.docs)) ? snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) : [];
  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  return { partners: filterByScope(docs, scope).map(projectPartner) };
}

export async function getPartner(db: Firestore | any, actor: ActorContext, id: string): Promise<{ partner: any }> {
  const cc = actor.userData.company_code;
  const snap = await db.collection('Companies').doc(cc).collection('EdiPartners').doc(id).get();
  if (!snap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const data = snap.data();
  if (data.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, data, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  if (!(await canEdiView(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  return { partner: projectPartner({ id: snap.id, ...data }) };
}
