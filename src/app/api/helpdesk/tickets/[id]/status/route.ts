import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { transitionTicketStatus } from '@/services/helpdesk';
import { z } from 'zod';

const statusSchema = z.object({
  status: z.enum([
    'OPEN',
    'ASSIGNED',
    'IN_PROGRESS',
    'RESOLVED',
    'REOPENED',
    'CANCELLED',
  ]),
  note: z.string().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { id } = await params;
    const json = await request.json();
    const parsed = statusSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const ticket = await transitionTicketStatus(
      adminDb,
      company_code,
      id,
      parsed.data.status,
      parsed.data.note,
      {
        uid: authResult.uid!,
        name: authResult.userData.user_name || authResult.userData.name,
      }
    );

    return NextResponse.json({ success: true, ticket });
  } catch (error: any) {
    return apiError(error);
  }
}
