import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ApprovalEnv, callAct, callSubmit, closeApprovalDb, initApprovalDb } from './fixtures/pgr7_approval_fixtures';
import { getObjectStore } from '../../src/server/storage/objectStore';

async function createOrder(env: ApprovalEnv, amount = 1000) {
  const id = crypto.randomUUID();
  await env.admin.query(
    `INSERT INTO app.purchase_order (id, company_id, tax_unit_id, created_by, document_no, supplier_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, currency_code)
     VALUES ($1,$2,$3,$4,$5,$6,CURRENT_DATE,$7,0,$7,'DRAFT','KRW')`,
    [id, env.seed.companyAId, env.seed.taxUnitAId, env.seed.memberAId, `PO-${id.slice(0, 8)}`, env.seed.partyId, amount]
  );
  await env.admin.query(`INSERT INTO app.purchase_order_line (company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw) VALUES ($1,$2,1,$3,1,$4,$5,0)`, [env.seed.companyAId, id, env.seed.itemId, amount, amount]);
  return { orderId: id, amount: String(amount) };
}

async function seedSig(env: ApprovalEnv, p: {
  memberId?: string; companyId?: string; status?: string; mime?: string;
  size?: number; magic?: boolean; ownerType?: string; ownerId?: string; purpose?: string;
} = {}) {
  const cid = p.companyId ?? env.seed.companyAId, mid = p.memberId ?? env.memberBId, status = p.status ?? 'AVAILABLE', mime = p.mime ?? 'image/png', size = p.size ?? 64;
  const buf = Buffer.alloc(size, 0xaa);
  if (p.magic ?? true) Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  const sha = crypto.createHash('sha256').update(buf).digest(), id = crypto.randomUUID(), key = `${cid}/${id}.png`;
  await getObjectStore().put(key, buf, mime);
  await env.admin.query(`INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, sha256, status, created_by, updated_by) VALUES ($1,$2,'test-bucket',$3,'s.png',$4,$5,$6,$7,$8,$8)`, [id, cid, key, mime, size, sha, status, mid]);
  await env.admin.query(`INSERT INTO app.file_link (id, company_id, file_object_id, owner_type, owner_id, purpose, created_by, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`, [crypto.randomUUID(), cid, id, p.ownerType ?? 'approval_signature', p.ownerId ?? mid, p.purpose ?? 'signature', mid]);
  return { id, sha, size, key };
}

async function snap(env: ApprovalEnv, id?: string, fid?: string) {
  const inst = id ? (await env.admin.query('SELECT status, row_version FROM app.approval_instance WHERE id=$1', [id])).rows[0] : null;
  const steps = id ? (await env.admin.query('SELECT id, status FROM app.approval_step_instance WHERE approval_instance_id=$1 ORDER BY id', [id])).rows : [];
  const actCount = id ? Number((await env.admin.query('SELECT count(*)::int AS cnt FROM app.approval_action WHERE approval_instance_id=$1', [id])).rows[0].cnt) : 0;
  return { inst, steps, actCount, file: fid ? (await env.admin.query('SELECT status FROM app.file_object WHERE id=$1', [fid])).rows[0] : null };
}

const checkErr = (res: any, status: number, code: string) => {
  expect(res.status).toBe(status);
  expect(res.body?.error?.code).toBe(code);
};

