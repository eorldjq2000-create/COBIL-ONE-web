import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { requireCorpNum } from './requireCorpNum';

describe('requireCorpNum 공용 검증 함수 (AUDFIXA)', () => {
  it('값 없음(undefined, null)은 null을 반환한다', () => {
    expect(requireCorpNum(undefined)).toBeNull();
    expect(requireCorpNum(null)).toBeNull();
  });

  it('빈 문자열은 null을 반환한다', () => {
    expect(requireCorpNum('')).toBeNull();
    expect(requireCorpNum('   ')).toBeNull();
  });

  it('하이픈 포함 정상 사업자번호는 10자리 정규화 문자열을 반환한다', () => {
    expect(requireCorpNum('220-81-62517')).toBe('2208162517');
    expect(requireCorpNum('101-81-00340')).toBe('1018100340');
    expect(requireCorpNum(' 220-81-62517 ')).toBe('2208162517');
  });

  it('9자리 번호는 유효하지 않아 null을 반환한다', () => {
    expect(requireCorpNum('123456789')).toBeNull();
    expect(requireCorpNum('220816251')).toBeNull();
  });

  it('더미 번호 1234567890은 거부하여 null을 반환한다', () => {
    expect(requireCorpNum('1234567890')).toBeNull();
    expect(requireCorpNum('123-45-67890')).toBeNull();
  });

  it('동일 숫자 10개 번호는 거부하여 null을 반환한다', () => {
    expect(requireCorpNum('0000000000')).toBeNull();
    expect(requireCorpNum('1111111111')).toBeNull();
    expect(requireCorpNum('9999999999')).toBeNull();
  });

  it('객체 입력 시 사업자등록번호 필드를 감지해 유효값을 반환한다', () => {
    expect(requireCorpNum({ biz_no: '220-81-62517' })).toBe('2208162517');
    expect(requireCorpNum({ businessNumber: '101-81-00340' })).toBe('1018100340');
    expect(requireCorpNum({ biz_no: '1234567890' })).toBeNull();
    expect(requireCorpNum({})).toBeNull();
  });
});

describe('ko.json 무결성 검증 (AUDFIXA)', () => {
  it('ko.json 에 한글 없이 ? 만 포함된 오염 값 및 ? 단독 키가 0건이어야 한다', () => {
    const koPath = path.join(process.cwd(), 'src/locales/ko.json');
    const koDict = JSON.parse(fs.readFileSync(koPath, 'utf8'));

    const corruptedEntries: Array<{ key: string; value: unknown; reason: string }> = [];

    for (const [key, value] of Object.entries(koDict)) {
      if (/^\?+$/.test(key.trim())) {
        corruptedEntries.push({ key, value, reason: 'KEY_ONLY_QUESTION_MARKS' });
        continue;
      }
      if (typeof value === 'string') {
        const hasKorean = /[\uac00-\ud7a3]/.test(value);
        const qCount = (value.match(/\?/g) || []).length;
        if (!hasKorean && qCount >= 2) {
          corruptedEntries.push({ key, value, reason: 'CORRUPTED_QUESTION_MARKS_VALUE' });
        }
      }
    }

    expect(corruptedEntries).toHaveLength(0);
  });
});
