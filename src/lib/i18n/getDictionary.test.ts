import { describe, it, expect } from 'vitest';
import { getDictionary } from './getDictionary';

describe('getDictionary i18n loader', () => {
  it('ko 사전을 정상 로드하고 번역 함수를 반환한다', async () => {
    const t = await getDictionary('ko');
    expect(typeof t).toBe('function');
    expect(t('가용')).toBe('가용');
  });

  it('en 사전을 정상 로드한다', async () => {
    const t = await getDictionary('en');
    expect(typeof t).toBe('function');
  });

  it('ja 및 jp 별칭을 정상 처리한다', async () => {
    const tJa = await getDictionary('ja');
    const tJp = await getDictionary('jp');
    expect(typeof tJa).toBe('function');
    expect(typeof tJp).toBe('function');
  });

  it('알 수 없는 언어 코드의 경우 기본값(ko)으로 fallback한다', async () => {
    const t = await getDictionary('unknown-lang');
    expect(typeof t).toBe('function');
    expect(t('가용')).toBe('가용');
  });
});
