import iconv from 'iconv-lite';
import type { FilingFormDef } from './forms/types';
import { isEucKrRepresentable } from './validateRules';

/**
 * 4대보험·원천세 신고 고정폭 텍스트(fixed) 파일 생성기
 * - EUC-KR / UTF-8 고정폭 바이트 단위 정렬 및 패딩
 * - 행 값이나 주민번호를 로그/예외 메시지에 노출하지 않는 엄격한 보안 에러 메시지
 */
export function writeFilingFixedWidth(
  form: FilingFormDef,
  rows: Array<Record<string, unknown>>
): Buffer {
  if (form.output.type !== 'fixed') {
    throw new Error('FORM_NOT_FIXED');
  }

  const { encoding, recordLength, lineEnd } = form.output;
  const lineEndBytes = Buffer.from(lineEnd === 'CRLF' ? '\r\n' : '\n', 'ascii');
  const recordBuffers: Buffer[] = [];

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const rowNum = r + 1;
    const colBuffers: Buffer[] = [];

    for (const col of form.columns) {
      const rawVal = row[col.key];
      const nfcVal = (rawVal == null ? '' : String(rawVal)).normalize('NFC');

      if (encoding === 'EUC-KR' && !isEucKrRepresentable(nfcVal)) {
        throw new Error(`CHARSET: line ${rowNum}, column ${col.key}`);
      }

      const encoded = iconv.encode(nfcVal, encoding);
      const targetBytes = col.bytes ?? 0;

      if (encoded.length > targetBytes) {
        throw new Error(`FIXED_WIDTH_OVERFLOW: line ${rowNum}, column ${col.key}`);
      }

      const padLen = targetBytes - encoded.length;
      if (padLen === 0) {
        colBuffers.push(encoded);
      } else if (col.type === 'digits' || col.type === 'amount') {
        const pad = Buffer.alloc(padLen, 0x30); // '0'
        colBuffers.push(Buffer.concat([pad, encoded]));
      } else {
        const pad = Buffer.alloc(padLen, 0x20); // ' '
        colBuffers.push(Buffer.concat([encoded, pad]));
      }
    }

    const recordBuf = Buffer.concat(colBuffers);
    if (recordBuf.length !== recordLength) {
      throw new Error(
        `RECORD_LENGTH_MISMATCH: line ${rowNum}, expected ${recordLength}, got ${recordBuf.length}`
      );
    }

    recordBuffers.push(recordBuf);
    recordBuffers.push(lineEndBytes);
  }

  return Buffer.concat(recordBuffers);
}
