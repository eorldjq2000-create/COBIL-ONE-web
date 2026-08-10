import { NextRequest, NextResponse } from 'next/server';
import { authService } from '@/services/auth.service';
import { approvalFormService } from '@/services/approvalForm.service';

export async function POST(req: NextRequest) {
  try {
    const sessionCookie = req.cookies.get("session")?.value;
    if (!sessionCookie) {
      return NextResponse.json({ error: "인증에 실패했습니다." }, { status: 401 });
    }

    const decodedClaims = await authService.verifySessionCookie(sessionCookie);
    const companyCode = decodedClaims.companyCode;
    const uid = decodedClaims.uid;
    const role = decodedClaims.role;

    if (!companyCode || !uid) {
      return NextResponse.json({ error: "소속 회사 정보가 없습니다." }, { status: 400 });
    }

    // 관리자/마스터 권한 검증
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: '결재 양식 관리 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const { action, formId, payload } = body;

    if (action === 'CREATE') {
      if (!payload?.title || !payload?.doc_type) {
        return NextResponse.json({ error: '제목과 문서 유형은 필수 입력 사항입니다.' }, { status: 400 });
      }
      const result = await approvalFormService.createForm(companyCode, payload, uid);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'UPDATE') {
      if (!formId) {
        return NextResponse.json({ error: '수정할 양식 ID가 지정되지 않았습니다.' }, { status: 400 });
      }
      const result = await approvalFormService.updateForm(companyCode, formId, payload || {});
      return NextResponse.json({ success: true, result });
    }

    if (action === 'DELETE') {
      if (!formId) {
        return NextResponse.json({ error: '삭제할 양식 ID가 지정되지 않았습니다.' }, { status: 400 });
      }
      const result = await approvalFormService.deleteForm(companyCode, formId);
      return NextResponse.json({ success: true, result });
    }

    return NextResponse.json({ error: '유효하지 않은 요청 액션입니다.' }, { status: 400 });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err.message || '결재 양식 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
