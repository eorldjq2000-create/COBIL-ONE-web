import { describe, it, expect } from 'vitest';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import {
  makePostReq, makeGetReq, makePutBinaryReq, createDummyPdf, fileIntentInput,
} from './fixtures/pgr7_files_fixture';
import { POST as postUploadIntent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as putUploadBinary } from '../../src/app/api/v2/files/upload/[token]/route';
import { POST as postComplete } from '../../src/app/api/v2/files/[id]/complete/route';
import { GET as getDownload } from '../../src/app/api/v2/files/[id]/download/route';

describe('PGR7-FILE: 파일 업로드·완료·다운로드 정상 흐름 및 격리', () => {
  const env = useFilesTestDb();

  it('1. 업로드 → 로컬 PUT → 완료 → 다운로드 전체 흐름이 정상 동작해야 한다', async () => {
    const { seed, tokens: { tokenA }, admin } = env;
    const dummy = createDummyPdf('Full-Lifecycle-Document-Content');
    const intentRes = await postUploadIntent(
      makePostReq('http://localhost/api/v2/files/upload-intent', tokenA, seed.companyAId,
        fileIntentInput(seed, dummy)));
    expect(intentRes.status).toBe(201);
    const intentData = await intentRes.json();
    expect(intentData.file_id).toBeDefined();
    expect(intentData.upload_token).toBeDefined();
    expect(intentData.upload_url).toBe(`/api/v2/files/upload/${intentData.upload_token}`);

    const putRes = await putUploadBinary(
      makePutBinaryReq(`http://localhost${intentData.upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: intentData.upload_token }) });
    expect(putRes.status).toBe(200);
    const compRes = await postComplete(
      makePostReq(`http://localhost/api/v2/files/${intentData.file_id}/complete`, tokenA, seed.companyAId, {}),
      { params: Promise.resolve({ id: intentData.file_id }) });
    expect(compRes.status).toBe(200);
    const compData = await compRes.json();
    expect(compData.status).toBe('AVAILABLE');

    const dlRes = await getDownload(
      makeGetReq(`http://localhost/api/v2/files/${intentData.file_id}/download`, tokenA, seed.companyAId),
      { params: Promise.resolve({ id: intentData.file_id }) });
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-type')).toBe('application/pdf');
    const downloadedBuf = Buffer.from(await dlRes.arrayBuffer());
    expect(downloadedBuf.equals(dummy.bytes)).toBe(true);

    const linkRes = await admin.query('SELECT * FROM app.file_link WHERE file_object_id = $1',
      [intentData.file_id]);
    expect(linkRes.rows.length).toBe(1);
    expect(linkRes.rows[0].owner_type).toBe('hr_contract');
    expect(linkRes.rows[0].owner_id).toBe(seed.userAId);
    expect(linkRes.rows[0].purpose).toBe('employment_contract');
  });

  it('2. 타 회사 파일 다운로드 시 404를 반환해야 한다 (테넌트 격리)', async () => {
    const { seed, tokens: { tokenA, tokenB } } = env;
    const dummy = createDummyPdf('Tenant-Isolation-Doc');
    const intentRes = await postUploadIntent(
      makePostReq('http://localhost/api/v2/files/upload-intent', tokenA, seed.companyAId,
        fileIntentInput(seed, dummy, { original_name: 'companyA.pdf' })));
    expect(intentRes.status).toBe(201);
    const { file_id, upload_token, upload_url } = await intentRes.json();
    const putRes = await putUploadBinary(
      makePutBinaryReq(`http://localhost${upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(putRes.status).toBe(200);
    const compRes = await postComplete(
      makePostReq(`http://localhost/api/v2/files/${file_id}/complete`, tokenA, seed.companyAId, {}),
      { params: Promise.resolve({ id: file_id }) });
    expect(compRes.status).toBe(200);
    const dlRes = await getDownload(
      makeGetReq(`http://localhost/api/v2/files/${file_id}/download`, tokenB, seed.companyBId),
      { params: Promise.resolve({ id: file_id }) });
    expect(dlRes.status).toBe(404);
  });
});
