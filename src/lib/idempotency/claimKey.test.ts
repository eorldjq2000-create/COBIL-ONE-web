import { describe, expect, it, vi } from 'vitest';
import {
  idempotencyDocId,
  claimInTx,
  recordInTx,
  hashRequestBody,
  IdempotencyKeyInvalidError,
  IdempotencyKeyReusedError,
} from './claimKey';

describe('Idempotency Helper (sec12-h0)', () => {
  describe('idempotencyDocId & key validation', () => {
    it('격리: 회사, uid, scope가 다르면 다른 docId 생성 (충돌 방지)', () => {
      const base = idempotencyDocId('c1', 'u1', 'scopeA', 'key-123');
      expect(idempotencyDocId('c2', 'u1', 'scopeA', 'key-123')).not.toBe(base);
      expect(idempotencyDocId('c1', 'u2', 'scopeA', 'key-123')).not.toBe(base);
      expect(idempotencyDocId('c1', 'u1', 'scopeB', 'key-123')).not.toBe(base);
      expect(idempotencyDocId('c1', 'u1', 'credits', 'key-123')).not.toBe(base);
      expect(idempotencyDocId('c1', 'u1', 'collection', 'key-123')).not.toBe(base);
    });

    it('동일 입력에 대해 결정론적 동일 docId 반환', () => {
      const id1 = idempotencyDocId('c1', 'u1', 'scopeA', 'key-123');
      const id2 = idempotencyDocId('c1', 'u1', 'scopeA', 'key-123');
      expect(id1).toBe(id2);
      expect(id1).toMatch(/^[a-f0-9]{64}$/);
    });

    it('유효한 키 형식(1~128자, [A-Za-z0-9_\\-:.])은 통과', () => {
      expect(() => idempotencyDocId('c1', 'u1', 's', 'a')).not.toThrow();
      expect(() => idempotencyDocId('c1', 'u1', 's', 'a'.repeat(128))).not.toThrow();
      expect(() => idempotencyDocId('c1', 'u1', 's', 'A_b-1:2.3')).not.toThrow();
    });

    it('유효하지 않은 키 형식은 400 IDEMPOTENCY_KEY_INVALID 예외 발생', () => {
      expect(() => idempotencyDocId('c1', 'u1', 's', '')).toThrow(IdempotencyKeyInvalidError);
      expect(() => idempotencyDocId('c1', 'u1', 's', 'a'.repeat(129))).toThrow(IdempotencyKeyInvalidError);
      expect(() => idempotencyDocId('c1', 'u1', 's', 'invalid key with spaces')).toThrow(IdempotencyKeyInvalidError);
      expect(() => idempotencyDocId('c1', 'u1', 's', 'key$special')).toThrow(IdempotencyKeyInvalidError);
      expect(() => idempotencyDocId('c1', 'u1', 's', null as any)).toThrow(IdempotencyKeyInvalidError);
    });
  });

  describe('claimInTx', () => {
    it('문서가 없으면 { claim: ref } 반환 및 오직 tx.get만 호출 (읽기 전용)', async () => {
      const mockRef = { id: 'doc-1', path: 'IdempotencyKeys/doc-1' };
      const mockDb = {
        collection: vi.fn(() => ({ doc: vi.fn(() => mockRef) })),
      };
      const mockTx = {
        get: vi.fn(async () => ({ exists: false })),
        set: vi.fn(),
      };

      const result = await claimInTx(mockTx, mockDb, {
        cc: 'c1',
        uid: 'u1',
        scope: 'scopeA',
        key: 'k-1',
        bodyHash: 'hash-abc',
      });

      expect(result).toEqual({ claim: mockRef });
      expect(mockTx.get).toHaveBeenCalledTimes(1);
      expect(mockTx.set).not.toHaveBeenCalled();
    });

    it('동일 키 & 동일 bodyHash 이면 { replay: response } 반환 (재생)', async () => {
      const existingResponse = { success: true, count: 5 };
      const mockDb = {
        collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })),
      };
      const mockTx = {
        get: vi.fn(async () => ({
          exists: true,
          data: () => ({ body_hash: 'hash-abc', response: existingResponse }),
        })),
      };

      const result = await claimInTx(mockTx, mockDb, {
        cc: 'c1',
        uid: 'u1',
        scope: 'scopeA',
        key: 'k-1',
        bodyHash: 'hash-abc',
      });

      expect(result).toEqual({ replay: existingResponse });
    });

    it('동일 키 & 다른 bodyHash 이면 409 IDEMPOTENCY_KEY_REUSED 던짐', async () => {
      const mockDb = {
        collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })),
      };
      const mockTx = {
        get: vi.fn(async () => ({
          exists: true,
          data: () => ({ body_hash: 'hash-first' }),
        })),
      };

      await expect(
        claimInTx(mockTx, mockDb, {
          cc: 'c1',
          uid: 'u1',
          scope: 'scopeA',
          key: 'k-1',
          bodyHash: 'hash-second',
        })
      ).rejects.toThrow(IdempotencyKeyReusedError);
    });
  });

  describe('recordInTx', () => {
    it('kind: idem_v2, ttl, body_hash 기록 및 status 필드 부재 확인', () => {
      const mockTx = { set: vi.fn() };
      const mockRef = { id: 'doc-1' };
      const bodyHash = hashRequestBody({ test: 123 });

      recordInTx(mockTx, mockRef, {
        bodyHash,
        response: { success: true, val: 42 },
      });

      expect(mockTx.set).toHaveBeenCalledTimes(1);
      const [calledRef, savedData] = mockTx.set.mock.calls[0];
      expect(calledRef).toBe(mockRef);
      expect(savedData.kind).toBe('idem_v2');
      expect(savedData.body_hash).toBe(bodyHash);
      expect(savedData.response).toEqual({ success: true, val: 42 });
      expect(savedData.ttl instanceof Date).toBe(true);
      expect(savedData.ttl.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);
      expect('status' in savedData).toBe(false);
    });

    it('response 내의 undefined 필드는 재귀적으로 완전 제거', () => {
      const mockTx = { set: vi.fn() };
      const mockRef = { id: 'doc-1' };

      recordInTx(mockTx, mockRef, {
        bodyHash: 'h1',
        response: {
          id: '123',
          missing: undefined,
          nested: { kept: 'ok', removed: undefined },
        },
      });

      const savedData = mockTx.set.mock.calls[0][1];
      expect(savedData.response).toEqual({
        id: '123',
        nested: { kept: 'ok' },
      });
      expect(savedData.response.missing).toBeUndefined();
      expect(savedData.response.nested.removed).toBeUndefined();
      expect('missing' in savedData.response).toBe(false);
    });

    it('response가 undefined인 경우 null로 안전 변환', () => {
      const mockTx = { set: vi.fn() };
      const mockRef = { id: 'doc-1' };

      recordInTx(mockTx, mockRef, {
        bodyHash: 'h1',
        response: undefined,
      });

      const savedData = mockTx.set.mock.calls[0][1];
      expect(savedData.response).toBeNull();
    });
  });
});
