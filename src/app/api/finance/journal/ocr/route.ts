import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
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

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const companyCode = formData.get('companyCode') as string;

    if (!file || !companyCode) {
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
    
    // Check Coins
    const companyRef = adminDb.collection('Companies').doc(companyCode);
    const [companyDoc, apiKeyDoc] = await Promise.all([
      companyRef.get(),
      adminDb.collection('system_config').doc('global_apis').get()
    ]);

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

      const formData = new FormData();
      formData.append('document', buffer, {
        filename: file.name || 'document.png',
        contentType: file.type || 'image/png',
      });
      formData.append('model', 'document-parse');
      formData.append('ocr', 'force');
      formData.append('base64_encoding', "['table']");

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

      if (!extractedText) throw new Error('Upstage extracted text is empty.');
      ocrRawText = extractedText;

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

    // Deduct coins
    await companyRef.update({
      ai_token_balance: FieldValue.increment(-10)
    });

    return NextResponse.json({ success: true, ocrData, ocrRawText });
  } catch (error: any) {
    console.error('OCR API Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
