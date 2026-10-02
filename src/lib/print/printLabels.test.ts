import { describe, expect, it } from 'vitest';
import { buildLabelSheetHtml, escapeHtml } from './printLabels';

describe('printLabels', () => {
  it('HTML 특수문자를 올바르게 이스케이프한다', () => {
    expect(escapeHtml('<script>alert("xss")&\'test\'</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&amp;&#39;test&#39;&lt;/script&gt;'
    );
  });

  it('라벨 수가 품목 수와 정확히 일치한다', () => {
    const items = [
      { item_name: '아이템 A', sku_code: 'SKU-001' },
      { item_name: '아이템 B', sku_code: 'SKU-002' },
      { item_name: '아이템 C' },
    ];
    const svgs = {
      'SKU-001': '<svg id="svg1"></svg>',
      'SKU-002': '<svg id="svg2"></svg>',
    };
    const html = buildLabelSheetHtml(items, svgs, 3);
    const cardMatches = html.match(/class="label-card"/g);
    expect(cardMatches).toHaveLength(items.length);
  });

  it('품목명이나 SKU에 악의적인 스크립트 태그가 포함되어도 이스케이프되어 그대로 렌더링되지 않는다', () => {
    const maliciousItems = [
      {
        item_name: '<script>alert("xss")</script>',
        sku_code: '<img src=x onerror=alert(1)>',
      },
    ];
    const html = buildLabelSheetHtml(maliciousItems, {}, 3);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('지정된 열 수에 맞는 3열 클래스가 래퍼에 적용된다', () => {
    const items = [{ item_name: '단일 품목' }];
    const html3 = buildLabelSheetHtml(items, {}, 3);
    expect(html3).toContain('grid-cols-3');
    expect(html3).toContain('grid-template-columns: repeat(3, 1fr)');

    const html4 = buildLabelSheetHtml(items, {}, 4);
    expect(html4).toContain('grid-cols-4');
    expect(html4).toContain('grid-template-columns: repeat(4, 1fr)');
  });
});
