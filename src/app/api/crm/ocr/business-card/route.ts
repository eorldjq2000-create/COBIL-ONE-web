import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { FieldValue } from 'firebase-admin/firestore';
import FormData from 'form-data';
import { fetchWithRetry } from '@/utils/upstageClient';
import { validateFileMagicNumber } from '@/utils/fileValidator';
import { sanitizeOcrData, BusinessCardSchema } from '@/utils/ocrSchemas';

export const maxDuration = 60;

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
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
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

    let ocrData: any = null;
    const buffer = Buffer.from(await file.arrayBuffer());
    
    // [SECURITY PATCH] 1. Magic Number 검증
    if (!validateFileMagicNumber(buffer, file.type)) {
      return NextResponse.json({ error: '파일 위변조가 감지되었습니다. (Err-400)' }, { status: 400 });
    }

    let lockAcquired = false;
    let coinLogId = '';
    try {
      await adminDb.runTransaction(async (t) => {
        // 🚀 [Phase 6] OCR Rate Limiting (Token Bucket 방어)
        const rateLimitRef = adminDb.collection('Companies').doc(company_code).collection('RateLimits').doc(decoded.uid);
        const rateLimitDoc = await t.get(rateLimitRef);
        const now = Date.now();
        
        if (rateLimitDoc.exists) {
          const lastRequestTime = rateLimitDoc.data()?.lastRequestTime?.toMillis ? rateLimitDoc.data().lastRequestTime.toMillis() : 0;
          if (now - lastRequestTime < 10000) {
            // 10초 이내 중복 요청 차단
            throw new Error('RATE_LIMIT_EXCEEDED');
          }
        }
        
        t.set(rateLimitRef, { lastRequestTime: FieldValue.serverTimestamp() }, { merge: true });

        const companyDoc = await t.get(companyRef);
        if (!companyDoc.exists) throw new Error('Company not found');
        const currentCoins = companyDoc.data()?.ai_token_balance ?? 10000;
        if (currentCoins < 10) throw new Error('Insufficient coins');

        t.create(idempotencyRef, {
          status: 'PROCESSING',
          created_at: FieldValue.serverTimestamp(),
          company_code: company_code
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
          description: '명함 OCR 분석',
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
          createdAt: FieldValue.serverTimestamp(),
          idempotencyKey: idempotencyKey
        });
      });
      lockAcquired = true;
    } catch (e: any) {
      if (e.message === 'RATE_LIMIT_EXCEEDED') {
        return NextResponse.json({ error: '요청이 너무 많습니다. 10초 후에 다시 시도해주세요. (DDoS 방어)' }, { status: 429 });
      }
      if (e.code === 6 || e.message?.includes('ALREADY_EXISTS') || e.message?.includes('Duplicate')) {
        return NextResponse.json({ error: '이미 진행 중인 작업입니다. 잠시 후 다시 확인해주세요.' }, { status: 409 });
      }
      if (e.message === 'Company not found') return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      if (e.message === 'Insufficient coins') return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
      throw e;
    }

    const base64Image = buffer.toString('base64');
    
    try {

    if (activeProvider === 'openai') {
      const openAiKey = apiKeys?.openai_key;
      if (!openAiKey) throw new Error('OpenAI key missing');

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${openAiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: "json_object" },
          messages: [
            {
              role: 'system',
              content: `You are an expert OCR model extracting data from business cards. Extract into JSON:
{
  "client_name": "Company Name",
  "contact": "Person Name",
  "email": "Email address"
}
If a field is missing, set to null.`
            },
            {
              role: 'user',
              content: [{ type: 'image_url', image_url: { url: `data:${file.type};base64,${base64Image}` } }]
            }
          ]
        })
      });

      if (!response.ok) throw new Error(`OpenAI error: ${await response.text()}`);
      const jsonRes = await response.json();
      ocrData = JSON.parse(jsonRes.choices[0].message.content);

    } else if (activeProvider === 'gemini') {
      const geminiKey = apiKeys?.gemini_api_key;
      if (!geminiKey) throw new Error('Gemini key missing');

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: `Extract business card data into JSON: {"client_name": "Company Name", "contact": "Person Name", "email": "Email address"}. Only output valid JSON without markdown.` },
              { inline_data: { mime_type: file.type, data: base64Image } }
            ]
          }]
        })
      });

      if (!response.ok) throw new Error(`Gemini error`);
      const jsonRes = await response.json();
      let text = jsonRes.candidates[0].content.parts[0].text;
      text = text.replace(/```json/g, '').replace(/```/g, '').trim();
      ocrData = JSON.parse(text);

    } else if (activeProvider === 'upstage') {
      const upstageKey = apiKeys?.upstage_key;
      if (!upstageKey) throw new Error('Upstage key missing');

      // 1. File 객체를 Node.js Buffer로 변환
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // 2. form-data 패키지 인스턴스 생성
      const formData = new FormData();
      formData.append('document', buffer, {
        filename: file.name || 'document.png',
        contentType: file.type || 'image/png',
      });
      formData.append('model', 'document-parse');
      formData.append('ocr', 'force');
      formData.append('base64_encoding', "['table']");

      // 3. [1단계] Upstage Document Digitization API 호출 (Axios Retry)
      const parseRes = await fetchWithRetry({
        method: 'POST',
        url: 'https://api.upstage.ai/v1/document-digitization',
        data: formData,
        headers: {
          'Authorization': `Bearer ${upstageKey}`,
          ...formData.getHeaders(),
        },
      });

      const parseJson = parseRes.data;
      let extractedText = typeof parseJson.content === 'string' ? parseJson.content : (parseJson.content?.text || parseJson.text || parseJson.html || '');

      if (!extractedText && parseJson.elements) {
        extractedText = parseJson.elements.map((e: any) => e.content?.text || e.text || e.html || '').join('\n');
      }

      if (!extractedText) throw new Error('Upstage extracted text is empty');

      // 4. [2단계] Solar LLM JSON 구조화 API 호출 (Axios Retry)
      const solarRes = await fetchWithRetry({
        method: 'POST',
        url: 'https://api.upstage.ai/v1/solar/chat/completions',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${upstageKey}`
        },
        data: {
          model: 'solar-1-mini-chat',
          response_format: { type: "json_object" },
          messages: [
            {
              role: 'system',
              content: `You are an expert OCR model extracting data from business cards. Extract into JSON:
{
  "client_name": "Company Name",
  "contact": "Person Name",
  "email": "Email address"
}
If a field is missing, set to null. Only output valid JSON without markdown.`
            },
            {
              role: 'user',
              content: `Extract the requested JSON from this text:\n\n${extractedText}`
            }
          ]
        }
      });

      let text = solarRes.data.choices[0].message.content;
      text = text.replace(/```json/g, '').replace(/```/g, '').trim();
      ocrData = JSON.parse(text);

    } else {
      throw new Error('Only OpenAI, Gemini, and Upstage are supported for Business Card OCR currently');
    }

    if (!ocrData) {
      return NextResponse.json({ error: 'OCR failed to extract data' }, { status: 400 });
    }

    // [SECURITY PATCH] 2. Zod 데이터 정제 및 검증
    ocrData = sanitizeOcrData(BusinessCardSchema, ocrData);

    await adminDb.runTransaction(async (t) => {
      const doc = await t.get(idempotencyRef);
      if (doc.exists && doc.data()?.status === 'PROCESSING') {
        t.update(idempotencyRef, { status: 'COMPLETED' });
        if (coinLogId) {
          t.update(adminDb.collection('CoinTransactions').doc(coinLogId), { status: 'COMPLETED' });
        }
      }
    });

    return NextResponse.json({ success: true, data: ocrData });
    } catch (aiError: any) {
      console.error('Business Card OCR AI Error:', aiError);
      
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
                description: '명함 분석 시스템 오류 환불',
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
    console.error('Business Card OCR API Error:', error);
    return NextResponse.json({ error: '시스템 처리 중 오류가 발생했습니다. (Err-500)' }, { status: 500 });
  }
}
