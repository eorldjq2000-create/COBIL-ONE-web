import { describe, it, expect } from 'vitest';
import sitemap from './sitemap';
import robots from './robots';

describe('sitemap·robots 는 로그인 없이 열리는 화면만 알린다 (PGR115)', () => {
  it('sitemap 에 내부 공지 화면(/board/notice)이 없다', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls.some((u) => u.includes('/board/notice'))).toBe(false);
    expect(urls.some((u) => u.endsWith('/ko/login'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/ko/terms'))).toBe(true);
    expect(urls).toHaveLength(9);
  });

  it('robots allow 에 /board/notice 가 없고 공개 화면은 남는다', () => {
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    const allow = ([] as string[]).concat(rule.allow ?? []);
    expect(allow).not.toContain('/board/notice');
    expect(allow).toEqual(['/', '/login', '/register', '/terms', '/privacy']);
  });
});
