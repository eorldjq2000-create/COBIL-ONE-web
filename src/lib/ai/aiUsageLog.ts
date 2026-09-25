import { FieldValue } from 'firebase-admin/firestore';

export type AiFeatureType = 'summarize' | 'ai_advanced' | 'journal_ocr' | 'card_ocr';

export interface AddAiUsageLogParams {
  feature: AiFeatureType;
  tokens: number;
  uid: string;
  meta?: Record<string, unknown>;
  now?: Date;
}

export function getKstMonth(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

export function addAiUsageLog(
  writer: any,
  companyRef: any,
  params: AddAiUsageLogParams
): string {
  if (!writer || typeof writer.set !== 'function') {
    throw new Error('addAiUsageLog: writer must provide a set method');
  }
  if (!companyRef || typeof companyRef.collection !== 'function') {
    throw new Error('addAiUsageLog: companyRef must provide a collection method');
  }
  if (!params || !params.feature || typeof params.tokens !== 'number' || !params.uid) {
    throw new Error('addAiUsageLog: invalid parameters');
  }

  const logRef = companyRef.collection('AiUsageLogs').doc();

  const month = getKstMonth(params.now || new Date());

  // meta 는 문자열 필드만, 프롬프트·파일 원문 저장 금지
  const cleanMeta: Record<string, string> = {};
  if (params.meta && typeof params.meta === 'object') {
    for (const [key, value] of Object.entries(params.meta)) {
      if (
        typeof value === 'string' &&
        !['prompt', 'raw_prompt', 'file', 'content', 'rawText', 'ocrRawText'].includes(key)
      ) {
        cleanMeta[key] = value.slice(0, 500);
      }
    }
  }

  const logData: Record<string, any> = {
    feature: params.feature,
    tokens: params.tokens,
    uid: params.uid,
    created_at: FieldValue.serverTimestamp(),
    month,
  };

  if (Object.keys(cleanMeta).length > 0) {
    logData.meta = cleanMeta;
  }

  writer.set(logRef, logData);
  return logRef.id || null;
}
