import { describe, it, expect } from 'vitest';
import { outboundMessageFor } from './ediOutbound.logic';

describe('ediOutbound.logic LEASE_EXPIRED', () => {
  it('LEASE_EXPIRED 오류 코드를 한국어 안내 문구로 올바르게 매핑해야 한다', () => {
    expect(outboundMessageFor('LEASE_EXPIRED')).toBe(
      '전송이 시간 안에 끝나지 않아 실패로 바꿨습니다. 다시 보내 주세요.'
    );
  });
});
