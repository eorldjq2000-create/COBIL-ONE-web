import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { isHqBranch } from '@/lib/branch/isHqBranch';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { db } from '@/lib/firebaseAdmin';
import { calculateLineAmount, AmountOverflowError, InvalidAmountError } from '@/lib/sales/orderAmounts';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const branch = authResult.userData.branch;
    const isHQ = !branch || isHqBranch(branch) || authResult.userData.role === 'HQ' || authResult.userData.role === 'admin';

    let q = db.collection('Companies').doc(company_code).collection('Quotations').orderBy('created_at', 'desc').limit(100);
    if (!isHQ && branch) {
      q = db.collection('Companies').doc(company_code).collection('Quotations').where('branch_id', '==', branch).orderBy('created_at', 'desc').limit(100) as any;
    }

    const snap = await q.get();
    const quotations = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));

    return NextResponse.json({ success: true, quotations });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const uid = authResult.uid;
    const userBranch = authResult.userData.branch || '본사';

    const body = await req.json();
    const {
      client_id,
      client_name,
      client_biz_no,
      client_ceo,
      client_email,
      client_phone,
      client_address,
      valid_until,
      delivery_terms,
      payment_terms,
      items,
      memo,
      vat_included,
      branch_id
    } = body;

    if (!client_name || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: '거래처와 최소 1개 이상의 품목을 입력해주세요.' }, { status: 400 });
    }
    if (items.length > 200) {
      return NextResponse.json({ error: '한 번에 등록 가능한 품목 수는 최대 200개입니다.' }, { status: 400 });
    }

    if (client_id) {
      const clientSnap = await db.collection('Companies').doc(company_code).collection('Clients').doc(client_id).get();
      if (!clientSnap.exists) {
        return NextResponse.json({ error: '해당 거래처를 찾을 수 없습니다.', code: 'CLIENT_NOT_FOUND' }, { status: 404 });
      }
      const cData = clientSnap.data() as { is_deleted?: boolean; status?: string } | undefined;
      if (cData?.is_deleted || cData?.status === 'INACTIVE') {
        return NextResponse.json({ error: '비활성화되었거나 삭제된 거래처입니다.', code: 'CLIENT_NOT_FOUND' }, { status: 404 });
      }
    }

    const quotation_no = await generateDocNumber({
      company_code,
      prefix: 'QT',
    });

    let total_supply_amount = 0;
    let total_vat = 0;

    const mappedItems = items.map((item: any, idx: number) => {
      const qty = Number(item.qty) || 0;
      const unit_price = Number(item.unit_price) || 0;
      const isVatInc = Boolean(vat_included);

      let supply_amount = 0;
      let vat = 0;
      let total_amount = 0;

      if (qty === 0) {
        supply_amount = 0;
        vat = 0;
        total_amount = 0;
      } else if (unit_price < 0) {
        if (isVatInc) {
          total_amount = Math.floor(qty * unit_price);
          supply_amount = Math.floor((total_amount * 10) / 11);
          vat = total_amount - supply_amount;
        } else {
          supply_amount = Math.floor(qty * unit_price);
          vat = Math.floor(supply_amount * 0.1);
          total_amount = supply_amount + vat;
        }
      } else {
        const lineRes = calculateLineAmount({ quantity: qty, unit_price, vat_included: isVatInc });
        supply_amount = lineRes.supply_amount;
        vat = lineRes.vat;
        total_amount = lineRes.total_amount;
      }

      total_supply_amount += supply_amount;
      total_vat += vat;

      return {
        item_id: item.item_id || `item_${idx + 1}`,
        item_name: item.item_name || '',
        spec: item.spec || '',
        qty,
        unit_price,
        supply_amount,
        vat,
        total_amount,
        remark: item.remark || ''
      };
    });

    const total_amount = total_supply_amount + total_vat;

    const docRef = db.collection('Companies').doc(company_code).collection('Quotations').doc();
    const quotationData = {
      quotation_no,
      revision: 1,
      company_code,
      branch_id: branch_id || userBranch,
      client_id: client_id || '',
      client_name,
      client_biz_no: client_biz_no || '',
      client_ceo: client_ceo || '',
      client_email: client_email || '',
      client_phone: client_phone || '',
      client_address: client_address || '',
      valid_until: valid_until || '',
      delivery_terms: delivery_terms || '',
      payment_terms: payment_terms || '',
      items: mappedItems,
      total_supply_amount,
      total_vat,
      total_amount,
      vat_included: Boolean(vat_included),
      status: 'DRAFT',
      memo: memo || '',
      created_by: uid,
      created_at: new Date(),
      updated_at: new Date()
    };

    await docRef.set(quotationData);

    return NextResponse.json({ success: true, id: docRef.id, quotation_no });
  } catch (error: any) {
    if (error?.code === 'AMOUNT_OVERFLOW' || error?.code === 'INVALID_PRICE') {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
    }
    return apiError(error);
  }
}
