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

    const feedbackRef = adminDb.collection('AiFeedbacks').doc();
    await feedbackRef.set({
      type,
      query,
      response,
      reason: reason || null,
      user_id: user_id || authResult.uid || 'anonymous',
      created_at: new Date()
    });

    return NextResponse.json({ success: true, id: feedbackRef.id });
  } catch (error: any) {
    return apiError(error);
  }
}
