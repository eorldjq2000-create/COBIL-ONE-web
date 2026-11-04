import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { BomVersionDoc, BomMaterial } from '@/lib/production/ecos/types';

export interface BackfillResult {
  total: number;
  backfilled: number;
  skipped: number;
}

export async function backfillBomRevisions(
  adminDb: Firestore,
  company_code: string,
  uid: string
): Promise<BackfillResult> {
  const bomsRef = adminDb.collection('Companies').doc(company_code).collection('BOM');
  const snap = await bomsRef.get();

  let backfilled = 0;
  let skipped = 0;

  for (const doc of snap.docs) {
    const data = doc.data();
    const currentRev = data.current_rev;
    const revADocRef = doc.ref.collection('Versions').doc('A');
    const revASnap = await revADocRef.get();

    if (currentRev && revASnap.exists) {
      skipped++;
      continue;
    }

    const batch = adminDb.batch();
    if (!revASnap.exists) {
      batch.set(revADocRef, {
        rev: 'A',
        effective_date: '2026-01-01',
        status: 'ACTIVE',
        materials: Array.isArray(data.materials) ? data.materials : [],
        product_name: data.product_name || '',
        product_code: data.product_code || '',
        unit: data.unit || '개',
        warehouse_ids: data.warehouse_ids || [],
        warehouse_name: data.warehouse_name || '',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid || 'system',
        note: '초기 BOM 버전 자동 백필 (rev A)'
      });
    }

    if (!currentRev) {
      batch.update(doc.ref, {
        current_rev: 'A',
        updated_at: FieldValue.serverTimestamp()
      });
    }

    await batch.commit();
    backfilled++;
  }

  return { total: snap.docs.length, backfilled, skipped };
}

export async function listBomVersions(
  adminDb: Firestore,
  company_code: string,
  bomId: string
): Promise<BomVersionDoc[]> {
  const versionsRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('BOM')
    .doc(bomId)
    .collection('Versions');

  const snap = await versionsRef.get();
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<BomVersionDoc, 'id'>)
  }));
}

export async function createBomVersion(
  adminDb: Firestore,
  company_code: string,
  bomId: string,
  data: {
    rev: string;
    effective_date: string;
    materials: BomMaterial[];
    product_name: string;
    product_code?: string;
    unit?: string;
    note?: string;
    eco_id?: string | null;
  },
  uid: string
): Promise<string> {
  const versionRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('BOM')
    .doc(bomId)
    .collection('Versions')
    .doc(data.rev);

  await versionRef.set({
    rev: data.rev,
    effective_date: data.effective_date,
    status: 'DRAFT',
    materials: data.materials,
    product_name: data.product_name,
    product_code: data.product_code || '',
    unit: data.unit || '개',
    note: data.note || '',
    eco_id: data.eco_id || null,
    created_at: FieldValue.serverTimestamp(),
    created_by: uid
  });

  return versionRef.id;
}
