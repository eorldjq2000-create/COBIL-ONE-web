import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import ExcelJS from 'exceljs';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { listCompanyItems, type CompanyItem } from '@/lib/inventory/companyItems';
import { validateIdempotencyKey } from '@/lib/qms/inspectionService';
import { canEdiSettings } from './ediPermissions';
import { EdiServiceError, type ActorContext } from './partnerService';

export interface ImportRowResult {
  partner_sku: string;
  sku_code: string;
  uom: string;
  status: 'NEW' | 'UPDATE' | 'ERROR';
  item_id?: string;
  reason?: 'DUP_IN_FILE' | 'EMPTY' | 'ITEM_NOT_FOUND' | 'INVALID_SKU';
  note?: 'MULTIPLE_WAREHOUSES';
}

export interface PreviewResult {
  rows: ImportRowResult[];
  total: number;
  valid_count: number;
  error_count: number;
}

export async function previewImport(
  buf: Buffer,
  items: CompanyItem[],
  existingSkus?: Set<string>
): Promise<PreviewResult> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buf as any);
  } catch {
    throw new EdiServiceError(400, 'INVALID_EXCEL');
  }
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new EdiServiceError(400, 'INVALID_EXCEL');

  let skuCol = 1, codeCol = 2, uomCol = 3;
  worksheet.getRow(1).eachCell((cell, col) => {
    const val = String(cell.value || '').replace(/\s+/g, '');
    if (val.includes('거래처품번') || val === 'partner_sku') skuCol = col;
    else if (val.includes('우리품목코드') || val.includes('품목코드') || val === 'sku_code') codeCol = col;
    else if (val.includes('단위') || val === 'uom') uomCol = col;
  });

  const seenSkus = new Set<string>();
  const rows: ImportRowResult[] = [];

  for (let r = 2; r <= worksheet.rowCount; r++) {
    const row = worksheet.getRow(r);
    const rawSku = (row.getCell(skuCol).text || String(row.getCell(skuCol).value || '')).trim();
    const rawCode = (row.getCell(codeCol).text || String(row.getCell(codeCol).value || '')).trim();
    const rawUom = (row.getCell(uomCol).text || String(row.getCell(uomCol).value || '')).trim();

    if (!rawSku && !rawCode && !rawUom) continue;

    if (!rawSku || !rawCode) {
      rows.push({ partner_sku: rawSku, sku_code: rawCode, uom: rawUom || 'EA', status: 'ERROR', reason: 'EMPTY' });
      continue;
    }
    if (rawSku.length > 48 || /[~*|^]/.test(rawSku) || /[\x00-\x1F\x7F]/.test(rawSku)) {
      rows.push({ partner_sku: rawSku, sku_code: rawCode, uom: rawUom || 'EA', status: 'ERROR', reason: 'INVALID_SKU' });
      continue;
    }
    if (seenSkus.has(rawSku)) {
      rows.push({ partner_sku: rawSku, sku_code: rawCode, uom: rawUom || 'EA', status: 'ERROR', reason: 'DUP_IN_FILE' });
      continue;
    }
    seenSkus.add(rawSku);

    const matches = items.filter((it) => String(it.data.sku_code || '').trim() === rawCode);
    if (matches.length === 0) {
      rows.push({ partner_sku: rawSku, sku_code: rawCode, uom: rawUom || 'EA', status: 'ERROR', reason: 'ITEM_NOT_FOUND' });
      continue;
    }

    matches.sort((a, b) => (a.listId !== b.listId ? a.listId.localeCompare(b.listId) : a.id.localeCompare(b.id)));
    const target = matches[0];
    const note = matches.length >= 2 ? ('MULTIPLE_WAREHOUSES' as const) : undefined;
    // ponytail: 품목 마스터 단일 id 가 생기면 그걸로

    const isUpdate = existingSkus ? existingSkus.has(rawSku) : false;
    rows.push({
      partner_sku: rawSku,
      sku_code: rawCode,
      uom: rawUom || 'EA',
      status: isUpdate ? 'UPDATE' : 'NEW',
      item_id: target.id,
      note,
    });
  }

  if (rows.length > 5000) throw new EdiServiceError(400, 'TOO_MANY_ROWS');
  const errorCount = rows.filter((r) => r.status === 'ERROR').length;
  return { rows, total: rows.length, valid_count: rows.length - errorCount, error_count: errorCount };
}

