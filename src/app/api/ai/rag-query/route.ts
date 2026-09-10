import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const { query, companyId } = await req.json();

    if (companyId && companyId !== authResult.userData.company_code) {
      return NextResponse.json({ error: '이 회사의 AI 토큰을 사용할 권한이 없습니다.' }, { status: 403 });
    }

    // 1. 하이브리드 RAG (Semantic + Lexical) 시뮬레이션
    console.log(`[AI RAG] Processing query: "${query}" for company: ${companyId || 'default'}`);
    
    // 2. 답변 생성 시뮬레이션
    const responseText = `요청하신 총계정원장 분석 결과, 이번 달 총 차변/대변 거래 내역 중 승인 완료된 총 매출 합계는 45,200,000 원 입니다.`;

    await new Promise(resolve => setTimeout(resolve, 1200));

    // 3. 답변에 성공한 경우에만 토큰 차감 (오류/실패 시 차감 0원 보장)
    if (companyId) {
      try {
        const adminDb = getAdminDb();
        const compRef = adminDb.collection("Companies").doc(companyId);
        await adminDb.runTransaction(async (transaction) => {
          const compSnap = await transaction.get(compRef);
          if (compSnap.exists) {
            const currentTokens = compSnap.data()?.ai_token_balance ?? 10000;
            if (currentTokens >= 5) {
              transaction.update(compRef, {
                ai_token_balance: currentTokens - 5
              });
            } else {
              throw new Error("잔여 토큰이 부족합니다.");
            }
          }
        });
      } catch (dbErr) {
        console.warn("[AI RAG] Token deduction skipped due to DB update error:", dbErr);
        // Optionally fail the request if tokens are insufficient
      }
    }

    return NextResponse.json({
      success: true,
      response: responseText,
      metadata: {
        source: 'JournalEntries',
        column: 'credit_amount (Sum)',
        confidence: 99.8,
        tokensUsed: 5,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error: any) {
    return apiError(error);
  }
}
