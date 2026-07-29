import { NextRequest, NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

import { Redis } from '@upstash/redis';

let cachedGeminiKeys: string[] = [];
let lastFetchTime = 0;

async function getGeminiApiKeys(adminDb: any) {
  const now = Date.now();
  // 5분(300초)간 DB Read 스킵 및 캐시 반환 ($0 과금, 0ms 지연)
  if (cachedGeminiKeys.length > 0 && now - lastFetchTime < 5 * 60 * 1000) {
    return cachedGeminiKeys;
  }
  const snap = await adminDb.collection("system_config").doc("global_apis").get();
  const keys = snap.data()?.gemini_api_keys;
  cachedGeminiKeys = Array.isArray(keys) ? keys : [];
  lastFetchTime = now;
  return cachedGeminiKeys;
}

// 환경변수에서 Redis 정보를 가져옵니다.
const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = (redisUrl && redisToken) ? new Redis({ url: redisUrl, token: redisToken }) : null;

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const company_code = authResult.userData?.company_code;
    const adminDb = getAdminDb();

    // 1. 최상단 사전 검사 (ai_token_balance >= 10)
    if (company_code) {
      const compDoc = await adminDb.collection("Companies").doc(company_code).get();
      const currentTokens = compDoc.data()?.ai_token_balance ?? 10000;
      if (currentTokens < 10) {
        return NextResponse.json({ 
          error: "AI 잔여 토큰이 부족합니다. (최소 10 Tokens 필요) 결제 및 구독 관리 페이지에서 AI 토큰을 충전해 주세요." 
        }, { status: 402 });
      }
    }

    const { contents } = await req.json()
    
    if (!contents || !Array.isArray(contents)) {
      return NextResponse.json({ error: "Missing or invalid contents parameter" }, { status: 400 })
    }

    const apiKeys = await getGeminiApiKeys(adminDb);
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

    // Circuit Breaker: 429 에러 등 발생 시 다음 키로 즉시 우회(Fallback)
    for (let i = 0; i < apiKeys.length; i++) {
      const idx = (nextIndex + i) % apiKeys.length;
      const currentKey = apiKeys[idx];
      
      try {
        const genAI = new GoogleGenerativeAI(currentKey);
        const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
        const result = await model.generateContent(contents);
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

    // 2. 요약 성공 시에만 atomic 10 토큰 차감 (FieldValue.increment(-10))
    if (company_code) {
      try {
        await adminDb.collection("Companies").doc(company_code).update({
          ai_token_balance: FieldValue.increment(-10)
        });
      } catch (deductErr) {
        console.warn("[Summarize API] Failed to update ai_token_balance:", deductErr);
      }
    }

    return NextResponse.json({ success: true, summary, tokensUsed: 10 })
  } catch (error: any) {
    // 3. 실패 시 0개 차감 보장 (catch 블록에서 차감 안 함)
    console.error("Summarization error (0 tokens deducted):", error)
    return NextResponse.json({ error: error.message || "Failed to summarize" }, { status: 500 })
  }
}
