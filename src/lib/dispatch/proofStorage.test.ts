import { describe, it, expect } from 'vitest';
import {
  buildProofPaths,
  assertProofPath,
  evaluateProofReservation,
  uploadProofFiles,
  cleanupCreated,
  ProofPathError,
  ProofObjectConflictError,
  ProofBucket,
  ProofFile,
  ProofSaveOptions,
  ProofDeleteOptions,
} from './proofStorage';

interface MockState {
  exists?: boolean;
  generation?: string | number;
  metadata?: Record<string, string>;
  saveError?: Error;
  deleteError?: Error;
}

function createMockBucket(initial: Record<string, MockState> = {}) {
  const states = new Map<string, MockState>();
  for (const [k, v] of Object.entries(initial)) states.set(k, { ...v });
  const saveCalls: Array<{ path: string; opts: ProofSaveOptions }> = [];
  const deleteCalls: Array<{ path: string; opts?: ProofDeleteOptions }> = [];

  const bucket: ProofBucket = {
    file(path: string): ProofFile {
      return {
        async save(_buf: Buffer, opts: ProofSaveOptions) {
          saveCalls.push({ path, opts });
          const st = states.get(path) ?? {};
          if (st.saveError) throw st.saveError;
          if (st.exists && opts.preconditionOpts?.ifGenerationMatch === 0) {
            const err = new Error('Precondition failed');
            (err as unknown as { code: number }).code = 412;
            throw err;
          }
          st.exists = true;
          st.generation = st.generation ?? 100;
          states.set(path, st);
          return { generation: st.generation };
        },
        async delete(opts?: ProofDeleteOptions) {
          deleteCalls.push({ path, opts });
          const st = states.get(path);
          if (st?.deleteError) throw st.deleteError;
          if (st) st.exists = false;
        },
        async getMetadata() {
          const st = states.get(path) ?? {};
          return [{ generation: st.generation, metadata: st.metadata }];
        },
      };
    },
  };
  return { bucket, saveCalls, deleteCalls };
}

describe('proofStorage - buildProofPaths', () => {
  const valid = {
    cc: 'cobil',
    sheetId: 'sheet_01',
    shipmentId: 'ship_01',
    clientReqId: 'req_12345678-abcd',
    photoSha256: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  };

  it('올바른 인자로 사진 및 서명 경로를 생성한다', () => {
    const paths = buildProofPaths({ ...valid, signatureSha256: 'f0e1d2c3b4a5968778695a4b3c2d1e0f' });
    expect(paths.photo_path).toBe('companies/cobil/delivery-proofs/sheet_01/ship_01/req_12345678-abcd-a1b2c3d4e5f60718.jpg');
    expect(paths.signature_path).toBe('companies/cobil/delivery-proofs/sheet_01/ship_01/req_12345678-abcd-f0e1d2c3b4a59687.png');
  });

  it('변형 입력(../x, a/b, 빈 값, 65자, 한글)에 대해 ProofPathError를 throw한다', () => {
    for (const bad of ['../x', 'a/b', '', 'a'.repeat(65), '한글회사']) {
      expect(() => buildProofPaths({ ...valid, cc: bad })).toThrowError(ProofPathError);
      expect(() => buildProofPaths({ ...valid, sheetId: bad })).toThrowError(ProofPathError);
      expect(() => buildProofPaths({ ...valid, shipmentId: bad })).toThrowError(ProofPathError);
      expect(() => buildProofPaths({ ...valid, clientReqId: bad })).toThrowError(ProofPathError);
    }
    expect(() => buildProofPaths({ ...valid, photoSha256: 'short' })).toThrowError(ProofPathError);
  });
});

describe('proofStorage - assertProofPath', () => {
  it('정상적인 회사 접두어 경로를 통과시킨다', () => {
    expect(() => assertProofPath('A', 'companies/A/delivery-proofs/s1/sh1/req-123.jpg')).not.toThrow();
  });

  it('다른 회사 접두어, traversal(../), 접두어 경계(AB), // 포함 시 PROOF_PATH_MISMATCH를 throw한다', () => {
    for (const badPath of [
      'companies/B/delivery-proofs/s1/sh1/req-123.jpg',
      'companies/A/delivery-proofs/../B/req-123.jpg',
      'companies/AB/delivery-proofs/s1/sh1/req-123.jpg',
      'companies/A/delivery-proofs//req-123.jpg',
    ]) {
      expect(() => assertProofPath('A', badPath)).toThrowError(ProofPathError);
    }
  });
});

