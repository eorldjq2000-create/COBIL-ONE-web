import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { getGeminiKeys } from '@/lib/geminiKeys';
import { getBalanceForPrecheck } from '@/services/tokens/tokenPrecheck';
import { consumeTokens } from '@/services/tokens/tokenLedger';

import { Redis } from '@upstash/redis';
import { assertDailyAiCap } from '@/lib/ai/dailyCap';
import { maskSensitiveText } from '@/lib/security/maskSensitiveText';

// 환경변수에서 Redis 정보를 가져옵니다.
const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = (redisUrl && redisToken) ? new Redis({ url: redisUrl, token: redisToken }) : null;

function maskContents(contents: any): any {
  if (typeof contents === 'string') {
    return maskSensitiveText(contents);
  }
  if (Array.isArray(contents)) {
    return contents.map((item) => maskContents(item));
  }
  if (contents && typeof contents === 'object') {
    const copy: any = { ...contents };
    if (typeof copy.text === 'string') {
      copy.text = maskSensitiveText(copy.text);
    }
    if (Array.isArray(copy.parts)) {
      copy.parts = copy.parts.map((p: any) => maskContents(p));
    }
    return copy;
  }
  return contents;
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const company_code = authResult.userData?.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const adminDb = getAdminDb();

    // 1. 최상단 사전 검사 (ai_token_balance >= 10)
    const currentTokens = await getBalanceForPrecheck(adminDb, company_code);
    if (currentTokens < 10) {
      return NextResponse.json({ 
        error: "AI 잔여 토큰이 부족합니다. (최소 10 Tokens 필요) 결제 및 구독 관리 페이지에서 AI 토큰을 충전해 주세요." 
      }, { status: 402 });
    }

    const { contents } = await req.json()
    
    if (!contents || !Array.isArray(contents)) {
      return NextResponse.json({ error: "Missing or invalid contents parameter" }, { status: 400 })
    }

    // 사원 일일 AI 토큰 한도 검사
    const capCheck = await assertDailyAiCap(adminDb, company_code, authResult.uid || '', 10);
    if (!capCheck.ok) {
      return NextResponse.json({
        error: 'DAILY_AI_CAP',
        message: '오늘 AI 사용 한도를 초과했습니다. 내일 다시 시도하거나 관리자에게 한도 조정을 요청하세요.',
      }, { status: 429 });
    }

    const apiKeys = await getGeminiKeys(adminDb);
    if (apiKeys.length === 0) {
      return NextResponse.json({ error: "Gemini API Keys are not configured in Admin." }, { status: 500 })
    }

    let summary = "";
    let success = false;
    let nextIndex = 0;
    
    // Upstash Redis를 이용한 글로벌 원자적(Atomic) 순번 가져오기
    try {
      if (redis) {
        nextIndex = await redis.incr('cobil_gemini_key_index');
      } else {
        // Redis 설정 누락 시 로컬 무작위 폴백
        nextIndex = Math.floor(Math.random() * apiKeys.length);
      }
    } catch(e) {
      nextIndex = Math.floor(Math.random() * apiKeys.length);
    }

    const maskedContents = maskContents(contents);

    // Circuit Breaker: 429 에러 등 발생 시 다음 키로 즉시 우회(Fallback)
    for (let i = 0; i < apiKeys.length; i++) {
      const idx = (nextIndex + i) % apiKeys.length;
      const currentKey = apiKeys[idx];
      
      try {
        const genAI = new GoogleGenerativeAI(currentKey);
        const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
        const result = await model.generateContent(maskedContents);
        summary = result.response.text();
        success = true;
        break; // 성공 시 루프 탈출
      } catch (err: any) {
        console.error(`[Gemini LoadBalancer] API Error with key #${idx + 1}:`, err.message);
        // 마지막 키까지 시도하고 모두 실패했으면 예외를 밖으로 던짐
        if (i === apiKeys.length - 1) {
          throw err; 
        }
      }
    }

    if (!success) {
      return NextResponse.json({ error: "All Gemini API keys failed due to quota or rate limits." }, { status: 500 })
    }

    // 2. 요약 성공 시에만 atomic 10 토큰 차감 및 사용 기록
    if (company_code) {
      try {
        await consumeTokens(adminDb, company_code, {
          amount: 10,
          type: 'AI_SUMMARY',
          description: 'AI 회의록 및 텍스트 요약',
          uid: authResult.uid || '',
          usage: { feature: 'summarize' },
        });
      } catch (deductErr) {
        console.warn("[Summarize API] Failed to update ai_token_balance:", deductErr);
      }
    }

    return NextResponse.json({ success: true, summary, tokensUsed: 10 })
  } catch (error: any) {
    return apiError(error);
  }
}
