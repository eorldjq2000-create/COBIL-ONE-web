import { describe, it, expect } from 'vitest';
import {
  generateDriverLinkToken,
  parseDriverLinkToken,
  hashDriverToken,
  driverTokenHashEquals,
} from './driverLinkToken';

describe('driverLinkToken', () => {
  it('형식 깨진 토큰 5종 → null', () => {
    const valid = generateDriverLinkToken();

    // 1. 접두어 다름
    expect(parseDriverLinkToken(valid.token.replace('drv_', 'usr_'))).toBeNull();
    // 2. linkId 15자 (1자 부족)
    const shortIdToken = `drv_${valid.linkId.slice(0, 15)}_${valid.secret}`;
    expect(parseDriverLinkToken(shortIdToken)).toBeNull();
    // 3. secret 42자 (1자 부족)
    const shortSecretToken = `drv_${valid.linkId}_${valid.secret.slice(0, 42)}`;
    expect(parseDriverLinkToken(shortSecretToken)).toBeNull();
    // 4. 공백 포함
    expect(parseDriverLinkToken(` ${valid.token}`)).toBeNull();
    expect(parseDriverLinkToken(`${valid.token} `)).toBeNull();
    // 5. 빈 값
    expect(parseDriverLinkToken('')).toBeNull();
    // 추가: non-string
    expect(parseDriverLinkToken(null)).toBeNull();
    expect(parseDriverLinkToken(undefined)).toBeNull();
  });

  it('생성 100회 고유 및 규격 검증', () => {
    const tokens = new Set<string>();
    const linkIds = new Set<string>();

    for (let i = 0; i < 100; i++) {
      const item = generateDriverLinkToken();
      expect(item.linkId).toHaveLength(16);
      expect(item.secret).toHaveLength(43);
      expect(item.token).toBe(`drv_${item.linkId}_${item.secret}`);

      const parsed = parseDriverLinkToken(item.token);
      expect(parsed).not.toBeNull();
      expect(parsed?.linkId).toBe(item.linkId);
      expect(parsed?.secret).toBe(item.secret);

      tokens.add(item.token);
      linkIds.add(item.linkId);
    }

    expect(tokens.size).toBe(100);
    expect(linkIds.size).toBe(100);
  });

  it('다른 토큰 해시 불일치', () => {
    const tokenA = generateDriverLinkToken().token;
    const tokenB = generateDriverLinkToken().token;
    const hashA = hashDriverToken(tokenA);
    const hashB = hashDriverToken(tokenB);

    expect(hashA).not.toBe(hashB);
    expect(driverTokenHashEquals(hashA, hashB)).toBe(false);
    expect(driverTokenHashEquals(hashA, hashA)).toBe(true);
  });

  it('길이 다른 해시 비교 false (예외 없이 반환)', () => {
    const hashA = hashDriverToken('token1');
    const shortHash = hashA.slice(0, 32);

    expect(() => driverTokenHashEquals(hashA, shortHash)).not.toThrow();
    expect(driverTokenHashEquals(hashA, shortHash)).toBe(false);
    expect(driverTokenHashEquals('', hashA)).toBe(false);
  });
});
