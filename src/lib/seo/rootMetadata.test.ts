import { describe, it, expect } from 'vitest';
import { generateLocalizedMetadata } from '@/lib/seo/metadata';
import { mergeRootMetadata, rootMetadata, ROOT_TITLE_TEMPLATE } from '@/lib/seo/rootMetadata';

describe('rootMetadata', () => {
  it('merges ko metadata with correct absolute title template', () => {
    const localized = generateLocalizedMetadata('ko', '');
    const merged = mergeRootMetadata(localized);

    expect(merged.title).toEqual({
      absolute: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션 | 코빌원 (COBIL-ONE)',
    });
  });

  it('applies template to en, ja, zh localized titles', () => {
    for (const lang of ['en', 'ja', 'zh']) {
      const loc = generateLocalizedMetadata(lang, '');
      const merged = mergeRootMetadata(loc);
      expect(merged.title).toEqual({
        absolute: ROOT_TITLE_TEMPLATE.replace('%s', loc.title as string),
      });
    }
  });

  it('preserves localized fields: description, keywords, alternates, openGraph, twitter', () => {
    const loc = generateLocalizedMetadata('ko', '');
    const merged = mergeRootMetadata(loc);

    expect(merged.description).toEqual(loc.description);
    expect(merged.keywords).toEqual(loc.keywords);
    expect(merged.alternates).toEqual(loc.alternates);
    expect(merged.openGraph).toEqual(loc.openGraph);
    expect(merged.twitter).toEqual(loc.twitter);
  });

  it('preserves rootMetadata fields not in localized metadata', () => {
    const loc = generateLocalizedMetadata('ko', '');
    const merged = mergeRootMetadata(loc);

    expect(merged.metadataBase).toEqual(rootMetadata.metadataBase);
    expect(merged.authors).toEqual(rootMetadata.authors);
    expect(merged.creator).toEqual(rootMetadata.creator);
    expect(merged.publisher).toEqual(rootMetadata.publisher);
    expect(merged.formatDetection).toEqual(rootMetadata.formatDetection);
    expect(merged.appleWebApp).toEqual(rootMetadata.appleWebApp);
    expect(merged.icons).toEqual(rootMetadata.icons);
    expect(merged.other).toEqual(rootMetadata.other);
  });

  it('falls back to ko when unsupported language code is passed', () => {
    const loc = generateLocalizedMetadata('xx', '');
    const merged = mergeRootMetadata(loc);

    expect(merged.title).toEqual({
      absolute: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션 | 코빌원 (COBIL-ONE)',
    });
  });

  it('throws LOCALIZED_TITLE_REQUIRED if title is not a string', () => {
    expect(() => mergeRootMetadata({} as any)).toThrow('LOCALIZED_TITLE_REQUIRED');
    expect(() => mergeRootMetadata({ title: { default: 'foo' } } as any)).toThrow('LOCALIZED_TITLE_REQUIRED');
    expect(() => mergeRootMetadata({ title: undefined } as any)).toThrow('LOCALIZED_TITLE_REQUIRED');
  });
});
