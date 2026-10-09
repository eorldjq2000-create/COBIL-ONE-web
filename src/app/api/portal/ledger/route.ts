import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { validatePortalDateRange } from '@/lib/portal/portalQuery';
import {
  buildClientLedger,
  ledgerBalance,
  type ReceivableRecord,
  type LedgerEntry,
} from '@/lib/sales/receivableLedger';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { toPortalLedgerEntryView } from '@/lib/portal/portalDocViews';
import { writePortalAccessLog } from '@/lib/portal/portalAccessLog';

export async function GET(req: NextRequest) {
  const auth = await requirePortalUser(req, { allowQuery: ['from', 'to'] });
  if (!auth.ok) return portalDenyResponse(auth);

  try {
    const searchParams = new URL(req.url).searchParams;
    const rawFrom = searchParams.get('from');
    const rawTo = searchParams.get('to');

    const now = new Date();
    const todayKst = toKstDateString(now);

    const to = rawTo || todayKst;
    let from = rawFrom;
    if (!from) {
      const [y, m, d] = to.split('-').map(Number);
      const fromDate = new Date(Date.UTC(y, m - 1 - 3, d));
      from = toKstDateString(fromDate);
    }

    try {
      validatePortalDateRange(from, to, now);
    } catch {
      return NextResponse.json(
        { error: 'INVALID_DATE_RANGE', code: 'INVALID_DATE_RANGE' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(auth.user.company_code);
    const snapshot = await companyRef
      .collection('clientReceivables')
      .where('client_id', '==', auth.user.client_id)
      .get();

    const validDocs: ReceivableRecord[] = [];
    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as ReceivableRecord;
      const docItem: ReceivableRecord = { id: docSnap.id, ...data };
      if (docItem.client_id !== auth.user.client_id) continue;
      if (docItem.type !== 'SALE' && docItem.type !== 'COLLECTION' && docItem.type !== 'RETURN') continue;
      validDocs.push(docItem);
    }

    const balance = ledgerBalance(validDocs, 'id:' + auth.user.client_id);
    const as_of = toKstDateTimeString(now);

    if (!auth.user.settings.show_ledger) {
      return NextResponse.json(
        { balance, as_of },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    try {
      await writePortalAccessLog(
        adminDb,
        auth.user.company_code,
        {
          portal_uid: auth.user.uid,
          client_id: auth.user.client_id,
          action: 'VIEW_LEDGER',
        },
        req
      );
    } catch {
      return NextResponse.json(
        { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const allEntries = buildClientLedger(validDocs, 'id:' + auth.user.client_id);

    let opening_balance = 0;
    const periodEntries: LedgerEntry[] = [];

    for (const entry of allEntries) {
      const entryDate = entry.occurred_at ? entry.occurred_at.slice(0, 10) : '';
      if (entryDate < from) {
        opening_balance = entry.balance;
      } else if (entryDate <= to) {
        periodEntries.push(entry);
      }
    }

    const entries = periodEntries.slice(0, 500).map(e => toPortalLedgerEntryView(e));

    return NextResponse.json(
      {
        balance,
        as_of,
        opening_balance,
        entries,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
