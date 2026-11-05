import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import {
  createInternalTicket,
  getTicketList,
} from '@/services/helpdesk';
import {
  HelpdeskCategory,
  HelpdeskPriority,
  HelpdeskStatus,
} from '@/lib/helpdesk/types';
import { canAccessTicket, isHelpdeskOperator, sanitizeTicketForViewer } from '@/lib/helpdesk/access';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { z } from 'zod';

const createTicketSchema = z.object({
  category: z.enum([
    'IT_EQUIPMENT',
    'SOFTWARE',
    'FACILITY',
    'HR',
    'GENERAL',
  ]),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
  title: z.string().min(1, '제목은 필수 입력 항목입니다.'),
  content: z.string().min(1, '내용은 필수 입력 항목입니다.'),
  branch_uid: z.string().optional(),
});

export async function GET(request: NextRequest) {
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

    const { searchParams } = request.nextUrl;
    const status = (searchParams.get('status') as HelpdeskStatus) || undefined;
    const category = (searchParams.get('category') as HelpdeskCategory) || undefined;
    const priority = (searchParams.get('priority') as HelpdeskPriority) || undefined;
    const userBranch = typeof authResult.userData.branch_uid === 'string'
      ? authResult.userData.branch_uid
      : undefined;
    const isOperator = isHelpdeskOperator(authResult.userData);
    const branch_uid = isOperator
      ? (searchParams.get('branch_uid') || userBranch)
      : (userBranch || searchParams.get('branch_uid') || undefined);
    const search = searchParams.get('search') || undefined;
    const limit = Number(searchParams.get('limit')) || 100;

    const adminDb = getAdminDb();
    const switchOn = await readBranchSwitch(adminDb, company_code);
    const rawTickets = await getTicketList(adminDb, company_code, {
      status,
      category,
      priority,
      branch_uid,
      search,
      limit,
    });
    const tickets = rawTickets
      .filter((t) => canAccessTicket(t, authResult.uid!, authResult.userData, switchOn))
      .map((t) =>
        sanitizeTicketForViewer(t, authResult.uid!, authResult.userData)
      );

    return NextResponse.json({ success: true, tickets });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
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

    const json = await request.json();
    const parsed = createTicketSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const userBranch = typeof authResult.userData.branch_uid === 'string'
      ? authResult.userData.branch_uid
      : undefined;

    const ticket = await createInternalTicket(
      adminDb,
      company_code,
      parsed.data,
      {
        uid: authResult.uid!,
        name: String(authResult.userData.user_name || authResult.userData.name || ''),
        email: typeof authResult.userData.email === 'string' ? authResult.userData.email : undefined,
        department: typeof authResult.userData.department === 'string' ? authResult.userData.department : undefined,
        branch_uid: parsed.data.branch_uid || userBranch,
      }
    );

    return NextResponse.json({ success: true, ticket }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
