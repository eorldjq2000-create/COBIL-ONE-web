import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import { canViewPayrollDerived } from '@/lib/hr/insurance/access.logic';
import { getBatch } from '@/services/hr/filing/batchRead';
import { generateBatchFile } from '@/services/hr/filing/batchFile';
import { writeEvent } from '@/lib/audit/accessLog';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(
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

  const batchCheck = await getBatch(adminDb, guard.context, id);
  if (batchCheck.status !== 200 || !batchCheck.data) {
    return NextResponse.json({ error: batchCheck.error, code: batchCheck.code }, { status: batchCheck.status });
  }

  const batch = batchCheck.data as any;
  if (batch.kind === 'WITHHOLDING_STATEMENT' && !canViewPayrollDerived(guard.context.userData)) {
    return NextResponse.json({ error: '지급명세서 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
  }

  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다.', code: 'INVALID_BODY' }, { status: 400 });
  }

  if (text.length > 65536) {
    return NextResponse.json({ error: '요청 본문이 너무 큽니다.', code: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
  }

  let body: any;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: '요청 본문이 올바른 JSON이 아닙니다.', code: 'INVALID_JSON' }, { status: 400 });
  }

  try {
    const result = await generateBatchFile(adminDb, guard.context, id, body, {
      writeEvent,
      req,
    });

    if (result.status !== 200) {
      return NextResponse.json(
        { error: result.error, code: result.code, ...(result.errors ? { errors: result.errors } : {}) },
        { status: result.status }
      );
    }

    const isXlsx = result.filename?.endsWith('.xlsx');
    const contentType = isXlsx
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/plain; charset=EUC-KR';
    const encodedFilename = encodeURIComponent(result.filename || 'filing.dat');

    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Content-Disposition', `attachment; filename*=UTF-8''${encodedFilename}`);
    headers.set('Cache-Control', 'no-store, private');
    if (result.unverified) {
      headers.set('X-Filing-Unverified', '1');
    }

    return new NextResponse(result.bytes ? new Uint8Array(result.bytes) : null, { status: 200, headers });
  } catch (err: unknown) {
    return apiError(err);
  }
}
