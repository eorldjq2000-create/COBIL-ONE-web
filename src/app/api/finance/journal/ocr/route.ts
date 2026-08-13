import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { FieldValue } from 'firebase-admin/firestore';
import FormData from 'form-data';
import { fetchWithRetry } from '@/utils/upstageClient';
import { generateObject } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import { validateFileMagicNumber } from '@/utils/fileValidator';

export const maxDuration = 60;

const ocrSchema = z.object({
  document_type: z.enum(['영수증', '세금계산서']).nullable().describe('영수증 또는 세금계산서'),
  business_number: z.string().nullable().describe('사업자등록번호 10자리 (예: 123-45-67890)'),
  company_name: z.string().nullable().describe('상호명 또는 가맹점명'),
  issue_date: z.string().nullable().describe('발행/승인 일자 (YYYY-MM-DD HH:mm:ss, 없으면 YYYY-MM-DD 00:00:00)'),
  supply_amount: z.number().describe('공급가액, 없으면 0'),
  tax_amount: z.number().describe('부가세, 없으면 0'),
  total_amount: z.number().describe('총합계, 없으면 0'),
  account_code: z.string().nullable().describe('추천 계정과목 코드 (예: 502, 503 등)'),
  account_name: z.string().nullable().describe('추천 계정과목명 (예: 복리후생비)'),
  transaction_type: z.enum(['IN', 'OUT']).describe("입금/통장입금/돈받은내역은 'IN', 일반 영수증/출금/지출은 'OUT'"),
  payment_method: z.enum(['CASH', 'BANK', 'CARD']).nullable().describe("현금/현금영수증은 'CASH', 계좌이체/통장거래는 'BANK', 신용/체크/법인카드는 'CARD'"),
  summary_report: z.string().describe("장부 적요 요약문 (작성 공식: [상호명/은행명] 결제수단 금액원 거래유형 처리건, 예: '[IBK기업은행] 보통예금 100,000원 입금 처리건'. 단, 금액이 0원인 경우 '[상호명] 금액 확인 필요 (검수대기)'로 작성)"),
  reasoning: z.string().describe('분류 사유 (예: 스타벅스 음료 결제 건으로 직원 복지 및 간식비로 판단하여 [502] 복리후생비로 분류함.)')
});

