import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { NextResponse } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { getAdminApp } from '@/lib/firebase-admin';
import { ScmPipelineService } from '@/services/scm-pipeline.service';
import { z } from 'zod';

getAdminApp();

const PipelineActionSchema = z.object({
  action: z.enum(['APPROVE_SALES']),
  orderId: z.string().min(1, 'Order ID is required'),
});

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('Project ID missing');
    const decodedToken = await verifyFirebaseIdToken(token, projectId);
    const companyCode = decodedToken.companyCode;

    if (!companyCode) {
      return NextResponse.json({ error: 'Company code not found in token' }, { status: 403 });
    }

    // Role-based verification (Defense in depth)
    const role = decodedToken.role as string;
    if (role !== 'master' && role !== 'admin' && role !== 'MANAGER') {
      return NextResponse.json({ error: 'Forbidden: Insufficient privileges for pipeline action' }, { status: 403 });
    }

    const body = await req.json();
    const result = PipelineActionSchema.safeParse(body);
    
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const { action, orderId } = result.data;

    if (action === 'APPROVE_SALES') {
      const res = await ScmPipelineService.approveSalesOrder(companyCode, orderId, decodedToken.uid);
      return NextResponse.json({ success: true, status: res.status });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  } catch (error: any) {
    console.error('API /trade/pipeline POST error:', error);
    if (error.message?.includes('Idempotency collision')) {
       return NextResponse.json({ error: 'Duplicate action blocked' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
