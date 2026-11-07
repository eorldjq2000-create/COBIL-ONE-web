import { createHash } from 'node:crypto';
import type { BeforeTxContext } from '../http/types';
import { HttpError } from '../http/errors';
import { getObjectStore } from '../storage/objectStore';
import { ParseError } from './errors';
import { parseTable } from './parse';
import { getTarget } from './targets/registry';

interface ImportInput {
  target_type: string;
  source_system: string;
  file_name: string;
  mime: string;
  content_base64: string;
}

export interface StoredImport {
  bucket: string;
  objectKey: string;
  sizeBytes: number;
  sha256: Buffer;
  parsed: Awaited<ReturnType<typeof parseTable>>;
}

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  FILE_TOO_LARGE: '파일 크기가 20MB를 초과했습니다',
  ENCODING_UNSUPPORTED: '파일 인코딩을 지원하지 않습니다',
  DUPLICATE_COLUMN: '중복된 열 이름이 있습니다',
  TOO_MANY_ROWS: '가져올 수 있는 행 수를 초과했습니다',
  UNSUPPORTED_MIME_TYPE: '지원하지 않는 파일 형식입니다',
};

export async function storeImportOriginal({ companyId, input }: BeforeTxContext<ImportInput>): Promise<StoredImport> {
  try {
    getTarget(input.target_type);
  } catch {
    throw new HttpError(400, 'INVALID_TARGET_TYPE', `지원하지 않는 대상입니다: ${input.target_type}`);
  }
  const bytes = Buffer.from(input.content_base64, 'base64');
  if (bytes.byteLength > 20 * 1024 * 1024) {
    throw new HttpError(413, 'FILE_TOO_LARGE', '파일 크기가 20MB를 초과했습니다');
  }
  let parsed: StoredImport['parsed'];
  try {
    parsed = await parseTable(bytes, input.mime as Parameters<typeof parseTable>[1]);
  } catch (err) {
    if (err instanceof ParseError) {
      if (Object.hasOwn(ERROR_MESSAGES, err.code)) {
        throw new HttpError(err.code === 'FILE_TOO_LARGE' ? 413 : 400, err.code, ERROR_MESSAGES[err.code]);
      }
      throw new HttpError(500, 'INTERNAL', '처리 중 오류가 발생했습니다');
    }
    throw err;
  }
  const sha256 = createHash('sha256').update(bytes).digest();
  const objectKey = `imports/${companyId.toLowerCase()}/${sha256.toString('hex')}`;
  const store = getObjectStore();
  await store.put(objectKey, bytes, input.mime);
  // DB가 실패해도 지우지 않는다. 다른 요청이 같은 회사·해시의 객체를 재사용할 수 있다.
  return { bucket: store.bucket, objectKey, sizeBytes: bytes.byteLength, sha256, parsed };
}
