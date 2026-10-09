import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { canSeeDoc, branchScope } from '@/lib/branch/branchScope';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { linkLines, type EdiItemMapEntry } from '@/lib/scm/edi/linkLines';
import { canEdiConfirm, canEdiView } from './ediPermissions';
import { EdiServiceError, type ActorContext } from './partnerService';

export interface ListDocumentsOptions {
  direction?: string;
  status?: string | string[];
  partner_id?: string;
  cursor?: string;
}

export function projectEdiDocument(d: any) {
  return {
    doc_id: d.doc_id || d.id, partner_id: d.partner_id, client_id: d.client_id,
    direction: d.direction, doc_type: d.doc_type, status: d.status,
    po_number: d.po_number || null, control_no: d.control_no || null,
    parsed: d.parsed || null, errors: d.errors || null,
    resent_variants: d.resent_variants || [], source: d.source,
    branch_uid: d.branch_uid ?? null, raw_expires_at: d.raw_expires_at ?? null,
    raw_purged_at: d.raw_purged_at ?? null, created_at: d.created_at,
    created_by: d.created_by, updated_at: d.updated_at, reject_reason: d.reject_reason ?? null,
  };
}

export async function listDocuments(
  db: Firestore | any,
  actor: ActorContext,
  options: ListDocumentsOptions
): Promise<{ documents: any[]; next_cursor: string | null }> {
  if (!(await canEdiView(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

  const hasDir = Boolean(options.direction);
  const statusRaw = options.status;
  const hasStatus = Boolean(Array.isArray(statusRaw) ? statusRaw.length > 0 : statusRaw && statusRaw.trim().length > 0);
  const hasPartner = Boolean(options.partner_id && options.partner_id.trim().length > 0);

  const isValid = (hasDir && !hasStatus && !hasPartner) || (hasDir && hasStatus && !hasPartner) ||
    (hasDir && !hasStatus && hasPartner) || (!hasDir && hasStatus && !hasPartner) || (!hasDir && hasStatus && hasPartner);
  if (!isValid) throw new EdiServiceError(400, 'FILTER_NOT_SUPPORTED');

  const cc = actor.userData.company_code;
  const collRef = db.collection('Companies').doc(cc).collection('EdiDocuments');
  let q = collRef;

  if (hasDir) q = q.where('direction', '==', options.direction);
  if (hasStatus) {
    if (Array.isArray(statusRaw)) {
      q = statusRaw.length === 1 ? q.where('status', '==', statusRaw[0]) : q.where('status', 'in', statusRaw);
    } else if (typeof statusRaw === 'string' && statusRaw.includes(',')) {
      const list = statusRaw.split(',').map((s) => s.trim()).filter(Boolean);
      q = list.length === 1 ? q.where('status', '==', list[0]) : q.where('status', 'in', list);
    } else if (typeof statusRaw === 'string') {
      q = q.where('status', '==', statusRaw.trim());
    }
  }
  if (hasPartner) q = q.where('partner_id', '==', options.partner_id!.trim());
  q = q.orderBy('created_at', 'desc');

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  const pageSize = 50;
  let currentCursor = options.cursor;
  const collected: any[] = [];
  let nextCursor: string | null = null;
  const maxFetches = switchOn ? 5 : 1;

  for (let i = 0; i < maxFetches; i++) {
    let subQ = q.limit(pageSize);
    if (currentCursor) {
      const cursorSnap = await collRef.doc(currentCursor).get();
      if (cursorSnap.exists) subQ = subQ.startAfter(cursorSnap);
    }
    const snap = await subQ.get();
    const rawDocs: any[] = [];
    if (snap.docs) {
      for (const d of snap.docs) rawDocs.push({ doc_id: d.id, ...d.data() });
    }
    if (rawDocs.length === 0) break;
    currentCursor = rawDocs[rawDocs.length - 1].doc_id;

    const visible = switchOn ? filterByScope(rawDocs, scope) : rawDocs;
    for (const d of visible) {
      collected.push(projectEdiDocument(d));
      if (collected.length === pageSize) {
        nextCursor = d.doc_id;
        break;
      }
    }
    if (collected.length >= pageSize || rawDocs.length < pageSize) break;
  }
  return { documents: collected, next_cursor: nextCursor };
}

export async function getDocument(db: Firestore | any, actor: ActorContext, id: string): Promise<{ document: any }> {
  if (!(await canEdiView(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  const cc = actor.userData.company_code;
  const snap = await db.collection('Companies').doc(cc).collection('EdiDocuments').doc(id).get();
  if (!snap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  const data = snap.data();
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, data, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  return { document: projectEdiDocument({ doc_id: snap.id, ...data }) };
}

export async function relinkDocument(
  db: Firestore | any,
  actor: ActorContext,
  id: string,
  nowMs: number
): Promise<{ doc_id: string; status: string; unmapped_count: number; lines: any[] }> {
  if (!(await canEdiConfirm(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  const cc = actor.userData.company_code;
  const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  const data = snap.data();
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, data, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
  if (data.status !== 'DRAFTED' && data.status !== 'PARSED') throw new EdiServiceError(409, 'INVALID_STATUS');

  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(data.partner_id);
  const itemMapSnap = await partnerRef.collection('ItemMap').limit(5000).get();
  const itemMapEntries: EdiItemMapEntry[] = [];
  if (itemMapSnap.docs) {
    for (const d of itemMapSnap.docs) itemMapEntries.push(d.data() as EdiItemMapEntry);
  }
  const companyItems = await listCompanyItems(db, cc);
  const rawLines = data.parsed?.lines || [];
  const linked = linkLines(rawLines, itemMapEntries, companyItems);
  const unmappedCount = linked.filter((l) => l.match !== 'OK').length;
  const newStatus = unmappedCount === 0 ? 'DRAFTED' : 'PARSED';

  await docRef.update({ 'parsed.lines': linked, status: newStatus, updated_at: nowMs, updated_by: actor.uid });
  return { doc_id: id, status: newStatus, unmapped_count: unmappedCount, lines: linked };
}

export async function rejectDocument(
  db: Firestore | any,
  actor: ActorContext,
  id: string,
  reason: string,
  nowMs: number
): Promise<{ doc_id: string; status: string }> {
  if (!(await canEdiConfirm(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 200) {
    throw new EdiServiceError(400, 'INVALID_REASON');
  }
  const cc = actor.userData.company_code;
  const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(id);

  return db.runTransaction(async (tx: any) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    const data = snap.data();
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, data, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    if (data.status !== 'DRAFTED' && data.status !== 'PARSED' && data.status !== 'PARSE_FAILED') {
      throw new EdiServiceError(409, 'INVALID_STATUS');
    }
    tx.update(docRef, {
      status: 'REJECTED', reject_reason: reason.trim(), rejected_by: actor.uid,
      rejected_at: nowMs, updated_at: nowMs, updated_by: actor.uid,
    });
    return { doc_id: id, status: 'REJECTED' };
  });
}

export async function reopenDocument(
  db: Firestore | any,
  actor: ActorContext,
  id: string,
  nowMs: number
): Promise<{ doc_id: string; status: string }> {
  if (!(await canEdiConfirm(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  const cc = actor.userData.company_code;
  const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(id);

  return db.runTransaction(async (tx: any) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    const data = snap.data();
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, data, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    if (data.status !== 'REJECTED') throw new EdiServiceError(409, 'INVALID_STATUS');

    const hasErrors = (data.errors && data.errors.length > 0) || id.startsWith('IN850ERR_');
    const nextStatus = hasErrors ? 'PARSE_FAILED' : 'DRAFTED';
    tx.update(docRef, {
      status: nextStatus, reject_reason: null, rejected_by: null,
      rejected_at: null, updated_at: nowMs, updated_by: actor.uid,
    });
    return { doc_id: id, status: nextStatus };
  });
}
