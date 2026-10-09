export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { readBranchSwitch, filterByScope, applyBranchesParam } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { summarizeWarehouse, type PalletItem } from '@/lib/inventory/palletCapacity';

export interface WarehouseCapacitySummaryItem {
  id: string;
  name: string;
  branch_uid: string | null;
  capacity: number | null;
  usedPallets: number;
  missingCount: number;
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult && authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status || 401 });
    }
    if (!authResult.uid || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { company_code, role } = authResult.userData;

    const entitlement = await checkModuleEntitlement(company_code, 'scm', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const db = getAdminDb();
    const switchOn = await readBranchSwitch(db, company_code);
    const userScope = branchScope(authResult.userData, switchOn);
    const effectiveScope = applyBranchesParam(userScope, req.nextUrl.searchParams.get('branches'));

    const listsSnap = await db.collection('Companies').doc(company_code).collection('Inventory_Lists').get();
    const activeLists = (listsSnap?.docs || []).filter((d: any) => {
      const data = typeof d.data === 'function' ? d.data() : d.data;
      return data?.is_deleted !== true;
    });

    const scopedDocs = filterByScope(
      activeLists.map((d: any) => {
        const data = typeof d.data === 'function' ? d.data() : d.data;
        return { doc: d, branch_uid: data?.branch_uid };
      }),
      effectiveScope
    ).map((x: any) => x.doc);

    const warehouses: WarehouseCapacitySummaryItem[] = await Promise.all(
      scopedDocs.map(async (docSnap: any) => {
        const data = typeof docSnap.data === 'function' ? docSnap.data() : docSnap.data || {};
        const rawCap = data.capacity_pallets;
        const capacity =
          typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap > 0
            ? Math.floor(rawCap)
            : null;

        const itemsSnap = await db
          .collection('Companies')
          .doc(company_code)
          .collection('Lists')
          .doc(docSnap.id)
          .collection('Items')
          .get();

        const items: PalletItem[] = (itemsSnap?.docs || []).map((idoc: any) => {
          const idata = typeof idoc.data === 'function' ? idoc.data() : idoc.data || {};
          return {
            quantity: Number(idata.quantity || 0),
            units_per_pallet:
              idata.units_per_pallet !== undefined && idata.units_per_pallet !== null
                ? Number(idata.units_per_pallet)
                : null,
            is_deleted: idata.is_deleted === true,
          };
        });

        const { usedPallets, missingCount } = summarizeWarehouse(items);

        return {
          id: docSnap.id,
          name: data.list_name || '',
          branch_uid: data.branch_uid ?? null,
          capacity,
          usedPallets,
          missingCount,
        };
      })
    );

    let totalCapacity = 0;
    let hasAnyCapacity = false;
    let totalUsed = 0;
    let totalMissing = 0;

    for (const wh of warehouses) {
      if (wh.capacity !== null) {
        totalCapacity += wh.capacity;
        hasAnyCapacity = true;
      }
      totalUsed += wh.usedPallets;
      totalMissing += wh.missingCount;
    }

    const total = {
      capacity: hasAnyCapacity ? totalCapacity : null,
      usedPallets: totalUsed,
      missingCount: totalMissing,
    };

    return NextResponse.json({ success: true, warehouses, total });
  } catch (error: any) {
    return apiError(error);
  }
}