describe('proofStorage - evaluateProofReservation', () => {
  it('NEW, SAME, CONFLICT 세 경우를 올바르게 판정한다', () => {
    expect(evaluateProofReservation(null, { client_req_id: 'r1', payload_hash: 'h1' })).toBe('NEW');
    expect(evaluateProofReservation({ client_req_id: 'r1', payload_hash: 'h1' }, { client_req_id: 'r1', payload_hash: 'h1' })).toBe('SAME');
    expect(evaluateProofReservation({ client_req_id: 'r1', payload_hash: 'h1' }, { client_req_id: 'r1', payload_hash: 'h2' })).toBe('CONFLICT');
    expect(evaluateProofReservation({ client_req_id: 'r1', payload_hash: 'h1' }, { client_req_id: 'r2', payload_hash: 'h1' })).toBe('CONFLICT');
  });
});

describe('proofStorage - uploadProofFiles', () => {
  const itemPhoto = { path: 'p/photo.jpg', buf: Buffer.from('img'), sha256: 'shaP', clientReqId: 'req1', contentType: 'image/jpeg' };
  const itemSig = { path: 'p/sig.png', buf: Buffer.from('sig'), sha256: 'shaS', clientReqId: 'req1', contentType: 'image/png' };

  it('업로드 옵션에 ifGenerationMatch:0 및 메타데이터를 단언한다', async () => {
    const { bucket, saveCalls } = createMockBucket();
    const res = await uploadProofFiles(bucket, [itemPhoto]);
    expect(saveCalls[0].opts.preconditionOpts?.ifGenerationMatch).toBe(0);
    expect(saveCalls[0].opts.resumable).toBe(false);
    expect(saveCalls[0].opts.metadata?.contentType).toBe('image/jpeg');
    expect(saveCalls[0].opts.metadata?.metadata?.sha256).toBe('shaP');
    expect(saveCalls[0].opts.metadata?.metadata?.client_req_id).toBe('req1');
    expect(res.created).toEqual([{ path: 'p/photo.jpg', generation: 100 }]);
  });

  it('412 발생 시 기존 sha256이 동일하면 created에서 제외하고 계속 진행한다', async () => {
    const { bucket } = createMockBucket({ 'p/photo.jpg': { exists: true, generation: 55, metadata: { sha256: 'shaP' } } });
    const res = await uploadProofFiles(bucket, [itemPhoto]);
    expect(res.created).toEqual([]);
  });

  it('412 발생 시 기존 sha256이 다르면 PROOF_OBJECT_CONFLICT를 throw한다', async () => {
    const { bucket } = createMockBucket({ 'p/photo.jpg': { exists: true, generation: 55, metadata: { sha256: 'diff' } } });
    await expect(uploadProofFiles(bucket, [itemPhoto])).rejects.toThrowError(ProofObjectConflictError);
  });

  it('사진 성공·서명 실패 시 사진 generation으로만 delete 1회 호출하고 서명은 delete 0회 호출한다', async () => {
    const { bucket, deleteCalls } = createMockBucket({ 'p/sig.png': { saveError: new Error('Sig upload fail') } });
    await expect(uploadProofFiles(bucket, [itemPhoto, itemSig])).rejects.toThrow('Sig upload fail');
    expect(deleteCalls).toEqual([{ path: 'p/photo.jpg', opts: { ifGenerationMatch: 100 } }]);
  });

  it('서명 성공·사진 실패(순서 반대) 대칭으로 정리된다', async () => {
    const { bucket, deleteCalls } = createMockBucket({ 'p/photo.jpg': { saveError: new Error('Photo upload fail') } });
    await expect(uploadProofFiles(bucket, [itemSig, itemPhoto])).rejects.toThrow('Photo upload fail');
    expect(deleteCalls).toEqual([{ path: 'p/sig.png', opts: { ifGenerationMatch: 100 } }]);
  });
});

describe('proofStorage - cleanupCreated', () => {
  it('목록에 지정된 경로만 삭제하고 다른 경로는 delete 0회 호출한다', async () => {
    const { bucket, deleteCalls } = createMockBucket({ 'other/file.jpg': { exists: true } });
    const res = await cleanupCreated(bucket, [{ path: 'p/photo.jpg', generation: 77 }]);
    expect(res.success).toBe(true);
    expect(deleteCalls).toEqual([{ path: 'p/photo.jpg', opts: { ifGenerationMatch: 77 } }]);
  });

  it('개별 삭제 실패는 throw하지 않고 failures 배열에 모아서 반환한다', async () => {
    const { bucket } = createMockBucket({ 'p/photo.jpg': { deleteError: new Error('Delete fail') } });
    const res = await cleanupCreated(bucket, [{ path: 'p/photo.jpg', generation: 88 }]);
    expect(res.success).toBe(false);
    expect(res.failures).toHaveLength(1);
    expect(res.failures[0].path).toBe('p/photo.jpg');
  });
});
