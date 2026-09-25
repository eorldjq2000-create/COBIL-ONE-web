import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import crypto from 'crypto';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });
    }

    const recordsSnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('EducationRecords')
      .orderBy('created_at', 'desc')
      .limit(200)
      .get()
      .catch(async () => {
        return db
          .collection('Companies')
          .doc(company_code)
          .collection('EducationRecords')
          .limit(200)
          .get();
      });

    const records = recordsSnap.docs.map((docSnap: FirebaseFirestore.QueryDocumentSnapshot) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));

    let pendingReviewCount = 0;
    let completedCount = 0;
    records.forEach((r: any) => {
      if (r.status === 'PENDING_REVIEW') pendingReviewCount++;
      if (r.status === 'COMPLETED' || r.status === 'APPROVED') completedCount++;
    });

    return NextResponse.json({
      success: true,
      records,
      stats: {
        totalCount: records.length,
        pendingReviewCount,
        completedCount,
      },
    });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });
    }

    const body = await req.json();
    const { action, payload } = body || {};

    if (!action) {
      return NextResponse.json({ error: '필수 파라미터(action) 누락' }, { status: 400 });
    }

    const eduColRef = db.collection('Companies').doc(company_code).collection('EducationRecords');
    const nowIso = new Date().toISOString();

    if (action === 'REGISTER_NEW_HIRE_EDUCATION') {
      const { employee_id, duty_assignment_date, employeeId, dutyAssignmentDate } = payload || {};
      const targetEmpId = employee_id || employeeId;
      const targetDutyDate = duty_assignment_date || dutyAssignmentDate || nowIso.slice(0, 10);

      if (!targetEmpId) {
        return NextResponse.json({ error: '사원 ID(employee_id)가 누락되었습니다.' }, { status: 400 });
      }

      const docRef = eduColRef.doc();
      const recordData = {
        id: docRef.id,
        action: 'REGISTER_NEW_HIRE_EDUCATION',
        type: 'NEW_HIRE_EDUCATION',
        employee_id: targetEmpId,
        duty_assignment_date: targetDutyDate,
        status: 'SCHEDULED',
        created_at: nowIso,
        created_by: uid,
      };

      await docRef.set(recordData);

      return NextResponse.json({
        success: true,
        record: recordData,
      }, { status: 201 });
    }

    if (action === 'VALIDATE_OCR_CERTIFICATE') {
      const { ocrParsedData, fileBase64, fileData, fileBytes } = payload || {};

      let inputBuffer: Buffer;
      if (fileBase64 && typeof fileBase64 === 'string') {
        inputBuffer = Buffer.from(fileBase64, 'base64');
      } else if (fileData) {
        inputBuffer = Buffer.isBuffer(fileData)
          ? fileData
          : Buffer.from(typeof fileData === 'string' ? fileData : JSON.stringify(fileData));
      } else if (fileBytes && Array.isArray(fileBytes)) {
        inputBuffer = Buffer.from(fileBytes);
      } else {
        inputBuffer = Buffer.from(JSON.stringify(payload || {}));
      }

      // 서버가 입력 바이트의 실제 SHA-256 해시를 직접 계산
      const actualFileHash = crypto.createHash('sha256').update(inputBuffer).digest('hex');

      const docRef = eduColRef.doc();
      const recordData = {
        id: docRef.id,
        action: 'VALIDATE_OCR_CERTIFICATE',
        type: 'OCR_CERTIFICATE',
        file_hash: actualFileHash,
        fileHash: actualFileHash,
        ocr_parsed_data: ocrParsedData || null,
        status: 'PENDING_REVIEW', // 인사 담당자 확인 대기
        created_at: nowIso,
        created_by: uid,
      };

      await docRef.set(recordData);

      return NextResponse.json({
        success: true,
        fileHash: actualFileHash,
        status: 'PENDING_REVIEW',
        record: recordData,
      }, { status: 200 });
    }

    return NextResponse.json({ error: '지원하지 않는 action입니다.' }, { status: 400 });
  } catch (error: any) {
    return apiError(error);
  }
}
