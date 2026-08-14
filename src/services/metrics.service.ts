/**
 * OCR Provider & AI Cost Metrics Logger Service
 */

import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export interface OcrMetricLog {
  requestId: string;
  // eslint-disable-next-line no-restricted-syntax -- OCR 메트릭스 로깅 인터페이스 필드 유지 (Firestore 적재 및 API 호출부 호환)
  companyCode: string;
  providerUsed: 'upstage' | 'gemini' | 'openai';
  docType: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostKrw?: number;
  success: boolean;
  ocrEngineVersion: string;
}

export async function logOcrMetric(metric: OcrMetricLog): Promise<void> {
  try {
    const adminDb = getAdminDb();
    const metricsRef = adminDb.collection('SystemSettings').doc('OcrMetrics').collection('Logs').doc(metric.requestId);
    await metricsRef.set({
      ...metric,
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error('Failed to log OCR metric non-blocking:', err);
  }
}
