import { NextRequest, NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

let cachedGeminiKey: string | null = null;
let lastFetchTime = 0;

async function getGeminiApiKey(adminDb: any) {
  const now = Date.now();
  // 5분(300초)간 DB Read 스킵 및 캐시 반환 ($0 과금, 0ms 지연)
  if (cachedGeminiKey && now - lastFetchTime < 5 * 60 * 1000) {
    return cachedGeminiKey;
  }
  const snap = await adminDb.collection("system_config").doc("global_apis").get();
  cachedGeminiKey = snap.data()?.gemini_api_key || null;
  lastFetchTime = now;
  return cachedGeminiKey;
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const companyCode = authResult.userData?.company_code;
    const adminDb = getAdminDb();

    // 1. 최상단 사전 검사 (ai_token_balance >= 10)
    if (companyCode) {
      const compDoc = await adminDb.collection("Companies").doc(companyCode).get();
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

    const apiKey = await getGeminiApiKey(adminDb);
    if (!apiKey) {
      return NextResponse.json({ error: "Gemini API Key is not configured in Admin." }, { status: 500 })
    }

    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" }) 
    
    const result = await model.generateContent(contents)
    const summary = result.response.text()

    // 2. 요약 성공 시에만 atomic 10 토큰 차감 (FieldValue.increment(-10))
    if (companyCode) {
      try {
        await adminDb.collection("Companies").doc(companyCode).update({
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
