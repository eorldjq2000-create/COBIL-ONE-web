export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { docBranchUid } from '@/lib/branch/docBranch';
import {
  DEMO_CRM_LEADS,
  DEMO_CRM_CUSTOMERS,
  DEMO_CRM_OPPORTUNITIES,
  DEMO_QMS_INSPECTIONS,
  DEMO_QMS_NCRS,
  DEMO_QMS_CAPAS,
  DEMO_QMS_COAS,
  DEMO_ITEMS,
  DEMO_SALES_ORDERS,
  DEMO_BOMS,
} from '@/lib/demoData';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: '권한이 없습니다. (master 또는 admin 전용)' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    if (companySnap.exists) {
      const companyData = companySnap.data();
      if (companyData?.demo_seeded_at) {
        return NextResponse.json({ error: '이미 데모 데이터가 시딩된 회사입니다.' }, { status: 409 });
      }
    }

    const operationalCollections = ['Inventory_Lists', 'SalesOrders', 'JournalEntries'] as const;
    for (const col of operationalCollections) {
      const snap = await companyRef.collection(col).limit(1).get();
      if (!snap.empty) {
        return NextResponse.json({ error: '실제 데이터가 있는 회사에는 데모 데이터를 넣을 수 없습니다.' }, { status: 409 });
      }
    }

    const batch = adminDb.batch();
    batch.set(companyRef, { demo_seeded_at: FieldValue.serverTimestamp() }, { merge: true });

    // 1. CRM 리드 시딩
    DEMO_CRM_LEADS.forEach((lead) => {
      const docRef = companyRef.collection('crm_leads').doc();
      batch.set(docRef, { ...lead, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 2. CRM 고객사 시딩
    DEMO_CRM_CUSTOMERS.forEach((cust) => {
      const docRef = companyRef.collection('crm_customers').doc();
      batch.set(docRef, { ...cust, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 3. CRM 영업 기회 시딩
    DEMO_CRM_OPPORTUNITIES.forEach((opp) => {
      const docRef = companyRef.collection('crm_opportunities').doc();
      batch.set(docRef, { ...opp, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 4. QMS 검사 결과 시딩
    DEMO_QMS_INSPECTIONS.forEach((insp) => {
      const docRef = companyRef.collection('qms_inspection_results').doc();
      batch.set(docRef, { ...insp, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 5. QMS 부적합(NCR) 시딩
    DEMO_QMS_NCRS.forEach((ncr) => {
      const docRef = companyRef.collection('qms_ncrs').doc();
      batch.set(docRef, { ...ncr, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 6. QMS CAPA 시딩
    DEMO_QMS_CAPAS.forEach((capa) => {
      const docRef = companyRef.collection('qms_capas').doc();
      batch.set(docRef, { ...capa, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 7. QMS 성적서(CoA) 시딩
    DEMO_QMS_COAS.forEach((coa) => {
      const docRef = companyRef.collection('qms_coas').doc();
      batch.set(docRef, { ...coa, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    // 8. 창고 품목 & LOT 시딩
    DEMO_ITEMS.forEach((item) => {
      const docRef = companyRef.collection('Items').doc();
      batch.set(docRef, { ...item, id: docRef.id, seeded_by: uid, is_sample: true });

      const lotRef = companyRef.collection('InventoryLots').doc(`LOT-${docRef.id.slice(0, 6)}`);
      batch.set(lotRef, {
        lot_number: `LOT-202608-${docRef.id.slice(0, 4).toUpperCase()}`,
        sku_code: item.sku_code,
        item_name: item.item_name,
        quantity: item.quantity,
        hold_qty: 0,
        quality_status: 'RELEASED',
        created_at: new Date().toISOString(),
        is_sample: true,
      });
    });

    // 9. 수주/영업 주문 시딩
    DEMO_SALES_ORDERS.forEach((so) => {
      const docRef = companyRef.collection('SalesOrders').doc();
      batch.set(docRef, {
        order_number: `SO-202608-${docRef.id.slice(0, 5).toUpperCase()}`,
        customer_name: so.client,
        total_amount: so.amount,
        status: 'CONFIRMED',
        memo: so.memo,
        created_by: uid,
        created_by_name: user_name || '영업담당자',
        created_at: new Date().toISOString(),
        is_sample: true,
        branch_uid: docBranchUid({ common: true }),
      });
    });

    // 10. 생산 BOM 시딩
    DEMO_BOMS.forEach((bom) => {
      const docRef = companyRef.collection('ProductionBoms').doc();
      batch.set(docRef, { ...bom, id: docRef.id, seeded_by: uid, is_sample: true });
    });

    await batch.commit();

    return NextResponse.json({
      success: true,
      message: '영업, 품질, 생산, 창고의 실감나는 B2B 엔터프라이즈 데모 데이터가 Firestore에 성공적으로 생성되었습니다.',
      seededCounts: {
        crmLeads: DEMO_CRM_LEADS.length,
        crmCustomers: DEMO_CRM_CUSTOMERS.length,
        crmOpportunities: DEMO_CRM_OPPORTUNITIES.length,
        qmsInspections: DEMO_QMS_INSPECTIONS.length,
        qmsNcrs: DEMO_QMS_NCRS.length,
        qmsCapas: DEMO_QMS_CAPAS.length,
        qmsCoas: DEMO_QMS_COAS.length,
        itemsAndLots: DEMO_ITEMS.length,
        salesOrders: DEMO_SALES_ORDERS.length,
        boms: DEMO_BOMS.length,
      },
    }, { status: 201 });
  } catch (error: any) {
    return apiError(error, '서버 오류');
  }
}
