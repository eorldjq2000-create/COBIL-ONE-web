import { getAdminDb, getBackupBucket } from '@/lib/firebase-admin';

export const EXCLUDED_COLLECTIONS = new Set(['Backups', 'IdempotentKeys', 'Idempotent_Hashes', 'Private', 'AccessLogs', 'WebhookDeliveries']);
export const MAX_DOCUMENT_LIMIT = 100000;

const SENSITIVE_KEYWORDS_REGEX = /(secret|password|passwd|api_?key|access_?token|refresh_?token|id_?token|fcm_?tokens?|billing_?key)/i;

/**
 * 필드명이 민감 키워드 목록에 부합하는지 판정 (순수 함수)
 * - secret, password, passwd, api_key/apiKey, access_token/accessToken,
 *   refresh_token/refreshToken, id_token/idToken, fcm_token/fcmToken/fcmTokens,
 *   billingKey/billing_key, mfa_로 시작하는 필드
 * - ai_token_balance 등 안전한 토큰 필드는 유지
 */
export function isSensitiveField(fieldName: string): boolean {
  if (!fieldName || typeof fieldName !== 'string') return false;
  return fieldName.toLowerCase().startsWith('mfa_') || SENSITIVE_KEYWORDS_REGEX.test(fieldName);
}

/**
 * 컬렉션 제외 여부 판정 (순수 함수) - Private는 어느 깊이든 제외
 */
export function isExcludedCollection(collectionName: string): boolean {
  if (!collectionName || typeof collectionName !== 'string') return false;
  return EXCLUDED_COLLECTIONS.has(collectionName) || collectionName.toLowerCase() === 'private';
}

/**
 * 문서 데이터 정제: 민감 필드 제거 및 Timestamp/Date -> ISO 문자열 변환 (순수 함수)
 */
export function sanitizeDocumentData(data: any): any {
  if (data === null || data === undefined) return data;
  if (typeof data.toDate === 'function') return data.toDate().toISOString();
  if (data instanceof Date) return data.toISOString();
  if (Array.isArray(data)) return data.map(item => sanitizeDocumentData(item));
  if (typeof data === 'object') {
    const sanitized: Record<string, any> = {};
    for (const [key, value] of Object.entries(data)) {
      if (!isSensitiveField(key)) sanitized[key] = sanitizeDocumentData(value);
    }
    return sanitized;
  }
  return data;
}

export interface ExportResult {
  countsByCollection: Record<string, number>;
  totalCount: number;
  totalBytes: number;
  filePath: string;
}

/**
 * 회사 전체 데이터(문서 및 모든 하위 컬렉션을 깊이 4까지 재귀)를 NDJSON으로 Storage에 내보냅니다.
 */
export async function exportCompanyData(
  company_code: string,
  backupId: string,
  dbOverride?: FirebaseFirestore.Firestore,
  bucketOverride?: any
): Promise<ExportResult> {
  const db = dbOverride || getAdminDb();
  const bucket = bucketOverride || getBackupBucket();
  const lines: string[] = [];
  const countsByCollection: Record<string, number> = {};
  let totalCount = 0;

  const companyRef = db.collection('Companies').doc(company_code);
  const companySnap = await companyRef.get();

  if (companySnap.exists) {
    if (totalCount + 1 > MAX_DOCUMENT_LIMIT) throw new Error('문서 수 상한 초과');
    const sanitized = sanitizeDocumentData(companySnap.data());
    const companyPath = companyRef.path || `Companies/${company_code}`;
    lines.push(JSON.stringify({ collection: 'Companies', id: company_code, path: companyPath, data: sanitized }) + '\n');
    countsByCollection['Companies'] = 1;
    totalCount += 1;
  }

  async function exportCollection(collRef: FirebaseFirestore.CollectionReference, depth: number) {
    const collName = collRef.id;
    if (isExcludedCollection(collName)) return;

    let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    const pageSize = 500;

    while (true) {
      let query: FirebaseFirestore.Query = collRef.limit(pageSize);
      if (lastDoc) query = collRef.startAfter(lastDoc).limit(pageSize);

      const snap = await query.get();
      if (!snap || snap.empty) break;

      for (const doc of snap.docs) {
        if (totalCount + 1 > MAX_DOCUMENT_LIMIT) throw new Error('문서 수 상한 초과');

        const sanitized = sanitizeDocumentData(doc.data());
        const docPath = doc.ref?.path || (collRef.path ? `${collRef.path}/${doc.id}` : `${collName}/${doc.id}`);
        lines.push(JSON.stringify({ collection: collName, id: doc.id, path: docPath, data: sanitized }) + '\n');

        countsByCollection[collName] = (countsByCollection[collName] || 0) + 1;
        totalCount += 1;

        if (depth < 4 && doc.ref && typeof doc.ref.listCollections === 'function') {
          const subCollections = await doc.ref.listCollections();
          for (const subColl of subCollections) {
            if (!isExcludedCollection(subColl.id)) await exportCollection(subColl, depth + 1);
          }
        }
      }

      if (snap.docs.length < pageSize) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }
  }

  if (typeof companyRef.listCollections === 'function') {
    const rootCollections = await companyRef.listCollections();
    for (const collRef of rootCollections) {
      if (!isExcludedCollection(collRef.id)) await exportCollection(collRef, 1);
    }
  }

  const filePath = `backups/${company_code}/${backupId}.ndjson`;
  const file = bucket.file(filePath);
  const ndjsonContent = lines.join('');
  const buffer = Buffer.from(ndjsonContent, 'utf-8');

  await file.save(buffer, { contentType: 'application/x-ndjson', resumable: false });

  return { countsByCollection, totalCount, totalBytes: buffer.byteLength, filePath };
}
