import { HttpError } from '../http/errors';
import { safeFetch } from '../outbound/send';

const GEMINI_OCR_MODEL = 'gemini-2.5-flash';
const PROVIDER_ERROR = () => new HttpError(502, 'OCR_PROVIDER_ERROR', '명함 인식 서비스와의 통신에 실패했습니다');

export async function callGeminiBusinessCard(image: Buffer, mimeType: string, selectedFields: string[]): Promise<Record<string, unknown>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(503, 'OCR_NOT_CONFIGURED', '명함 인식 서비스가 설정되지 않았습니다');
  const prompt = `명함 이미지에서 다음 항목만 읽어 JSON 객체 하나로만 답하라. 키: ${selectedFields.join(', ')}. 없는 항목은 null. 다른 텍스트 금지.`;
  let res: Response;
  try {
    res = await safeFetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_OCR_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: image.toString('base64') } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
      allowedKeys: ['text', 'data', 'mime_type'],
      timeoutMs: 15000,
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw PROVIDER_ERROR();
  }
  if (!res.ok) throw PROVIDER_ERROR();
  try {
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = typeof text === 'string' ? JSON.parse(text) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw PROVIDER_ERROR();
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw PROVIDER_ERROR();
  }
}
