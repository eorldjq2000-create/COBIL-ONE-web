import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { canEdiSettings, canEdiView } from './ediPermissions';
import { EdiServiceError, type ActorContext } from './partnerService';
import type { EdiItemMapEntry } from '@/lib/scm/edi/linkLines';

export interface PutItemMapInput {
  item_id: string;
  uom?: string;
  active?: boolean;
}

export function validatePartnerSku(raw: string): string {
  let decoded = '';
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new EdiServiceError(400, 'INVALID_SKU');
  }
  const trimmed = decoded.trim();
  if (!trimmed || trimmed.length > 48) {
    throw new EdiServiceError(400, 'INVALID_SKU');
  }
  if (/[~*|^]/.test(trimmed) || /[\x00-\x1F\x7F]/.test(trimmed)) {
    throw new EdiServiceError(400, 'INVALID_SKU');
  }
  return trimmed;
}

export async function listItemMap(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string
): Promise<{ item_map: EdiItemMapEntry[] }> {
  const cc = actor.userData.company_code;
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);
  const pSnap = await partnerRef.get();
  if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const pData = pSnap.data();
  if (!pData || pData.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, pData, actor.uid)) {
    throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  }
  if (!(await canEdiView(actor, db))) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

  const snap = await partnerRef.collection('ItemMap').limit(5000).get();
  const docs: EdiItemMapEntry[] = [];
  if (snap.docs) {
    for (const d of snap.docs) {
      docs.push(d.data() as EdiItemMapEntry);
    }
  }
  return { item_map: docs };
}

export async function putItemMapLine(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string,
  partnerSkuRaw: string,
  input: PutItemMapInput,
  nowMs: number
): Promise<{ status: 200 | 201; body: EdiItemMapEntry }> {
  if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  const partnerSku = validatePartnerSku(partnerSkuRaw);
  if (!input || !input.item_id || typeof input.item_id !== 'string') {
    throw new EdiServiceError(400, 'INVALID_INPUT');
  }

  const cc = actor.userData.company_code;
  const companyItems = await listCompanyItems(db, cc);
  const matchedItem = companyItems.find((it) => it.id === input.item_id);
  if (!matchedItem) throw new EdiServiceError(404, 'ITEM_NOT_FOUND');
  const skuCode = String(matchedItem.data.sku_code || '');

  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);
  const itemMapRef = partnerRef.collection('ItemMap').doc(encodeURIComponent(partnerSku));

  return db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const pData = pSnap.data();
    if (!pData || pData.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, pData, actor.uid)) {
      throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    }

    const mapSnap = await tx.get(itemMapRef);
    const currentCount = Number(pData.itemmap_count) || 0;
    const isNew = !mapSnap.exists;
    if (isNew && currentCount >= 5000) {
      throw new EdiServiceError(409, 'ITEMMAP_LIMIT');
    }

    const entry: EdiItemMapEntry = {
      partner_sku: partnerSku,
      item_id: input.item_id,
      sku_code: skuCode,
      uom: input.uom ? String(input.uom).trim() : 'EA',
      active: input.active !== undefined ? Boolean(input.active) : true,
    };
    const toSave = {
      ...entry,
      updated_at: nowMs,
      updated_by: actor.uid,
    };

    tx.set(itemMapRef, toSave);
    if (isNew) {
      tx.update(partnerRef, { itemmap_count: currentCount + 1, updated_at: nowMs, updated_by: actor.uid });
    }
    return { status: isNew ? 201 : 200, body: entry };
  });
}

export async function deleteItemMapLine(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string,
  partnerSkuRaw: string,
  nowMs: number
): Promise<{ ok: true }> {
  if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  const partnerSku = validatePartnerSku(partnerSkuRaw);
  const cc = actor.userData.company_code;
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);
  const itemMapRef = partnerRef.collection('ItemMap').doc(encodeURIComponent(partnerSku));

  return db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const pData = pSnap.data();
    if (!pData || pData.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(actor.userData, switchOn, pData, actor.uid)) {
      throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    }

    const mapSnap = await tx.get(itemMapRef);
    if (!mapSnap.exists) throw new EdiServiceError(404, 'ITEM_NOT_FOUND');

    const currentCount = Number(pData.itemmap_count) || 0;
    tx.delete(itemMapRef);
    tx.update(partnerRef, {
      itemmap_count: Math.max(0, currentCount - 1),
      updated_at: nowMs,
      updated_by: actor.uid,
    });
    return { ok: true };
  });
}
