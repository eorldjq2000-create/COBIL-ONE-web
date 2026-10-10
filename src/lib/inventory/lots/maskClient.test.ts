import { describe, it, expect } from 'vitest';
import { maskClientLabel, maskClientForViewer } from './maskClient';

describe('maskClient', () => {
  it('20자 ID -> 끝 4자리 포함 라벨', () => {
    const id = 'client_1234567890_abcd';
    expect(maskClientLabel(id)).toBe('거래처 ●●●(…abcd)');
  });

  it('8자 ID -> 끝 4자리 포함 라벨', () => {
    expect(maskClientLabel('12345678')).toBe('거래처 ●●●(…5678)');
  });

  it('7자·빈 문자열·null·숫자 -> 라벨에 ID 조각 없음', () => {
    expect(maskClientLabel('1234567')).toBe('거래처 ●●●');
    expect(maskClientLabel('')).toBe('거래처 ●●●');
    expect(maskClientLabel(null)).toBe('거래처 ●●●');
    expect(maskClientLabel(undefined)).toBe('거래처 ●●●');
    expect(maskClientLabel(12345678)).toBe('거래처 ●●●');
  });

  it('S 거짓이면 client_id 키 없음·원래 이름 없음·다른 키(qty) 유지', () => {
    const original = { client_id: 'C_12345678', client_name: '대한상사', qty: 50 };
    const masked = maskClientForViewer(false, original);

    expect('client_id' in masked).toBe(false);
    expect(masked.client_name).toBe('거래처 ●●●(…5678)');
    expect(masked.qty).toBe(50);
  });

  it('S 참이면 원본과 값 동일', () => {
    const original = { client_id: 'C_12345678', client_name: '대한상사', qty: 50 };
    const result = maskClientForViewer(true, original);

    expect(result.client_id).toBe('C_12345678');
    expect(result.client_name).toBe('대한상사');
    expect(result.qty).toBe(50);
  });

  it('원본 객체 불변', () => {
    const original = { client_id: 'C_12345678', client_name: '대한상사', qty: 50 };
    const frozen = Object.freeze({ ...original });
    const masked = maskClientForViewer(false, frozen);

    expect(masked).not.toBe(frozen);
    expect(frozen.client_id).toBe('C_12345678');
    expect(frozen.client_name).toBe('대한상사');
  });
});
