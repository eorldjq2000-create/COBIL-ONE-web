export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { apiError } from '@/lib/apiErrorResponse';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { docBranchUid } from '@/lib/branch/docBranch';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const { id: ncrId } = await params;
    const body = await req.json().catch(() => ({}));
    const {
      title,
      d1_team,
      d3_containment,
      target_date,
    } = body;

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const ncrRef = companyRef.collection('qms_ncrs').doc(ncrId);

    const txResult = await adminDb.runTransaction(async (tx) => {
      const ncrSnap = await tx.get(ncrRef);
      if (!ncrSnap.exists) {
        throw Object.assign(new Error('해당 NCR 문서를 찾을 수 없습니다.'), { status: 404 });
      }

      const ncrData = ncrSnap.data()!;
      if (ncrData.stage === 'CAPA_ESCALATED' && ncrData.capa_id) {
        return {
          idempotent: true,
          id: ncrData.capa_id,
          capaNumber: ncrData.capa_number || '',
        };
      }

      const itemCode = ncrData.item?.matCode || ncrData.item?.canonicalCode || ncrData.item?.item_code || '';
      const itemName = ncrData.item?.itemName || ncrData.item?.item_name || '부적합 품목';
      const lotNumber = ncrData.lot?.lotNumber || ncrData.lot?.lot_number || '';
      const defectDesc = ncrData.notes || ncrData.defect_description || ncrData.title || '';

      const capaDocNo = await generateDocNumber({
        company_code,
        prefix: 'CAPA',
        transaction: tx,
      });

      const capaRef = companyRef.collection('qms_capas').doc();
      const nowIso = new Date().toISOString();
      const capaRecord = {
        capa_number: capaDocNo,
        title: title || `[${ncrData.ncr_number || ncrId}] ${itemName} 부적합 시정조치 요구서`,
        source: 'NCR_ESCALATION',
        ncr_id: ncrId,
        ncr_number: ncrData.ncr_number || '',
        item_code: itemCode,
        item_name: itemName,
        lot_number: lotNumber,
        affected_qty: Number(ncrData.affected_qty || 0),
        status: 'D1_TEAM_ASSIGNED',
        d1_team: Array.isArray(d1_team) ? d1_team : (d1_team ? [d1_team] : []),
        d2_problem: `[${itemName} / LOT: ${lotNumber}] ${defectDesc}`,
        d3_containment: typeof d3_containment === 'string' ? d3_containment : '',
        d4_root_cause_5why: '',
        d5_corrective_action: '',
        d6_implementation_plan: '',
        d7_prevent_recurrence: '',
        target_date: target_date || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        issuer_id: uid,
        issuer_name: user_name || '품질관리자',
        created_at: nowIso,
        updated_at: nowIso,
        branch_uid: docBranchUid({ actor: authResult.userData, source: ncrData }),
      };

      tx.set(capaRef, capaRecord);
      tx.update(ncrRef, {
        stage: 'CAPA_ESCALATED',
        capa_id: capaRef.id,
        capa_number: capaDocNo,
        updated_at: nowIso,
      });

      return {
        id: capaRef.id,
        capaNumber: capaDocNo,
        capa: { id: capaRef.id, ...capaRecord },
      };
    });

    return NextResponse.json({ success: true, ...txResult }, { status: txResult.idempotent ? 200 : 201 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
