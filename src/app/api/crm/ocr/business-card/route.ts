import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { FieldValue } from 'firebase-admin/firestore';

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

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size exceeds 5MB limit.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
    const companyRef = adminDb.collection('Companies').doc(companyCode);

    const [idempotencyDoc, companyDoc, apiKeyDoc] = await Promise.all([
      idempotencyRef.get(),
      companyRef.get(),
      adminDb.collection('SystemSettings').doc('ApiKeys').get()
    ]);

    if (idempotencyDoc.exists) {
      return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }
    
    if (!companyDoc.exists) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }
    
    const companyCoins = companyDoc.data()?.account_coins || 0;
    if (companyCoins < 100) {
      return NextResponse.json({ error: 'Insufficient coins. 100 coins required.' }, { status: 402 });
    }

    if (!apiKeyDoc.exists) {
      return NextResponse.json({ error: 'OCR API keys not configured in Admin' }, { status: 500 });
    }
    const apiKeys = apiKeyDoc.data();
    const activeProvider = apiKeys?.active_provider || 'openai';

    let ocrData: any = null;
    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Image = buffer.toString('base64');

    if (activeProvider === 'openai') {
      const openAiKey = apiKeys?.openai_api_key;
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

    } else {
      throw new Error('Only OpenAI and Gemini are supported for Business Card OCR currently');
    }

    if (!ocrData) {
      return NextResponse.json({ error: 'OCR failed to extract data' }, { status: 400 });
    }

    // Deduct coins & set idempotency
    await adminDb.runTransaction(async (t) => {
      const currentCompanyDoc = await t.get(companyRef);
      const currentCoins = currentCompanyDoc.data()?.account_coins || 0;
      if (currentCoins < 100) throw new Error('Insufficient coins during transaction');

      t.update(companyRef, { account_coins: FieldValue.increment(-100) });

      const expireAt = new Date();
      expireAt.setDate(expireAt.getDate() + 1);

      t.set(idempotencyRef, {
        created_at: FieldValue.serverTimestamp(),
        expireAt: expireAt,
        companyCode: companyCode
      });
    });

    return NextResponse.json({ success: true, data: ocrData });
  } catch (error: any) {
    console.error('Business Card OCR API Error:', error);
    if (error.message === 'Insufficient coins during transaction') {
       return NextResponse.json({ error: 'Insufficient coins. 100 coins required.' }, { status: 402 });
    }
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
