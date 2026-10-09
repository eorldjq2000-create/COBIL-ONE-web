import { describe, it, expect, vi } from 'vitest';
import {
  PARCEL_IDEM_SCHEMA,
  PARCEL_IDEM_EXPIRY_MS,
  buildParcelIdemLog,
  judgeParcelIdemLog,
  readParcelIdemLog,
} from './parcelIdempotencyLog';
import { idempotencyLogId } from './idempotencyKey';

describe('parcelIdempotencyLog - 필수 조건 1 및 스키마/해시 판정 검증', () => {
  it('로그 ID 3종 접두어: parcel_issue_{h}, parcel_cancel_{h}, contract_save_{h}', () => {
    const hash = 'a1b2c3d4e5f607182930415263748596';
    expect(idempotencyLogId('parcel_issue', hash)).toBe(`parcel_issue_${hash}`);
    expect(idempotencyLogId('parcel_cancel', hash)).toBe(`parcel_cancel_${hash}`);
    expect(idempotencyLogId('contract_save', hash)).toBe(`contract_save_${hash}`);
  });

  it('buildParcelIdemLog: schema:"parcel_v1" 및 expires_at(nowMs + 180일) 기록', () => {
    const nowMs = 1700000000000;
    const doc = buildParcelIdemLog({
      operation: 'parcel_issue',
      requestHash: 'hash_abc',
      response: { success: true },
      issueIds: ['issue_1', 'issue_2'],
      state: 'DONE',
      nowMs,
    });

    expect(doc.schema).toBe(PARCEL_IDEM_SCHEMA);
    expect(doc.expires_at).toBe(nowMs + PARCEL_IDEM_EXPIRY_MS);
    expect(doc.created_at).toBe(nowMs);
    expect(doc.operation).toBe('parcel_issue');
    expect(doc.request_hash).toBe('hash_abc');
    expect(doc.issue_ids).toEqual(['issue_1', 'issue_2']);
    expect(doc.state).toBe('DONE');
    expect(doc.response).toEqual({ success: true });
  });

  it('judgeParcelIdemLog: 신규 문서(null/undefined)는 NEW 반환', () => {
    expect(judgeParcelIdemLog(null, { operation: 'parcel_issue', requestHash: 'h1' }))
      .toEqual({ ok: true, action: 'NEW' });
    expect(judgeParcelIdemLog(undefined, { operation: 'parcel_issue', requestHash: 'h1' }))
      .toEqual({ ok: true, action: 'NEW' });
  });

  it('judgeParcelIdemLog: operation 다름, schema 다름, schema 없음 시 409 SCHEMA_MISMATCH', () => {
    const validDoc = {
      schema: 'parcel_v1',
      operation: 'parcel_issue',
      request_hash: 'hash_correct',
      response: { ok: true },
    };

    // 1. operation 다름
    const diffOp = judgeParcelIdemLog(validDoc, {
      operation: 'parcel_cancel',
      requestHash: 'hash_correct',
    });
    expect(diffOp).toEqual({
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_SCHEMA_MISMATCH',
    });

    // 2. schema 다름 (legacy or 다른 버전)
    const diffSchema = judgeParcelIdemLog(
      { ...validDoc, schema: 'parcel_v2' },
      { operation: 'parcel_issue', requestHash: 'hash_correct' }
    );
    expect(diffSchema).toEqual({
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_SCHEMA_MISMATCH',
    });

    // 3. schema 없음 (기존 원문 키 문서 충돌 등)
    const noSchema = judgeParcelIdemLog(
      { operation: 'parcel_issue', request_hash: 'hash_correct', response: {} },
      { operation: 'parcel_issue', requestHash: 'hash_correct' }
    );
    expect(noSchema).toEqual({
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_SCHEMA_MISMATCH',
    });
  });

  it('judgeParcelIdemLog: 해시 다름 시 409 IDEMPOTENCY_KEY_REUSED, 같으면 REPLAY 반환', () => {
    const existing = {
      schema: 'parcel_v1',
      operation: 'parcel_issue',
      request_hash: 'hash_original',
      response: { tracking_number: '1234567890' },
    };

    // 해시 다름
    const diffHash = judgeParcelIdemLog(existing, {
      operation: 'parcel_issue',
      requestHash: 'hash_different',
    });
    expect(diffHash).toEqual({
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_KEY_REUSED',
    });

    // 해시 같음 -> 기존 응답 그대로 REPLAY
    const replay = judgeParcelIdemLog(existing, {
      operation: 'parcel_issue',
      requestHash: 'hash_original',
    });
    expect(replay).toEqual({
      ok: true,
      action: 'REPLAY',
      response: { tracking_number: '1234567890' },
    });
  });

  it('readParcelIdemLog: 올바른 컬렉션 경로 읽기 및 mismatch 시 쓰기 0 검증', async () => {
    let capturedPath = '';
    const mockRef = {
      get path() {
        return capturedPath;
      },
    };

    const makeDoc = (parentPath: string) => (id: string) => {
      const docPath = `${parentPath}/${id}`;
      return {
        get path() {
          return docPath;
        },
        collection: (subCol: string) => makeCollection(`${docPath}/${subCol}`),
      };
    };

    const makeCollection = (colPath: string) => ({
      doc: (id: string) => {
        capturedPath = `${colPath}/${id}`;
        return {
          get path() {
            return capturedPath;
          },
          collection: (subCol: string) => makeCollection(`${capturedPath}/${subCol}`),
        };
      },
    });

    const mockDb = {
      collection: (name: string) => makeCollection(name),
    };
    const mockTx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ schema: 'old_legacy', operation: 'parcel_issue' }),
      }),
      set: vi.fn(),
      update: vi.fn(),
    };

    const { ref, existing } = await readParcelIdemLog(
      mockTx,
      mockDb,
      'COMPANY_1',
      'parcel_issue',
      'opkey123'
    );

    expect(ref.path).toBe('Companies/COMPANY_1/System_Idempotency_Logs/parcel_issue_opkey123');

    // mismatch 판정
    const decision = judgeParcelIdemLog(existing, {
      operation: 'parcel_issue',
      requestHash: 'hash_any',
    });
    expect(decision).toEqual({
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_SCHEMA_MISMATCH',
    });

    // 쓰기 0 확인
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });
});
