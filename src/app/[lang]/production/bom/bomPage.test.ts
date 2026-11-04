import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BomPageClient from './components/BomPageClient';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k
  })
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' })
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'portal' }, children)
}));

describe('BomPageClient', () => {
  it('renders empty state when no BOMs are provided', () => {
    const html = renderToStaticMarkup(React.createElement(BomPageClient, { initialBoms: [] }));
    expect(html).toContain('등록된 BOM 정보가 없습니다.');
    expect(html).toContain('설계변경(ECO)');
  });

  it('renders selected BOM details, revision badge, and action buttons', () => {
    const dummyBom = {
      id: 'BOM-001',
      product_name: '브래킷A',
      product_code: 'BRK-001',
      unit: '개',
      current_rev: 'C',
      materials: [{ name: '강판 2.3T', qty: 1, unit: 'EA', sku_code: 'SKU-STEEL' }]
    };

    const html = renderToStaticMarkup(React.createElement(BomPageClient, { initialBoms: [dummyBom] }));
    expect(html).toContain('브래킷A');
    expect(html).toContain('BRK-001');
    expect(html).toContain('개정: C');
    expect(html).toContain('강판 2.3T');
    expect(html).toContain('ECO 요청');
    expect(html).toContain('개정 이력');
  });
});
