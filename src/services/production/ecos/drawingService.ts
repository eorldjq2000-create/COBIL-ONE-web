import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { DrawingDoc, DrawingStatus, DrawingFileRef } from '@/lib/production/ecos/types';

export async function registerDrawing(
  adminDb: Firestore,
  company_code: string,
  input: {
    item_id: string;
    rev: string;
    file: DrawingFileRef;
    status?: DrawingStatus;
    branch_uid?: string;
  },
  uid: string
): Promise<string> {
  const drawingCol = adminDb.collection('Companies').doc(company_code).collection('Drawings');
  const docRef = drawingCol.doc();

  await docRef.set({
    item_id: input.item_id,
    rev: input.rev.toUpperCase(),
    file: input.file,
    status: input.status || 'ACTIVE',
    created_at: FieldValue.serverTimestamp(),
    created_by: uid,
    branch_uid: input.branch_uid || 'common'
  });

  return docRef.id;
}

export async function listDrawings(
  adminDb: Firestore,
  company_code: string,
  itemId?: string,
  rev?: string
): Promise<DrawingDoc[]> {
  const drawingsRef = adminDb.collection('Companies').doc(company_code).collection('Drawings');
  let q: FirebaseFirestore.Query = drawingsRef;

  if (itemId) {
    q = q.where('item_id', '==', itemId);
  }
  if (rev) {
    q = q.where('rev', '==', rev.toUpperCase());
  }

  const snap = await q.get();
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<DrawingDoc, 'id'>)
  }));
}

export async function getDrawing(
  adminDb: Firestore,
  company_code: string,
  drawingId: string
): Promise<DrawingDoc | null> {
  const docRef = adminDb.collection('Companies').doc(company_code).collection('Drawings').doc(drawingId);
  const snap = await docRef.get();
  if (!snap.exists) return null;
  return {
    id: snap.id,
    ...(snap.data() as Omit<DrawingDoc, 'id'>)
  };
}
