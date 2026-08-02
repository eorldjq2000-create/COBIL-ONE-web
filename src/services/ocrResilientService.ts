/**
 * Multi-Model Fallback OCR Service (8s Latency Timeout via Promise.race)
 */

import { fetchWithRetry } from '@/utils/upstageClient';

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, providerName: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error([OCR Timeout]  exceeded ms limit)), timeoutMs)
    ),
  ]);
}

export async function processOcrWithFallback(fileBuffer: Buffer, fileType: string): Promise<any> {
  // Primary: Upstage (Max 8s timeout)
  try {
    const primaryResult = await withTimeout(callUpstageOcr(fileBuffer, fileType), 8000, 'Upstage');
    if (primaryResult) return { provider: 'upstage', data: primaryResult };
  } catch (error: any) {
    console.warn('Primary OCR (Upstage) Failed/Timed-out. Falling back to Gemini Vision...', error.message);
  }

  // Secondary: Gemini 1.5 Flash Vision (Max 8s timeout)
  try {
    const secondaryResult = await withTimeout(callGeminiVisionOcr(fileBuffer, fileType), 8000, 'GeminiVision');
    if (secondaryResult) return { provider: 'gemini', data: secondaryResult };
  } catch (error: any) {
    console.warn('Secondary OCR (Gemini Vision) Failed. Falling back to OpenAI GPT-4o...', error.message);
  }

  // Tertiary: OpenAI GPT-4o
  const tertiaryResult = await callOpenAiOcr(fileBuffer, fileType);
  return { provider: 'openai', data: tertiaryResult };
}

async function callUpstageOcr(fileBuffer: Buffer, fileType: string): Promise<any> {
  // Upstage API Call simulation / fetch
  return fetchWithRetry(fileBuffer, fileType);
}

async function callGeminiVisionOcr(fileBuffer: Buffer, fileType: string): Promise<any> {
  // Gemini Vision API Call
  return null;
}

async function callOpenAiOcr(fileBuffer: Buffer, fileType: string): Promise<any> {
  // OpenAI GPT-4o API Call
  return null;
}
