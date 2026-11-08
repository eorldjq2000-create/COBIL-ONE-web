import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { MeetingActInput } from './types';

export async function actMeeting(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  meetingId: string,
  input: MeetingActInput
) {
  const meetingRes = await client.query(
    `SELECT id, status, minutes
     FROM app.meeting
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [meetingId, companyId]
  );

  if (meetingRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '회의를 찾을 수 없습니다');
  }

  const meeting = meetingRes.rows[0];

  if (input.action === 'START') {
    if (meeting.status !== 'SCHEDULED') {
      throw new HttpError(
        409,
        'CONFLICT',
        '예정된(SCHEDULED) 회의만 시작할 수 있습니다'
      );
    }
    const updateRes = await client.query(
      `UPDATE app.meeting
       SET status = 'IN_PROGRESS', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid
       RETURNING *`,
      [meetingId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'FINALIZE') {
    if (meeting.status !== 'IN_PROGRESS') {
      throw new HttpError(
        409,
        'CONFLICT',
        '진행 중(IN_PROGRESS)인 회의만 회의록을 확정하고 종료할 수 있습니다'
      );
    }
    const minutes = input.minutes ?? meeting.minutes;
    const updateRes = await client.query(
      `UPDATE app.meeting
       SET status = 'FINALIZED', minutes = $1, updated_at = clock_timestamp()
       WHERE id = $2::uuid AND company_id = $3::uuid
       RETURNING *`,
      [minutes, meetingId, companyId]
    );
    return updateRes.rows[0];
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 회의 작업입니다');
}
