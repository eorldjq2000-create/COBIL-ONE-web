import { describe, expect, it } from 'vitest';
import { classifyCandidate, planMatches, signedKrw, type BankInput, type MatchCandidate } from '../calc';

const tx: BankInput = { id: 't', bankAccountId: 'a', date: '2026-10-01', amount: '50000', summary: 'Acme' };
const candidate: MatchCandidate = { id: 'l', lineId: 'l', openItemId: null, bankAccountId: 'a',
  date: '2026-10-01', amount: '50000', description: 'ＡＣＭＥ' };

describe('대사 순수 계산의 경계와 중복', () => {
  it('0원, 끝전, 범위 밖 입력을 거부하고 최대 원화 정수와 음수를 보존한다', () => {
    expect(signedKrw('0')).toBe(BigInt(0));
    expect(signedKrw('-1')).toBe(BigInt(-1));
    expect(signedKrw('9223372036854775807')).toBe(BigInt('9223372036854775807'));
    for (const bad of ['1.5', ' ', '', '9223372036854775808', '-9223372036854775808']) {
      expect(() => signedKrw(bad)).toThrow();
    }
    expect(classifyCandidate({ ...tx, amount: '0' }, { ...candidate, amount: '0' })).toBeNull();
    expect(classifyCandidate({ ...tx, amount: '-1' }, { ...candidate, amount: '-1' })).not.toBeNull();
  });
  it('±3일은 포함하고 4일과 잘못된 날짜는 제외한다', () => {
    for (const date of ['2026-09-28', '2026-10-04']) {
      expect(classifyCandidate(tx, { ...candidate, date })?.dateDiffDays).toBe(3);
    }
    for (const date of ['2026-09-27', '2026-10-05', '2026-02-30', '', ' 2026-10-01 ']) {
      expect(classifyCandidate(tx, { ...candidate, date })).toBeNull();
    }
  });
  it('적요는 NFKC·대소문자·공백을 정규화하고 불일치는 자동 선택하지 않는다', () => {
    expect(planMatches([tx], [candidate]).matches).toHaveLength(1);
    expect(planMatches([{ ...tx, summary: ' a c m e ' }], [candidate]).matches).toHaveLength(1);
    expect(planMatches([tx], [{ ...candidate, description: 'Other' }]).matches).toHaveLength(0);
  });
  it('후보 2개·거래 2개가 한 후보를 공유하면 모두 수동 확인에 남긴다', () => {
    expect(planMatches([tx], [candidate, { ...candidate, id: 'l2', lineId: 'l2' }]).matches).toHaveLength(0);
    expect(planMatches([tx, { ...tx, id: 't2' }], [candidate]).matches).toHaveLength(0);
    expect(planMatches([tx], [{ ...candidate, bankAccountId: null }]).matches).toHaveLength(0);
    expect(classifyCandidate(tx, { ...candidate, bankAccountId: 'other' })).toBeNull();
  });
  it('중복 입력은 결과를 복제하지 않고 원화 최대값도 정밀하게 매칭한다', () => {
    expect(planMatches([tx, tx], [candidate, candidate]).matches).toHaveLength(1);
    expect(planMatches([{ ...tx, amount: '9223372036854775807' }],
      [{ ...candidate, amount: '9223372036854775807' }]).matches[0].amount).toBe('9223372036854775807');
  });
});
