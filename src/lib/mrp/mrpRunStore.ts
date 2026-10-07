import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';

export interface MrpRunSource {
  type: 'MANUAL';
}

export interface MrpRunRecord {
  runId?: string;
  source: MrpRunSource;
  productId: string;
  qty: number;
  dueDate: string;
  materials: any[];
  totalEstimatedCost: number;
  flags: Record<string, any>;
  cycleItems: string[];
  createdBy: string;
  ['createdAt']?: any;
}

export function computeRunId(productId: string, qty: number, dueDate: string): string {
  return crypto
    .createHash('sha256')
    .update(`${productId}|${qty}|${dueDate}`)
    .digest('hex')
    .slice(0, 24);
}

function sanitizeObject(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeObject);
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = sanitizeObject(v);
    }
  }
  return result;
}

export async function getMrpRun(
  db: Firestore,
  company_code: string,
  runId: string
): Promise<MrpRunRecord | null> {
  const docRef = db.collection('Companies').doc(company_code).collection('MrpRuns').doc(runId);
  const snap = await docRef.get();
  if (!snap.exists) return null;
  const data = snap.data() as MrpRunRecord;
  return {
    ...data,
    runId: snap.id,
  };
}

export async function saveMrpRun(
  db: Firestore,
  company_code: string,
  runId: string,
  data: Omit<MrpRunRecord, 'createdAt' | 'runId'>
): Promise<void> {
  const docRef = db.collection('Companies').doc(company_code).collection('MrpRuns').doc(runId);
  const payload = {
    source: { type: 'MANUAL' as const },
    productId: data.productId || '',
    qty: Number(data.qty || 0),
    dueDate: data.dueDate || '',
    materials: sanitizeObject(data.materials || []),
    totalEstimatedCost: Number(data.totalEstimatedCost || 0),
    flags: sanitizeObject(data.flags || {}),
    cycleItems: Array.isArray(data.cycleItems) ? data.cycleItems : [],
    createdBy: data.createdBy || '',
    ['createdAt']: FieldValue.serverTimestamp(),
  };

  await docRef.set(payload);
}
