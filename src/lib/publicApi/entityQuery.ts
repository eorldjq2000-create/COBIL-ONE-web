import { FieldPath } from 'firebase-admin/firestore';
import type { PublicApiEntity } from './entityView';

export const DOC_ID_REGEX = /^(?!\.{1,2}$)(?!__.*__$)[^/\s]{1,200}$/;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;

export class InvalidCursorError extends Error {
  constructor() {
    super('INVALID_CURSOR');
    this.name = 'InvalidCursorError';
  }
}

export const ENTITY_COLLECTION_MAP: Record<string, string> = {
  'clients': 'Clients',
  'sales-orders': 'SalesOrders',
  'purchase-orders': 'PurchaseOrders',
  'journal-entries': 'JournalEntries',
};

export function isValidDocId(id: string, isItem?: boolean): boolean {
  if (typeof id !== 'string' || id.length === 0 || id.length > 200) return false;
  if (isItem) {
    if (!id.includes('~')) return false;
    const parts = id.split('~');
    return parts.length === 2 && DOC_ID_REGEX.test(parts[0]) && DOC_ID_REGEX.test(parts[1]);
  }
  return DOC_ID_REGEX.test(id);
}

export function encodeCursor(raw: string): string {
  return Buffer.from(raw, 'utf-8').toString('base64url');
}

export function decodeCursor(cursor: string, isItem: boolean, cc: string): string | null {
  if (typeof cursor !== 'string' || !BASE64URL_REGEX.test(cursor)) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, 'base64url').toString('utf-8');
  } catch {
    return null;
  }
  if (Buffer.from(decoded, 'utf-8').toString('base64url') !== cursor || decoded.includes('..') || /\s/.test(decoded)) {
    return null;
  }

  if (isItem) {
    if (!decoded.startsWith(`Companies/${cc}/Lists/`)) return null;
    const parts = decoded.split('/');
    if (parts.length !== 6 || parts[0] !== 'Companies' || parts[1] !== cc || parts[2] !== 'Lists' || parts[4] !== 'Items') {
      return null;
    }
    return (DOC_ID_REGEX.test(parts[3]) && DOC_ID_REGEX.test(parts[5])) ? decoded : null;
  }

  return DOC_ID_REGEX.test(decoded) ? decoded : null;
}

export interface EntityQueryResultItem {
  id: string;
  listId?: string;
  data: Record<string, unknown>;
}

export interface ListEntityResult {
  docs: EntityQueryResultItem[];
  scanned: number;
  nextCursor: string | null;
}

export async function listEntity(
  db: any,
  cc: string,
  entity: PublicApiEntity,
  options?: { limit?: number; cursor?: string }
): Promise<ListEntityResult> {
  const limit = Math.max(1, Math.min(100, options?.limit ?? 50));
  const isItem = entity === 'items';
  let startAfterVal: string | null = null;

  if (options?.cursor) {
    startAfterVal = decodeCursor(options.cursor, isItem, cc);
    if (!startAfterVal) throw new InvalidCursorError();
  }

  if (isItem) {
    let query = db.collectionGroup('Items').where('company_code', '==', cc).orderBy(FieldPath.documentId());
    if (startAfterVal) query = query.startAfter(startAfterVal);
    query = query.limit(limit);

    const snap = await query.get();
    const scanned = snap.docs.length;
    const docs: EntityQueryResultItem[] = [];

    for (const doc of snap.docs) {
      const data = (typeof doc.data === 'function' ? doc.data() : doc.data) || {};
      if (data.is_deleted === true) continue;
      const parts = (doc.ref?.path || '').split('/');
      if (parts.length === 6 && parts[0] === 'Companies' && parts[1] === cc && parts[2] === 'Lists' && parts[4] === 'Items') {
        docs.push({ id: doc.id, listId: parts[3], data });
      }
    }

    const nextCursor = scanned === limit && snap.docs.length > 0 ? encodeCursor(snap.docs[snap.docs.length - 1].ref.path) : null;
    return { docs, scanned, nextCursor };
  }

  const colName = ENTITY_COLLECTION_MAP[entity];
  if (!colName) throw new Error('NOT_FOUND');

  const colRef = db.collection('Companies').doc(cc).collection(colName);
  let query = colRef.orderBy(FieldPath.documentId());
  if (startAfterVal) query = query.startAfter(startAfterVal);
  query = query.limit(limit);

  const snap = await query.get();
  const scanned = snap.docs.length;
  const docs: EntityQueryResultItem[] = [];

  for (const doc of snap.docs) {
    const data = (typeof doc.data === 'function' ? doc.data() : doc.data) || {};
    if (data.is_deleted === true) continue;
    docs.push({ id: doc.id, data });
  }

  const nextCursor = scanned === limit && snap.docs.length > 0 ? encodeCursor(snap.docs[snap.docs.length - 1].id) : null;
  return { docs, scanned, nextCursor };
}

export async function getEntity(
  db: any,
  cc: string,
  entity: PublicApiEntity,
  id: string
): Promise<EntityQueryResultItem | null> {
  const isItem = entity === 'items';
  if (!isValidDocId(id, isItem)) return null;

  if (isItem) {
    const [listId, itemId] = id.split('~');
    const docRef = db.collection('Companies').doc(cc).collection('Lists').doc(listId).collection('Items').doc(itemId);
    const snap = await docRef.get();
    if (!snap?.exists) return null;
    const data = (typeof snap.data === 'function' ? snap.data() : snap.data) || {};
    if (data.is_deleted === true || data.company_code !== cc) return null;
    return { id: `${listId}~${itemId}`, listId, data };
  }

  const colName = ENTITY_COLLECTION_MAP[entity];
  if (!colName) return null;

  const docRef = db.collection('Companies').doc(cc).collection(colName).doc(id);
  const snap = await docRef.get();
  if (!snap?.exists) return null;
  const data = (typeof snap.data === 'function' ? snap.data() : snap.data) || {};
  if (data.is_deleted === true) return null;

  return { id: snap.id, data };
}
