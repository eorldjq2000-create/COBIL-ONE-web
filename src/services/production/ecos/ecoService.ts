import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { EcoDoc, EcoStatus, BomMaterial, EcoImpactSummary } from '@/lib/production/ecos/types';
import { formatEcoNumber, isEffectiveDateReached } from '@/lib/production/ecos/bomRevisionHelper';
import { toKstDateString } from '@/lib/kst';
import { assertEcoTransition, EcoTransitionError } from '@/lib/production/ecos/ecoTransition';

export interface CreateEcoInput {
  title: string;
  bom_id: string;
  item_ids: string[];
  reason: string;
  from_rev: string;
  to_rev: string;
  effective_date: string;
  new_materials: BomMaterial[];
  impact: EcoImpactSummary;
  drawing_id?: string | null;
  branch_uid?: string;
}

export async function createEco(
  adminDb: Firestore,
  company_code: string,
  uid: string,
  input: CreateEcoInput
): Promise<string> {
  const ecosCol = adminDb.collection('Companies').doc(company_code).collection('Ecos');
  const countSnap = await ecosCol.count().get();
  const nextSeq = (countSnap.data().count || 0) + 1;
  const ecoNo = formatEcoNumber(nextSeq);

  const newDocRef = ecosCol.doc();
  const ecoData: Omit<EcoDoc, 'id'> = {
    no: ecoNo,
    title: input.title,
    bom_id: input.bom_id,
    item_ids: input.item_ids,
    reason: input.reason,
    from_rev: input.from_rev,
    to_rev: input.to_rev,
    effective_date: input.effective_date,
    impact: input.impact,
    approval_doc_id: null,
    status: 'DRAFT',
    new_materials: input.new_materials,
    drawing_id: input.drawing_id || null,
    created_at: FieldValue.serverTimestamp(),
    created_by: uid,
    updated_at: FieldValue.serverTimestamp(),
    branch_uid: input.branch_uid || 'common'
  };

  await newDocRef.set(ecoData);
  return newDocRef.id;
}

export async function getEco(
  adminDb: Firestore,
  company_code: string,
  ecoId: string
): Promise<EcoDoc | null> {
  const docRef = adminDb.collection('Companies').doc(company_code).collection('Ecos').doc(ecoId);
  const snap = await docRef.get();
  if (!snap.exists) return null;
  return {
    id: snap.id,
    ...(snap.data() as Omit<EcoDoc, 'id'>)
  };
}

export async function listEcos(
  adminDb: Firestore,
  company_code: string,
  filters?: { bom_id?: string; status?: EcoStatus }
): Promise<EcoDoc[]> {
  const ecosCol = adminDb.collection('Companies').doc(company_code).collection('Ecos');
  let q: FirebaseFirestore.Query = ecosCol;

  if (filters?.bom_id) {
    q = q.where('bom_id', '==', filters.bom_id);
  }
  if (filters?.status) {
    q = q.where('status', '==', filters.status);
  }

  const snap = await q.get();
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<EcoDoc, 'id'>)
  }));
}

export async function updateEcoStatus(
  adminDb: Firestore,
  company_code: string,
  ecoId: string,
  status: EcoStatus,
  options: { actor_uid: string; rejection_reason?: string; approval_doc_id?: string }
): Promise<void> {
  const docRef = adminDb.collection('Companies').doc(company_code).collection('Ecos').doc(ecoId);
  const updatePayload: Record<string, unknown> = {
    status,
    updated_at: FieldValue.serverTimestamp()
  };
  if (options?.rejection_reason !== undefined) {
    updatePayload.rejection_reason = options.rejection_reason;
  }
  if (options?.approval_doc_id !== undefined) {
    updatePayload.approval_doc_id = options.approval_doc_id;
  }
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) throw new EcoTransitionError('ECO_NOT_FOUND', 404);
    const current = snap.data() as Partial<EcoDoc>;
    assertEcoTransition({ from: current.status as EcoStatus, to: status, actorUid: options.actor_uid, createdBy: current.created_by });
    tx.update(docRef, updatePayload);
  });
}

export async function applyEffectiveEcos(
  adminDb: Firestore,
  company_code: string,
  asOfDateKst?: string
): Promise<{ appliedEcoIds: string[]; skippedCount: number }> {
  const targetDate = asOfDateKst || toKstDateString();
  const ecosCol = adminDb.collection('Companies').doc(company_code).collection('Ecos');
  const snap = await ecosCol.where('status', '==', 'APPROVED').get();

  const appliedEcoIds: string[] = [];
  let skippedCount = 0;

  for (const doc of snap.docs) {
    const eco = doc.data() as EcoDoc;
    if (!isEffectiveDateReached(eco.effective_date, targetDate)) {
      skippedCount++;
      continue;
    }

    const bomRef = adminDb.collection('Companies').doc(company_code).collection('BOM').doc(eco.bom_id);
    const toRevRef = bomRef.collection('Versions').doc(eco.to_rev);
    const fromRevRef = bomRef.collection('Versions').doc(eco.from_rev);

    const batch = adminDb.batch();
    // 1. Update ECO status to EFFECTIVE
    batch.update(doc.ref, {
      status: 'EFFECTIVE',
      updated_at: FieldValue.serverTimestamp()
    });

    // 2. Activate to_rev version
    batch.set(
      toRevRef,
      {
        rev: eco.to_rev,
        effective_date: eco.effective_date,
        status: 'ACTIVE',
        materials: eco.new_materials || [],
        eco_id: doc.id,
        updated_at: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    // 3. Mark from_rev version as SUPERSEDED if it exists
    batch.set(
      fromRevRef,
      {
        status: 'SUPERSEDED',
        updated_at: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    // 4. Update parent BOM document with new current_rev and materials
    batch.update(bomRef, {
      current_rev: eco.to_rev,
      materials: eco.new_materials || [],
      updated_at: FieldValue.serverTimestamp()
    });

    await batch.commit();
    appliedEcoIds.push(doc.id);
  }

  return { appliedEcoIds, skippedCount };
}
