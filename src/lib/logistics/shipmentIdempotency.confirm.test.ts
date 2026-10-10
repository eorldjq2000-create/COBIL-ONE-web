import { describe, it, expect } from 'vitest';
import {
  assertConfirmHashMatch,
  confirmRequestHash,
} from './shipmentIdempotency';

describe('shipmentIdempotency.confirm — 확정 멱등성 해시 비교 검증', () => {
  const shipmentId = 'SHP_12345';
  const EMPTY_BODY_SHA = '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a';
  const expectedEmptyHash = `confirm:${shipmentId}:${EMPTY_BODY_SHA}`;

  it('빈 본문 해시 고정값 검증 (sha256("{}"))', () => {
    expect(confirmRequestHash(shipmentId)).toBe(expectedEmptyHash);
    expect(confirmRequestHash(shipmentId, {})).toBe(expectedEmptyHash);
    expect(confirmRequestHash(shipmentId, '')).toBe(expectedEmptyHash);
    expect(confirmRequestHash(shipmentId, undefined)).toBe(expectedEmptyHash);
  });

  describe('assertConfirmHashMatch 표 검증', () => {
    it('새 형식 같음 -> 통과', () => {
      const computed = `confirm:${shipmentId}:abc123def456`;
      const stored = `confirm:${shipmentId}:abc123def456`;
      expect(() => assertConfirmHashMatch(stored, computed, shipmentId)).not.toThrow();
    });

    it('새 형식 다름 -> 409 IDEMPOTENCY_BODY_MISMATCH', () => {
      const computed = `confirm:${shipmentId}:different_hash`;
      const stored = `confirm:${shipmentId}:original_hash`;
      expect(() => assertConfirmHashMatch(stored, computed, shipmentId)).toThrowError('IDEMPOTENCY_BODY_MISMATCH');
      try {
        assertConfirmHashMatch(stored, computed, shipmentId);
      } catch (e: any) {
        expect(e.status).toBe(409);
        expect(e.code).toBe('IDEMPOTENCY_BODY_MISMATCH');
      }
    });

    it('옛 형식 (confirm:{id}) -> 통과', () => {
      const computed = `confirm:${shipmentId}:abc123def456`;
      const stored = `confirm:${shipmentId}`;
      expect(() => assertConfirmHashMatch(stored, computed, shipmentId)).not.toThrow();
    });

    it('없음 (null, undefined, 빈 문자열) -> 통과', () => {
      const computed = `confirm:${shipmentId}:abc123def456`;
      expect(() => assertConfirmHashMatch(null, computed, shipmentId)).not.toThrow();
      expect(() => assertConfirmHashMatch(undefined, computed, shipmentId)).not.toThrow();
      expect(() => assertConfirmHashMatch('', computed, shipmentId)).not.toThrow();
    });

    it('다른 형식 (단순 sha 등) -> 통과', () => {
      const computed = `confirm:${shipmentId}:abc123def456`;
      const stored = 'a1b2c3d4e5f6';
      expect(() => assertConfirmHashMatch(stored, computed, shipmentId)).not.toThrow();
    });

    it('다른 ID 접두어 -> 통과', () => {
      const computed = `confirm:${shipmentId}:abc123def456`;
      const stored = `confirm:OTHER_ID:abc123def456`;
      expect(() => assertConfirmHashMatch(stored, computed, shipmentId)).not.toThrow();
    });
  });
});
