import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { calculateInboundMovingAverage, calculateOutboundValuation } from '@/lib/inventory/movingAverageValuationEngine';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    
    const decoded = await adminAuth.verifyIdToken(token);
    const userDoc = await adminDb.collection('Users').doc(decoded.uid).get();
    if (!userDoc.exists) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    const company_code = userDoc.data()?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company associated' }, { status: 400 });

    const body = await req.json();
    const { action, payload } = body; // action: 'INBOUND' | 'OUTBOUND' | 'GET_VALUATION'

    if (action === 'INBOUND') {
      const result = calculateInboundMovingAverage(payload);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'OUTBOUND') {
      const result = calculateOutboundValuation(payload);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'GET_VALUATION') {
      const snap = await adminDb.collection('Companies').doc(company_code).collection('Items').get();
      let totalValuation = 0;
      const items = snap.docs.map((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
        const d = doc.data();
        const qty = Number(d.stock || d.quantity || 0);
        const cost = Number(d.moving_average_cost || d.cost_price || d.price || 0);
        const val = Math.round(qty * cost);
        totalValuation += val;
        return {
          id: doc.id,
          name: d.name || '품목',
          quantity: qty,
          moving_average_cost: cost,
          valuation_amount: val,
        };
      });

      return NextResponse.json({ success: true, totalValuation, items });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return apiError(err);
  }
}
