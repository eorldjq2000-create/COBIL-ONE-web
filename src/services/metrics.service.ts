/**
 * OCR Provider & AI Cost Metrics Logger Service
 */

import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export interface OcrMetricLog {
  requestId: string;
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
