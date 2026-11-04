import { getAdminDb } from '@/lib/firebase-admin';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope, BranchUser } from '@/lib/branch/branchScope';
import { SampleRequest } from '@/lib/sales/samples/types';

export interface SampleListOptions {
  status?: string;
  opportunity_id?: string;
  client_id?: string;
  search?: string;
  limit?: number;
}

export async function listSampleRequests(
  company_code: string,
  user: BranchUser,
  options: SampleListOptions = {}
): Promise<SampleRequest[]> {
  const db = getAdminDb();
  const switchOn = await readBranchSwitch(db as any, company_code);
  const scope = branchScope(user, switchOn);

  let query: FirebaseFirestore.Query = db
    .collection('Companies')
    .doc(company_code)
    .collection('SampleRequests')
    .orderBy('created_at', 'desc');

  if (options.limit && options.limit > 0) {
    query = query.limit(options.limit);
  }

  const snap = await query.get();
  let list = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as SampleRequest));

  if (scope !== 'ALL') {
    list = filterByScope(list, scope);
  }

  if (options.status) {
    list = list.filter((s) => s.status === options.status);
  }
  if (options.opportunity_id) {
    list = list.filter((s) => s.opportunity_id === options.opportunity_id);
  }
  if (options.client_id) {
    list = list.filter((s) => s.client_id === options.client_id);
  }
  if (options.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    list = list.filter(
      (s) =>
        (s.sample_no && s.sample_no.toLowerCase().includes(q)) ||
        (s.client_name && s.client_name.toLowerCase().includes(q)) ||
        (s.opportunity_name && s.opportunity_name.toLowerCase().includes(q)) ||
        s.items?.some((it) => it.item_name && it.item_name.toLowerCase().includes(q))
    );
  }

  return list;
}

export async function getSampleRequestById(
  company_code: string,
  sampleId: string,
  user: BranchUser
): Promise<SampleRequest | null> {
  const db = getAdminDb();
  const docRef = db.collection('Companies').doc(company_code).collection('SampleRequests').doc(sampleId);
  const snap = await docRef.get();
  if (!snap.exists) return null;

  const data = { id: snap.id, ...snap.data() } as SampleRequest;
  const switchOn = await readBranchSwitch(db as any, company_code);
  const scope = branchScope(user, switchOn);

  if (scope !== 'ALL') {
    const filtered = filterByScope([data], scope);
    if (filtered.length === 0) return null;
  }

  return data;
}
