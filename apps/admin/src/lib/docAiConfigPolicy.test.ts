import { describe, it, expect } from 'vitest';
import {
  DOC_AI_KEY_FIELD,
  DOC_AI_PREV_FIELD,
  DOC_AI_KEY_LIMITS,
  touchesDocAiConfig,
  docAiRouteGuard,
  validateDocAiKey,
  keyFingerprint,
  planKeyRotation,
} from './docAiConfigPolicy';

describe('docAiConfigPolicy', () => {
  describe('touchesDocAiConfig', () => {
    it('payload 키에 doc_ai_ 필드가 있을 때 감지', () => {
      expect(touchesDocAiConfig({ doc_ai_gemini_key: 'test' })).toBe(true);
    });

    it('clearFields 에 doc_ai_ 필드가 있을 때 감지', () => {
      expect(touchesDocAiConfig({}, ['doc_ai_gemini_key'])).toBe(true);
    });

    it('data 중첩이 아닌 최상위 키만 검사', () => {
      expect(touchesDocAiConfig({ data: { doc_ai_gemini_key: 'test' } })).toBe(false);
    });

    it('doc_ai_ 접두의 미래 확장 키 감지', () => {
      expect(touchesDocAiConfig({ doc_ai_x: 'test' })).toBe(true);
    });

    it('대문자나 언더스코어 없는 유사 키는 제외', () => {
      expect(touchesDocAiConfig({ DOC_AI_GEMINI_KEY: 'test' })).toBe(false);
      expect(touchesDocAiConfig({ doc_aigemini: 'test' })).toBe(false);
    });

    it('docId 및 clearFields 키 자체는 무시', () => {
      expect(touchesDocAiConfig({ docId: 'global_apis', clearFields: ['weather_key'] }, ['weather_key'])).toBe(false);
    });
  });

  describe('docAiRouteGuard', () => {
    const dummyKey = 'test-doc-ai-key-valid-dummy';

    it('1) 해당 없음: doc_ai_ 설정 미포함 시 null 반환', () => {
      expect(docAiRouteGuard({ weather_key: 'abc' }, [], false)).toBeNull();
      expect(docAiRouteGuard({ weather_key: 'abc' }, [], true)).toBeNull();
    });

    it('2) 일반 관리자 차단 (403)', () => {
      const res = docAiRouteGuard({ [DOC_AI_KEY_FIELD]: dummyKey }, [], false);
      expect(res).toEqual({
        status: 403,
        message: 'AUTH_FORBIDDEN: Super admin privileges required for document AI configuration.',
      });
    });

    it('3) 최고관리자 차단 (400 - 전용 라우트 안내)', () => {
      const res = docAiRouteGuard({ [DOC_AI_KEY_FIELD]: dummyKey }, [], true);
      expect(res).toEqual({
        status: 400,
        message: 'USE_DOC_AI_KEY_ROUTE: Document AI key changes go through /api/admin/doc-ai-key.',
      });
    });

    it('4) 혼합 payload: 다른 필드와 섞여 있어도 차단', () => {
      const regularRes = docAiRouteGuard({ tracking_enabled: true, [DOC_AI_KEY_FIELD]: dummyKey }, [], false);
      expect(regularRes?.status).toBe(403);

      const superRes = docAiRouteGuard({ tracking_enabled: true, [DOC_AI_KEY_FIELD]: dummyKey }, [], true);
      expect(superRes?.status).toBe(400);
    });
  });

  describe('validateDocAiKey', () => {
    it('길이 제한 검증: 19자 거부, 20자 통과, 256자 통과, 257자 거부', () => {
      expect(validateDocAiKey('a'.repeat(19))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey('a'.repeat(20))).toEqual({ ok: true, key: 'a'.repeat(20) });
      expect(validateDocAiKey('a'.repeat(256))).toEqual({ ok: true, key: 'a'.repeat(256) });
      expect(validateDocAiKey('a'.repeat(257))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
    });

    it('공백 및 제어문자 거부', () => {
      expect(validateDocAiKey('a'.repeat(10) + ' ' + 'a'.repeat(9))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey(' ' + 'a'.repeat(20))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey('a'.repeat(20) + ' ')).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey('a'.repeat(10) + '\t' + 'a'.repeat(9))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey('a'.repeat(10) + '\n' + 'a'.repeat(9))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey('a'.repeat(10) + '\u200B' + 'a'.repeat(9))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey('a'.repeat(10) + '\uFEFF' + 'a'.repeat(9))).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
    });

    it('비문자열 타입 거부', () => {
      expect(validateDocAiKey(12345678901234567890)).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey(null)).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
      expect(validateDocAiKey({})).toEqual({ ok: false, code: 'INVALID_DOC_AI_KEY' });
    });
  });

  describe('keyFingerprint', () => {
    it('8자 소문자 hex 반환', () => {
      const fp = keyFingerprint('test-key-sample-123456');
      expect(fp).toHaveLength(8);
      expect(/^[0-9a-f]{8}$/.test(fp)).toBe(true);
    });

    it('일관성: 같은 입력 동일 값, 다른 입력 다른 값', () => {
      expect(keyFingerprint('key-alpha-12345')).toBe(keyFingerprint('key-alpha-12345'));
      expect(keyFingerprint('key-alpha-12345')).not.toBe(keyFingerprint('key-beta-12345'));
    });

    it("sha256('abc') 앞 8자 ba7816bf 검증", () => {
      expect(keyFingerprint('abc')).toBe('ba7816bf');
    });
  });

  describe('planKeyRotation 7행 검증', () => {
    const k1 = 'test-key-11111111111111111111';
    const k2 = 'test-key-22222222222222222222';
    const k0 = 'test-key-00000000000000000000';

    it('1) 현재 없음: ROTATE key 만', () => {
      expect(planKeyRotation({ key: undefined, prev: undefined }, k1)).toEqual({
        action: 'ROTATE',
        set: { [DOC_AI_KEY_FIELD]: k1 },
      });
    });

    it('2) 같은 키: NOOP', () => {
      expect(planKeyRotation({ key: k1, prev: undefined }, k1)).toEqual({
        action: 'NOOP',
      });
    });

    it('3) 다른 키 + prev 없음: ROTATE key + prev 로 이전 키 저장', () => {
      expect(planKeyRotation({ key: k1, prev: undefined }, k2)).toEqual({
        action: 'ROTATE',
        set: {
          [DOC_AI_KEY_FIELD]: k2,
          [DOC_AI_PREV_FIELD]: k1,
        },
      });
    });

    it('4) 다른 키 + prev 있음: CONFLICT', () => {
      expect(planKeyRotation({ key: k1, prev: k0 }, k2)).toEqual({
        action: 'CONFLICT',
      });
    });

    it('5) 현재 없음 + prev 있음: ROTATE key 만 (prev 보존)', () => {
      expect(planKeyRotation({ key: undefined, prev: k0 }, k1)).toEqual({
        action: 'ROTATE',
        set: { [DOC_AI_KEY_FIELD]: k1 },
      });
    });

    it('6) 현재 공백 문자열: 현재 없는 것으로 간주 -> ROTATE key 만', () => {
      expect(planKeyRotation({ key: '   ', prev: undefined }, k1)).toEqual({
        action: 'ROTATE',
        set: { [DOC_AI_KEY_FIELD]: k1 },
      });
    });

    it('7) prev 공백 문자열: prev 없는 것으로 간주 -> ROTATE key + prev', () => {
      expect(planKeyRotation({ key: k1, prev: '   ' }, k2)).toEqual({
        action: 'ROTATE',
        set: {
          [DOC_AI_KEY_FIELD]: k2,
          [DOC_AI_PREV_FIELD]: k1,
        },
      });
    });
  });
});
