import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import {
  makePostReq, makePutBinaryReq, createDummyPdf, fileIntentInput,
} from './fixtures/pgr7_files_fixture';
import { POST as postUploadIntent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as putUploadBinary } from '../../src/app/api/v2/files/upload/[token]/route';
import { POST as postComplete } from '../../src/app/api/v2/files/[id]/complete/route';

const INTENT_URL = 'http://localhost/api/v2/files/upload-intent';

describe('PGR136: 서명 파일 owner_id 는 서버의 회원 id 로 고정된다', () => {
  const env = useFilesTestDb();

  const signatureInput = (ownerId: string, dummy = createDummyPdf('sig')) =>
    fileIntentInput(env.seed, dummy, {
      original_name: 'signature.png',
      mime_type: 'image/png',
      owner_type: 'approval_signature',
      owner_id: ownerId,
      purpose: 'signature',
    });

  const sessionOwner = async (fileId: string) => {
    const r = await env.admin.query(
      'SELECT owner_id FROM app.file_upload_session WHERE file_object_id = $1', [fileId]);
    return r.rows[0]?.owner_id;
  };

  it('1. 로그인 사용자 id 를 보내도 회원 id 로 저장된다', async () => {
    const { seed, tokens: { tokenA } } = env;
    const res = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, signatureInput(seed.userAId)));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(await sessionOwner(body.file_id)).toBe(seed.memberAId);
  });

  it('2. 남의 id 를 보내도 요청한 회원 id 로 저장된다(위조 차단)', async () => {
    const { seed, tokens: { tokenA } } = env;
    const res = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, signatureInput(crypto.randomUUID())));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(await sessionOwner(body.file_id)).toBe(seed.memberAId);
  });

  it('3. 서명이 아닌 파일은 보낸 owner_id 를 그대로 저장한다(회귀 방지)', async () => {
    const { seed, tokens: { tokenA } } = env;
    const res = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, fileIntentInput(seed, createDummyPdf('hr'))));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(await sessionOwner(body.file_id)).toBe(seed.userAId);
  });

  it('4. 업로드·완료 뒤 file_link.owner_id 가 회원 id 다(서명 검사와 같은 값)', async () => {
    const { seed, tokens: { tokenA }, admin } = env;
    const dummy = createDummyPdf('sig-full');
    const intentRes = await postUploadIntent(
      makePostReq(INTENT_URL, tokenA, seed.companyAId, signatureInput(seed.userAId, dummy)));
    expect(intentRes.status).toBe(201);
    const intent = await intentRes.json();
    const putRes = await putUploadBinary(
      makePutBinaryReq(`http://localhost${intent.upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: intent.upload_token }) });
    expect(putRes.status).toBe(200);
    const compRes = await postComplete(
      makePostReq(`http://localhost/api/v2/files/${intent.file_id}/complete`, tokenA, seed.companyAId, {}),
      { params: Promise.resolve({ id: intent.file_id }) });
    expect(compRes.status).toBe(200);
    const link = await admin.query(
      'SELECT owner_type, owner_id, purpose FROM app.file_link WHERE file_object_id = $1', [intent.file_id]);
    expect(link.rows).toHaveLength(1);
    expect(link.rows[0].owner_type).toBe('approval_signature');
    expect(link.rows[0].owner_id).toBe(seed.memberAId);
    expect(link.rows[0].purpose).toBe('signature');
  });
});
