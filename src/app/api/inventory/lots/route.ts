import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString } from '@/lib/kst';
import { getLotPolicy } from '@/lib/inventory/lotPolicy';
import { isLotItem } from '@/lib/inventory/lots/lotGuard';
import { summarizeLotMonth } from '@/lib/inventory/lots/summarizeLotMonth';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { parseFormat, lotExportLimit, xlsxResponse, listSheets } from '@/lib/inventory/lots/lotXlsx';
import {
  isLotFilter,
  buildItemRow,
  matchesFilter,
} from '@/lib/inventory/lots/lotListView';
import {
  readWarehouse,
  warehouseInScope,
  readTrackedItemsPage,
  readItem,
  readOpenV2Lots,
  readLegacyOpenLots,
  readUnresolvedAutoOutsByWarehouse,
  readMonthStats,
} from '@/lib/inventory/lots/lotRead';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawWh = searchParams.get('warehouseId');
    const rawItem = searchParams.get('itemId');
    const rawFilter = searchParams.get('filter') || 'all';
    const rawCursor = searchParams.get('cursor');

    const warehouseId = rawWh ? rawWh.trim() : '';
    const itemId = rawItem ? rawItem.trim() : null;
    const filter = rawFilter.trim();
    const cursor = rawCursor ? rawCursor.trim() : null;

    if (!warehouseId || warehouseId.length > 128 || warehouseId.includes('/')) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }
    if (itemId !== null && (!itemId || itemId.length > 128 || itemId.includes('/'))) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }
    if (cursor !== null && (!cursor || cursor.length > 128 || cursor.includes('/'))) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }
    if (!isLotFilter(filter)) {
      return NextResponse.json({ error: 'INVALID_FILTER' }, { status: 400 });
    }
    const format = parseFormat(searchParams.get('format'));
    if (format === null) return NextResponse.json({ error: 'INVALID_FORMAT' }, { status: 400 });

    const auth = await authorizeLotRead(req);
    if ('res' in auth) {
      return auth.res;
    }
    const { db, cc, scope, nowMs } = auth.ctx;
    if (format === 'xlsx') {
      const limitRes = await lotExportLimit(auth.ctx.uid);
      if (limitRes) return limitRes;
    }

    const wh = await readWarehouse(db, cc, warehouseId);
    if (!wh || !warehouseInScope(scope, wh)) {
      return NextResponse.json({ error: 'WAREHOUSE_NOT_FOUND' }, { status: 404 });
    }

    let itemsToProcess: any[] = [];
    let nextCursor: string | null = null;
    if (itemId) {
      const item = await readItem(db, cc, warehouseId, itemId);
      if (!item) {
        return NextResponse.json({ error: 'ITEM_NOT_FOUND' }, { status: 404 });
      }
      if (isLotItem(item)) {
        itemsToProcess = [item];
      }
    } else {
      const page = await readTrackedItemsPage(db, cc, warehouseId, cursor);
      itemsToProcess = page.items;
      nextCursor = page.nextCursor;
    }

    const autoOutPendingMap = new Map<string, number>();
    let autoOutTruncated = false;
    const processedLots: Array<{ item: any; openLots: any[]; legacyLots: any[]; truncated: boolean }> = [];

    if (itemsToProcess.length > 0) {
      const autoOuts = await readUnresolvedAutoOutsByWarehouse(db, cc, warehouseId);
      autoOutTruncated = autoOuts.truncated;
      for (const ao of autoOuts.docs) {
        const iid = ao.inventory_item_id;
        if (iid) {
          autoOutPendingMap.set(iid, (autoOutPendingMap.get(iid) ?? 0) + 1);
        }
      }

      // ponytail: 품목당 쿼리 최대 2개 × 50 — 느리면 ITEM_PAGE 를 줄인다
      for (let i = 0; i < itemsToProcess.length; i += 10) {
        const chunk = itemsToProcess.slice(i, i + 10);
        const chunkResults = await Promise.all(
          chunk.map(async (item) => {
            const v2Res = await readOpenV2Lots(db, cc, warehouseId, item.id);
            const legacyRes =
              (item.lot_legacy_open ?? 0) > 0
                ? await readLegacyOpenLots(db, cc, warehouseId, item.id)
                : { lots: [], truncated: false };
            return { item, openLots: v2Res.lots, legacyLots: legacyRes.lots, truncated: v2Res.truncated };
          })
        );
        processedLots.push(...chunkResults);
      }
    }

    const filteredItems: any[] = [];
    const allLegacyLots: any[] = [];
    for (const p of processedLots) {
      const autoOutPending = autoOutPendingMap.get(p.item.id) ?? 0;
      const { row, legacy } = buildItemRow({
        itemId: p.item.id,
        item: p.item,
        warehouseId,
        openLots: p.openLots,
        legacyLots: p.legacyLots,
        autoOutPending,
        lotsTruncated: p.truncated,
        nowMs,
      });
      allLegacyLots.push(...legacy);
      const matched = matchesFilter(row, filter, nowMs);
      if (matched) {
        filteredItems.push(matched);
      }
    }

    const policyConf = await getLotPolicy(db, cc);
    const month = toKstDateString(new Date(nowMs)).slice(0, 7);
    const stats = await readMonthStats(db, cc, month);
    const month_ratio = summarizeLotMonth({ month, stats }).ratio;

    const payload = {
      warehouse: { id: wh.id, name: wh.name },
      filter,
      items: filteredItems,
      legacy_lots: allLegacyLots,
      month,
      month_ratio,
      warn_pct: policyConf.warn_pct,
      policy: policyConf.policy,
      next_cursor: nextCursor,
      auto_out_truncated: autoOutTruncated,
    };
    if (format === 'xlsx') return xlsxResponse('lot-list', nowMs, listSheets(payload));
    return NextResponse.json(payload);
  } catch (err: unknown) {
    return apiError(err);
  }
}
