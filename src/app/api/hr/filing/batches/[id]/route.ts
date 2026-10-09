import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import { getBatch } from '@/services/hr/filing/batchRead';
import { updateBatch } from '@/services/hr/filing/batchUpdate';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  const guard = await guardInsuranceRequest(req);
  if (!guard.success) {
    return guard.response;
  }

  const resolvedParams = await params;
  const id = resolvedParams?.id;
  if (!id) {
    return NextResponse.json({ error: '신고 묶음 ID가 필요합니다.', code: 'INVALID_INPUT' }, { status: 400 });
  }

  const result = await getBatch(adminDb, guard.context, id);
  if (result.error) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  }

  return NextResponse.json(result.data, { status: 200 });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  const guard = await guardInsuranceRequest(req);
  if (!guard.success) {
    return guard.response;
  }

  const resolvedParams = await params;
  const id = resolvedParams?.id;
  if (!id) {
    return NextResponse.json({ error: '신고 묶음 ID가 필요합니다.', code: 'INVALID_INPUT' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '요청 본문이 올바른 JSON이 아닙니다.', code: 'INVALID_JSON' }, { status: 400 });
  }

  const result = await updateBatch(adminDb, guard.context, id, body);
  if (result.error) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  }

  return NextResponse.json(result.data, { status: 200 });
}

