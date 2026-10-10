import { describe, it, expect } from 'vitest';
import {
  outboundStatusBadge,
  outboundMessageFor,
  rawPurgeMessage,
  actionsForDocument,
  sendResultMessage,
  validateDeleteReason,
  formatControlNo,
  queryForOutboundTab,
  OUTBOUND_STATUS_BADGE,
  OUTBOUND_MESSAGES,
} from './ediOutbound.logic';
import koJson from '@/locales/ko.json';
import enJson from '@/locales/en.json';
import jaJson from '@/locales/ja.json';
import zhJson from '@/locales/zh.json';

describe('ediOutbound.logic', () => {
  it('상태 배지 전부를 올바르게 반환한다', () => {
    Object.keys(OUTBOUND_STATUS_BADGE).forEach((status) => {
      const b = outboundStatusBadge(status);
      expect(b.label).toBe(OUTBOUND_STATUS_BADGE[status].label);
      expect(b.colorClass).toBe(OUTBOUND_STATUS_BADGE[status].colorClass);
    });
    expect(outboundStatusBadge('UNKNOWN').label).toBe('UNKNOWN');
    expect(outboundStatusBadge('').label).toBe('-');
  });

  it('오류 문구 전 코드 및 모르는 코드를 올바르게 반환한다', () => {
    Object.keys(OUTBOUND_MESSAGES).forEach((code) => {
      expect(outboundMessageFor(code)).toBe(OUTBOUND_MESSAGES[code]);
    });
    // E-8a 접속 시험 코드
    expect(outboundMessageFor('AUTH_FAILED')).toBe('계정 또는 비밀값이 맞지 않습니다');
    expect(outboundMessageFor('HOSTKEY_MISMATCH')).toContain('서버 지문');
    expect(outboundMessageFor('PATH_NOT_FOUND')).toBe('폴더가 없거나 쓸 권한이 없습니다');
    expect(outboundMessageFor('TIMEOUT')).toBe('연결 시간이 초과됐습니다');

    // PARSE_FAILED 세부 코드
    expect(outboundMessageFor('PARSE_FAILED', { errors: [{ code: 'TOO_MANY_LINES' }] })).toBe('줄이 200개를 넘습니다');
    expect(outboundMessageFor('PARSE_FAILED', { code: 'PRICE_NOT_INTEGER' })).toBe('단가가 정수가 아닙니다');
    expect(outboundMessageFor('PARSE_FAILED')).toBe('EDI 문서 구문 분석에 실패했습니다');

    // 모르는 코드 및 빈 문자열
    expect(outboundMessageFor('UNKNOWN_XYZ')).toBe('오류가 발생했습니다 (UNKNOWN_XYZ)');
    expect(outboundMessageFor('')).toBe('오류가 발생했습니다');
  });

  it('rawPurgeMessage 두 종류를 반환한다', () => {
    expect(rawPurgeMessage('MANUAL')).toBe('원문을 삭제했습니다');
    expect(rawPurgeMessage('EXPIRED')).toBe('원문 보관 기간이 지나 삭제되었습니다');
    expect(rawPurgeMessage(null)).toBe('원문 보관 기간이 지나 삭제되었습니다');
    expect(rawPurgeMessage(undefined)).toBe('원문 보관 기간이 지나 삭제되었습니다');
  });

  it('actionsForDocument 표 14개 대표 경우를 올바르게 판정한다', () => {
    const userS = { role: 'admin', is_approved: true };
    const userX = { role: 'user', is_approved: true, custom_permissions: { canManageWarehouse: true } };
    const userViewer = { role: 'viewer', is_approved: true };

    // 1. OUT + GENERATED + not portal + userX -> send enabled
    expect(actionsForDocument({ direction: 'OUT', status: 'GENERATED' }, userX).send.enabled).toBe(true);
    // 2. OUT + FAILED + not portal + userX -> send enabled
    expect(actionsForDocument({ direction: 'OUT', status: 'FAILED' }, userX).send.enabled).toBe(true);
    // 3. OUT + GENERATED + portal + userX -> send disabled (양식 받아 입력)
    const c3 = actionsForDocument({ direction: 'OUT', status: 'GENERATED', transport: 'PORTAL' }, userX);
    expect(c3.send.enabled).toBe(false);
    expect(c3.send.reason).toBe('포털 거래처는 양식을 받아 입력하세요');
    // 4. OUT + FAILED + userViewer -> send disabled (권한)
    expect(actionsForDocument({ direction: 'OUT', status: 'FAILED' }, userViewer).send.enabled).toBe(false);
    // 5. OUT + SENT + userX -> send disabled (이미 전송됨)
    expect(actionsForDocument({ direction: 'OUT', status: 'SENT' }, userX).send.enabled).toBe(false);
    // 6. OUT + GIVE_UP + userX -> send disabled (자동 재시도 중단)
    const c6 = actionsForDocument({ direction: 'OUT', status: 'GIVE_UP' }, userX);
    expect(c6.send.enabled).toBe(false);
    expect(c6.send.reason).toContain('자동 재시도를 멈췄습니다');
    // 7. OUT + portal + userX -> portalExport enabled
    expect(actionsForDocument({ direction: 'OUT', status: 'GENERATED', transport: 'PORTAL' }, userX).portalExport.enabled).toBe(true);
    // 8. OUT + not portal + userX -> portalExport disabled
    expect(actionsForDocument({ direction: 'OUT', status: 'GENERATED', transport: 'SFTP' }, userX).portalExport.enabled).toBe(false);
    // 9. OUT + PORTAL_EXPORTED + userX -> portalDone enabled
    expect(actionsForDocument({ direction: 'OUT', status: 'PORTAL_EXPORTED', transport: 'PORTAL' }, userX).portalDone.enabled).toBe(true);
    // 10. OUT + GENERATED + userX -> portalDone disabled
    expect(actionsForDocument({ direction: 'OUT', status: 'GENERATED', transport: 'PORTAL' }, userX).portalDone.enabled).toBe(false);
    // 11. no raw_purged_at + userX -> downloadRaw enabled
    expect(actionsForDocument({ direction: 'OUT', status: 'SENT' }, userX).downloadRaw.enabled).toBe(true);
    // 12. raw_purged_at 있음 + userX -> downloadRaw disabled
    const c12 = actionsForDocument({ direction: 'OUT', status: 'SENT', raw_purged_at: '2026-10-10' }, userX);
    expect(c12.downloadRaw.enabled).toBe(false);
    expect(c12.downloadRaw.reason).toBe('원문 보관 기간이 지나 삭제되었습니다');
    // 13. CONFIRMED/SENT + userS + no raw_purged_at -> deleteRaw enabled
    expect(actionsForDocument({ direction: 'OUT', status: 'SENT' }, userS).deleteRaw.enabled).toBe(true);
    // 14. 초안 (DRAFTED/PARSED) + userS -> deleteRaw disabled (확정 전에는 원문을 지울 수 없습니다)
    const c14 = actionsForDocument({ direction: 'IN', status: 'DRAFTED' }, userS);
    expect(c14.deleteRaw.enabled).toBe(false);
    expect(c14.deleteRaw.reason).toBe('확정 전에는 원문을 지울 수 없습니다');
  });

  it('sendResultMessage를 올바르게 생성한다', () => {
    expect(sendResultMessage({ status: 'SENT' })).toBe('보냈습니다');
    expect(sendResultMessage({ status: 'SENT', mock: true })).toBe('보냈습니다 (시험 전송)');
    expect(sendResultMessage({ status: 'FAILED', error_code: 'TIMEOUT', attempts: 2 })).toBe('보내지 못했습니다(연결 시간이 초과됐습니다) · 시도 2회');
    expect(sendResultMessage({ status: 'FAILED', error_code: 'AUTH_FAILED' })).toBe('보내지 못했습니다(계정 또는 비밀값이 맞지 않습니다)');
    expect(sendResultMessage({ status: 'FAILED' })).toBe('보내지 못했습니다');
  });

  it('validateDeleteReason의 경계를 검증한다 (0, 1, 200, 201, 공백만)', () => {
    expect(validateDeleteReason('').valid).toBe(false);
    expect(validateDeleteReason('   ').valid).toBe(false);
    expect(validateDeleteReason('a').valid).toBe(true);
    expect(validateDeleteReason('a'.repeat(200)).valid).toBe(true);
    expect(validateDeleteReason('a'.repeat(201)).valid).toBe(false);
    expect(validateDeleteReason(null).valid).toBe(false);
  });

  it('formatControlNo와 queryForOutboundTab 유틸을 검증한다', () => {
    expect(formatControlNo(null)).toBe('-');
    expect(formatControlNo('ST001')).toBe('ST001');
    expect(formatControlNo({ isa: '0001', st: '0010' })).toBe('ISA 0001 / ST 0010');
    expect(queryForOutboundTab('outbound')).toEqual({ direction: 'OUT' });
    expect(queryForOutboundTab('outbound', 'p1')).toEqual({ direction: 'OUT', partner_id: 'p1' });
    expect(queryForOutboundTab('failed')).toEqual({ status: 'PARSE_FAILED,FAILED,GIVE_UP' });
    expect(queryForOutboundTab('failed', 'p1')).toEqual({ status: 'PARSE_FAILED,FAILED,GIVE_UP', partner_id: 'p1' });
  });

  it('한국어 상수가 4개 로케일(ko, en, ja, zh)에 등록되어 있다', () => {
    const keys = [
      '보낸 ASN', '실패', '보낼 준비', '보내는 중', '보냄', '자동 재시도 중단',
      '양식 받음 · 입력 대기', '처리 실패', '시험 전송', '원문 받기', '원문 삭제',
      '포털 양식 받기 (Excel)', '입력 완료로 표시', '원문을 지우면 되돌릴 수 없습니다',
    ];
    for (const k of keys) {
      expect((koJson as any)[k]).toBeDefined();
      expect((enJson as any)[k]).toBeDefined();
      expect((jaJson as any)[k]).toBeDefined();
      expect((zhJson as any)[k]).toBeDefined();
    }
  });
});
