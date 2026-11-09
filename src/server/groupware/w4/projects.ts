import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { ProjectActInput } from './types';

export async function actProject(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  projectId: string,
  input: ProjectActInput
) {
  const projRes = await client.query(
    `SELECT id, project_code, name, starts_on, ends_on, status
     FROM app.project
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [projectId, companyId]
  );

  if (projRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '프로젝트를 찾을 수 없습니다');
  }

  const proj = projRes.rows[0];

  if (input.action === 'ACTIVATE') {
    if (proj.status !== 'PLANNED') {
      throw new HttpError(409, 'CONFLICT', '계획(PLANNED) 상태의 프로젝트만 활성화할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.project SET status = 'ACTIVE', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [projectId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'HOLD') {
    if (proj.status !== 'ACTIVE') {
      throw new HttpError(409, 'CONFLICT', '진행 중(ACTIVE)인 프로젝트만 일시정지할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.project SET status = 'ON_HOLD', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [projectId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'RESUME') {
    if (proj.status !== 'ON_HOLD') {
      throw new HttpError(409, 'CONFLICT', '보류(ON_HOLD) 상태의 프로젝트만 재개할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.project SET status = 'ACTIVE', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [projectId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'COMPLETE') {
    if (proj.status !== 'ACTIVE') {
      throw new HttpError(409, 'CONFLICT', '진행 중(ACTIVE)인 프로젝트만 완료 처리할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.project SET status = 'COMPLETED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [projectId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'CANCEL') {
    if (proj.status === 'COMPLETED' || proj.status === 'CANCELLED') {
      throw new HttpError(409, 'CONFLICT', '이미 종료되거나 취소된 프로젝트입니다');
    }
    const res = await client.query(
      `UPDATE app.project SET status = 'CANCELLED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [projectId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'ADD_MEMBER') {
    if (proj.status === 'COMPLETED' || proj.status === 'CANCELLED') {
      throw new HttpError(409, 'CONFLICT', '종료되거나 취소된 프로젝트에는 구성원을 추가할 수 없습니다');
    }
    if (!input.member_id) {
      throw new HttpError(400, 'BAD_REQUEST', '추가할 구성원 식별자가 누락되었습니다');
    }
    const validFrom = input.valid_from ?? proj.starts_on;
    const validTo = input.valid_to ?? null;

    if (validTo && validFrom > validTo) {
      throw new HttpError(400, 'BAD_REQUEST', '역전 기간 오류: 유효 종료일은 시작일보다 빠를 수 없습니다');
    }

    const memberCheck = await client.query(
      `SELECT id FROM app.member WHERE id = $1::uuid AND company_id = $2::uuid`,
      [input.member_id, companyId]
    );
    if (memberCheck.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '해당 회사의 구성원을 찾을 수 없습니다');
    }

    const memberRes = await client.query(
      `INSERT INTO app.project_member (id, company_id, project_id, member_id, valid_from, valid_to)
       VALUES (app.uuidv7(), $1::uuid, $2::uuid, $3::uuid, $4, $5)
       ON CONFLICT (company_id, project_id, member_id, valid_from)
       DO UPDATE SET valid_to = EXCLUDED.valid_to
       RETURNING *`,
      [companyId, projectId, input.member_id, validFrom, validTo]
    );
    return memberRes.rows[0];
  }

  if (input.action === 'REMOVE_MEMBER') {
    if (!input.member_id) {
      throw new HttpError(400, 'BAD_REQUEST', '제외할 구성원 식별자가 누락되었습니다');
    }
    const updateRes = await client.query(
      `UPDATE app.project_member
       SET valid_to = CURRENT_DATE, updated_at = clock_timestamp()
       WHERE project_id = $1::uuid AND member_id = $2::uuid AND company_id = $3::uuid
       RETURNING *`,
      [projectId, input.member_id, companyId]
    );
    return updateRes.rows[0] ?? { removed: true };
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 프로젝트 액션입니다');
}
