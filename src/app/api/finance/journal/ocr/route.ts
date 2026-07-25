import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import https from 'https';
import { v4 as uuidv4 } from 'uuid';
import { FieldValue } from 'firebase-admin/firestore';
import FormData from 'form-data';
import { fetchWithRetry } from '@/utils/upstageClient';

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
    const companyCode = formData.get('companyCode') as string;

    if (!file || !companyCode) {
      return NextResponse.json({ error: 'Missing file or companyCode' }, { status: 400 });
    }

    // Phase 1: Validation
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'Unsupported file type. Only JPEG, PNG, WEBP are allowed.' }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size exceeds 5MB limit.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    
    // Phase 2: Pre-check (Idempotency and Coins)
    const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
    const companyRef = adminDb.collection('Companies').doc(companyCode);

    // Run a read-only check first to reject early
    const [idempotencyDoc, companyDoc, apiKeyDoc] = await Promise.all([
      idempotencyRef.get(),
      companyRef.get(),
      adminDb.collection('system_config').doc('global_apis').get()
    ]);

    if (idempotencyDoc.exists) {
      return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }
    
    if (!companyDoc.exists) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }
    
    const companyCoins = companyDoc.data()?.ai_token_balance ?? 10000;
    if (companyCoins < 10) {
      return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
    }

    if (!apiKeyDoc.exists) {
      return NextResponse.json({ error: 'OCR API keys not configured in Admin' }, { status: 500 });
    }
    const apiKeys = apiKeyDoc.data();
    const activeProvider = apiKeys?.active_ocr_provider || 'openai';

    // Phase 3: External API Call
    let ocrData: any = null;
    let ocrRawText = '';
    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Image = buffer.toString('base64');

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
              content: `You are an expert accounting OCR model that extracts data from Korean receipts and business vouchers.
Analyze the provided receipt image and extract structured receipt data into a single valid JSON object.

[Extraction Rules]
1. Read Korean and English text verbatim. DO NOT infer or invent any information not present in the image.
2. If a field is unreadable, cut off, or missing, set its value to null.
3. Clean numeric fields: Strip currency symbols (₩, 원), commas (,), and text. Convert total_amount, supply_amount, and vat_amount to purely numbers (e.g., 15000).
4. Business Number format: Keep hyphens if present, or format as 10 digits (e.g., "123-45-67890").
5. Date format: Standardize approved_at to "YYYY-MM-DD HH:mm:ss". If time is missing, default to "YYYY-MM-DD 00:00:00".
6. Account Mapping Rule: Recommend the most appropriate Korean accounting category (recommended_account_category) based on the store name and business type:
   - Restaurants, Cafes, Bakeries -> "복리후생비"
   - Taxis, Gas Stations, Parking, Trains, Flights -> "여비교통비"
   - Office supplies, Couriers, Printing -> "소모품비"
   - Marts, Convenience Stores (General items) -> "잡비"
   - Gift items, High-end restaurants -> "접대비"

[Output JSON Format]
{
  "store_name": "상호명 (e.g., 스타벅스 강남점)",
  "business_number": "사업자등록번호 (e.g., 201-81-21515)",
  "approved_at": "결제일시 (e.g., 2026-07-21 14:30:00)",
  "total_amount": 15000,
  "supply_amount": 13636,
  "vat_amount": 1364,
  "approval_number": "승인번호 (e.g., 12345678)",
  "recommended_account_category": "추천 계정과목 (e.g., 복리후생비)"
}`
            },
            {
              role: 'user',
              content: [
                {
                  type: 'image_url',
                  image_url: { url: `data:${file.type};base64,${base64Image}` }
                }
              ]
            }
          ]
        })
      });

      if (!response.ok) {
        const errTxt = await response.text();
        throw new Error(`OpenAI error: ${errTxt}`);
      }
      
      const jsonRes = await response.json();
      ocrRawText = jsonRes.choices[0].message.content;
      ocrData = JSON.parse(ocrRawText);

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
      
      // Fallback for document-digitization which usually returns elements
      if (!extractedText && parseJson.elements) {
        extractedText = parseJson.elements.map((e: any) => e.content?.text || e.text || e.html || '').join('\n');
      }

      if (!extractedText) throw new Error('Upstage extracted text is empty. Response: ' + JSON.stringify(parseJson).substring(0, 500));
      
      ocrRawText = extractedText;

      // 4. [2단계] Solar LLM JSON 구조화 API 호출 (Axios Retry)
      const solarRes = await fetchWithRetry({
        method: 'POST',
        url: 'https://api.upstage.ai/v1/solar/chat/completions',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${upstageKey}`
        },
        data: {
          model: 'solar-pro',
          response_format: { type: "json_object" },
          messages: [
            {
              role: 'system',
              content: `You are an expert accounting OCR model that extracts data from Korean receipts and business vouchers.
Analyze the provided receipt image text and extract structured receipt data into a single valid JSON object.

[Extraction Rules]
1. Read Korean and English text verbatim. DO NOT infer or invent any information not present.
2. If a field is unreadable, cut off, or missing, set its value to null.
3. Clean numeric fields: Strip currency symbols (₩, 원), commas (,), and text. Convert total_amount, supply_amount, and vat_amount to purely numbers (e.g., 15000).
4. Business Number format: Keep hyphens if present, or format as 10 digits (e.g., "123-45-67890").
5. Date format: Standardize approved_at to "YYYY-MM-DD HH:mm:ss". If time is missing, default to "YYYY-MM-DD 00:00:00".
6. Account Mapping Rule: Recommend the most appropriate Korean accounting category (recommended_account_category) based on the store name and business type:
   - Restaurants, Cafes, Bakeries -> "복리후생비"
   - Taxis, Gas Stations, Parking, Trains, Flights -> "여비교통비"
   - Office supplies, Couriers, Printing -> "소모품비"
   - Marts, Convenience Stores (General items) -> "잡비"
   - Gift items, High-end restaurants -> "접대비"

[Output JSON Format]
{
  "store_name": "상호명 (e.g., 스타벅스 강남점)",
  "business_number": "사업자등록번호 (e.g., 201-81-21515)",
  "approved_at": "결제일시 (e.g., 2026-07-21 14:30:00)",
  "total_amount": 15000,
  "supply_amount": 13636,
  "vat_amount": 1364,
  "approval_number": "승인번호 (e.g., 12345678)",
  "recommended_account_category": "추천 계정과목 (e.g., 복리후생비)"
}`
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
      try {
        ocrData = JSON.parse(text);
      } catch (e) {
        ocrData = {};
      }
    }

    if (ocrData) {
      if (typeof ocrData.total_amount === 'string') ocrData.total_amount = Number(ocrData.total_amount.replace(/[^0-9.-]+/g, "")) || 0;
      if (typeof ocrData.supply_amount === 'string') ocrData.supply_amount = Number(ocrData.supply_amount.replace(/[^0-9.-]+/g, "")) || 0;
      if (typeof ocrData.vat_amount === 'string') ocrData.vat_amount = Number(ocrData.vat_amount.replace(/[^0-9.-]+/g, "")) || 0;
    } else {
      ocrData = {};
    }

    if (isNaN(ocrData.total_amount)) ocrData.total_amount = 0;

    const journalRef = adminDb.collection('Companies').doc(companyCode).collection('JournalEntries');
    const dateOnly = ocrData.approved_at ? ocrData.approved_at.split(' ')[0] : new Date().toISOString().split('T')[0];
    
    // Deduplication check via content just in case
    const existing = await journalRef
      .where('approval_no', '==', ocrData.approval_number)
      .where('date', '==', dateOnly)
      .where('total_amount', '==', ocrData.total_amount)
      .limit(1).get();

    if (!existing.empty && ocrData.approval_number && ocrData.approval_number.length > 5) {
      return NextResponse.json({ error: '이미 등록된 영수증입니다.' }, { status: 409 });
    }

    // Phase 4: Storage Upload
    const R2_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || 'dummy';
    const s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID || 'dummy',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || 'dummy',
      },
      requestHandler: new NodeHttpHandler({
        httpsAgent: new https.Agent({
          keepAlive: false,
          rejectUnauthorized: false
        })
      }),
    });

    const journalId = uuidv4();
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const objectKey = `${companyCode}/receipts/${yyyy}/${mm}/${journalId}.jpg`;

    let s3Retries = 3;
    while (s3Retries > 0) {
      try {
        await s3Client.send(new PutObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts',
          Key: objectKey,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: file.type // keep original mime type
        }));
        break;
      } catch (uploadError: any) {
        s3Retries--;
        if (s3Retries === 0) throw new Error(`R2 Upload failed after retries: ${uploadError.message}`);
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    // Phase 5: Atomic Transaction
    const newDocRef = journalRef.doc(journalId);

    await adminDb.runTransaction(async (t) => {
      // Re-read coins within transaction to ensure strict atomicity
      const currentCompanyDoc = await t.get(companyRef);
      const currentCoins = currentCompanyDoc.data()?.ai_token_balance ?? 10000;
      
      if (currentCoins < 10) {
        throw new Error('Insufficient coins during transaction');
      }

      t.update(companyRef, {
        ai_token_balance: FieldValue.increment(-10)
      });

      t.set(newDocRef, {
        id: journalId,
        date: dateOnly,
        company_name: ocrData.store_name || "상호명 미인식",
        business_no: ocrData.business_number || "",
        supply_amount: ocrData.supply_amount || 0,
        vat: ocrData.vat_amount || 0,
        total_amount: ocrData.total_amount || 0,
        approval_no: ocrData.approval_number || "",
        suggested_account: ocrData.recommended_account_category || "잡비",
        r2_object_key: objectKey,
        status: (!ocrData.total_amount || ocrData.total_amount === 0) ? 'PENDING' : 'COMPLETED',
        ocr_raw_text: ocrRawText,
        created_at: FieldValue.serverTimestamp(),
        created_by: decoded.uid
      });

      // TTL for Idempotency: 7 days
      const expireAt = new Date();
      expireAt.setDate(expireAt.getDate() + 7);

      t.set(idempotencyRef, {
        created_at: FieldValue.serverTimestamp(),
        expireAt: expireAt,
        journalId: journalId,
        companyCode: companyCode
      });
    });

    return NextResponse.json({ success: true, journalId });
  } catch (error: any) {
    console.error('OCR API Error:', error);
    if (error.message === 'Insufficient coins during transaction') {
       return NextResponse.json({ error: 'Insufficient coins. 10 coins required.' }, { status: 402 });
    }
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
