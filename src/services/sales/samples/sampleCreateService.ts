import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { toKstDateString } from '@/lib/kst';
import { CreateSampleInput } from '@/lib/sales/samples/validation';
import { SampleRequest, SampleHistoryEntry } from '@/lib/sales/samples/types';
import { calculateSampleTotalCost } from '@/lib/sales/samples/costs';

export async function createSampleRequest(
  company_code: string,
  input: CreateSampleInput,
  actor: { uid: string; name?: string }
): Promise<SampleRequest> {
  const adminDb = getAdminDb();
  const sampleNo = await generateDocNumber({ company_code, prefix: 'SP' });
  const colRef = adminDb.collection('Companies').doc(company_code).collection('SampleRequests');
  const docRef = colRef.doc();

  const nowIso = new Date().toISOString();
  const requestDate = input.request_date || toKstDateString(new Date());

  const initialHistory: SampleHistoryEntry = {
    timestamp: nowIso,
    from_status: 'REQUESTED',
    to_status: 'REQUESTED',
    actor_uid: actor.uid,
    actor_name: actor.name || '담당자',
    action: 'REQUEST',
    note: input.notes || '샘플 요청 등록',
  };

  const totalCost = calculateSampleTotalCost(input.items);

  const sampleDoc: SampleRequest = {
    id: docRef.id,
    sample_no: sampleNo,
    company_code,
    opportunity_id: input.opportunity_id || '',
    opportunity_name: input.opportunity_name || '',
    client_id: input.client_id,
    client_name: input.client_name,
    branch_id: input.branch_id || '',
    branch_uid: input.branch_uid || input.branch_id || '',
    items: input.items,
    status: 'REQUESTED',
    result: null,
    request_date: requestDate,
    due_date: input.due_date || null,
    notes: input.notes || '',
    history: [initialHistory],
    stock_out_completed: false,
    total_cost: totalCost,
    created_at: nowIso,
    created_by: actor.uid,
    created_by_name: actor.name || '담당자',
    updated_at: nowIso,
    updated_by: actor.uid,
    updated_by_name: actor.name || '담당자',
  };

  await docRef.set(sampleDoc);
  return sampleDoc;
}
