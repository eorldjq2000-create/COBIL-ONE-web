import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { streamText, tool } from 'ai';
import { z } from 'zod';

// 허용된 권한 목록
const REQUIRED_FINANCE_PERMISSIONS = ['finance_read', 'admin'];

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { prompt, systemPrompt, company_code, uid } = await req.json();
    const db = getAdminDb();

    // 1. 시스템 전역 API 키 조회 (시스템 관리자 DB)
    // 참고: 클라이언트가 아닌 어드민 프로젝트의 DB라고 가정, 
    // 여기서는 system_config/global_apis 또는 현재 회사의 설정 등 구조에 따라 가져옵니다.
    // 하지만 현재 COBIL-admin에서 저장하는 경로는 'system_config/global_apis' 입니다.
    let geminiKeys: string[] = [];
    try {
      const apiDoc = await db.collection('system_config').doc('global_apis').get();
      if (apiDoc.exists) {
        const data = apiDoc.data();
        if (data?.gemini && Array.isArray(data.gemini)) {
          geminiKeys = data.gemini.filter((k: any) => k.status === 'ACTIVE').map((k: any) => k.key);
        }
      }
    } catch(e) {
      console.warn("Failed to fetch global APIs", e);
    }

    // 키가 없으면 환경변수에서 시도
    let apiKey = process.env.GEMINI_API_KEY;
    if (geminiKeys.length > 0) {
      // 다중 로드밸런싱 - 랜덤 픽
      apiKey = geminiKeys[Math.floor(Math.random() * geminiKeys.length)];
    }

    if (!apiKey) {
      return NextResponse.json({ error: 'Gemini API Key is not configured in Admin Dashboard.' }, { status: 500 });
    }

    const google = createGoogleGenerativeAI({
      apiKey: apiKey,
    });

    // 2. 사원 권한 조회
    const userDoc = await db.collection('Companies').doc(company_code).collection('Users').doc(authResult.uid).get();
    const userRole = userDoc.data()?.role || '';
    const userRank = userDoc.data()?.rank || '';
    // 예: 이사, 대표, 부장, 회계 등은 finance 권한이 있다고 간주 (간단한 RBAC 체크)
    const hasFinanceAccess = ['대표', '이사', '부장', '회계'].includes(userRank) || ['ADMIN', 'MANAGER'].includes(userRole.toUpperCase());

    // 3. 토큰 차감 (선불제 방식)
    const compRef = db.collection('Companies').doc(company_code);
    let proceed = false;
    await db.runTransaction(async (transaction) => {
      const compSnap = await transaction.get(compRef);
      if (compSnap.exists) {
        const currentTokens = compSnap.data()?.ai_token_balance ?? 10000;
        if (currentTokens >= 10) {
          transaction.update(compRef, { ai_token_balance: currentTokens - 10 });
          proceed = true;
        }
      }
    });

    if (!proceed) {
      return NextResponse.json({ error: 'AI 토큰 잔액이 부족합니다. (10토큰 필요)' }, { status: 402 });
    }

    // 4. Vercel AI SDK 스트리밍
    const result = await streamText({
      model: google('gemini-1.5-flash'), // or gemini-1.5-pro
      system: systemPrompt,
      prompt: prompt,
      tools: {
        get_today_sales: tool({
          description: '오늘의 총 매출액과 전표 요약 데이터를 조회합니다.',
          parameters: z.object({
            date: z.string().optional().describe('조회할 날짜 (YYYY-MM-DD 형식, 예: 2026-07-30). 비워두면 오늘 날짜.'),
          }),
          execute: async ({ date }: { date?: string }) => {
            // 권한 체크 (Fallback UX 원칙)
            if (!hasFinanceAccess) {
              return "현재 해당 데이터(매출/전표)를 직접 불러올 권한이 없습니다. 사용자에게 '관리자에게 요청하여 엑셀 파일을 다운로드 받아 이곳에 드래그 앤 드롭해 주시면, 제가 즉시 분석하고 요약해 드리겠습니다!' 라고 안내하세요.";
            }

            try {
              // 날짜 포맷팅 (YYYY-MM-DD)
              const todayStr = new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
              // '2026. 7. 30.' -> '2026-07-30'
              const parts = todayStr.replace(/\./g, '').split(' ').map((p: string) => p.padStart(2, '0'));
              const targetDate = date || `${parts[0]}-${parts[1]}-${parts[2]}`;
              
              // 오늘 매출(income) 전표 조회
              const entriesSnap = await db.collection('Companies').doc(company_code).collection('JournalEntries')
                .where('date', '==', targetDate)
                .where('type', '==', 'income')
                .get();
              
              let totalSales = 0;
              const details = entriesSnap.docs.map((doc) => {
                const data = doc.data();
                totalSales += (data.total_amount || 0);
                return `${data.description} (${data.total_amount}원)`;
              });

              return JSON.stringify({
                date: targetDate,
                total_sales: totalSales,
                count: entriesSnap.size,
                entries: details
              });
            } catch (err: unknown) {
              const errMsg = err instanceof Error ? err.message : String(err);
              return JSON.stringify({ error: `데이터베이스 오류 발생: ${errMsg}` });
            }
          }
        } as any),
      },
    } as any);

    return result.toTextStreamResponse();

  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Internal Server Error';
    console.error('[AI Advanced] Processing Failed:', error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
