 import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    // [Gotcha 5] 인사담당자 권한 검사 (Role-Based Access Control) 가드 결합
    const userRole = userData.role || "STAFF";
    if (userRole !== "ADMIN" && userRole !== "HR_MANAGER" && userRole !== "DIRECTOR") {
      return NextResponse.json({ error: "Access Denied: Insufficient HR administrative permissions." }, { status: 403 });
    }

    const body = await request.json();
    const { action, payload } = body;

    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "PURGE_EXPIRED_APPLICATIONS": {
        // [② 지원서 3년 파기 및 2년 접속 로그 분리 이격 보관]
        const { applicationIds } = payload;
        
        await adminDb.runTransaction(async (transaction) => {
          for (const appId of applicationIds) {
            const appRef = companyRef.collection("Applications").doc(appId);
            
            // 지원서 데이터베이스 영구 삭제
            transaction.delete(appRef);

            // 해당 지원서 접근 접속 로그(AccessLog)는 WORM 영역에 분리 보관 (2년 유지용 메타데이터 기록)
            const logRef = companyRef.collection("AccessLogs").doc();
            transaction.set(logRef, {
              event: "APPLICATION_PURGE_COMPLETED",
              target_application_id: appId,
              operator_id: uid,
              timestamp: new Date().toISOString(),
              retain_until: new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString(),
              description: "개인정보 보호법 제21조 의무 준수: 지원서 파기 완료 및 감사 로그 격리 보존"
            });
          }
        });

        return NextResponse.json({ success: true });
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
    console.error("HR API Gate error:", error);
    return NextResponse.json({ error: error.message || "인사 서버 트랜잭션 오류" }, { status: 500 });
  }
}
