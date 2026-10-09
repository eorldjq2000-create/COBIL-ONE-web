import type { Firestore } from 'firebase-admin/firestore';
import { PortalError } from '@/lib/portal/portalEmail';

export interface PortalUserListItem {
  uid: string;
  name: string;
  email: string;
  status: string;
  last_login_at?: number;
  activated_at?: number;
}

export interface PortalInviteListItem {
  id: string;
  email: string;
  name: string;
  purpose: 'INVITE' | 'RESET';
  expires_at: number;
  expired: boolean;
  code_fail_total: number;
  cooling_until?: number;
}

export interface PortalUserListResult {
  users: PortalUserListItem[];
  invites: PortalInviteListItem[];
  name_only_counts: {
    orders: number;
    receivables: number;
    invoices: number;
  };
  show_ledger: boolean;
  can_manage_settings: boolean;
}

export async function listPortalUsers(
  db: Firestore,
  company_code: string,
  clientId: string,
  nowMs: number = Date.now(),
  can_manage_settings: boolean = false
): Promise<PortalUserListResult> {
  const clientSnap = await db.collection('Companies').doc(company_code).collection('Clients').doc(clientId).get();
  if (!clientSnap.exists) throw new PortalError('거래처를 찾을 수 없습니다.', 'NOT_FOUND', 404);

  const clientData = clientSnap.data() as {
    company_code?: string; is_deleted?: boolean; status?: string; client_name?: string; name?: string;
  } | undefined;

  if (!clientData || clientData.is_deleted === true || clientData.status === 'DELETED' || clientData.status === 'INACTIVE' || (clientData.company_code && clientData.company_code !== company_code)) {
    throw new PortalError('거래처를 찾을 수 없습니다.', 'NOT_FOUND', 404);
  }

  const clientName = clientData.client_name || clientData.name || '';

  const usersSnap = await db
    .collection('PortalUsers')
    .where('company_code', '==', company_code)
    .where('client_id', '==', clientId)
    .get();

  const users: PortalUserListItem[] = usersSnap.docs
    .filter((doc) => {
      const data = doc.data();
      return data.company_code === company_code && data.client_id === clientId;
    })
    .map((doc) => {
      const data = doc.data();
      let statusStr = String(data.status || '');

      if (data.status === 'PENDING_EMAIL') {
        if (data.pending_reason === 'RESET') {
          statusStr = '재설정 메일 인증 대기 — 안 되면 재설정 링크 다시 만들기';
        } else {
          const leaseUntil = typeof data.lease_until === 'number' ? data.lease_until : 0;
          if (leaseUntil && nowMs >= leaseUntil) {
            statusStr = '인증 기한 지남 — 다시 초대';
          } else {
            const leaseFormatted = leaseUntil ? new Date(leaseUntil).toISOString() : '';
            statusStr = `메일 인증 대기 · ${leaseFormatted} 까지`;
          }
        }
      }

      return {
        uid: doc.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        status: statusStr,
        ...(data.last_login_at ? { last_login_at: Number(data.last_login_at) } : {}),
        ...(data.activated_at ? { activated_at: Number(data.activated_at) } : {}),
      };
    });

  const invitesSnap = await db
    .collection('PortalInvites')
    .where('company_code', '==', company_code)
    .where('client_id', '==', clientId)
    .where('status', '==', 'PENDING')
    .get();

  const invites: PortalInviteListItem[] = invitesSnap.docs
    .filter((doc) => {
      const data = doc.data();
      return (
        data.company_code === company_code &&
        data.client_id === clientId &&
        data.status === 'PENDING'
      );
    })
    .map((doc) => {
      const data = doc.data();
      const expiresAt = Number(data.expires_at || 0);
      const isExpired = expiresAt > 0 && nowMs >= expiresAt;

      const item: PortalInviteListItem = {
        id: doc.id,
        email: String(data.email || ''),
        name: String(data.name || ''),
        purpose: data.purpose === 'RESET' ? 'RESET' : 'INVITE',
        expires_at: expiresAt,
        expired: isExpired,
        code_fail_total: typeof data.code_fail_total === 'number' ? data.code_fail_total : 0,
      };

      if (data.code_cooldown_until && Number(data.code_cooldown_until) > nowMs) {
        item.cooling_until = Number(data.code_cooldown_until);
      }

      return item;
    });

  let ordersCount = 0;
  let receivablesCount = 0;
  let invoicesCount = 0;

  if (clientName) {
    const compRef = db.collection('Companies').doc(company_code);
    const [ordersSnap, recSnap, taxSnap] = await Promise.all([
      compRef
        .collection('SalesOrders')
        .where('client_name', '==', clientName)
        .where('client_id', '==', '')
        .count()
        .get(),
      compRef
        .collection('clientReceivables')
        .where('client_name', '==', clientName)
        .where('client_id', '==', null)
        .count()
        .get(),
      compRef
        .collection('TaxInvoices')
        .where('client', '==', clientName)
        .where('type', '==', '매출')
        .limit(500)
        .get(),
    ]);

    ordersCount = ordersSnap.data().count;
    receivablesCount = recSnap.data().count;
    invoicesCount = taxSnap.docs.filter((d) => !d.data().client_id).length;
  }

  const compDoc = await db.collection('Companies').doc(company_code).get();
  const portalSettings = compDoc.data()?.portal_settings as { show_ledger?: boolean } | undefined;
  const show_ledger = portalSettings?.show_ledger !== false;

  return {
    users,
    invites,
    name_only_counts: { orders: ordersCount, receivables: receivablesCount, invoices: invoicesCount },
    show_ledger,
    can_manage_settings,
  };
}
