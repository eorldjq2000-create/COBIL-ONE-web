import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';
import { SEAT_MODULE_IDS, extraOf, loadSeatUsage, subscribedModules } from '@/lib/seats/moduleSeats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ImpactModule { module: string; limit: number; used: number }

/** 쿼리 seatIncluded_{moduleId}=N 만 읽는다. 정수 0~1000 이 아니면 무시. */
function parseIncluded(params: URLSearchParams): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of SEAT_MODULE_IDS) {
    const raw = params.get(`seatIncluded_${m}`);
    const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
    if (Number.isInteger(n) && n >= 0 && n <= 1000) out[m] = n;
  }
  return out;
}

/** 새 포함 인원으로 바꿨을 때 정원(포함+extra) < 사용 이 되는 ACTIVE 회사 목록. 읽기 전용. */
export async function GET(request: NextRequest) {
  const auth = await verifyAdmin(request);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const included = parseIncluded(request.nextUrl.searchParams);
    const targets = Object.keys(included);
    if (targets.length === 0) return NextResponse.json({ companies: [] });

    const snap = await adminDb.collection('Companies').where('subscriptionStatus', '==', 'ACTIVE').get();
    const companies: { code: string; name: string; modules: ImpactModule[] }[] = [];
    for (const doc of snap.docs) {
      const data = doc.data();
      if (data.status === 'DELETED') continue;
      const subscribed = subscribedModules(data);
      const mods = targets.filter((m) => subscribed.includes(m));
      if (mods.length === 0) continue;
      const used = await loadSeatUsage(adminDb, doc.id, subscribed);
      const hit = mods
        .map((m) => ({ module: m, limit: included[m] + extraOf(data, m), used: used[m] }))
        .filter((x) => x.limit < x.used);
      if (hit.length > 0) companies.push({ code: doc.id, name: data.company_name || data.name || doc.id, modules: hit });
    }
    return NextResponse.json({ companies });
  } catch (error: unknown) {
    console.error('Seat impact error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
