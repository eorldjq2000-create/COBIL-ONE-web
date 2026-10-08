import { describe, expect, it } from 'vitest';
import { extractFirstUrl, buildWebContext } from './aiSearchUrl.logic';

describe('aiSearchUrl.logic', () => {
  describe('extractFirstUrl', () => {
    it('주소 없음 시 null 반환', () => {
      expect(extractFirstUrl('')).toBeNull();
      expect(extractFirstUrl('오늘 날씨 어때?')).toBeNull();
      expect(extractFirstUrl('http://')).toBeNull();
      expect(extractFirstUrl('https://')).toBeNull();
    });

    it('문장 중간 주소 올바르게 추출', () => {
      const text = '이 주소 https://example.com/item/123 확인해서 요약해줘';
      expect(extractFirstUrl(text)).toBe('https://example.com/item/123');
    });

    it('끝 마침표 및 쉼표 제거', () => {
      expect(extractFirstUrl('참고 사이트 https://example.com/doc.')).toBe('https://example.com/doc');
      expect(extractFirstUrl('링크 https://example.com/api, 읽어봐')).toBe('https://example.com/api');
    });

    it('괄호 안 주소 올바르게 추출', () => {
      expect(extractFirstUrl('관련 링크(https://example.com/page)')).toBe('https://example.com/page');
      expect(extractFirstUrl('관련 링크[https://example.com/page]')).toBe('https://example.com/page');
    });

    it('주소가 두 개면 첫 번째 주소 반환', () => {
      const text = '첫번째 https://first.com/a 그리고 두번째 https://second.com/b 확인';
      expect(extractFirstUrl(text)).toBe('https://first.com/a');
    });

    it('http 및 https 프로토콜 모두 지원', () => {
      expect(extractFirstUrl('http://insecure.site/test')).toBe('http://insecure.site/test');
      expect(extractFirstUrl('https://secure.site/test')).toBe('https://secure.site/test');
    });
  });

  describe('buildWebContext', () => {
    it('짧은 본문은 그대로 유지', () => {
      const url = 'https://example.com';
      const markdown = '# 제품 정보\n가격: 10,000원';
      const result = buildWebContext(url, markdown);
      expect(result).toBe('\n\n--- [참고 웹페이지] ---\n주소: https://example.com\n# 제품 정보\n가격: 10,000원');
    });

    it('8000자 자르기 + 생략 표시 추가', () => {
      const url = 'https://example.com/large';
      const markdown = '가'.repeat(9000);
      const result = buildWebContext(url, markdown);
      const header = '\n\n--- [참고 웹페이지] ---\n주소: https://example.com/large\n';
      expect(result.startsWith(header)).toBe(true);
      expect(result.endsWith('\n(이하 생략)')).toBe(true);
      const content = result.slice(header.length, result.length - '\n(이하 생략)'.length);
      expect(content).toHaveLength(8000);
      expect(content).toBe('가'.repeat(8000));
    });
  });
});
