import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface DlqResponseItem {
  id: string;
  company_code: string | null;
  source: string;
  error_reason: string;
  created_at: number;
}

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);

    const snapshot = await adminDb
      .collection('System_DLQ')
      .where('resolved', '==', false)
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const items: DlqResponseItem[] = snapshot.docs.map((doc) => {
      const data = doc.data();
      const rawCreatedAt = data.created_at;
      let createdAtMs = Date.now();
      if (rawCreatedAt && typeof rawCreatedAt.toMillis === 'function') {
        createdAtMs = rawCreatedAt.toMillis();
      } else if (typeof rawCreatedAt === 'number') {
        createdAtMs = rawCreatedAt;
      }

      const source = data.original_collection ?? data.original_action?.event_type ?? '-';

      return {
        id: doc.id,
        company_code: data.company_code ?? null,
        source: String(source),
        error_reason: String(data.error_reason ?? ''),
        created_at: createdAtMs,
      };
    });

    return NextResponse.json({
      items,
      truncated: snapshot.size === 100,
    });
  } catch (error: unknown) {
    const err = error as { message?: string };
    const message = err?.message || 'ADMIN_DLQ_GET_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
