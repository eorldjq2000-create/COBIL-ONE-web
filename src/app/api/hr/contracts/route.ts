import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { logAuditAction } from '@/utils/auditLogger';
import { apiError } from '@/lib/apiErrorResponse';
import { ContractActionSchema } from '@/validators/hrContract.schema';

const getKstIso = () => new Date(Date.now() + 9 * 3600000).toISOString().replace('Z', '+09:00');

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if ('error' in auth || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    if (!userData.company_code) return NextResponse.json({ error: '소속 회사 코드가 없습니다' }, { status: 400 });

    const adminDb = getAdminDb();
    const isHrAdmin = userData.role === 'master' || userData.role === 'admin' ||
      (userData.permission_level || 10) >= 80 || (userData.custom_permissions as any)?.canViewHR === true;

    const ref = adminDb.collection('Companies').doc(userData.company_code).collection('EmploymentContracts');
    const snap = isHrAdmin ? await ref.get() : await ref.where('employee_uid', '==', uid).get();
    const contracts = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));

    return NextResponse.json({ success: true, contracts });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if ('error' in auth || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    const cc = userData.company_code;
    if (!cc) return NextResponse.json({ error: '소속 회사 코드가 없습니다' }, { status: 400 });

    const body = await request.json().catch(() => null);
    const parsed = ContractActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '유효성 검증 실패' }, { status: 400 });
    }
    const actionData = parsed.data;
    const adminDb = getAdminDb();
    const isHrAdmin = userData.role === 'master' || userData.role === 'admin' ||
      (userData.permission_level || 10) >= 80 || (userData.custom_permissions as any)?.canViewHR === true ||
      (await checkWritePermission(uid, cc, 'canViewHR', adminDb));
    const nowKst = getKstIso();

    if (actionData.action === 'CREATE') {
      if (!isHrAdmin) return NextResponse.json({ error: '인사 계약서 작성 권한이 없습니다' }, { status: 403 });
      const targetUserDoc = await adminDb.collection('Users').doc(actionData.employee_uid).get();
      if (!targetUserDoc.exists) return NextResponse.json({ error: '대상 직원을 찾을 수 없습니다' }, { status: 404 });
      const targetData = targetUserDoc.data();
      if (targetData?.company_code !== cc) return NextResponse.json({ error: '소속 회사의 직원만 등록 가능합니다' }, { status: 403 });

      const contractRef = adminDb.collection('Companies').doc(cc).collection('EmploymentContracts').doc();
      const newContract = {
        employee_uid: actionData.employee_uid,
        employee_name: targetData?.user_name || targetData?.name || '직원',
        contract_type: actionData.contract_type,
        start_date: actionData.start_date,
        end_date: actionData.end_date || null,
        wage_type: actionData.wage_type,
        wage_amount: actionData.wage_amount,
        work_hours_per_week: actionData.work_hours_per_week,
        duties: actionData.duties,
        status: 'DRAFT' as const,
        created_by: uid,
        created_at: nowKst,
        sent_at: null, signed_at: null, signer_uid: null, sign_ip: null, sign_user_agent: null,
      };
      await contractRef.set(newContract);
      try {
        logAuditAction(null, adminDb, {
          company_code: cc, branchCode: (userData.branch as string) || 'HQ', uid,
          name: (userData.user_name as string) || '관리자', rank: (userData.rank as string) || '사원',
          module: 'HR_CONTRACT', action: 'CREATE', documentId: contractRef.id, afterData: newContract,
        });
      } catch {}
      return NextResponse.json({ success: true, contract: { id: contractRef.id, ...newContract } }, { status: 201 });
    }

    const cRef = adminDb.collection('Companies').doc(cc).collection('EmploymentContracts').doc(actionData.contract_id);
    const cDoc = await cRef.get();
    if (!cDoc.exists) return NextResponse.json({ error: '계약서를 찾을 수 없습니다' }, { status: 404 });
    const contract = cDoc.data()!;

    if (actionData.action === 'SEND') {
      if (contract.created_by !== uid && !isHrAdmin) return NextResponse.json({ error: '발송 권한이 없습니다' }, { status: 403 });
      if (contract.status !== 'DRAFT') return NextResponse.json({ error: 'DRAFT 상태의 계약서만 발송할 수 있습니다' }, { status: 409 });
      await cRef.update({ status: 'SENT', sent_at: nowKst });
      return NextResponse.json({ success: true });
    }

    if (actionData.action === 'SIGN') {
      const fwd = request.headers.get('x-forwarded-for');
      const clientIp = (request as any).ip;
      const sign_ip = (fwd && fwd.split(',')[0].trim()) || (typeof clientIp === 'string' && clientIp.trim()) || 'unknown';
      const signUserAgent = request.headers.get('user-agent') || 'Unknown';

      try {
        await adminDb.runTransaction(async (transaction) => {
          const freshDoc = await transaction.get(cRef);
          if (!freshDoc.exists) {
            throw { customStatus: 404, message: '계약서를 찾을 수 없습니다' };
          }
          const current = freshDoc.data()!;
          if (current.employee_uid !== uid) {
            throw { customStatus: 403, message: '본인 계약서만 서명할 수 있습니다' };
          }
          if (current.status === 'SIGNED') {
            throw { customStatus: 409, message: '이미 서명이 완료된 계약서입니다' };
          }
          if (current.status !== 'SENT') {
            throw { customStatus: 400, message: '발송된(SENT) 계약서만 서명할 수 있습니다' };
          }
          transaction.update(cRef, {
            status: 'SIGNED',
            signed_at: nowKst,
            signer_uid: uid,
            sign_ip,
            sign_user_agent: signUserAgent,
          });
        });
        return NextResponse.json({ success: true });
      } catch (txError: any) {
        if (txError?.customStatus) {
          return NextResponse.json({ error: txError.message }, { status: txError.customStatus });
        }
        throw txError;
      }
    }

    if (actionData.action === 'UPDATE') {
      if (!isHrAdmin) return NextResponse.json({ error: '계약서 수정 권한이 없습니다' }, { status: 403 });
      if (contract.status === 'SIGNED') return NextResponse.json({ error: '서명 완료된 계약서는 수정할 수 없습니다' }, { status: 409 });
      if (contract.status !== 'DRAFT') return NextResponse.json({ error: 'DRAFT 상태의 계약서만 수정할 수 있습니다' }, { status: 409 });
      const updates: Record<string, any> = {};
      ['contract_type', 'start_date', 'end_date', 'wage_type', 'wage_amount', 'work_hours_per_week', 'duties'].forEach(f => {
        if ((actionData as any)[f] !== undefined) updates[f] = (actionData as any)[f];
      });
      await cRef.update(updates);
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: '알 수 없는 요청입니다' }, { status: 400 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