describe('PGR35-SIG: 결재 서명 증거 검증 (V1-V10, P1-P4)', () => {
  let env: ApprovalEnv, defReqId: string, defOptId: string;

  beforeAll(async () => {
    env = await initApprovalDb();
    await env.admin.query(`INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from) SELECT gen_random_uuid(), $1, id, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour' FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`, [env.seed.companyAId, [env.memberBId, env.memberCId]]);
    const addDef = async (code: string, req: boolean, status = 'ACTIVE') => {
      const id = crypto.randomUUID(), cond = JSON.stringify({ schema_version: 1, condition: {}, form: { fields: [], signature_required: req } });
      await env.admin.query(`INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status) VALUES ($1,$2,$3,1,'PURCHASE_ORDER',$4,$5)`, [id, env.seed.companyAId, code, cond, status]);
      await env.admin.query(`INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule) VALUES ($1,$2,$3,1,'ALL',$4)`, [crypto.randomUUID(), env.seed.companyAId, id, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]);
      return id;
    };
    defReqId = await addDef('DEF_SIG_REQ', true, 'ACTIVE');
    defOptId = await addDef('DEF_SIG_OPT', false, 'INACTIVE');
  });
  afterAll(async () => { await closeApprovalDb(env); });

  async function submitReq(sigFileId?: string) {
    const { orderId, amount } = await createOrder(env);
    const body: Record<string, unknown> = { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount };
    if (sigFileId) body.signature_file_id = sigFileId;
    return { orderId, res: await callSubmit(env, body) };
  }
  const subOkInst = async () => (await submitReq((await seedSig(env, { memberId: env.seed.memberAId })).id)).res.body.id as string;

  it('V1: 다른 회사 파일 id 거부 (404)', async () => {
    const other = await seedSig(env, { companyId: env.seed.companyBId });
    checkErr((await submitReq(other.id)).res, 404, 'SIGNATURE_FILE_NOT_FOUND');
    const instId = await subOkInst(), before = await snap(env, instId, other.id);
    const actRes = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: other.id });
    checkErr(actRes, 404, 'SIGNATURE_FILE_NOT_FOUND');
    expect(await snap(env, instId, other.id)).toEqual(before);
  });

  it('V2: 타인 소유 서명 거부 (403)', async () => {
    const otherUserSig = await seedSig(env, { memberId: env.memberCId }), instId = await subOkInst(), before = await snap(env, instId, otherUserSig.id);
    const res = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: otherUserSig.id });
    checkErr(res, 403, 'SIGNATURE_FILE_FORBIDDEN');
    expect(await snap(env, instId, otherUserSig.id)).toEqual(before);
  });

  it('V3: PENDING_UPLOAD 파일 거부 (409)', async () => {
    const pendingSig = await seedSig(env, { status: 'PENDING_UPLOAD' }), instId = await subOkInst(), before = await snap(env, instId, pendingSig.id);
    const res = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: pendingSig.id });
    checkErr(res, 409, 'SIGNATURE_FILE_NOT_READY');
    expect(await snap(env, instId, pendingSig.id)).toEqual(before);
  });

  it('V4a·V4b: MIME 또는 매직바이트 비정상 거부 (400)', async () => {
    const badMime = await seedSig(env, { mime: 'image/jpeg' }), badMagic = await seedSig(env, { magic: false }), instId = await subOkInst();
    checkErr(await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: badMime.id }), 400, 'SIGNATURE_FILE_INVALID');
    checkErr(await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: badMagic.id }), 400, 'SIGNATURE_FILE_INVALID');
  });

  it('V5: 204801 바이트 거부 및 204800 바이트 경계 허용', async () => {
    const big = await seedSig(env, { size: 204801 }), boundary = await seedSig(env, { size: 204800 }), instId = await subOkInst();
    checkErr(await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: big.id }), 400, 'SIGNATURE_FILE_TOO_LARGE');
    expect((await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: boundary.id })).status).toBe(200);
  });

  it('V6: 서명 파일 재사용 거부 (409)', async () => {
    const sig = await seedSig(env), inst1 = await subOkInst();
    expect((await callAct(env, { instance_id: inst1, action: 'APPROVE', expected_version: 1, signature_file_id: sig.id })).status).toBe(200);
    const inst2 = await subOkInst();
    checkErr(await callAct(env, { instance_id: inst2, action: 'APPROVE', expected_version: 1, signature_file_id: sig.id }), 409, 'SIGNATURE_FILE_ALREADY_USED');
  });

  it('V7: 필수 양식에서 서명 누락 시 400 SIGNATURE_REQUIRED', async () => {
    checkErr((await submitReq()).res, 400, 'SIGNATURE_REQUIRED');
    const subSig = await seedSig(env, { memberId: env.seed.memberAId }), { res: subOk } = await submitReq(subSig.id);
    checkErr(await callAct(env, { instance_id: subOk.body.id, action: 'APPROVE', expected_version: 1 }), 400, 'SIGNATURE_REQUIRED');
  });

  it('V8: 원문 row_version 변경 시 409 APPROVAL_SOURCE_CHANGED', async () => {
    const subSig = await seedSig(env, { memberId: env.seed.memberAId }), { orderId, res: sub } = await submitReq(subSig.id);
    await env.admin.query('UPDATE app.purchase_order SET row_version = row_version + 1 WHERE id=$1', [orderId]);
    const actSig = await seedSig(env);
    checkErr(await callAct(env, { instance_id: sub.body.id, action: 'APPROVE', expected_version: 1, signature_file_id: actSig.id }), 409, 'APPROVAL_SOURCE_CHANGED');
  });

  it('V9·V10: REJECT·WITHDRAW 서명 전송(400) 및 잘못된 링크 용도(403) 거부', async () => {
    const instId = await subOkInst(), actSig = await seedSig(env);
    checkErr(await callAct(env, { instance_id: instId, action: 'REJECT', expected_version: 1, comment: '반려', signature_file_id: actSig.id }), 400, 'VALIDATION_ERROR');
    checkErr(await callAct(env, { instance_id: instId, action: 'WITHDRAW', expected_version: 1, signature_file_id: actSig.id }, env.tokenA), 400, 'VALIDATION_ERROR');
    const badOwnerSig = await seedSig(env, { ownerType: 'purchase_order' });
    checkErr(await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1, signature_file_id: badOwnerSig.id }), 403, 'SIGNATURE_FILE_FORBIDDEN');
  });

  it('P1-P4: 양성 승인·임의수정불가·기존유지·필수양식 회수/반려 정상동작', async () => {
    const s1 = await seedSig(env, { memberId: env.seed.memberAId }), { res: sub } = await submitReq(s1.id);
    const s2 = await seedSig(env), act = await callAct(env, { instance_id: sub.body.id, action: 'APPROVE', expected_version: 1, signature_file_id: s2.id });
    expect(act.status).toBe(200);
    const rows = await env.admin.query('SELECT * FROM app.approval_action WHERE approval_instance_id=$1 AND action=\'APPROVE\'', [sub.body.id]);
    expect(rows.rows[0].signature_file_id).toBe(s2.id);
    expect(rows.rows[0].signature_sha256).toEqual(s2.sha);
    expect(rows.rows[0].signed_document_version).toBe(1);
    await expect(env.admin.query('UPDATE app.approval_action SET comment=\'tamper\' WHERE id=$1', [rows.rows[0].id])).rejects.toThrow();

    const { orderId: optOrder } = await createOrder(env);
    await env.admin.query('UPDATE app.approval_definition SET status = CASE WHEN id=$1 THEN \'ACTIVE\' ELSE \'INACTIVE\' END WHERE company_id=$2', [defOptId, env.seed.companyAId]);
    const subOpt = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: optOrder, amount_krw: '1000' });
    expect(subOpt.status).toBe(200);
    expect((await callAct(env, { instance_id: subOpt.body.id, action: 'APPROVE', expected_version: 1 })).status).toBe(200);
    await env.admin.query('UPDATE app.approval_definition SET status = CASE WHEN id=$1 THEN \'ACTIVE\' ELSE \'INACTIVE\' END WHERE company_id=$2', [defReqId, env.seed.companyAId]);

    const subRows = await env.admin.query('SELECT * FROM app.approval_action WHERE approval_instance_id=$1 AND action=\'SUBMIT\'', [sub.body.id]);
    expect(subRows.rows[0].signature_file_id).toBe(s1.id);

    const s3 = await seedSig(env, { memberId: env.seed.memberAId }), { res: subRej } = await submitReq(s3.id);
    expect((await callAct(env, { instance_id: subRej.body.id, action: 'REJECT', expected_version: 1, comment: '사유' })).status).toBe(200);

    const s4 = await seedSig(env, { memberId: env.seed.memberAId }), { res: subWd } = await submitReq(s4.id);
    expect((await callAct(env, { instance_id: subWd.body.id, action: 'WITHDRAW', expected_version: 1 }, env.tokenA)).status).toBe(200);
  });
});
