import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export interface TranslationResultData {
  originalText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  engine: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { text, sourceLang = 'ko', targetLang = 'en' } = body;

    if (!text || typeof text !== 'string' || !text.trim()) {
      return NextResponse.json(
        { success: false, message: '번역할 텍스트를 입력해주세요.' },
        { status: 400 }
      );
    }

    const cleanText = text.trim();
    const cacheKey = `translate-${sourceLang}-${targetLang}-${cleanText}`;

    const result = await executeResilientApiCall<TranslationResultData>({
      key: cacheKey,
      ttlMs: 1000 * 60 * 60 * 24 * 7, // 7일 캐싱
      fetchFn: async () => {
        const apiKey = process.env.DEEPL_API_KEY || process.env.PAPAGO_API_KEY;
        if (!apiKey) {
          throw new Error('API Key for DeepL / Papago Translation is missing.');
        }

        const res = await fetchWithTimeout(
          `https://api-free.deepl.com/v2/translate`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: `DeepL-Auth-Key ${apiKey}`,
            },
            body: new URLSearchParams({
              text: cleanText,
              target_lang: targetLang.toUpperCase(),
            }),
          },
          10000
        );

        if (!res.ok) {
          throw new Error(`DeepL HTTP ${res.status}`);
        }

        const json = await res.json();
        const translated = json?.translations?.[0]?.text || cleanText;

        return {
          originalText: cleanText,
          translatedText: translated,
          sourceLang,
          targetLang,
          engine: 'DeepL Pro API',
        };
      },
      fallbackFn: () => {
        // Safe Translation Mock Fallback
        const mockMap: Record<string, string> = {
          '원자재 창고 입고': 'Raw Material Warehouse Receipt',
          '생산 지시서 상신': 'Production Order Submission',
          '법정 공휴일 지정': 'Statutory Holiday Designation',
          '사업자등록번호 검증': 'Business Registration Check',
        };

        const translated = mockMap[cleanText] || `[Trans: ${cleanText}]`;

        return {
          originalText: cleanText,
          translatedText: translated,
          sourceLang,
          targetLang,
          engine: 'COBIL-ONE i18n Fallback Engine',
        };
      },
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : '서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
