import { describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { POST as intent } from '../../src/app/api/v2/files/upload-intent/route';
import { POST as complete } from '../../src/app/api/v2/files/[id]/complete/route';
import { GET as download } from '../../src/app/api/v2/files/[id]/download/route';
import { PUT as upload } from '../../src/app/api/v2/files/upload/[token]/route';
import { getPool } from '../../src/server/db/pool';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { createDummyPdf, fileIntentInput, makePostReq, makeGetReq, makePutBinaryReq } from './fixtures/pgr7_files_fixture';

describe('PGR7-FILE: 권한·지점 격리·토큰 컨텍스트', () => {
  const env = useFilesTestDb();
  async function issue(branchId?: string) {
    const request = makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed));
    if (branchId) request.headers.set('x-branch-id', branchId);
    const result = await intent(request);
    expect(result.status).toBe(201);
    return result.json();
  }

  it.each(['PENDING_UPLOAD', 'QUARANTINED', 'RETENTION_LOCKED', 'PURGE_PENDING', 'PURGED'])(
    '%s 파일 다운로드는 404다', async status => {
      const { file_id } = await issue();
      await env.admin.query('UPDATE app.file_object SET status = $1 WHERE id = $2', [status, file_id]);
      const result = await download(makeGetReq(`http://localhost/api/v2/files/${file_id}/download`,
        env.tokens.tokenA, env.seed.companyAId), { params: Promise.resolve({ id: file_id }) });
      expect(result.status).toBe(404);
    });

  it('인증 누락은 401, 권한 없는 멤버의 intent·complete·download는 403이다', async () => {
    const { file_id } = await issue();
    const missing = await download(new Request(`http://localhost/api/v2/files/${file_id}/download`),
      { params: Promise.resolve({ id: file_id }) });
    expect(missing.status).toBe(401);
    const deniedIntent = await intent(makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenNoPerm, env.seed.companyAId, fileIntentInput(env.seed)));
    expect(deniedIntent.status).toBe(403);
    const deniedComplete = await complete(makePostReq(`http://localhost/api/v2/files/${file_id}/complete`,
      env.tokens.tokenNoPerm, env.seed.companyAId, {}), { params: Promise.resolve({ id: file_id }) });
    expect(deniedComplete.status).toBe(403);
    const deniedDownload = await download(makeGetReq(`http://localhost/api/v2/files/${file_id}/download`,
      env.tokens.tokenNoPerm, env.seed.companyAId), { params: Promise.resolve({ id: file_id }) });
    expect(deniedDownload.status).toBe(403);
  });

  it('다른 지점은 complete·download 404이고 본사 완료 후에도 원래 지점 링크를 보존한다', async () => {
    const otherBranch = randomUUID();
    await env.admin.query(
      `INSERT INTO app.branch(id, company_id, tax_unit_id, code, name) VALUES($1,$2,$3,'OTHER','Other')`,
      [otherBranch, env.seed.companyAId, env.seed.taxUnitAId]);
    const { file_id, upload_token, upload_url } = await issue(env.seed.branchAId);
    const put = await upload(makePutBinaryReq(`http://localhost${upload_url}`, createDummyPdf().bytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(put.status).toBe(200);
    const wrongComplete = makePostReq(`http://localhost/api/v2/files/${file_id}/complete`,
      env.tokens.tokenA, env.seed.companyAId, {});
    wrongComplete.headers.set('x-branch-id', otherBranch);
    expect((await complete(wrongComplete, { params: Promise.resolve({ id: file_id }) })).status).toBe(404);
    const headquarters = await complete(makePostReq(`http://localhost/api/v2/files/${file_id}/complete`,
      env.tokens.tokenA, env.seed.companyAId, {}), { params: Promise.resolve({ id: file_id }) });
    expect(headquarters.status).toBe(200);
    const links = await env.admin.query('SELECT branch_id FROM app.file_link WHERE file_object_id = $1', [file_id]);
    expect(links.rows).toEqual([{ branch_id: env.seed.branchAId }]);
    const request = makeGetReq(`http://localhost/api/v2/files/${file_id}/download`, env.tokens.tokenA, env.seed.companyAId);
    request.headers.set('x-branch-id', otherBranch);
    expect((await download(request, { params: Promise.resolve({ id: file_id }) })).status).toBe(404);
    request.headers.set('x-branch-id', env.seed.branchAId);
    const ownBranch = await download(request, { params: Promise.resolve({ id: file_id }) });
    expect(ownBranch.status).toBe(200);
    expect(Buffer.from(await ownBranch.arrayBuffer())).toEqual(createDummyPdf().bytes);
  });

  it('앱 역할은 컨텍스트 없이 세션을 열람할 수 없고 정확한 해시로만 해당 컨텍스트를 찾는다', async () => {
    const { file_id, upload_token } = await issue(env.seed.branchAId);
    expect((await getPool().query('SELECT id FROM app.file_upload_session')).rows).toEqual([]);
    const hash = createHash('sha256').update(upload_token).digest();
    const result = await getPool().query('SELECT * FROM app.resolve_file_upload_context($1)', [hash]);
    expect(result.rows).toEqual([{
      company_id: env.seed.companyAId, branch_id: env.seed.branchAId,
      user_id: env.seed.memberAId, file_object_id: file_id,
    }]);
    const unknown = await getPool().query('SELECT * FROM app.resolve_file_upload_context($1)', [Buffer.alloc(32)]);
    expect(unknown.rows).toEqual([]);
    const permissions = await env.admin.query(
      `SELECT a.grantee FROM pg_proc p, LATERAL aclexplode(p.proacl) a
       WHERE p.oid = 'app.resolve_file_upload_context(bytea)'::regprocedure
         AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'`);
    expect(permissions.rows).toEqual([]);
  });
});
