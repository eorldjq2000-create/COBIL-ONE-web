import type { Firestore } from 'firebase-admin/firestore';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { compareQuotes, type RfqComparisonResult } from '@/lib/purchase/rfqCompare';
import { RfqError, type RfqDoc, type QuoteDoc } from './rfqTypes';

export async function getRfqById(params: {
  db: Firestore;
  company_code: string;
  id: string;
  user: any;
  uid: string;
}): Promise<{ rfq: RfqDoc; quotes: QuoteDoc[]; comparison: RfqComparisonResult; result: RfqComparisonResult }> {
  const { db, company_code, id, user } = params;
  const rfqRef = db.collection('Companies').doc(company_code).collection('RFQs').doc(id);
  const rfqSnap = await rfqRef.get();
  if (!rfqSnap.exists) {
    throw new RfqError('RFQ를 찾을 수 없습니다.', 404, 'RFQ_NOT_FOUND');
  }
  const rfq = { ...(rfqSnap.data() as RfqDoc), id: rfqSnap.id };

  const switchOn = await readBranchSwitch(db, company_code);
  const scope = branchScope(user, switchOn);
  if (filterByScope([rfq], scope).length === 0) {
    throw new RfqError('열람 권한이 없습니다.', 403, 'FORBIDDEN');
  }

  const quotesSnap = await rfqRef.collection('Quotes').get();
  const quotes: QuoteDoc[] = quotesSnap.docs.map((d) => ({
    ...(d.data() as QuoteDoc),
    id: d.id,
  }));

  const comparison = compareQuotes(rfq.items || [], quotes);
  return {
    rfq,
    quotes,
    comparison,
    result: comparison,
  };
}

export async function listRfqs(params: {
  db: Firestore;
  company_code: string;
  user: any;
  uid: string;
  status?: string | null;
  pr_id?: string | null;
}): Promise<RfqDoc[]> {
  const { db, company_code, user, status, pr_id } = params;

  const snapshot = await db
    .collection('Companies')
    .doc(company_code)
    .collection('RFQs')
    .orderBy('created_at', 'desc')
    .limit(100)
    .get();

  let docs: RfqDoc[] = snapshot.docs.map((d) => ({
    ...(d.data() as RfqDoc),
    id: d.id,
  }));

  const switchOn = await readBranchSwitch(db, company_code);
  const scope = branchScope(user, switchOn);
  docs = filterByScope(docs, scope);

  if (status) {
    docs = docs.filter((d) => d.status === status);
  }
  if (pr_id) {
    docs = docs.filter((d) => d.pr_id === pr_id);
  }

  return docs;
}
