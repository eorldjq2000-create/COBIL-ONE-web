import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { ScmPipelineService } from '@/services/scm-pipeline.service';
import { emitWebhook } from '@/lib/webhooks/emitWebhook';
import { z } from 'zod';

const PipelineActionSchema = z.object({
  action: z.enum(['APPROVE_SALES', 'REJECT_SALES']),
  orderId: z.string().min(1, 'Order ID is required'),
  reason: z.string().optional(),
}).strict();

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.userData || !authResult.uid) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status !== 200 ? authResult.status : 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found in user profile' }, { status: 403 });
    }

    const role = authResult.userData.role as string | undefined;
    const uid = authResult.uid;
    const adminDb = getAdminDb();
    const hasPermission =
      role === 'master' ||
      role === 'admin' ||
      role === 'MANAGER' ||
      (await checkWritePermission(uid, company_code, 'canApproveOrders', adminDb));

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient privileges for pipeline action' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const result = PipelineActionSchema.safeParse(body);
    
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const { action, orderId, reason } = result.data;

    if (action === 'APPROVE_SALES') {
      const res = await ScmPipelineService.approveSalesOrder(company_code, orderId, authResult.uid, {
        role,
        canApprovePrice: hasPermission,
      });
      emitWebhook(company_code, 'sales_order.confirmed', orderId);
      return NextResponse.json({ success: true, status: res.status });
    }

    if (action === 'REJECT_SALES') {
      const res = await ScmPipelineService.rejectSalesOrder(company_code, orderId, authResult.uid, reason);
      return NextResponse.json({ success: true, status: res.status });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  } catch (error: any) {
    console.error('API /trade/pipeline POST error:', error);
    if (error.message?.includes('Idempotency collision')) {
       return NextResponse.json({ error: 'Duplicate action blocked' }, { status: 409 });
    }
    return apiError(error, 'Internal Server Error');
  }
}

