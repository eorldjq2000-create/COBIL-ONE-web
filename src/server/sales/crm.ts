import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import type { CrmActInput } from './types';

export async function executeCrmAction(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  targetId: string,
  input: CrmActInput
) {
  if (input.entity === 'lead') {
    const leadRes = await client.query(
      `SELECT * FROM app.crm_lead
       WHERE id = $1 AND company_id = $2
       FOR UPDATE`,
      [targetId, companyId]
    );

    if (leadRes.rowCount === 0) {
      throw new HttpError(404, 'LEAD_NOT_FOUND', '리드를 찾을 수 없습니다');
    }

    const lead = leadRes.rows[0];

    if (input.action === 'QUALIFY') {
      if (lead.status !== 'NEW') {
        throw new HttpError(400, 'INVALID_TRANSITION', 'NEW 상태의 리드만 적격(QUALIFIED) 판정할 수 있습니다');
      }
      const upd = await client.query(
        `UPDATE app.crm_lead SET status = 'QUALIFIED', updated_at = clock_timestamp()
         WHERE id = $1 AND company_id = $2 RETURNING id, lead_no, name, status`,
        [targetId, companyId]
      );
      return { lead: upd.rows[0] };
    }

    if (input.action === 'CONVERT') {
      if (lead.converted_party_id || lead.status === 'CONVERTED') {
        throw new HttpError(400, 'ALREADY_CONVERTED', '이미 거래처로 전환된 리드입니다');
      }
      if (!['NEW', 'QUALIFIED'].includes(lead.status)) {
        throw new HttpError(400, 'INVALID_TRANSITION', '전환할 수 없는 리드 상태입니다');
      }

      let partyId = input.party_id;
      if (partyId) {
        const partyCheck = await client.query(
          `SELECT id FROM app.party WHERE id = $1 AND company_id = $2`,
          [partyId, companyId]
        );
        if (partyCheck.rowCount === 0) {
          throw new HttpError(400, 'PARTY_NOT_FOUND', '연결할 거래처를 찾을 수 없습니다');
        }
      } else {
        partyId = crypto.randomUUID();
        const partyCode = `PT_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`.toUpperCase();
        const legalName = input.legal_name || lead.name;
        await client.query(
          `INSERT INTO app.party (id, company_id, party_code, legal_name, trade_name, normalized_name, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')`,
          [partyId, companyId, partyCode, legalName, input.trade_name || null, legalName.trim().toLowerCase()]
        );
      }

      const upd = await client.query(
        `UPDATE app.crm_lead
         SET status = 'CONVERTED', converted_party_id = $1, updated_at = clock_timestamp()
         WHERE id = $2 AND company_id = $3
         RETURNING id, lead_no, name, status, converted_party_id`,
        [partyId, targetId, companyId]
      );

      return { lead: upd.rows[0], party_id: partyId };
    }
  }

  if (input.entity === 'opportunity') {
    const oppRes = await client.query(
      `SELECT * FROM app.crm_opportunity
       WHERE id = $1 AND company_id = $2
       FOR UPDATE`,
      [targetId, companyId]
    );

    if (oppRes.rowCount === 0) {
      throw new HttpError(404, 'OPPORTUNITY_NOT_FOUND', '영업 기회를 찾을 수 없습니다');
    }

    const opp = oppRes.rows[0];
    const fromStage = opp.stage;
    const toStage = input.to_stage;
    const probability = input.probability ?? (toStage === 'CLOSED_WON' ? 100 : toStage === 'CLOSED_LOST' ? 0 : opp.probability);
    const nextStatus = input.status || (toStage === 'CLOSED_WON' ? 'WON' : toStage === 'CLOSED_LOST' ? 'LOST' : opp.status);

    // 단계 이력 기록
    await client.query(
      `INSERT INTO app.crm_stage_history (
        id, company_id, branch_id, opportunity_id, from_stage, to_stage, probability, changed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())`,
      [crypto.randomUUID(), companyId, branchId, targetId, fromStage, toStage, probability]
    );

    const upd = await client.query(
      `UPDATE app.crm_opportunity
       SET stage = $1, probability = $2, status = $3, updated_at = clock_timestamp(), row_version = row_version + 1
       WHERE id = $4 AND company_id = $5
       RETURNING id, opportunity_no, stage, probability, status, row_version`,
      [toStage, probability, nextStatus, targetId, companyId]
    );

    return { opportunity: upd.rows[0] };
  }

  throw new HttpError(400, 'INVALID_ENTITY', '지원하지 않는 CRM 대상입니다');
}
