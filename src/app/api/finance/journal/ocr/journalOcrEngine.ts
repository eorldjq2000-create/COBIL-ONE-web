import FormData from 'form-data';
import { fetchWithRetry } from '@/utils/upstageClient';
import { generateObject } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { z } from 'zod';
import { ocrSchema, systemPrompt } from './ocrConfig';
import { GEMINI_FLASH } from '@/lib/ai/geminiModels';

export type OcrExtractedData = z.infer<typeof ocrSchema>;

interface ExecuteJournalOcrParams {
  activeProvider: string;
  apiKeys?: {
    upstage_key?: string;
    openai_key?: string;
    gemini_key?: string;
    [key: string]: unknown;
  } | null;
  buffer: Buffer;
  file: File;
}

export async function executeJournalOcr({
  activeProvider,
  apiKeys,
  buffer,
  file,
}: ExecuteJournalOcrParams): Promise<{ ocrData: OcrExtractedData | null; ocrRawText: string }> {
  let ocrData: OcrExtractedData | null = null;
  let ocrRawText = '';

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
      model: googleAI('models/' + GEMINI_FLASH),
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
    if (typeof ocrData.tax_amount === 'string') ocrData.tax_amount = Number(String(ocrData.tax_amount).replace(/[^0-9.-]+/g, "")) || 0;
    if (isNaN(ocrData.total_amount)) ocrData.total_amount = 0;
  }

  return { ocrData, ocrRawText };
}
