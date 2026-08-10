import { generateObject } from 'ai';

import { OcrError } from '@/types/ocrErrorTaxonomy';

/**
 * Executes a primary OCR provider and if it takes longer than `timeoutMs`, 
 * it triggers a secondary fallback OCR provider without killing the first one immediately (Promise.race approach).
 */
export interface ResilientOcrResult<T> {
  data: T;
  providerUsed: 'clova' | 'gcp' | 'secondary';
}

export async function resilientOcrFallback<T>(
  primaryOcrFn: () => Promise<T>,
  secondaryOcrFn: () => Promise<T>,
  timeoutMs: number = 8000
): Promise<ResilientOcrResult<T>> {
  const timeoutPromise = new Promise<ResilientOcrResult<T>>((_, reject) => {
    setTimeout(() => {
      reject(new OcrError('ERR_OCR_503_FAILOVER', 'OCR_TIMEOUT_FALLBACK'));
    }, timeoutMs);
  });

  try {
    const data = await Promise.race([
      primaryOcrFn().then(res => ({ data: res, providerUsed: 'clova' as const })),
      timeoutPromise
    ]);
    return data;
  } catch (error: any) {
    if (error.code === 'ERR_OCR_503_FAILOVER' || error.message === 'OCR_TIMEOUT_FALLBACK') {
      console.warn(`[OCR] Primary provider timed out after ${timeoutMs}ms. Falling back to secondary provider.`);
    } else {
      console.warn(`[OCR] Primary provider failed: ${error.message}. Falling back to secondary provider.`);
    }
    
    // Fallback
    try {
      const data = await secondaryOcrFn();
      return { data, providerUsed: 'secondary' };
    } catch (fallbackError: any) {
      console.error('[OCR] Secondary provider also failed.', fallbackError);
      throw new OcrError('ERR_OCR_500_PARSING_FAILED', 'All OCR providers failed to parse.');
    }
  }
}
