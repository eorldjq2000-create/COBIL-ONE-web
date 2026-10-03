export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { authorizePriceList, priceListError } from './_auth';
import { PriceListService } from '@/services/sales/priceList';
import { resolvePeriod, type PricePeriod } from '@/lib/sales/clientPrice';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { toKstDateString } from '@/lib/kst';

// 본문의 company_code·금액 필드는 스키마에 없어 zod 가 버린다. 회사 코드는 토큰에서만.
const SaveSchema = z.object({
  client_id: z.string().min(1).max(128).regex(/^[^/|]+$/).refine(v => v !== '..' && v !== '.'),
  item_id: z.string().min(1).max(128).nullable().optional(),
  price_key: z.string().max(40).optional(),
  item_name: z.string().max(100).optional(),
  unit_price: z.number().int(),
  valid_from: z.string().max(10).optional(),
  valid_to: z.string().max(10).nullable().optional(),
  note: z.string().max(200).optional(),
  expected_rev: z.number().int().min(0),
  period_version: z.number().int().optional(),
  idempotency_key: z.string().min(1).max(128).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizePriceList(req, 'V');
    if (auth instanceof NextResponse) return auth;
    const clientId = req.nextUrl.searchParams.get('client_id') || '';
    if (!clientId) return NextResponse.json({ error: 'client_id 가 필요합니다.', code: 'INVALID_INPUT' }, { status: 400 });
    const { items, nextCursor } = await PriceListService.list(
      auth.company_code, clientId, 200, req.nextUrl.searchParams.get('cursor') || undefined,
    );
    const today = toKstDateString();
    const out = items.map(it => ({
      priceId: it.id, item_key: it.item_key, item_name: it.item_name, sku_code: it.sku_code ?? null,
      periods: it.periods, rev: it.rev, current: resolvePeriod(it.periods as PricePeriod[], today),
    }));
    return NextResponse.json({ success: true, items: out, nextCursor });
  } catch (error) {
    return priceListError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizePriceList(req, 'W');
    if (auth instanceof NextResponse) return auth;
    const parsed = SaveSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payload', code: 'INVALID_INPUT', details: parsed.error.issues }, { status: 400 });
    }
    const body = parsed.data;
    const idem = body.idempotency_key || req.headers.get('idempotency-key') || undefined;
    let masterItem: { id: string; sku_code: string; name: string } | null = null;
    if (body.item_id) {
      const found = (await listCompanyItems(getFirestore(), auth.company_code)).find(i => i.id === body.item_id || i.data.sku_code === body.item_id);
      if (!found) return NextResponse.json({ error: '품목을 찾을 수 없습니다.', code: 'ITEM_NOT_FOUND' }, { status: 404 });
      masterItem = { id: found.id, sku_code: String(found.data.sku_code || ''), name: String(found.data.item_name || '') };
    }
    const res = await PriceListService.save({
      ...body, company_code: auth.company_code, uid: auth.uid, idempotency_key: idem, masterItem,
    });
    return NextResponse.json({ success: true, ...res }, { status: body.expected_rev === 0 && body.period_version === undefined ? 201 : 200 });
  } catch (error) {
    return priceListError(error);
  }
}
