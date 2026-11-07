import { describe, expect, it } from 'vitest';
import { POST as intent } from '../../src/app/api/v2/files/upload-intent/route';
import { POST as complete } from '../../src/app/api/v2/files/[id]/complete/route';
import { PUT as upload } from '../../src/app/api/v2/files/upload/[token]/route';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { createDummyPdf, fileIntentInput, makePostReq, makePutBinaryReq } from './fixtures/pgr7_files_fixture';

describe('PGR7-FILE: 필수 메타데이터·완료 시 링크 생성', () => {
  const env = useFilesTestDb();
  const issue = (body: unknown) => intent(makePostReq('http://localhost/api/v2/files/upload-intent',
    env.tokens.tokenA, env.seed.companyAId, body));

  it.each(['sha256', 'owner_type', 'owner_id', 'purpose'])(
    '%s 누락은 400이고 DB 파일을 만들지 않는다', async field => {
      const body: Record<string, unknown> = fileIntentInput(env.seed);
      delete body[field];
      const before = await env.admin.query('SELECT count(*) FROM app.file_object');
      expect((await issue(body)).status).toBe(400);
      const after = await env.admin.query('SELECT count(*) FROM app.file_object');
      expect(after.rows).toEqual(before.rows);
    });

  it.each(['owner_type', 'purpose'])('%s 공백은 400이다', async field => {
    expect((await issue(fileIntentInput(env.seed, createDummyPdf(), { [field]: '   ' }))).status).toBe(400);
  });

  it.each(['sha256', 'owner_type', 'owner_id', 'purpose'])('%s null은 400이다', async field => {
    expect((await issue(fileIntentInput(env.seed, createDummyPdf(), { [field]: null }))).status).toBe(400);
  });

  it.each([0, -1, 1.5, 50 * 1024 * 1024 + 1])('크기 경계값 %s는 400이다', async size => {
    expect((await issue(fileIntentInput(env.seed, createDummyPdf(), { size_bytes: size }))).status).toBe(400);
  });

  it('소유자는 세션의 전용 열에 저장하고 AVAILABLE 전에는 링크를 만들지 않는다', async () => {
    const dummy = createDummyPdf();
    const response = await issue(fileIntentInput(env.seed, dummy));
    expect(response.status).toBe(201);
    const { file_id, upload_token, upload_url } = await response.json();
    const session = await env.admin.query(
      'SELECT * FROM app.file_upload_session WHERE file_object_id = $1', [file_id]);
    expect(session.rows[0]).toMatchObject({
      owner_type: 'hr_contract', owner_id: env.seed.userAId, purpose: 'employment_contract',
    });
    const file = await env.admin.query('SELECT data_class FROM app.file_object WHERE id = $1', [file_id]);
    expect(file.rows[0].data_class ?? '').not.toContain('owner_type');
    const before = await env.admin.query('SELECT id FROM app.file_link WHERE file_object_id = $1', [file_id]);
    expect(before.rows).toEqual([]);
    expect((await upload(makePutBinaryReq(`http://localhost${upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: upload_token }) })).status).toBe(200);
    const finished = await complete(makePostReq(`http://localhost/api/v2/files/${file_id}/complete`,
      env.tokens.tokenA, env.seed.companyAId, {}), { params: Promise.resolve({ id: file_id }) });
    expect(finished.status).toBe(200);
    const links = await env.admin.query('SELECT * FROM app.file_link WHERE file_object_id = $1', [file_id]);
    expect(links.rows).toHaveLength(1);
    expect(links.rows[0]).toMatchObject({
      owner_type: 'hr_contract', owner_id: env.seed.userAId, purpose: 'employment_contract',
    });
  });
});
