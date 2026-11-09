import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { CalendarParticipantInput } from './types';

export async function manageCalendarParticipant(
  client: PoolClient,
  companyId: string,
  _callerMemberId: string,
  eventId: string,
  input: CalendarParticipantInput
) {
  // 1. 부모 일정 조회 및 잠금
  const eventRes = await client.query(
    `SELECT id, organizer_id, status
     FROM app.calendar_event
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [eventId, companyId]
  );

  if (eventRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '일정을 찾을 수 없습니다');
  }

  const event = eventRes.rows[0];
  if (event.status === 'CANCELLED') {
    throw new HttpError(
      409,
      'CONFLICT',
      '취소된 일정에는 참석자를 추가하거나 변경할 수 없습니다'
    );
  }

  // 2. 대상 멤버 회사 소속 검증
  const memberRes = await client.query(
    `SELECT id FROM app.member
     WHERE id = $1::uuid AND company_id = $2::uuid`,
    [input.member_id, companyId]
  );

  if (memberRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '해당 회사의 구성원을 찾을 수 없습니다');
  }

  // 3. 참석자 추가 또는 응답 갱신 (Upsert)
  const response = input.response ?? 'NEEDS_ACTION';
  const participantRes = await client.query(
    `INSERT INTO app.calendar_participant (
       id, company_id, calendar_event_id, member_id, response
     ) VALUES (
       app.uuidv7(), $1::uuid, $2::uuid, $3::uuid, $4
     )
     ON CONFLICT (company_id, calendar_event_id, member_id)
     DO UPDATE SET response = EXCLUDED.response
     RETURNING *`,
    [companyId, eventId, input.member_id, response]
  );

  return participantRes.rows[0];
}
