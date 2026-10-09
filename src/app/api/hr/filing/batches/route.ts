import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import { createBatch } from '@/services/hr/filing/batchCreate';
import { listBatches, eventMarks } from '@/services/hr/filing/batchRead';
import type { FilingAgency, FilingKind } from '@/lib/hr/filing/forms';

export async function POST(req: NextRequest) {
  const guard = await guardInsuranceRequest(req);
  if (!guard.success) {
    return guard.response;
  }

  const idemKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
  if (!idemKey || !idemKey.trim()) {
    return NextResponse.json(
      { error: 'Idempotency-Key 헤더가 필요합니다.', code: 'MISSING_IDEMPOTENCY_KEY' },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '요청 본문이 올바르지 않습니다.', code: 'INVALID_INPUT' }, { status: 400 });
  }

  const result = await createBatch(adminDb, guard.context, body, idemKey.trim());
  if (result.error) {
    return NextResponse.json(
      { error: result.error, code: result.code, ...(result.batch_id ? { batch_id: result.batch_id } : {}) },
      { status: result.status }
    );
  }

  return NextResponse.json(result.data, { status: 201 });
}

export async function GET(req: NextRequest) {
  const guard = await guardInsuranceRequest(req);
  if (!guard.success) {
    return guard.response;
  }

  const url = new URL(req.url);
  const eventMarksParam = url.searchParams.get('event_marks');

  if (eventMarksParam !== null) {
    const eventIds = eventMarksParam ? eventMarksParam.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const marksRes = await eventMarks(adminDb, guard.context, eventIds);
    return NextResponse.json({ event_marks: marksRes.data });
  }

  const status = url.searchParams.get('status') || undefined;
  const kind = (url.searchParams.get('kind') as FilingKind) || undefined;
  const agency = (url.searchParams.get('agency') as FilingAgency) || undefined;
  const cursor = url.searchParams.get('cursor') || undefined;

  const listRes = await listBatches(adminDb, guard.context, { status, kind, agency, cursor });
  return NextResponse.json(listRes.data, { status: listRes.status });
}
