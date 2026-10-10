import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { parseX12_850, computeInbound850DocId } from '@/lib/scm/edi/x12Parse';
import { linkLines, type EdiItemMapEntry } from '@/lib/scm/edi/linkLines';
import { canEdiConfirm } from './ediPermissions';
import { EDI_RAW_RETENTION_DAYS } from '@/lib/scm/edi/ediRetention';
import { EdiServiceError, type ActorContext } from './partnerService';

export interface UploadInbound850Options {
  partnerId: string;
  buffer: Buffer | Uint8Array;
  nowMs: number;
  retentionDays?: number;
}

export interface InboundDocumentResult {
  doc_id: string;
  po_number: string;
  status: string;
  unmapped_count: number;
  duplicate?: boolean;
}

export interface UploadInboundResult {
  status: 200 | 201;
  documents: InboundDocumentResult[];
}

export async function uploadInbound850(
  db: Firestore | any,
  actor: ActorContext,
  options: UploadInbound850Options
): Promise<UploadInboundResult> {
  const { partnerId, buffer, nowMs } = options;
  const retentionDays = options.retentionDays ?? EDI_RAW_RETENTION_DAYS;
  const cc = actor.userData.company_code;

  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);
  const pSnap = await partnerRef.get();
  if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const partner = pSnap.data();
  if (!partner || partner.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');

  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) {
    throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  }
  if (!(await canEdiConfirm(actor, db))) {
    throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  }

  if (!buffer || buffer.length === 0) throw new EdiServiceError(400, 'EMPTY_FILE');
  if (buffer.length > 819200) throw new EdiServiceError(400, 'PAYLOAD_TOO_LARGE');

  let text = '';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new EdiServiceError(400, 'INVALID_ENCODING');
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const parseRes = parseX12_850(text, {
    receiverId: partner.sender_id,
    senderId: partner.receiver_id,
    partnerId,
    mapping: partner.mapping,
  });

  if (!parseRes.ok) {
    const errCode = parseRes.error?.code || 'PARSE_FAILED';
    if (errCode === 'RECEIVER_MISMATCH' || errCode === 'SENDER_MISMATCH') {
      throw new EdiServiceError(409, errCode);
    }
    if (errCode === 'NOT_X12' || errCode === 'PAYLOAD_TOO_LARGE' || errCode === 'INVALID_ENCODING') {
      throw new EdiServiceError(400, errCode);
    }

    const stIdx = parseRes.error?.st_index || 0;
    const errDocId = computeInbound850DocId(partnerId, '', text, stIdx);
    const errDocRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(errDocId);
    const payloadRef = errDocRef.collection('Payload').doc('raw');

    const cleanErr: Record<string, unknown> = { code: errCode };
    if (parseRes.error?.segment) cleanErr.segment = parseRes.error.segment;
    if (parseRes.error?.position !== undefined) cleanErr.position = parseRes.error.position;
    const cleanErrors = [cleanErr];

    const branchUid = partner.default_branch_uid ?? (actor.userData.branch_uid as string | null) ?? null;
    await db.runTransaction(async (tx: any) => {
      const snap = await tx.get(errDocRef);
      if (!snap.exists) {
        tx.set(errDocRef, {
          partner_id: partnerId, client_id: partner.client_id || '', direction: 'IN', doc_type: '850',
          status: 'PARSE_FAILED', errors: cleanErrors, payload_sha256: sha256, payload_bytes: buffer.length,
          source: 'UPLOAD', branch_uid: branchUid, raw_expires_at: nowMs + retentionDays * 86400000,
          created_at: nowMs, created_by: actor.uid, updated_at: nowMs,
        });
        tx.set(payloadRef, { text, bytes: buffer.length, sha256 });
      }
    });
    throw new EdiServiceError(422, 'PARSE_FAILED', { errors: cleanErrors });
  }

  const parsedDocs = parseRes.docs || [];
  const itemMapSnap = await partnerRef.collection('ItemMap').limit(5000).get();
  const itemMapEntries: EdiItemMapEntry[] = [];
  if (itemMapSnap.docs) {
    for (const d of itemMapSnap.docs) itemMapEntries.push(d.data() as EdiItemMapEntry);
  }
  const companyItems = await listCompanyItems(db, cc);
  const defaultBranch = partner.default_branch_uid ?? (actor.userData.branch_uid as string | null) ?? null;

  const items = parsedDocs.map((doc) => {
    const rawLines = doc.lines.map((l) => ({ ...l, unit_price: l.unit_price ?? 0 }));
    const linked = linkLines(rawLines, itemMapEntries, companyItems);
    const unmappedCount = linked.filter((l) => l.match !== 'OK').length;
    const docStatus = unmappedCount === 0 ? 'DRAFTED' : 'PARSED';
    const docId = computeInbound850DocId(partnerId, doc.po_number, text, doc.st_index);
    const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
    const payloadRef = docRef.collection('Payload').doc('raw');
    return { doc, linked, unmappedCount, docStatus, docId, docRef, payloadRef };
  });

  const { results, hasDiffSha } = await db.runTransaction(async (tx: any) => {
    const snaps: any[] = [];
    for (const it of items) snaps.push(await tx.get(it.docRef));

    const docResults: InboundDocumentResult[] = [];
    let diffFound = false;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const snap = snaps[i];

      if (!snap.exists) {
        tx.set(it.docRef, {
          partner_id: partnerId, client_id: partner.client_id || '', direction: 'IN', doc_type: '850',
          status: it.docStatus, po_number: it.doc.po_number, control_no: it.doc.control_no,
          parsed: {
            po_date: it.doc.po_date || null, ship_to: it.doc.ship_to || null,
            delivery_date: it.doc.delivery_date || null, lines: it.linked,
          },
          payload_sha256: sha256, payload_bytes: buffer.length, source: 'UPLOAD',
          branch_uid: defaultBranch, raw_expires_at: nowMs + retentionDays * 86400000,
          created_at: nowMs, created_by: actor.uid, updated_at: nowMs, resent_variants: [],
        });
        tx.set(it.payloadRef, { text, bytes: buffer.length, sha256 });
        docResults.push({
          doc_id: it.docId, po_number: it.doc.po_number, status: it.docStatus, unmapped_count: it.unmappedCount,
        });
      } else {
        const existing = snap.data();
        if (existing.payload_sha256 === sha256) {
          docResults.push({
            doc_id: it.docId, po_number: it.doc.po_number, status: existing.status,
            unmapped_count: it.unmappedCount, duplicate: true,
          });
        } else {
          diffFound = true;
          const variants = Array.isArray(existing.resent_variants) ? existing.resent_variants : [];
          const updated = [...variants, { sha256, at: nowMs }].slice(-20);
          tx.update(it.docRef, { resent_variants: updated, updated_at: nowMs });
          docResults.push({
            doc_id: it.docId, po_number: it.doc.po_number, status: 'PO_RESENT_DIFFERENT', unmapped_count: 0,
          });
        }
      }
    }

    return { results: docResults, hasDiffSha: diffFound };
  });

  if (hasDiffSha) {
    throw new EdiServiceError(409, 'PO_RESENT_DIFFERENT', { documents: results });
  }

  const allDup = results.length > 0 && results.every((r: InboundDocumentResult) => r.duplicate);
  return { status: allDup ? 200 : 201, documents: results };
}
