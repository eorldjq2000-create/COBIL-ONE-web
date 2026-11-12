import { describe, it, expect, vi } from 'vitest';
import { catalogText } from './catalogText';
import { MODULE_LINKS } from './moduleLinks';
import ko from '@/locales/ko.json';

describe('catalogText & module link i18n keys', () => {
  it('C1: translates known key', () => {
    expect(catalogText((k) => (k === 'mod.scm' ? 'SCM' : k), 'mod.scm', '대체')).toBe('SCM');
  });

  it('C2: falls back when untranslated', () => {
    expect(catalogText((k) => k, 'no.such', '대체')).toBe('대체');
  });

  it('C3: skips translation function when key is undefined', () => {
    const t = vi.fn((k: string) => k);
    expect(catalogText(t, undefined, '대체')).toBe('대체');
    expect(t).not.toHaveBeenCalled();
  });

  it('C4: all MODULE_LINKS labelKey exist in ko.json', () => {
    expect(MODULE_LINKS.length).toBeGreaterThan(0);
    for (const link of MODULE_LINKS) {
      expect(ko).toHaveProperty(link.labelKey);
    }
  });
});
