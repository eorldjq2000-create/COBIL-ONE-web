import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { ImportShipment, ImportLineItem, ImportShipmentStatus } from '@/lib/trade/imports/types';
import { assertValidImportTransition } from '@/lib/trade/imports/statusTransition';
import { allocateLandedCost } from '@/lib/trade/imports/landedCost';

export interface CreateImportShipmentInput {
  po_ids?: string[];
  supplier_id: string;
  supplier_name: string;
  currency?: string;
  fx_rate_at_po: number;
  bl_no?: string;
  carrier?: string;
  departure_date?: string;
  eta?: string;
  trade_doc_ids?: string[];
  lines: ImportLineItem[];
  allocation_method?: 'VALUE' | 'QTY' | 'WEIGHT';
  branch_uid?: string | null;
}

export function generateShipmentNo(): string {
  const now = new Date();
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `IM-${ymd}-${rand}`;
}

export async function createImportShipment(
  company_code: string,
  input: CreateImportShipmentInput,
  uid: string
): Promise<ImportShipment> {
  const db = getFirestore();
  const collRef = db.collection('Companies').doc(company_code).collection('ImportShipments');
  const docRef = collRef.doc();

  const fxRate = input.fx_rate_at_po;
  const currency = input.currency || 'USD';
  const method = input.allocation_method || 'VALUE';

  const allocated = allocateLandedCost(input.lines, 0, method, { fx_rate: fxRate });

  const data: ImportShipment = {
    id: docRef.id,
    shipment_no: generateShipmentNo(),
    po_ids: input.po_ids || [],
    supplier_id: input.supplier_id,
    supplier_name: input.supplier_name,
    currency,
    fx_rate_at_po: fxRate,
    bl_no: input.bl_no || '',
    carrier: input.carrier || '',
    departure_date: input.departure_date || '',
    eta: input.eta || '',
    trade_doc_ids: input.trade_doc_ids || [],
    lines: allocated.lines,
    costs: [],
    allocation_method: method,
    status: 'ORDERED',
    created_at: FieldValue.serverTimestamp(),
    created_by: uid,
    branch_uid: input.branch_uid || null,
  };

  await docRef.set(data);
  return data;
}

export async function getImportShipment(
  company_code: string,
  id: string
): Promise<ImportShipment | null> {
  const db = getFirestore();
  const snap = await db.collection('Companies').doc(company_code).collection('ImportShipments').doc(id).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as ImportShipment;
}

export interface ListImportsFilter {
  status?: ImportShipmentStatus;
  supplier_id?: string;
  limit?: number;
}

export async function listImportShipments(
  company_code: string,
  filter: ListImportsFilter = {}
): Promise<ImportShipment[]> {
  const db = getFirestore();
  let q: FirebaseFirestore.Query = db.collection('Companies').doc(company_code).collection('ImportShipments');

  if (filter.status) {
    q = q.where('status', '==', filter.status);
  }
  if (filter.supplier_id) {
    q = q.where('supplier_id', '==', filter.supplier_id);
  }
  q = q.orderBy('created_at', 'desc').limit(filter.limit || 50);

  const snapshot = await q.get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as ImportShipment);
}

export async function updateShipmentDetails(
  company_code: string,
  id: string,
  patch: Partial<ImportShipment>
): Promise<ImportShipment> {
  const db = getFirestore();
  const docRef = db.collection('Companies').doc(company_code).collection('ImportShipments').doc(id);

  const snap = await docRef.get();
  if (!snap.exists) {
    throw new Error('수입 건을 찾을 수 없습니다.');
  }

  const current = snap.data() as ImportShipment;
  if (patch.status && patch.status !== current.status) {
    assertValidImportTransition(current.status, patch.status);
  }

  const updates: Record<string, any> = {
    ...patch,
    updated_at: FieldValue.serverTimestamp(),
  };

  await docRef.update(updates);
  return { ...current, ...updates };
}
