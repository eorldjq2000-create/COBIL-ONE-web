import { describe, it, expect } from 'vitest';
import { readInviteFromHash } from './inviteHash';

describe('readInviteFromHash', () => {
  it('1. #invite= 형식에서 14자리 포맷 코드를 정상 추출한다', () => {
    expect(readInviteFromHash('#invite=ABCD-EFGH-JK12')).toBe('ABCD-EFGH-JK12');
  });

  it('2. # 접두사 없이 invite= 로 시작해도 정상 추출한다', () => {
    expect(readInviteFromHash('invite=ABCD-EFGH-JK12')).toBe('ABCD-EFGH-JK12');
  });

  it('3. 하이픈 없는 12자리 코드도 정상 추출한다', () => {
    expect(readInviteFromHash('#invite=ABCDEFGHJK12')).toBe('ABCDEFGHJK12');
  });

  it('4. 소문자로 입력된 경우 대문자로 정규화한다', () => {
    expect(readInviteFromHash('#invite=abcd-efgh-jk12')).toBe('ABCD-EFGH-JK12');
  });

  it('5. 12자리 미만으로 너무 짧은 코드는 null을 반환한다', () => {
    expect(readInviteFromHash('#invite=SHORT-123')).toBeNull();
  });

  it('6. 14자리 초과로 너무 긴 코드는 null을 반환한다', () => {
    expect(readInviteFromHash('#invite=ABCD-EFGH-JK12-EXTRA')).toBeNull();
  });

  it('7. 특수문자가 포함된 비정상 코드는 null을 반환한다', () => {
    expect(readInviteFromHash('#invite=ABCD<script>12')).toBeNull();
    expect(readInviteFromHash('#invite=ABCD!EFGH$JK12')).toBeNull();
  });

  it('8. 빈 문자열, null-ish 입력 시 null을 반환한다', () => {
    expect(readInviteFromHash('')).toBeNull();
    expect(readInviteFromHash(null as unknown as string)).toBeNull();
    expect(readInviteFromHash(undefined as unknown as string)).toBeNull();
  });

  it('9. invite 키가 아닌 다른 해시는 null을 반환한다', () => {
    expect(readInviteFromHash('#token=123456789012')).toBeNull();
    expect(readInviteFromHash('#section-1')).toBeNull();
  });

  it('10. 값 없이 키만 있는 경우 null을 반환한다', () => {
    expect(readInviteFromHash('#invite=')).toBeNull();
  });
});
