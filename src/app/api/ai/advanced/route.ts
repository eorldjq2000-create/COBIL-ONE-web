import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getGeminiKeys } from '@/lib/geminiKeys';
import { verifyUser } from '@/lib/api-auth';
import { consumeTokens } from '@/services/tokens/tokenLedger';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { streamText, tool } from 'ai';
import { z } from 'zod';
import { assertDailyAiCap } from '@/lib/ai/dailyCap';
import { maskSensitiveText } from '@/lib/security/maskSensitiveText';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { GEMINI_FLASH } from '@/lib/ai/geminiModels';

// 허용된 권한 목록
const REQUIRED_FINANCE_PERMISSIONS = ['finance_read', 'admin'];

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { prompt, systemPrompt } = await req.json();
    const company_code = authResult.userData.company_code;
    const uid = authResult.uid;
    const db = getAdminDb();

    const switchOn = await readBranchSwitch(db, company_code);
    const scope = branchScope(authResult.userData, switchOn);

    // 1. 시스템 전역 API 키 조회 (시스템 관리자 DB)
    // 참고: 클라이언트가 아닌 어드민 프로젝트의 DB라고 가정, 
    // 여기서는 system_config/global_apis 또는 현재 회사의 설정 등 구조에 따라 가져옵니다.
    // 하지만 현재 COBIL-admin에서 저장하는 경로는 'system_config/global_apis' 입니다.
    let geminiKeys: string[] = [];
    try {
      geminiKeys = await getGeminiKeys(db);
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

    // 2.5 일일 AI 토큰 한도 검사
    const capCheck = await assertDailyAiCap(db, company_code, authResult.uid, 10);
    if (!capCheck.ok) {
      return NextResponse.json({
        error: 'DAILY_AI_CAP',
        message: '오늘 AI 사용 한도를 초과했습니다. 내일 다시 시도하거나 관리자에게 한도 조정을 요청하세요.',
      }, { status: 429 });
    }

    // 3. 토큰 차감 (선불제 방식)
    try {
      await consumeTokens(db, company_code, {
        amount: 10,
        type: 'AI_ADVANCED',
        description: '고급 AI 어시스턴트 분석',
        uid: authResult.uid,
        usage: { feature: 'ai_advanced' },
      });
    } catch (tokenErr: any) {
      if (tokenErr.code === 'COMPANY_NOT_FOUND') {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }
      if (tokenErr.code === 'INSUFFICIENT_TOKENS') {
        return NextResponse.json({ error: 'AI 토큰 잔액이 부족합니다. (10토큰 필요)' }, { status: 402 });
      }
      throw tokenErr;
    }

    // 4. Vercel AI SDK 스트리밍 (민감정보 마스킹)
    const maskedPrompt = typeof prompt === 'string' ? maskSensitiveText(prompt) : prompt;
    const maskedSystemPrompt = typeof systemPrompt === 'string' ? maskSensitiveText(systemPrompt) : systemPrompt;

    const result = await streamText({
      model: google(GEMINI_FLASH),
      system: maskedSystemPrompt,
      prompt: maskedPrompt,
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
              
              // 오늘 매출 전표 조회 (status POSTED/APPROVED 의 lines 에서 4xx 대변 합 - 4xx 차변 합)
              const entriesSnap = await db.collection('Companies').doc(company_code).collection('JournalEntries')
                .where('date', '==', targetDate)
                .get();
              
              let totalSales = 0;
              const details: string[] = [];

              const rawDocs = entriesSnap.docs.map((d) => ({
                id: d.id,
                branch_uid: d.data().branch_uid,
                ...d.data(),
              }));
              const scopedDocs = filterByScope(rawDocs, scope);

              for (const data of scopedDocs as any[]) {
                const st = data.status ? String(data.status).toUpperCase() : '';
                if (st !== 'POSTED' && st !== 'APPROVED') continue;

                let entrySales = 0;
                if (Array.isArray(data.lines)) {
                  for (const line of data.lines) {
                    const code = String(line.account_code || '');
                    if (code.startsWith('4')) {
                      entrySales += (Number(line.credit) || 0) - (Number(line.debit) || 0);
                    }
                  }
                }
                if (entrySales !== 0) {
                  totalSales += entrySales;
                  details.push(`${data.description} (${entrySales}원)`);
                }
              }

              return JSON.stringify({
                date: targetDate,
                total_sales: totalSales,
                count: details.length,
                entries: details
              });
            } catch (err: unknown) {
              console.error('[ai/advanced] tool db error', err);
              return JSON.stringify({ error: '데이터를 불러오지 못했습니다.' });
            }
          }
        } as any),
      },
    } as any);

    return result.toTextStreamResponse();

  } catch (error: any) {
    return apiError(error);
  }
}