const systemPrompt = `당신은 한국어 영수증 및 세금계산서의 OCR 텍스트를 분석하여, 불완전한 텍스트를 복원하고 회계 데이터 규격에 맞게 정제하는 전문 AI 회계 분석 에이전트입니다.

[OCR 오탈자 보정 규칙]
1. 라벨 텍스트 복원:
   - 사엽자, 사업지, 사업자등록 -> 사업자등록번호 라벨로 인식
   - 공급가악, 공급가격, 공금 -> 공급가액 라벨로 인식
   - 부과세, 부기세, 세액 -> 부가세 라벨로 인식
   - 승안, 승인번호 -> 승인번호 라벨로 인식
2. 숫자 오인식 교정:
   - 금액/사업자번호 숫자 중간에 영문 O, o가 끼어 있다면 숫자 0으로 일괄 변환 (예: 1O,000 -> 10000)
   - l 또는 I가 숫자 사이에 있는 경우 숫자 1로 치환
3. 포맷 강제:
   - 사업자등록번호: 하이픈(-) 포함 10자리 (XXX-XX-XXXXX)
   - 날짜: YYYY-MM-DD HH:mm:ss (연도가 없으면 올해 기준 적용)
   - 모든 금액: 통화기호(원, ₩) 및 쉼표(,)를 제거한 정수(Integer)

[계정과목 매핑 가이드라인]
문서 내 상호명, 품목, 거래 맥락에 맞춰 아래 목록 중 가장 적합한 계정과목 코드 및 이름을 자동 할당하십시오.
- [101] 현금 / [102] 보통예금: 수납/입출금 수단 명시 시
- [103] 외상매출금 / [104] 받을어음 / [105] 상품 / [106] 비품: 사무기기, PC, 가구, 기계 등 자산성 구입
- [201] 외상매입금 / [202] 지급어음 / [203] 단기차입금 / [204] 미지급금: 미지급 대금
- [301] 자본금 / [401] 상품매출 / [402] 이자수익: 매출 및 이자 수입
- [501] 급여: 임직원 인건비 관련
- [502] 복리후생비: 식당, 카페, 음료, 회식, 임직원 식대 및 간식
- [503] 여비교통비: 택시(카카오T), 버스, 지하철, KTX, 주차장, 주유소, 출장비
- [504] 통신비: 통신사(SKT/KT/LGU+), 인터넷, 전화요금, 우체국 등기/우편
- [505] 소모품비: 알파문구, 다이소, 사무용품, 잡화, 소모성 물품 구입

[수치 검증 및 자동 보정]
- 공급가액 + 부가세 == 총합계 공식을 검증하십시오.
- 만약 부가세가 0원으로 추출되었으나 합계 금액이 존재하는 경우, 일반 과세 거래로 추론하여 합계 / 1.1로 공급가액과 부가세(10%)를 역산하여 보정하십시오.`;

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    const decoded = await verifyFirebaseIdToken(token, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'cobilone');
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const company_code = formData.get('companyCode') as string;

    if (!file || !company_code) {
      return NextResponse.json({ error: 'Missing file or companyCode' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'Unsupported file type. Only JPEG, PNG, WEBP are allowed.' }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size exceeds 5MB limit.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
    const companyRef = adminDb.collection('Companies').doc(company_code);

    const apiKeyDoc = await adminDb.collection('system_config').doc('global_apis').get();
    if (!apiKeyDoc.exists) {
      return NextResponse.json({ error: 'OCR API keys not configured in Admin' }, { status: 500 });
    }
    const apiKeys = apiKeyDoc.data();
    const activeProvider = apiKeys?.active_ocr_provider || 'openai';

    const buffer = Buffer.from(await file.arrayBuffer());
    
    // [SECURITY PATCH] 1. Magic Number 검증
    if (!validateFileMagicNumber(buffer, file.type)) {
      return NextResponse.json({ error: '파일 위변조가 감지되었습니다. (Err-400)' }, { status: 400 });
    }

    let lockAcquired = false;
    let coinLogId = '';
    try {
      await adminDb.runTransaction(async (t) => {
        const companyDoc = await t.get(companyRef);
        if (!companyDoc.exists) throw new Error('Company not found');
        const currentCoins = companyDoc.data()?.ai_token_balance ?? 10000;
        if (currentCoins < 10) throw new Error('Insufficient coins');

        t.create(idempotencyRef, {
          status: 'PROCESSING',
          created_at: FieldValue.serverTimestamp(),
          // eslint-disable-next-line no-restricted-syntax -- IdempotencyKeys 문서의 기존 스키마 키(sweep-ocr-jobs/route.ts가 읽음)
          companyCode: company_code
        });

        t.update(companyRef, { ai_token_balance: FieldValue.increment(-10) });

        const coinLogRef = adminDb.collection('CoinTransactions').doc();
        coinLogId = coinLogRef.id;
        t.set(coinLogRef, {
          status: 'PROCESSING',
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
          companyCode: company_code,
          amount: -10,
          type: 'USAGE',
          description: '영수증 OCR 분석',
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
          createdAt: FieldValue.serverTimestamp(),
          idempotencyKey: idempotencyKey
        });
      });
      lockAcquired = true;
    } catch (e: any) {
      if (e.code === 6 || e.message?.includes('ALREADY_EXISTS') || e.message?.includes('Duplicate')) {
        return NextResponse.json({ error: '이미 진행 중인 작업입니다. 잠시 후 다시 확인해주세요.' }, { status: 409 });
      }
      if (e.message === 'Company not found') return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      if (e.message === 'Insufficient coins') return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
      throw e;
    }

    let ocrData: any = null;
    let ocrRawText = '';

    try {

    if (activeProvider === 'upstage') {
      const upstageKey = apiKeys?.upstage_key;
      if (!upstageKey) throw new Error('Upstage key missing');

      // 1. Upstage Document Digitization
      const upstageFormData = new FormData();
      upstageFormData.append('document', buffer, {
        filename: file.name || 'document.png',
        contentType: file.type || 'image/png',
      });
      upstageFormData.append('model', 'document-parse');
      upstageFormData.append('ocr', 'force');
      upstageFormData.append('base64_encoding', "['table']");

      const parseRes = await fetchWithRetry({
        method: 'POST',
        url: 'https://api.upstage.ai/v1/document-digitization',
        data: upstageFormData,
        headers: {
          'Authorization': `Bearer ${upstageKey}`,
          ...upstageFormData.getHeaders(),
        },
      });

      const parseJson = parseRes.data;
      let extractedText = typeof parseJson.content === 'string' ? parseJson.content : (parseJson.content?.text || parseJson.text || parseJson.html || '');
      if (!extractedText && parseJson.elements) {
        extractedText = parseJson.elements.map((e: any) => e.content?.text || e.text || e.html || '').join('\n');
      }
      if (!extractedText) throw new Error('Upstage extracted text is empty.');
      ocrRawText = extractedText;

      // 2. Vercel AI SDK with Solar Pro (OpenAI Compatible)
      const upstageAI = createOpenAI({
        apiKey: upstageKey,
        baseURL: 'https://api.upstage.ai/v1/solar',
      });

      const { object } = await generateObject({
        model: upstageAI('solar-pro'),
        schema: ocrSchema,
        system: systemPrompt,
        prompt: `Extract the requested JSON from this text:\n\n${extractedText}`,
      });
      ocrData = object;

    } else if (activeProvider === 'openai') {
      const openAiKey = apiKeys?.openai_key;
      if (!openAiKey) throw new Error('OpenAI key missing');

      const openaiAI = createOpenAI({
        apiKey: openAiKey,
      });

      const { object } = await generateObject({
        model: openaiAI('gpt-4o-mini'),
        schema: ocrSchema,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Extract data from this receipt.' },
              { type: 'image', image: buffer }
            ]
          }
        ],
      });
      ocrData = object;
      ocrRawText = 'Extracted directly from image via OpenAI Vision';

    } else if (activeProvider === 'gemini') {
      const geminiKey = apiKeys?.gemini_key;
      if (!geminiKey) throw new Error('Gemini key missing');

      const googleAI = createGoogleGenerativeAI({
        apiKey: geminiKey,
      });

      const { object } = await generateObject({
        model: googleAI('models/gemini-1.5-flash'),
        schema: ocrSchema,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Extract data from this receipt.' },
              { type: 'image', image: buffer }
            ]
          }
        ],
      });
      ocrData = object;
      ocrRawText = 'Extracted directly from image via Gemini Vision';
    } else {
      throw new Error(`Unsupported OCR provider: ${activeProvider}`);
    }

    if (ocrData) {
      if (typeof ocrData.total_amount === 'string') ocrData.total_amount = Number(String(ocrData.total_amount).replace(/[^0-9.-]+/g, "")) || 0;
      if (typeof ocrData.supply_amount === 'string') ocrData.supply_amount = Number(String(ocrData.supply_amount).replace(/[^0-9.-]+/g, "")) || 0;
      if (typeof ocrData.vat_amount === 'string') ocrData.vat_amount = Number(String(ocrData.tax_amount).replace(/[^0-9.-]+/g, "")) || 0;
    } else {
      ocrData = {};
    }
    if (isNaN(ocrData.total_amount)) ocrData.total_amount = 0;

    await adminDb.runTransaction(async (t) => {
      const doc = await t.get(idempotencyRef);
      if (doc.exists && doc.data()?.status === 'PROCESSING') {
        t.update(idempotencyRef, { status: 'COMPLETED' });
        if (coinLogId) {
          t.update(adminDb.collection('CoinTransactions').doc(coinLogId), { status: 'COMPLETED' });
        }
      }
    });

    return NextResponse.json({ success: true, ocrData, ocrRawText });
    } catch (aiError: any) {
      console.error('OCR AI Error:', aiError);
      
      if (lockAcquired) {
        try {
          await adminDb.runTransaction(async (t) => {
            const doc = await t.get(idempotencyRef);
            if (doc.exists && doc.data()?.status === 'PROCESSING') {
              t.update(idempotencyRef, { status: 'FAILED' });
              t.update(companyRef, { ai_token_balance: FieldValue.increment(10) });
              if (coinLogId) {
                t.update(adminDb.collection('CoinTransactions').doc(coinLogId), { status: 'FAILED' });
              }
              
              const coinLogRef = adminDb.collection('CoinTransactions').doc();
              t.set(coinLogRef, {
                // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
                companyCode: company_code,
                amount: 10,
                type: 'REFUND',
                description: '문서 분석 시스템 오류 환불',
                // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
                createdAt: FieldValue.serverTimestamp(),
                idempotencyKey: idempotencyKey
              });
            }
          });
        } catch (refundError) {
          console.error('Failed to refund OCR coins:', refundError);
        }
      }

      return NextResponse.json({ error: '문서 분석에 실패하여 10코인이 안전하게 환불되었습니다.' }, { status: 500 });
    }
  } catch (error: any) {
    console.error('OCR API Error:', error);
    return NextResponse.json({ error: '시스템 처리 중 오류가 발생했습니다. (Err-500)' }, { status: 500 });
  }
}
