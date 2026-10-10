import type { Firestore } from 'firebase-admin/firestore';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { opKey, parseIdempotencyKey } from '@/lib/logistics/idempotencyKey';

export interface ParcelIssueListItem {
  issue_id: string;
  state: string;
  carrier_code: string;
  tracking_number: string | null;
  issue_env: string;
  parcel: any;
  recipient: any;
  error_code: string | null;
  created_at: any;
  finalized_at: any;
  canceled_at: any;
  manual_required?: boolean;
}

export interface ParcelIssueListActor {
  uid: string;
  company_code: string;
  userData: any;
}

export interface ListIssuesParams {
  shipmentId: string;
  key?: string;
}

export class ParcelIssueListError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ParcelIssueListError.prototype);
  }
}

export async function listIssues(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: ParcelIssueListActor,
  params: ListIssuesParams
): Promise<ParcelIssueListItem[]> {
  const cc = actor.company_code;

  const shipmentRef = db.collection('Companies').doc(cc).collection('Shipments').doc(params.shipmentId);
  const shipmentSnap = await shipmentRef.get();
  if (!shipmentSnap.exists) {
    throw new ParcelIssueListError('출하 문서를 찾을 수 없습니다.', 404, 'SHIPMENT_NOT_FOUND');
  }

  const shipmentData = shipmentSnap.data() || {};
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, shipmentData, actor.uid)) {
    throw new ParcelIssueListError('다른 지점의 출하입니다.', 403, 'SHIPMENT_BRANCH_FORBIDDEN');
  }

  let targetOpKey: string | undefined;
  if (params.key !== undefined && params.key !== null) {
    const parsedKey = parseIdempotencyKey(params.key);
    if (!parsedKey.ok) {
      throw new ParcelIssueListError('유효하지 않은 멱등 키입니다.', 400, 'INVALID_IDEMPOTENCY_KEY');
    }
    targetOpKey = opKey(cc, 'parcel_issue', parsedKey.key);
  }

  const snap = await db
    .collection('Companies')
    .doc(cc)
    .collection('WaybillIssues')
    .where('shipment_id', '==', params.shipmentId)
    .orderBy('created_at', 'desc')
    .limit(50)
    .get();

  const items: ParcelIssueListItem[] = [];

  for (const doc of snap.docs) {
    const data = doc.data() || {};
    if (targetOpKey && data.op_key !== targetOpKey) {
      continue;
    }

    items.push({
      issue_id: String(data.issue_id || doc.id),
      state: data.state,
      carrier_code: data.carrier_code,
      tracking_number: data.tracking_number ?? null,
      issue_env: data.issue_env,
      parcel: data.parcel ?? null,
      recipient: data.recipient ?? null,
      error_code: data.error_code ?? null,
      created_at: data.created_at ?? null,
      finalized_at: data.finalized_at ?? null,
      canceled_at: data.canceled_at ?? null,
      manual_required: data.manual_required === true,
    });
  }

  return items;
}
