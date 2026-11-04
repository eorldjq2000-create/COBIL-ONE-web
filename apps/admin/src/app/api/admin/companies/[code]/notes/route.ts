import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NoteCreateSchema = z.object({
  content: z.string().trim().min(1, '메모 내용을 입력해주세요.').max(1000, '메모는 최대 1000자까지 가능합니다.'),
});

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    await verifyAdmin(request);
  } catch (caught: any) {
    const str = String(caught);
    const isForbidden = str.includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const { code } = await params;
  if (!code) return createErrorResponse('INVALID_REQUEST: Company code is required.', 400);

  try {
    const snap = await adminDb
      .collection('Companies')
      .doc(code)
      .collection('AdminNotes')
      .orderBy('created_at', 'desc')
      .limit(20)
      .get();

    const items = snap.docs.map((doc) => ({
      id: doc.id,
      content: doc.data().content || '',
      author_email: doc.data().author_email || '',
      author_uid: doc.data().author_uid || '',
      created_at: doc.data().created_at || null,
    }));

    return NextResponse.json({ success: true, notes: items });
  } catch {
    return createErrorResponse('메모 목록 조회에 실패했습니다.', 500);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught: any) {
    const str = String(caught);
    const isForbidden = str.includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const rateCheck = await checkRateLimit(`admin_company_notes_${adminSession.uid}`, 30, 3600);
  if (!rateCheck.success) {
    return createErrorResponse('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.', 429);
  }

  const { code } = await params;
  if (!code) return createErrorResponse('INVALID_REQUEST: Company code is required.', 400);

  let rawBody: any;
  try {
    rawBody = await request.json();
  } catch {
    return createErrorResponse('잘못된 JSON 형식입니다.', 400);
  }

  const parsed = NoteCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return createErrorResponse(parsed.error.issues[0]?.message || '잘못된 입력값입니다.', 400);
  }

  try {
    const noteRef = await adminDb
      .collection('Companies')
      .doc(code)
      .collection('AdminNotes')
      .add({
        content: parsed.data.content,
        author_uid: adminSession.uid,
        author_email: adminSession.email,
        created_at: FieldValue.serverTimestamp(),
      });

    await logAuditEvent('CREATE_COMPANY_NOTE', adminSession, {
      company_code: code,
      noteId: noteRef.id,
      noteLength: parsed.data.content.length,
    });

    return NextResponse.json({ success: true, id: noteRef.id }, { status: 201 });
  } catch {
    return createErrorResponse('메모 저장에 실패했습니다.', 500);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught: any) {
    const str = String(caught);
    const isForbidden = str.includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const rateCheck = await checkRateLimit(`admin_company_notes_del_${adminSession.uid}`, 30, 3600);
  if (!rateCheck.success) {
    return createErrorResponse('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.', 429);
  }

  const { code } = await params;
  const noteId = request.nextUrl.searchParams.get('noteId');
  if (!code || !noteId) {
    return createErrorResponse('INVALID_REQUEST: Company code and noteId are required.', 400);
  }

  try {
    const noteRef = adminDb.collection('Companies').doc(code).collection('AdminNotes').doc(noteId);
    const noteDoc = await noteRef.get();
    if (!noteDoc.exists) {
      return createErrorResponse('해당 메모를 찾을 수 없습니다.', 404);
    }

    await noteRef.delete();

    await logAuditEvent('DELETE_COMPANY_NOTE', adminSession, {
      company_code: code,
      noteId,
    });

    return NextResponse.json({ success: true });
  } catch {
    return createErrorResponse('메모 삭제에 실패했습니다.', 500);
  }
}
