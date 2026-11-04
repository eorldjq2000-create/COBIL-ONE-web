import { describe, it, expect } from 'vitest';
import {
  parseAdminErrorCode,
  docAiErrorText,
  canSubmitKey,
  statusFromMasked,
  enableConfirmText,
} from './docAiKeyForm.logic';

describe('docAiKeyForm.logic', () => {
  describe('parseAdminErrorCode', () => {
    it('parses uppercase error codes from error strings', () => {
      expect(parseAdminErrorCode({ error: 'PREVIOUS_KEY_IN_USE: Detail message' })).toBe('PREVIOUS_KEY_IN_USE');
      expect(parseAdminErrorCode({ error: 'INVALID_DOC_AI_KEY' })).toBe('INVALID_DOC_AI_KEY');
      expect(parseAdminErrorCode({ error: 'AUTH_FORBIDDEN: Super admin only' })).toBe('AUTH_FORBIDDEN');
    });

    it('returns undefined for non-uppercase, empty, or invalid inputs', () => {
      expect(parseAdminErrorCode({ error: 'lowercase' })).toBeUndefined();
      expect(parseAdminErrorCode({})).toBeUndefined();
      expect(parseAdminErrorCode(null)).toBeUndefined();
      expect(parseAdminErrorCode(undefined)).toBeUndefined();
      expect(parseAdminErrorCode({ error: 1 })).toBeUndefined();
      expect(parseAdminErrorCode('not an object')).toBeUndefined();
    });
  });

  describe('docAiErrorText', () => {
    it('translates all 8 documented server codes to Korean', () => {
      expect(docAiErrorText('INVALID_DOC_AI_KEY')).toBe(
        '키 형식이 올바르지 않습니다(20~256자, 공백·줄바꿈 없음)'
      );
      expect(docAiErrorText('PREVIOUS_KEY_STILL_IN_USE')).toBe(
        '이전 키가 아직 남아 있습니다. 모든 회사가 다시 색인된 뒤 [이전 키 폐기]를 먼저 하세요'
      );
      expect(docAiErrorText('PREVIOUS_KEY_IN_USE')).toBe(
        '이전 키로 만든 문서 저장소가 남아 있어 폐기할 수 없습니다'
      );
      expect(docAiErrorText('AUTH_FORBIDDEN')).toBe('최고관리자만 바꿀 수 있습니다');
      expect(docAiErrorText('RATE_LIMIT_EXCEEDED')).toBe(
        '요청이 너무 많습니다. 잠시 후 다시 시도하세요'
      );
      expect(docAiErrorText('INVALID_REQUEST')).toBe('요청을 처리하지 못했습니다');
      expect(docAiErrorText('INVALID_JSON')).toBe('요청을 처리하지 못했습니다');
      expect(docAiErrorText('DOC_AI_KEY_FAILED')).toBe('처리 중 오류가 발생했습니다');
      expect(docAiErrorText(undefined)).toBe('처리 중 오류가 발생했습니다');
      expect(docAiErrorText('UNKNOWN_CUSTOM_CODE')).toBe('처리 중 오류가 발생했습니다');
    });
  });

  describe('statusFromMasked', () => {
    it('handles normal masked data with both keys present', () => {
      const data = {
        doc_ai_gemini_key: { __masked: true, hasValue: true },
        doc_ai_gemini_key_prev: { __masked: true, hasValue: true },
      };
      expect(statusFromMasked(data)).toEqual({ hasKey: true, hasPrev: true });
    });

    it('handles hasValue: false', () => {
      const data = {
        doc_ai_gemini_key: { __masked: true, hasValue: false },
        doc_ai_gemini_key_prev: { __masked: true, hasValue: false },
      };
      expect(statusFromMasked(data)).toEqual({ hasKey: false, hasPrev: false });
    });

    it('handles missing keys in object', () => {
      expect(statusFromMasked({})).toEqual({ hasKey: false, hasPrev: false });
    });

    it('handles non-object inputs', () => {
      expect(statusFromMasked('string')).toEqual({ hasKey: false, hasPrev: false });
      expect(statusFromMasked(null)).toEqual({ hasKey: false, hasPrev: false });
      expect(statusFromMasked(undefined)).toEqual({ hasKey: false, hasPrev: false });
    });
  });

  describe('canSubmitKey', () => {
    const validKey = 'AIzaSyDocAiTestKeyWithEnoughLength12345';

    it('returns true only when superAdmin, valid key format, and not busy', () => {
      expect(canSubmitKey({ isSuperAdmin: true, input: validKey, busy: false })).toBe(true);
    });

    it('returns false if not superAdmin', () => {
      expect(canSubmitKey({ isSuperAdmin: false, input: validKey, busy: false })).toBe(false);
    });

    it('returns false if busy', () => {
      expect(canSubmitKey({ isSuperAdmin: true, input: validKey, busy: true })).toBe(false);
    });

    it('returns false if key format is invalid', () => {
      expect(canSubmitKey({ isSuperAdmin: true, input: 'short-key', busy: false })).toBe(false);
      expect(canSubmitKey({ isSuperAdmin: true, input: 'invalid with space 1234567890', busy: false })).toBe(false);
    });
  });

  describe('enableConfirmText', () => {
    it('returns exact legal notice text', () => {
      expect(enableConfirmText()).toBe(
        '변호사 검토와 50질의 평가를 통과한 뒤에만 켜세요. 켜면 설정에서 동의한 모든 시범 회사 사용자가 문서 AI 를 쓸 수 있습니다.'
      );
    });
  });
});
