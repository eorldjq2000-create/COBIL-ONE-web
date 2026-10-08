import FormData from 'form-data';
import { fetchWithRetry } from '@/utils/upstageClient';
import { sanitizeOcrData, BusinessCardSchema } from '@/utils/ocrSchemas';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { extractGeminiKeys } from '@/lib/geminiKeys';
import { GEMINI_FLASH } from '@/lib/ai/geminiModels';

interface ExtractCardDataParams {
  activeProvider: string;
  apiKeys: any;
  buffer: Buffer;
  file: File;
}

export async function extractBusinessCardData({
  activeProvider,
  apiKeys,
  buffer,
  file,
}: ExtractCardDataParams): Promise<any> {
  let ocrData: any = null;
  const base64Image = buffer.toString('base64');

  if (activeProvider === 'openai') {
    const openAiKey = apiKeys?.openai_key;
    if (!openAiKey) throw new Error('OpenAI key missing');

    const response = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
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
    }, 10000);

    if (!response.ok) throw new Error(`OpenAI error: ${await response.text()}`);
    const jsonRes = await response.json();
    ocrData = JSON.parse(jsonRes.choices[0].message.content);

  } else if (activeProvider === 'gemini') {
    const geminiKey = extractGeminiKeys(apiKeys)[0];
    if (!geminiKey) throw new Error('Gemini key missing');

    const response = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_FLASH}:generateContent?key=${geminiKey}`, {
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
    }, 10000);

    if (!response.ok) throw new Error(`Gemini error`);
    const jsonRes = await response.json();
    let text = jsonRes.candidates[0].content.parts[0].text;
    text = text.replace(/```json/g, '').replace(/```/g, '').trim();
    ocrData = JSON.parse(text);

  } else if (activeProvider === 'upstage') {
    const upstageKey = apiKeys?.upstage_key;
    if (!upstageKey) throw new Error('Upstage key missing');

    // 1. form-data 패키지 인스턴스 생성
    const formData = new FormData();
    formData.append('document', buffer, {
      filename: file.name || 'document.png',
      contentType: file.type || 'image/png',
    });
    formData.append('model', 'document-parse');
    formData.append('ocr', 'force');
    formData.append('base64_encoding', "['table']");

    // 2. [1단계] Upstage Document Digitization API 호출 (Axios Retry)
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

    // 3. [2단계] Solar LLM JSON 구조화 API 호출 (Axios Retry)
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
    throw new Error('OCR failed to extract data');
  }

  // [SECURITY PATCH] Zod 데이터 정제 및 검증
  return sanitizeOcrData(BusinessCardSchema, ocrData);
}
