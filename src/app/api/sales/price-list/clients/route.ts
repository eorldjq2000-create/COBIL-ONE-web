export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { authorizePriceList, priceListError } from '../_auth';

const PAGE = 200;
const WANT = 30;
const MAX_PAGES = 10;

// 거래처 선택기용 서버 검색 + 문서 id 커서 (Review #15 — 100개 초과 회사도 전부 선택 가능)
export async function GET(req: NextRequest) {
  try {
    const auth = await authorizePriceList(req, 'V');
    if (auth instanceof NextResponse) return auth;
    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    let cursor = req.nextUrl.searchParams.get('cursor') || undefined;
    const col = getFirestore().collection('Companies').doc(auth.company_code).collection('Clients');
    const clients: { id: string; client_name: string }[] = [];
    let more = false;
    for (let page = 0; page < MAX_PAGES && clients.length < WANT; page += 1) {
      let query = col.orderBy('__name__').limit(PAGE);
      if (cursor) query = query.startAfter(cursor);
      const snap = await query.get();
      for (const d of snap.docs) {
        const c = d.data() as { client_name?: string; contact?: string; email?: string; is_deleted?: boolean; status?: string };
        if (c.is_deleted || c.status === 'INACTIVE') continue;
        const hay = `${c.client_name || ''} ${c.contact || ''} ${c.email || ''}`.toLowerCase();
        if (!q || hay.includes(q)) clients.push({ id: d.id, client_name: c.client_name || d.id });
      }
      more = snap.docs.length >= PAGE;
      cursor = snap.docs.length ? snap.docs[snap.docs.length - 1].id : cursor;
      if (!more) break;
    }
    return NextResponse.json({ success: true, clients, nextCursor: more ? cursor : undefined });
  } catch (error) {
    return priceListError(error);
  }
}
