import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { toKstDateString } from '@/lib/kst';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import crypto from 'crypto';

class RecordNotFoundError extends Error {}
class NotPendingReviewError extends Error {}

async function checkHrPermission(uid: string, cc: string, userData: any, adminDb: any): Promise<boolean> {
  if (!userData) return false;
  return (userData.role === 'master' || userData.role === 'admin' ||
    await checkViewPermission(uid, cc, 'canViewHR', adminDb, userData) ||
    (userData.custom_permissions as Record<string, unknown> | undefined)?.canViewAllPayroll === true);
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });

    const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
    const userNameMap = new Map<string, string>();
    const employeesList: Array<{ id: string; name: string }> = [];

    usersSnap.docs.forEach((docSnap: FirebaseFirestore.QueryDocumentSnapshot) => {
      const uData = docSnap.data();
      const empName = uData.name || uData.displayName || uData.email || docSnap.id;
      userNameMap.set(docSnap.id, empName);
      employeesList.push({ id: docSnap.id, name: empName });
    });

    const eduColRef = db.collection('Companies').doc(company_code).collection('EducationRecords');
    const recordsSnap = await eduColRef.orderBy('created_at', 'desc').limit(200).get().catch(() => eduColRef.limit(200).get());
    const records = recordsSnap.docs.map((d: FirebaseFirestore.QueryDocumentSnapshot) => ({ id: d.id, ...d.data() }));

    let pendingReviewCount = 0; let completedCount = 0;
    records.forEach((r: any) => {
      if (r.status === 'PENDING_REVIEW') pendingReviewCount++;
      if (r.status === 'COMPLETED' || r.status === 'APPROVED') completedCount++;
    });

    const todayKst = toKstDateString();
    const newHireAlerts = records
      .filter((r: any) => r.type === 'NEW_HIRE_EDUCATION' && r.status === 'SCHEDULED' && r.duty_assignment_date && r.duty_assignment_date <= todayKst)
      .map((r: any) => {
        const empName = userNameMap.get(r.employee_id) || r.employee_id;
        return {
          id: r.id, employee_id: r.employee_id, employee_name: empName, duty_assignment_date: r.duty_assignment_date, status: r.status,
          message: `[치명적 경고] ${empName} 사원의 직무 배치 예정일(${r.duty_assignment_date})이 임박했으나 채용 시 안전보건교육이 미완료 상태입니다. 직무 배치 전 교육 이수가 강제됩니다.`,
        };
      });

    return NextResponse.json({
      success: true, records, stats: { totalCount: records.length, pendingReviewCount, completedCount },
      employeeCount: usersSnap.size, newHireAlerts, employees: employeesList,
    });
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

    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });

    const body = await req.json();
    const { action, payload } = body || {};
    if (!action) return NextResponse.json({ error: '필수 파라미터(action) 누락' }, { status: 400 });

    const eduColRef = db.collection('Companies').doc(company_code).collection('EducationRecords');
    const nowIso = new Date().toISOString();

    if (action === 'REGISTER_NEW_HIRE_EDUCATION') {
      if (!(await checkHrPermission(uid, company_code, userData, db))) return NextResponse.json({ error: 'HR 관리 권한이 없습니다.' }, { status: 403 });
      const targetEmpId = payload?.employee_id || payload?.employeeId;
      const targetDutyDate = payload?.duty_assignment_date || payload?.dutyAssignmentDate;
      if (!targetEmpId) return NextResponse.json({ error: '사원 ID(employee_id)가 누락되었습니다.' }, { status: 400 });

      const targetUserDoc = await db.collection('Users').doc(targetEmpId).get();
      if (!targetUserDoc.exists || targetUserDoc.data()?.company_code !== company_code) {
        return NextResponse.json({ error: '대상 직원을 찾을 수 없거나 타 회사 직원입니다.' }, { status: 404 });
      }

      if (!targetDutyDate || typeof targetDutyDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(targetDutyDate.trim())) {
        return NextResponse.json({ error: '직무 배치일은 YYYY-MM-DD 형식이어야 합니다.' }, { status: 400 });
      }
      const [y, m, d] = targetDutyDate.trim().split('-').map(Number);
      if (m < 1 || m > 12 || d < 1 || d > 31) return NextResponse.json({ error: '유효하지 않은 일자입니다.' }, { status: 400 });

      const docRef = eduColRef.doc();
      const recordData = {
        id: docRef.id, action: 'REGISTER_NEW_HIRE_EDUCATION', type: 'NEW_HIRE_EDUCATION', employee_id: targetEmpId,
        duty_assignment_date: targetDutyDate.trim(), status: 'SCHEDULED', created_at: nowIso, created_by: uid,
      };
      await docRef.set(recordData);
      return NextResponse.json({ success: true, record: recordData }, { status: 201 });
    }

    if (action === 'REVIEW_CERTIFICATE') {
      if (!(await checkHrPermission(uid, company_code, userData, db))) return NextResponse.json({ error: 'HR 관리 권한이 없습니다.' }, { status: 403 });
      const targetRecordId = payload?.record_id || payload?.recordId;
      const decision = payload?.decision;
      if (!targetRecordId || (decision !== 'APPROVE' && decision !== 'REJECT')) {
        return NextResponse.json({ error: '필수 파라미터(record_id, decision: APPROVE|REJECT) 누락 또는 오류' }, { status: 400 });
      }
      const reason = payload?.reason;
      if (reason !== undefined && reason !== null) {
        if (typeof reason !== 'string' || reason.length > 200) {
          return NextResponse.json({ error: '사유(reason)는 200자 이하의 문자열이어야 합니다.' }, { status: 400 });
        }
      }

      const recordRef: FirebaseFirestore.DocumentReference = eduColRef.doc(targetRecordId);
      try {
        await db.runTransaction(async (transaction: FirebaseFirestore.Transaction) => {
          const recordSnap = await transaction.get(recordRef);
          if (!recordSnap.exists) throw new RecordNotFoundError();
          const recordData = (recordSnap.data() || {}) as Record<string, any>;
          if (recordData.status !== 'PENDING_REVIEW') throw new NotPendingReviewError();

          const certEmpId = recordData.employee_id || recordData.ocr_parsed_data?.employee_id;
          let scheduledDocs: FirebaseFirestore.QueryDocumentSnapshot<any>[] = [];
          if (decision === 'APPROVE' && certEmpId) {
            const scheduledQuery = eduColRef.where('type', '==', 'NEW_HIRE_EDUCATION').where('employee_id', '==', certEmpId).where('status', '==', 'SCHEDULED');
            const scheduledSnap = (await transaction.get(scheduledQuery)) as FirebaseFirestore.QuerySnapshot<any>;
            scheduledDocs = scheduledSnap.docs;
          }

          const updateData: Record<string, any> = {
            status: decision === 'APPROVE' ? 'COMPLETED' : 'REJECTED',
            reviewed_by: uid, reviewed_at: nowIso,
          };
          if (reason) { updateData.reason = reason; updateData.reject_reason = reason; }
          transaction.update(recordRef, updateData);

          scheduledDocs.forEach((sDoc) => transaction.update(sDoc.ref, { status: 'COMPLETED', completed_at: nowIso, completed_by_certificate_id: targetRecordId, updated_at: nowIso }));
        });
        return NextResponse.json({ success: true, record_id: targetRecordId, decision, status: decision === 'APPROVE' ? 'COMPLETED' : 'REJECTED' });
      } catch (err: unknown) {
        if (err instanceof RecordNotFoundError) return NextResponse.json({ error: '대상 수료증 레코드를 찾을 수 없습니다.' }, { status: 404 });
        if (err instanceof NotPendingReviewError) return NextResponse.json({ error: '확인 대기(PENDING_REVIEW) 상태의 수료증만 검토할 수 있습니다.' }, { status: 409 });
        throw err;
      }
    }

    if (action === 'VALIDATE_OCR_CERTIFICATE') {
      const { ocrParsedData, fileBase64, fileData, fileBytes, employee_id, employeeId } = payload || {};
      let finalEmpId = uid;
      if (await checkHrPermission(uid, company_code, userData, db)) {
        const requestedEmpId = employee_id || employeeId;
        if (requestedEmpId && requestedEmpId !== uid) {
          const targetUserDoc = await db.collection('Users').doc(requestedEmpId).get();
          if (!targetUserDoc.exists || targetUserDoc.data()?.company_code !== company_code) {
            return NextResponse.json({ error: '대상 직원을 찾을 수 없거나 타 회사 직원입니다.' }, { status: 404 });
          }
          finalEmpId = requestedEmpId;
        } else if (requestedEmpId) {
          finalEmpId = requestedEmpId;
        }
      }

      const inputBuffer = (fileBase64 && typeof fileBase64 === 'string') ? Buffer.from(fileBase64, 'base64')
        : fileData ? (Buffer.isBuffer(fileData) ? fileData : Buffer.from(typeof fileData === 'string' ? fileData : JSON.stringify(fileData)))
        : (fileBytes && Array.isArray(fileBytes)) ? Buffer.from(fileBytes) : Buffer.from(JSON.stringify(payload || {}));

      const actualFileHash = crypto.createHash('sha256').update(inputBuffer).digest('hex');
      const docRef = eduColRef.doc();
      const recordData = {
        id: docRef.id, action: 'VALIDATE_OCR_CERTIFICATE', type: 'OCR_CERTIFICATE', employee_id: finalEmpId,
        file_hash: actualFileHash, fileHash: actualFileHash, ocr_parsed_data: ocrParsedData || null,
        status: 'PENDING_REVIEW', created_at: nowIso, created_by: uid,
      };
      await docRef.set(recordData);
      return NextResponse.json({ success: true, fileHash: actualFileHash, status: 'PENDING_REVIEW', record: recordData }, { status: 200 });
    }

    return NextResponse.json({ error: '지원하지 않는 action입니다.' }, { status: 400 });
  } catch (error: any) {
    return apiError(error);
  }
}
