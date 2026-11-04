import { describe, expect, it } from 'vitest';
import { assertSegment, assertVersion, docVersionKey, DocKeyError } from './docKeys';

describe('docKeys — assertSegment & docVersionKey', () => {
  it('정상 인자로 올바른 비공개 R2 키를 생성한다', () => {
    const key = docVersionKey('COMP_01', 'doc_abc123', 1, 'pdf');
    expect(key).toBe('docs/COMP_01/doc_abc123/v1.pdf');
    expect(key).not.toContain('assets.cobil.kr');
    expect(key).not.toContain('uploads/');
  });

  it('jpeg 확장자는 jpg로 정규화된다', () => {
    const key = docVersionKey('COMP_01', 'doc_abc123', 2, 'jpeg');
    expect(key).toBe('docs/COMP_01/doc_abc123/v2.jpg');
  });

  it('경로 탐색(..)이나 슬래시(/, \\)가 포함된 세그먼트를 거부한다', () => {
    expect(() => assertSegment('../secret')).toThrow(DocKeyError);
    expect(() => assertSegment('..\\secret')).toThrow(DocKeyError);
    expect(() => assertSegment('a/b')).toThrow(DocKeyError);
    expect(() => assertSegment('a\\b')).toThrow(DocKeyError);
    expect(() => docVersionKey('../COMP', 'doc1', 1, 'pdf')).toThrow(DocKeyError);
    expect(() => docVersionKey('COMP', '../../etc/passwd', 1, 'pdf')).toThrow(DocKeyError);
  });

  it('공백, 특수문자, 빈 문자열 세그먼트를 거부한다', () => {
    expect(() => assertSegment('')).toThrow(DocKeyError);
    expect(() => assertSegment(' ')).toThrow(DocKeyError);
    expect(() => assertSegment('comp code')).toThrow(DocKeyError);
    expect(() => assertSegment('comp@123')).toThrow(DocKeyError);
    expect(() => assertSegment('comp#123')).toThrow(DocKeyError);
  });

  it('유효하지 않은 버전 번호를 거부한다 (0, 음수, 소수점, NaN)', () => {
    expect(() => assertVersion(0)).toThrow(DocKeyError);
    expect(() => assertVersion(-1)).toThrow(DocKeyError);
    expect(() => assertVersion(1.5)).toThrow(DocKeyError);
    expect(() => assertVersion(NaN)).toThrow(DocKeyError);
  });

  it('지원되지 않는 확장자를 거부한다 (exe, sh, php 등)', () => {
    expect(() => docVersionKey('COMP', 'doc1', 1, 'exe')).toThrow(DocKeyError);
    expect(() => docVersionKey('COMP', 'doc1', 1, 'sh')).toThrow(DocKeyError);
    expect(() => docVersionKey('COMP', 'doc1', 1, 'php')).toThrow(DocKeyError);
  });
});
