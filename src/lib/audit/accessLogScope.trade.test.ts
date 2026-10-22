import { describe, it, expect } from 'vitest';
import { isServerDownload } from './accessLogScope';

describe('accessLogScope trade document file download pattern', () => {
  it('유효한 번호(0~19) GET 요청은 참', () => {
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/0')).toBe(true);
    expect(isServerDownload('GET', '/api/trade/documents/abc-123_XYZ/file/9')).toBe(true);
    expect(isServerDownload('GET', '/api/trade/documents/doc_999/file/19')).toBe(true);
  });

  it('소문자 get 및 끝 슬래시 정규화 허용', () => {
    expect(isServerDownload('get', '/api/trade/documents/doc1/file/0')).toBe(true);
    expect(isServerDownload('GET', '/api/trade/documents/doc1/file/0/')).toBe(true);
  });

  it('유효하지 않은 번호(20, -1, 01, x, 빈 번호, 서브경로)는 거짓', () => {
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/20')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/-1')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/01')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/x')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/abc/file/0/extra')).toBe(false);
  });

  it('비 GET 메서드(POST, DELETE, PUT)는 거짓', () => {
    expect(isServerDownload('POST', '/api/trade/documents/abc/file/0')).toBe(false);
    expect(isServerDownload('DELETE', '/api/trade/documents/abc/file/0')).toBe(false);
    expect(isServerDownload('PUT', '/api/trade/documents/abc/file/0')).toBe(false);
  });

  it('비정상 doc id 경로는 거짓', () => {
    expect(isServerDownload('GET', '/api/trade/documents/a/b/file/0')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents//file/0')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/../file/0')).toBe(false);
    expect(isServerDownload('GET', '/api/trade/documents/[id]/file/0')).toBe(false);
  });

  it('기존 정적/EDI raw 다운로드 판정 회귀 3건', () => {
    expect(isServerDownload('POST', '/api/hr/recruiting/download-sar')).toBe(true);
    expect(isServerDownload('GET', '/api/scm/edi/documents/edi-123/raw')).toBe(true);
    expect(isServerDownload('GET', '/api/scm/edi/documents/edi-123/portal-export')).toBe(true);
  });
});
