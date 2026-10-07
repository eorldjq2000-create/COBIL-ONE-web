import { describe, expect, it } from 'vitest';
import { maskSensitiveText } from './maskSensitiveText';

describe('maskSensitiveText', () => {
  it('주민 하이픈 있음 마스킹', () => {
    const input = '담당자 주민번호는 900101-1234567 입니다.';
    const output = maskSensitiveText(input);
    expect(output).toBe('담당자 주민번호는 900101-1****** 입니다.');
  });

  it('주민 하이픈 없음 마스킹', () => {
    const input = '주민번호 9001011234567 를 입력했습니다.';
    const output = maskSensitiveText(input);
    expect(output).toBe('주민번호 900101-1****** 를 입력했습니다.');
  });

  it('한 문장에 주민 2건 마스킹', () => {
    const input = '대표 900101-1234567 및 이사 950505-2345678 정보';
    const output = maskSensitiveText(input);
    expect(output).toBe('대표 900101-1****** 및 이사 950505-2****** 정보');
  });

  it('카드 하이픈 구분자 마스킹', () => {
    const input = '법인카드 1234-5678-9012-3456 결제 건';
    const output = maskSensitiveText(input);
    expect(output).toBe('법인카드 1234-****-****-3456 결제 건');
  });

  it('카드 공백 구분자 마스킹', () => {
    const input = '카드번호 1234 5678 9012 3456 로 승인 요청';
    const output = maskSensitiveText(input);
    expect(output).toBe('카드번호 1234-****-****-3456 로 승인 요청');
  });

  it('카드 붙임(구분자 없음) 16자리 마스킹', () => {
    const input = '카드번호 1234567890123456 등록';
    const output = maskSensitiveText(input);
    expect(output).toBe('카드번호 1234-****-****-3456 등록');
  });

  it('계좌 3덩어리 마스킹', () => {
    const input = '급여 계좌는 신한 110-123-456789 입니다.';
    const output = maskSensitiveText(input);
    expect(output).toBe('급여 계좌는 신한 ***-***-456789 입니다.');
  });

  it('계좌 4덩어리 마스킹', () => {
    const input = '농협 계좌 123-45-6789-01 입금 확인';
    const output = maskSensitiveText(input);
    expect(output).toBe('농협 계좌 ***-**-****-01 입금 확인');
  });

  it('전화 010 미치환', () => {
    const input = '휴대폰 번호는 010-1234-5678 로 연락 바랍니다.';
    const output = maskSensitiveText(input);
    expect(output).toBe('휴대폰 번호는 010-1234-5678 로 연락 바랍니다.');
  });

  it('전화 02 미치환', () => {
    const input = '서울 본사 02-123-4567 및 02-1234-5678 전화';
    const output = maskSensitiveText(input);
    expect(output).toBe('서울 본사 02-123-4567 및 02-1234-5678 전화');
  });

  it('날짜 미치환', () => {
    const input = '기준일자는 2026-10-07 입니다.';
    const output = maskSensitiveText(input);
    expect(output).toBe('기준일자는 2026-10-07 입니다.');
  });

  it('사업자번호 미치환', () => {
    const input = '사업자등록번호는 123-45-67890 입니다.';
    const output = maskSensitiveText(input);
    expect(output).toBe('사업자등록번호는 123-45-67890 입니다.');
  });

  it('20자리 숫자 속 13자리 부분 미치환', () => {
    const input = '시리얼 넘버: 12345678901234567890';
    const output = maskSensitiveText(input);
    expect(output).toBe('시리얼 넘버: 12345678901234567890');
  });

  it('빈 문자열 처리', () => {
    expect(maskSensitiveText('')).toBe('');
  });

  it('숫자 없는 문장 처리', () => {
    const input = '안녕하세요. AI 어시스턴트입니다.';
    expect(maskSensitiveText(input)).toBe('안녕하세요. AI 어시스턴트입니다.');
  });
});
