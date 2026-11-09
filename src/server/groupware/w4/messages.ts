import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { MessageReadInput } from './types';

export async function markMessageRead(
  client: PoolClient,
  companyId: string,
  memberId: string,
  messageId: string,
  _input?: MessageReadInput
) {
  // 1. 쪽지 및 소속 스레드 확인
  const msgRes = await client.query(
    `SELECT m.id, m.thread_id, m.sender_id
     FROM app.message m
     WHERE m.id = $1::uuid AND m.company_id = $2::uuid`,
    [messageId, companyId]
  );

  if (msgRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '쪽지를 찾을 수 없습니다');
  }

  // 2. 본인 명의로만 읽음 처리 가능 (보안 격리)
  const readRes = await client.query(
    `INSERT INTO app.message_read (
       id, company_id, message_id, member_id, read_at
     ) VALUES (
       app.uuidv7(), $1::uuid, $2::uuid, $3::uuid, clock_timestamp()
     )
     ON CONFLICT (company_id, message_id, member_id)
     DO UPDATE SET read_at = clock_timestamp()
     RETURNING *`,
    [companyId, messageId, memberId]
  );

  return readRes.rows[0];
}