export async function commitImport(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string,
  buf: Buffer,
  idemKey: string,
  nowMs: number
): Promise<{ status: 200; body: { created: number; updated: number; errors: number } }> {
  if (!idemKey || !validateIdempotencyKey(idemKey)) throw new EdiServiceError(400, 'INVALID_IDEMPOTENCY_KEY');
  if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

  const cc = actor.userData.company_code;
  const reqHash = `${crypto.createHash('sha256').update(buf).digest('hex')}:${partnerId}`;
  const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(`edi-itemmap-${partnerId}-${idemKey}`);
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);

  const items = await listCompanyItems(db, cc);
  const preview = await previewImport(buf, items);
  const validRows = preview.rows.filter((r) => r.status === 'NEW' || r.status === 'UPDATE');

  const allRefs = validRows.map((r) => partnerRef.collection('ItemMap').doc(encodeURIComponent(r.partner_sku)));
  let existingCount = 0;
  for (let i = 0; i < allRefs.length; i += 500) {
    const snaps = await db.getAll(...allRefs.slice(i, i + 500));
    for (const s of snaps) if (s.exists) existingCount++;
  }
  const fileNewCount = validRows.length - existingCount;

  const txRes = await db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const pData = pSnap.data();
    if (!pData || pData.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, pData, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');

    const currentCount = Number(pData.itemmap_count) || 0;
    if (currentCount + fileNewCount > 5000) throw new EdiServiceError(409, 'ITEMMAP_LIMIT');

    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) {
      const d = idemSnap.data();
      if (d.request_hash !== reqHash) throw new EdiServiceError(409, 'IDEMPOTENCY_KEY_REUSED');
      if (d.status === 'DONE') return { isDone: true, result: d.result };
      if (d.status === 'IN_PROGRESS') {
        if (d.lease_until > nowMs) throw new EdiServiceError(409, 'IMPORT_IN_PROGRESS');
        tx.update(idemRef, { lease_until: nowMs + 120_000, updated_at: nowMs });
        return { isDone: false, initialNewCount: d.initial_new_count ?? fileNewCount };
      }
    } else {
      tx.set(idemRef, {
        request_hash: reqHash,
        status: 'IN_PROGRESS',
        lease_until: nowMs + 120_000,
        initial_new_count: fileNewCount,
        created_at: nowMs,
        updated_at: nowMs,
        actor_uid: actor.uid,
      });
    }
    return { isDone: false, initialNewCount: fileNewCount };
  });

  if (txRes.isDone) return { status: 200, body: txRes.result };

  const CHUNK_SIZE = 400;
  for (let i = 0; i < validRows.length; i += CHUNK_SIZE) {
    const chunk = validRows.slice(i, i + CHUNK_SIZE);
    const chunkRefs = chunk.map((r) => partnerRef.collection('ItemMap').doc(encodeURIComponent(r.partner_sku)));
    const snaps = await db.getAll(...chunkRefs);
    let chunkNew = 0;
    for (const s of snaps) if (!s.exists) chunkNew++;

    const batch = db.batch();
    for (const row of chunk) {
      batch.set(partnerRef.collection('ItemMap').doc(encodeURIComponent(row.partner_sku)), {
        partner_sku: row.partner_sku,
        item_id: row.item_id,
        sku_code: row.sku_code,
        uom: row.uom || 'EA',
        active: true,
        updated_at: nowMs,
        updated_by: actor.uid,
      });
    }
    batch.update(partnerRef, { itemmap_count: FieldValue.increment(chunkNew), updated_at: nowMs, updated_by: actor.uid });
    batch.update(idemRef, { lease_until: nowMs + 120_000, updated_at: nowMs });
    await batch.commit();
  }

  const result = { created: txRes.initialNewCount, updated: validRows.length - txRes.initialNewCount, errors: preview.error_count };
  const finalBatch = db.batch();
  finalBatch.update(idemRef, { status: 'DONE', lease_until: null, result, updated_at: nowMs });
  await finalBatch.commit();

  return { status: 200, body: result };
}
