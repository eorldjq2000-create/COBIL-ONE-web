import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { hasStrictOptInServer } from "@/utils/permissions/serverPermissions";

function canManageHrLocal(userData: any): boolean {
  const role = userData?.role;
  if (role === 'master' || role === 'admin') return true;
  return hasStrictOptInServer(userData, 'canWriteHR');
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }

    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 인사담당자 권한 검사 (master, admin 또는 canWriteHR 권한 보유자, canViewAllPayroll 제외)
    if (!canManageHrLocal(userData)) {
      return NextResponse.json({ error: "Access Denied: Insufficient HR administrative permissions." }, { status: 403 });
    }

    const body = await request.json();
    const { action, payload } = body;

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "PURGE_EXPIRED_APPLICATIONS": {
        // [F-7] 실제 지원자는 JobPostings/{id}/Candidates 에 적재되므로 기존 Companies/{cc}/Applications 삭제는 비활성화
        return NextResponse.json({
          code: 'PURGE_TARGET_INVALID',
          error: '파기 대상 경로가 잘못되어 이 기능은 비활성화되었습니다.'
        }, { status: 410 });
      }

      case "REGISTER_NEW_HIRE_EDUCATION": {
        // [① 직무 배치 전 안전보건교육 이수 이원화 스케줄링]
        const { hireData } = payload; // { employee_id, duty_assignment_date }
        
        const dutyDate = new Date(hireData.duty_assignment_date);
        
        // 1. 채용 시 안전보건교육 마감일 타겟: 직무 배치 예정일 전일
        const safetyDeadline = new Date(dutyDate.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        
        // 2. 일반 법정의무교육 마감일 타겟: 연말(12월 31일)
        const currentYear = new Date().getFullYear();
        const generalDeadline = `${currentYear}-12-31`;

        await adminDb.runTransaction(async (transaction) => {
          // 안전보건교육 등록
          const safetyCourseRef = companyRef.collection("EducationRegistrations").doc();
          transaction.set(safetyCourseRef, {
            employee_id: hireData.employee_id,
            course_name: "채용 시 안전보건교육 (8시간)",
            deadline_date: safetyDeadline,
            status: "REGISTERED",
            created_at: new Date().toISOString()
          });

          // 성희롱 예방교육 등록
          const generalCourseRef = companyRef.collection("EducationRegistrations").doc();
          transaction.set(generalCourseRef, {
            employee_id: hireData.employee_id,
            course_name: "직장 내 성희롱 예방교육",
            deadline_date: generalDeadline,
            status: "REGISTERED",
            created_at: new Date().toISOString()
          });
        });

        return NextResponse.json({ 
          success: true, 
          safetyDeadline,
          generalDeadline 
        });
      }

      case "VALIDATE_OCR_CERTIFICATE": {
        // [③ OCR 외부 수료증 귀속 연도 검증 필터]
        const { ocrParsedData } = payload; // { completion_date, course_name, student_name }
        
        const completionYear = new Date(ocrParsedData.completion_date).getFullYear();
        const currentYear = new Date().getFullYear();

        // 1. 당해 연도 귀속 연도 검증 (법정의무교육 연 1회 기준)
        if (completionYear !== currentYear) {
          return NextResponse.json({ 
            success: false, 
            error: `이수증 기각: 제출한 수료증의 수료 연도(${completionYear}년)가 당해 귀속 연도(${currentYear}년)와 일치하지 않습니다.` 
          }, { status: 400 });
        }

        // 2. 개정 교안 유효성 체크 모의 (예: 2026 개정교안 확인)
        if (ocrParsedData.course_version !== "2026_V1") {
          return NextResponse.json({ 
            success: false, 
            error: "이수증 기각: 2026년 개정 필수 법령이 반영되지 않은 구버전 교안 이수증입니다." 
          }, { status: 400 });
        }

        return NextResponse.json({ 
          success: true, 
          message: "OCR 교차 대사 완료: 2026년 귀속 법정의무교육 이수증 정합성 확인 통과." 
        });
      }

      default:
        return NextResponse.json({ error: "Unsupported HR action" }, { status: 400 });
    }

  } catch (error: any) {
    return apiError(error);
  }
}
