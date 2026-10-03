import { describe, expect, it } from 'vitest';
import { getClientIp } from './clientIp';

describe('getClientIp', () => {
  it('쉼표 목록: x-forwarded-for의 첫 번째 IP를 반환한다', () => {
    const req = new Request('http://localhost:3000', {
      headers: {
        'x-forwarded-for': '203.0.113.195, 70.41.3.18, 150.172.238.178',
      },
    });
    expect(getClientIp(req)).toBe('203.0.113.195');
  });

  it('공백: IP 앞뒤 공백을 trim하여 반환한다', () => {
    const req = new Request('http://localhost:3000', {
      headers: {
        'x-forwarded-for': '   198.51.100.1   ',
      },
    });
    expect(getClientIp(req)).toBe('198.51.100.1');
  });

  it('헤더 없음: x-forwarded-for 및 x-real-ip가 없으면 unknown을 반환한다', () => {
    const req = new Request('http://localhost:3000');
    expect(getClientIp(req)).toBe('unknown');
  });

  it('x-real-ip: x-forwarded-for가 없을 때 x-real-ip를 사용한다', () => {
    const req = new Request('http://localhost:3000', {
      headers: {
        'x-real-ip': '  192.0.2.55  ',
      },
    });
    expect(getClientIp(req)).toBe('192.0.2.55');
  });

  it('x-forwarded-for 우선: 둘 다 있으면 x-forwarded-for의 첫 IP를 사용한다', () => {
    const req = new Request('http://localhost:3000', {
      headers: {
        'x-forwarded-for': '203.0.113.10, 10.0.0.1',
        'x-real-ip': '198.51.100.1',
      },
    });
    expect(getClientIp(req)).toBe('203.0.113.10');
  });
});
