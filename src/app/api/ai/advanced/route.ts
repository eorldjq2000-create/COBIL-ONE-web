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
import { getAiPolicy, validateAiInput } from '@/lib/ai/aiPolicy';
import { maskSensitiveText } from '@/lib/security/maskSensitiveText';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { GEMINI_FLASH } from '@/lib/ai/geminiModels';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { prompt, systemPrompt, model } = await req.json();
    const company_code = authResult.userData.company_code;
    const db = getAdminDb();

    // AI 정책 조회 및 fail-closed 검증
    let policy;
    try {
      policy = await getAiPolicy(db, company_code);
    } catch {
      return NextResponse.json({ error: 'AI_POLICY_UNAVAILABLE', message: 'AI 정책을 불러올 수 없습니다.' }, { status: 429 });
    }

    const promptStr = typeof prompt === 'string' ? prompt : '';
    const sysPromptStr = typeof systemPrompt === 'string' ? systemPrompt : '';
    const inputChars = promptStr.length + sysPromptStr.length;
    const targetModel = model || GEMINI_FLASH;

    const validation = validateAiInput(policy, inputChars, targetModel);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.code, message: validation.message }, { status: validation.status });
    }

    const switchOn = await readBranchSwitch(db, company_code);
    const scope = branchScope(authResult.userData, switchOn);

    let geminiKeys: string[] = [];
    try {
      geminiKeys = await getGeminiKeys(db);
    } catch {
      // global APIs 조회 실패 시 환경변수 폴백
    }

    let apiKey = process.env.GEMINI_API_KEY;
    if (geminiKeys.length > 0) {
      apiKey = geminiKeys[Math.floor(Math.random() * geminiKeys.length)];
    }
    if (!apiKey) {
      return NextResponse.json({ error: 'Gemini API Key is not configured in Admin Dashboard.' }, { status: 500 });
    }

    const google = createGoogleGenerativeAI({ apiKey });

    // 사원 권한 조회
    const userDoc = await db.collection('Companies').doc(company_code).collection('Users').doc(authResult.uid).get();
    const userRole = userDoc.data()?.role || '';
    const userRank = userDoc.data()?.rank || '';
    const hasFinanceAccess = ['대표', '이사', '부장', '회계'].includes(userRank) || ['ADMIN', 'MANAGER'].includes(userRole.toUpperCase());

    // 일일 AI 토큰 한도 검사
    try {
      const capCheck = await assertDailyAiCap(db, company_code, authResult.uid, 10);
      if (capCheck && !capCheck.ok) {
        const isPolicyErr = capCheck.error === 'AI_POLICY_UNAVAILABLE';
        return NextResponse.json({
          error: isPolicyErr ? 'AI_POLICY_UNAVAILABLE' : 'DAILY_AI_CAP',
          message: isPolicyErr ? 'AI 정책을 불러올 수 없습니다.' : '오늘 AI 사용 한도를 초과했습니다.',
        }, { status: 429 });
      }
    } catch (capErr: any) {
      if (capErr?.code === 'COMPANY_NOT_FOUND') {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }
      throw capErr;
    }

    // 토큰 차감
    try {
      await consumeTokens(db, company_code, {
        amount: 10,
        type: 'AI_ADVANCED',
        description: '고급 AI 어시스턴트 분석',
        uid: authResult.uid,
        usage: { feature: 'ai_advanced' },
      });
    } catch (tokenErr: any) {
      if (tokenErr.code === 'COMPANY_NOT_FOUND') return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      if (tokenErr.code === 'INSUFFICIENT_TOKENS') return NextResponse.json({ error: 'AI 토큰 잔액이 부족합니다. (10토큰 필요)' }, { status: 402 });
      throw tokenErr;
    }

    const maskedPrompt = maskSensitiveText(promptStr);
    const maskedSystemPrompt = maskSensitiveText(sysPromptStr);

    const result = await streamText({
      model: google(targetModel),
      system: maskedSystemPrompt,
      prompt: maskedPrompt,
      tools: {
        get_today_sales: tool({
          description: '오늘의 총 매출액과 전표 요약 데이터를 조회합니다.',
          parameters: z.object({
            date: z.string().optional().describe('조회할 날짜 (YYYY-MM-DD). 비워두면 오늘.'),
          }),
          execute: async ({ date }: { date?: string }) => {
            if (!hasFinanceAccess) {
              return "현재 해당 데이터(매출/전표)를 직접 불러올 권한이 없습니다.";
            }

            try {
              const todayStr = new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
              const parts = todayStr.replace(/\./g, '').split(' ').map((p: string) => p.padStart(2, '0'));
              const targetDate = date || `${parts[0]}-${parts[1]}-${parts[2]}`;
              
              const entriesSnap = await db.collection('Companies').doc(company_code).collection('JournalEntries')
                .where('date', '==', targetDate).get();
              
              let totalSales = 0;
              const details: string[] = [];
              const rawDocs = entriesSnap.docs.map((d: any) => ({ id: d.id, branch_uid: d.data().branch_uid, ...d.data() }));
              const scopedDocs = filterByScope(rawDocs, scope);

              for (const data of scopedDocs as any[]) {
                const st = data.status ? String(data.status).toUpperCase() : '';
                if (st !== 'POSTED' && st !== 'APPROVED') continue;

                let entrySales = 0;
                if (Array.isArray(data.lines)) {
                  for (const line of data.lines) {
                    const code = String(line.account_code || '');
                    if (code.startsWith('4')) entrySales += (Number(line.credit) || 0) - (Number(line.debit) || 0);
                  }
                }
                if (entrySales !== 0) {
                  totalSales += entrySales;
                  details.push(`${data.description} (${entrySales}원)`);
                }
              }

              return JSON.stringify({ date: targetDate, total_sales: totalSales, count: details.length, entries: details });
            } catch {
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
