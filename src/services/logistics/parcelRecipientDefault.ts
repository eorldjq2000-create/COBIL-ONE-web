import type { Firestore } from 'firebase-admin/firestore';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';

export type RecipientDefaultSource = 'LAST_ISSUE' | 'CLIENT' | 'QUOTATION' | 'NONE';

export interface RecipientDefaultResult {
  name: string;
  phone: string;
  zip: string;
  address: string;
  address_detail: string;
  source: RecipientDefaultSource;
}

export interface RecipientDefaultActor {
  uid: string;
  company_code: string;
  userData: any;
}

export class ParcelRecipientDefaultError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ParcelRecipientDefaultError.prototype);
  }
}

export async function getRecipientDefault(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: RecipientDefaultActor,
  shipmentId: string
): Promise<RecipientDefaultResult> {
  const cc = actor.company_code;

  const shipmentRef = db.collection('Companies').doc(cc).collection('Shipments').doc(shipmentId);
  const shipmentSnap = await shipmentRef.get();
  if (!shipmentSnap.exists) {
    throw new ParcelRecipientDefaultError('출하 문서를 찾을 수 없습니다.', 404, 'SHIPMENT_NOT_FOUND');
  }

  const shipmentData = shipmentSnap.data() || {};
  const switchOn = await readBranchSwitch(db, cc);
  if (!canSeeDoc(actor.userData, switchOn, shipmentData, actor.uid)) {
    throw new ParcelRecipientDefaultError('다른 지점의 출하입니다.', 403, 'SHIPMENT_BRANCH_FORBIDDEN');
  }

  // 1. 같은 출하의 직전 발행 건 (null 이면 다음)
  const issuesSnap = await db
    .collection('Companies')
    .doc(cc)
    .collection('WaybillIssues')
    .where('shipment_id', '==', shipmentId)
    .orderBy('created_at', 'desc')
    .limit(1)
    .get();

  if (!issuesSnap.empty) {
    const issueData = issuesSnap.docs[0].data() || {};
    const recipient = issueData.recipient;
    if (recipient && typeof recipient === 'object') {
      const name = String(recipient.name || '');
      const phone = String(recipient.phone || '');
      const zip = String(recipient.zip || '');
      const address = String(recipient.address || '');
      const addressDetail = String(recipient.address_detail || '');
      if (name || phone || zip || address || addressDetail) {
        return {
          name,
          phone,
          zip,
          address,
          address_detail: addressDetail,
          source: 'LAST_ISSUE',
        };
      }
    }
  }

  // 2. ClientDeliveryAddresses/{client_id}
  const clientId = shipmentData.client_id || shipmentData.clientId;
  if (clientId && typeof clientId === 'string') {
    const addrRef = db.collection('Companies').doc(cc).collection('ClientDeliveryAddresses').doc(clientId);
    const addrSnap = await addrRef.get();
    if (addrSnap.exists) {
      const addr = addrSnap.data() || {};
      const name = String(addr.receiver_name || '');
      const phone = String(addr.phone || '');
      const zip = String(addr.zip_code || '');
      const address = String(addr.address || '');
      const addressDetail = String(addr.address_detail || '');
      if (name || phone || zip || address || addressDetail) {
        return {
          name,
          phone,
          zip,
          address,
          address_detail: addressDetail,
          source: 'CLIENT',
        };
      }
    }
  }

  // 3. 수주의 quotation_id 가 있으면 견적 client_phone·client_address
  let quotationId = shipmentData.quotation_id;
  const salesOrderId = shipmentData.sales_order_id;
  if (!quotationId && salesOrderId && typeof salesOrderId === 'string') {
    const soRef = db.collection('Companies').doc(cc).collection('SalesOrders').doc(salesOrderId);
    const soSnap = await soRef.get();
    if (soSnap.exists) {
      quotationId = soSnap.data()?.quotation_id;
    }
  }

  if (quotationId && typeof quotationId === 'string') {
    const quoRef = db.collection('Companies').doc(cc).collection('Quotations').doc(quotationId);
    const quoSnap = await quoRef.get();
    if (quoSnap.exists) {
      const quo = quoSnap.data() || {};
      const name = String(quo.client_name || '');
      const phone = String(quo.client_phone || '');
      const address = String(quo.client_address || '');
      if (name || phone || address) {
        return {
          name,
          phone,
          zip: '',
          address,
          address_detail: '',
          source: 'QUOTATION',
        };
      }
    }
  }

  return {
    name: '',
    phone: '',
    zip: '',
    address: '',
    address_detail: '',
    source: 'NONE',
  };
}
