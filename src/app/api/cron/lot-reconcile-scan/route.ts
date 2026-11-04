import { withCronRun } from '@/lib/cron/withCronRun';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { markLotMismatchInTx } from '@/lib/inventory/lots/lotMismatch';
import { isLotItem } from '@/lib/inventory/lots/lotGuard';
import { apiError } from '@/lib/apiErrorResponse';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleScan(request: Request | NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    let checked = 0;
    let mismatched = 0;

    const companiesSnap = await db.collection('Companies').get();
    const companies = (companiesSnap?.docs || []).filter((d: any) => {
      const st = d.data()?.status;
      return st !== 'DELETED' && st !== 'PURGED';
    });

    for (const compDoc of companies) {
      const cc = compDoc.id;
      const listsSnap = await db.collection('Companies').doc(cc).collection('Lists').get();
      const listDocs = listsSnap?.docs || [];

      for (const listDoc of listDocs) {
        const listId = listDoc.id;
        const itemsSnap = await db
          .collection('Companies')
          .doc(cc)
          .collection('Lists')
          .doc(listId)
          .collection('Items')
          .get();

        const itemDocs = itemsSnap?.docs || [];
        for (const itemDoc of itemDocs) {
          const item = itemDoc.data() || {};
          if (!isLotItem(item)) {
            continue;
          }

          checked += 1;

          const lotsSnap = await db
            .collection('Companies')
            .doc(cc)
            .collection('InventoryLots')
            .where('warehouse_id', '==', listId)
            .where('inventory_item_id', '==', itemDoc.id)
            .get();

          let sigma = 0;
          for (const lDoc of lotsSnap?.docs || []) {
            const lData = lDoc.data() || {};
            if (lData.lot_scheme === 'V2') {
              sigma += Math.max(0, lData.lot_remaining_qty ?? 0);
            }
          }

          const assigned = typeof item.lot_assigned_qty === 'number' ? item.lot_assigned_qty : 0;
          const isMismatch = sigma !== assigned || item.lot_counter_mismatch === true;

          if (isMismatch) {
            mismatched += 1;
            if (item.lot_counter_mismatch !== true) {
              await markLotMismatchInTx(db, cc, listId, itemDoc.id);
            }
          }
        }
      }
    }

    console.log(`검사 ${checked} · 불일치 ${mismatched}`);
    return NextResponse.json({ checked, mismatched });
  } catch (error: any) {
    return apiError(error, 'LOT reconcile scan error', 500);
  }
}

export async function GET(request: Request | NextRequest) {
  return handleScan(request);
}

export async function POST(request: Request | NextRequest) {
  return handleScan(request);
}
