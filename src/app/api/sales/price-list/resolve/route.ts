export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { authorizePriceList, priceListError } from '../_auth';
import { priceDocId, itemPriceKey, resolvePeriod, type ClientPriceDoc } from '@/lib/sales/clientPrice';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { toKstDateString } from '@/lib/kst';

const MAX_LINES = 200;

type Line = { item_id?: string | null; price_key?: string };

// 수주·견적 화면 표시용. 서버 계산(orderPricing)과 같은 순수 함수(resolvePeriod·itemPriceKey)를 공유한다.
export async function POST(req: NextRequest) {
  try {
    const auth = await authorizePriceList(req, 'V');
    if (auth instanceof NextResponse) return auth;
    const body = await req.json().catch(() => null) as { client_id?: unknown; lines?: unknown } | null;
    const clientId = typeof body?.client_id === 'string' ? body.client_id : '';
    const lines = Array.isArray(body?.lines) ? (body?.lines as Line[]) : null;
    if (!clientId || !lines || lines.length > MAX_LINES) {
      return NextResponse.json({ error: 'client_id 와 lines(최대 200)가 필요합니다.', code: 'INVALID_INPUT' }, { status: 400 });
    }
    const db = getFirestore();
    const company = db.collection('Companies').doc(auth.company_code);
    const client = await company.collection('Clients').doc(clientId).get();
    const cData = client.data() as { is_deleted?: boolean; status?: string } | undefined;
    if (!client.exists || cData?.is_deleted || cData?.status === 'INACTIVE') {
      return NextResponse.json({ error: '거래처를 찾을 수 없습니다.', code: 'CLIENT_NOT_FOUND' }, { status: 404 });
    }
    const masters = new Map<string, { id: string; sku_code: string; price: number }>();
    for (const it of await listCompanyItems(db, auth.company_code)) {
      const m = { id: it.id, sku_code: typeof it.data.sku_code === 'string' ? it.data.sku_code : '', price: Number(it.data.price) || 0 };
      if (!masters.has(it.id)) masters.set(it.id, m);
      if (m.sku_code && !masters.has(m.sku_code)) masters.set(m.sku_code, m);
    }
    const keys = lines.map(l => {
      const m = l.item_id ? masters.get(l.item_id) || { id: l.item_id, sku_code: '', price: 0 } : null;
      try { return { m, key: itemPriceKey(m, l.price_key) }; } catch { return { m, key: null }; }
    });
    const refs = new Map(keys.filter(k => k.key).map(k => {
      const id = priceDocId(clientId, k.key as string);
      return [id, company.collection('ClientPrices').doc(id)] as const;
    }));
    const snaps = refs.size ? await db.getAll(...refs.values()) : [];
    const docs = new Map(snaps.filter(s => s.exists).map(s => [s.id, s.data() as ClientPriceDoc]));
    const today = toKstDateString();
    const prices: Record<number, { unit_price: number; source: string; version?: number; valid_to?: string | null }> = {};
    keys.forEach((k, idx) => {
      const period = k.key ? resolvePeriod(docs.get(priceDocId(clientId, k.key))?.periods, today) : null;
      if (period) prices[idx] = { unit_price: period.unit_price, source: 'PRICE_LIST', version: period.version, valid_to: period.valid_to };
      else if (k.m && k.m.price > 0) prices[idx] = { unit_price: k.m.price, source: 'MASTER' };
    });
    return NextResponse.json({ success: true, prices });
  } catch (error) {
    return priceListError(error);
  }
}
