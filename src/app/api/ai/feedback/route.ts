import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const body = await req.json();
    const { type, query, response, reason, user_id } = body;

    const companyCodeInBody = body.company_code || body.companyId;
    if (
      companyCodeInBody &&
      authResult.userData.company_code &&
      companyCodeInBody !== authResult.userData.company_code
    ) {
      return NextResponse.json(
        { error: 'Forbidden: 타사 리소스에 접근할 수 없습니다.' },
        { status: 403 }
      );
    }

    if (!type || !query || !response) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const ALLOWED_TYPES = new Set(['positive', 'negative', 'model_judgment']);
    if (typeof type !== 'string' || !ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: 'Invalid feedback type' }, { status: 400 });
    }

    if (typeof query !== 'string' || typeof response !== 'string') {
      return NextResponse.json({ error: 'Query and response must be strings' }, { status: 400 });
    }

    const trimmedQuery = query.slice(0, 4000);
    const trimmedResponse = response.slice(0, 4000);
    const trimmedReason = typeof reason === 'string' ? reason.slice(0, 200) : null;

    const feedbackRef = adminDb.collection('AiFeedbacks').doc();
    await feedbackRef.set({
      type,
      query: trimmedQuery,
      response: trimmedResponse,
      reason: trimmedReason,
      user_id: authResult.uid || 'anonymous',
      company_code: authResult.userData.company_code || null,
      created_at: new Date()
    });

    return NextResponse.json({ success: true, id: feedbackRef.id });
  } catch (error: any) {
    return apiError(error);
  }
}
