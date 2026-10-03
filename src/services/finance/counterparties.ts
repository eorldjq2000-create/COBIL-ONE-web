import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';

export interface CounterpartyData {
  id: string;
  client_name: string;
  contact: string;
  email: string;
  business_number: string;
  biz_no: string;
  credit_limit: number;
  warehouse_ids: string[];
  company_code: string;
  created_at: string;
  created_by?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface ListCounterpartiesOptions {
  q?: string;
  cursor?: string;
  limit?: number;
}

export interface CounterpartyCreateInput {
  client_name: string;
  contact?: string;
  email?: string;
  business_number?: string;
  biz_no?: string;
}

export interface CounterpartyUpdateInput {
  client_name?: string;
  contact?: string;
  email?: string;
  business_number?: string;
  biz_no?: string;
}

export class CounterpartyError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'CounterpartyError';
    this.status = status;
    this.code = code;
  }
}

export async function listCounterparties(
  db: Firestore,
  company_code: string,
  options: ListCounterpartiesOptions = {}
): Promise<{ items: CounterpartyData[]; next_cursor: string | null; has_more: boolean }> {
  const collRef = db.collection('Companies').doc(company_code).collection('Clients');
  const snap = await collRef.get();
  const allDocs: CounterpartyData[] = snap.docs.map((d: QueryDocumentSnapshot) => {
    const data = d.data();
    const biz = String(data.business_number || data.biz_no || '');
    return {
      id: d.id, client_name: String(data.client_name || ''),
      contact: String(data.contact || ''), email: String(data.email || ''),
      business_number: biz, biz_no: biz, credit_limit: Number(data.credit_limit || 0),
      warehouse_ids: Array.isArray(data.warehouse_ids) ? data.warehouse_ids : ['ALL'],
      company_code: company_code, created_at: String(data.created_at || ''),
      created_by: data.created_by ? String(data.created_by) : undefined,
      updated_at: data.updated_at ? String(data.updated_at) : undefined,
      updated_by: data.updated_by ? String(data.updated_by) : undefined,
    };
  }).sort((a, b) => a.id.localeCompare(b.id));

  const queryTerm = (options.q || '').trim().toLowerCase();
  const filtered = queryTerm
    ? allDocs.filter(c => c.client_name.toLowerCase().startsWith(queryTerm))
    : allDocs;

  const pageSize = Math.min(100, Math.max(1, options.limit || 50));
  let startIndex = 0;
  if (options.cursor) {
    const foundIndex = filtered.findIndex(c => c.id === options.cursor);
    if (foundIndex >= 0) startIndex = foundIndex + 1;
  }

  const slice = filtered.slice(startIndex, startIndex + pageSize);
  const hasMore = startIndex + pageSize < filtered.length;
  const nextCursor = hasMore && slice.length > 0 ? slice[slice.length - 1].id : null;
  return { items: slice, next_cursor: nextCursor, has_more: hasMore };
}

export async function createCounterparty(
  db: Firestore,
  company_code: string,
  uid: string,
  input: CounterpartyCreateInput
): Promise<CounterpartyData> {
  const name = (input.client_name || '').trim();
  if (!name) {
    throw new CounterpartyError('거래처명을 입력해주세요.', 400, 'INVALID_NAME');
  }

  const collRef = db.collection('Companies').doc(company_code).collection('Clients');
  const existingSnap = await collRef.where('client_name', '==', name).get();
  if (!existingSnap.empty) {
    throw new CounterpartyError('이미 존재하는 거래처명입니다.', 409, 'DUPLICATE_CLIENT_NAME');
  }

  const bizNo = (input.business_number || input.biz_no || '').trim();
  const newDocRef = collRef.doc();
  const now = new Date().toISOString();
  const docData = {
    client_name: name,
    contact: (input.contact || '').trim(),
    email: (input.email || '').trim(),
    business_number: bizNo,
    biz_no: bizNo,
    credit_limit: 0,
    warehouse_ids: ['ALL'],
    company_code: company_code,
    created_at: now,
    created_by: uid,
  };

  await newDocRef.set(docData);
  return { id: newDocRef.id, ...docData };
}

export async function updateCounterparty(
  db: Firestore,
  company_code: string,
  uid: string,
  clientId: string,
  input: CounterpartyUpdateInput
): Promise<CounterpartyData> {
  const docRef = db.collection('Companies').doc(company_code).collection('Clients').doc(clientId);
  const snap = await docRef.get();
  if (!snap.exists) {
    throw new CounterpartyError('거래처를 찾을 수 없습니다.', 404, 'CLIENT_NOT_FOUND');
  }

  const existing = snap.data() || {};
  if (existing.company_code && existing.company_code !== company_code) {
    throw new CounterpartyError('거래처를 찾을 수 없습니다.', 404, 'CLIENT_NOT_FOUND');
  }

  const updates: Record<string, string> = {
    updated_at: new Date().toISOString(),
    updated_by: uid,
  };

  if (input.client_name !== undefined) {
    const trimmed = input.client_name.trim();
    if (!trimmed) {
      throw new CounterpartyError('거래처명은 빈 문자열일 수 없습니다.', 400, 'INVALID_NAME');
    }
    if (trimmed !== existing.client_name) {
      const collRef = db.collection('Companies').doc(company_code).collection('Clients');
      const dupSnap = await collRef.where('client_name', '==', trimmed).get();
      const conflict = dupSnap.docs.some((d: QueryDocumentSnapshot) => d.id !== clientId);
      if (conflict) {
        throw new CounterpartyError('이미 존재하는 거래처명입니다.', 409, 'DUPLICATE_CLIENT_NAME');
      }
      updates.client_name = trimmed;
    }
  }

  if (input.contact !== undefined) updates.contact = input.contact.trim();
  if (input.email !== undefined) updates.email = input.email.trim();
  if (input.business_number !== undefined || input.biz_no !== undefined) {
    const bizNo = (input.business_number || input.biz_no || '').trim();
    updates.business_number = bizNo;
    updates.biz_no = bizNo;
  }

  await docRef.update(updates);
  return {
    id: clientId,
    client_name: updates.client_name || existing.client_name || '',
    contact: updates.contact ?? existing.contact ?? '',
    email: updates.email ?? existing.email ?? '',
    business_number: updates.business_number ?? existing.business_number ?? existing.biz_no ?? '',
    biz_no: updates.biz_no ?? existing.biz_no ?? existing.business_number ?? '',
    credit_limit: Number(existing.credit_limit || 0),
    warehouse_ids: Array.isArray(existing.warehouse_ids) ? existing.warehouse_ids : ['ALL'],
    company_code: company_code,
    created_at: String(existing.created_at || ''),
    created_by: existing.created_by ? String(existing.created_by) : undefined,
    updated_at: updates.updated_at,
    updated_by: updates.updated_by,
  };
}
