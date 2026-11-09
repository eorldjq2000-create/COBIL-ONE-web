import type { PoolClient } from 'pg';
import type { AssignSeatInput, ReleaseSeatInput, SeatAssignmentRecord } from './types';
import { assignSeatInputSchema, releaseSeatInputSchema } from './schemas';
import { HttpError } from '@/server/http/errors';

export async function assignSeat(
  client: PoolClient,
  companyId: string,
  rawInput: AssignSeatInput
): Promise<SeatAssignmentRecord> {
  const input = assignSeatInputSchema.parse(rawInput);

  // 1. 구독 행 잠금(FOR UPDATE) 및 유효성 검증
  const subRes = await client.query(
    `SELECT s.id, s.status, s.plan_version_id
     FROM app.subscription s
     WHERE s.company_id = $1 AND s.id = $2 AND s.cancelled_at IS NULL
     FOR UPDATE`,
    [companyId, input.subscriptionId]
  );
  const sub = subRes.rows[0];
  if (!sub) {
    throw new HttpError(404, 'NOT_FOUND', '구독 정보를 찾을 수 없습니다');
  }
  if (!['ACTIVE', 'TRIAL'].includes(sub.status)) {
    throw new HttpError(409, 'INVALID_SUBSCRIPTION_STATUS', '활성 또는 체험 상태의 구독에만 좌석을 할당할 수 있습니다');
  }

  // 2. 동일 회사의 활성 멤버 검증
  const memberRes = await client.query(
    `SELECT m.id, m.status FROM app.member m
     WHERE m.company_id = $1 AND m.id = $2 AND m.cancelled_at IS NULL`,
    [companyId, input.memberId]
  );
  const member = memberRes.rows[0];
  if (!member || member.status !== 'ACTIVE') {
    throw new HttpError(400, 'INVALID_MEMBER', '유효한 활성 멤버가 아닙니다');
  }

  // 3. 이미 활성 좌석이 있는지 중복 검증
  const dupRes = await client.query(
    `SELECT id FROM app.seat_assignment
     WHERE company_id = $1 AND subscription_id = $2 AND member_id = $3
       AND cancelled_at IS NULL
       AND assigned_at <= clock_timestamp()
       AND (released_at IS NULL OR released_at > clock_timestamp())`,
    [companyId, input.subscriptionId, input.memberId]
  );
  if (dupRes.rows.length > 0) {
    throw new HttpError(409, 'SEAT_ALREADY_ASSIGNED', '해당 멤버는 이미 활성 좌석에 할당되어 있습니다');
  }

  // 4. 가용 좌석 한도(maxStaff) 산출
  let maxSeats = 0;
  const entRes = await client.query(
    `SELECT limit_value FROM app.entitlement
     WHERE company_id = $1 AND subscription_id = $2 AND feature_code = 'maxStaff'
       AND cancelled_at IS NULL AND valid_from <= clock_timestamp()
       AND (valid_to IS NULL OR valid_to > clock_timestamp())
     ORDER BY valid_from DESC LIMIT 1`,
    [companyId, input.subscriptionId]
  );
  if (entRes.rows.length > 0 && entRes.rows[0].limit_value !== null) {
    maxSeats = Number(entRes.rows[0].limit_value);
  } else {
    const planRes = await client.query(
      `SELECT features->'maxStaff' AS max_staff FROM app.plan_version
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, sub.plan_version_id]
    );
    maxSeats = Number(planRes.rows[0]?.max_staff ?? 0);
  }

  // 5. 현재 활성 좌석 수 계산
  const countRes = await client.query(
    `SELECT COUNT(*)::int AS cnt FROM app.seat_assignment
     WHERE company_id = $1 AND subscription_id = $2 AND cancelled_at IS NULL
       AND assigned_at <= clock_timestamp()
       AND (released_at IS NULL OR released_at > clock_timestamp())`,
    [companyId, input.subscriptionId]
  );
  const currentCount = Number(countRes.rows[0]?.cnt ?? 0);

  if (currentCount >= maxSeats) {
    throw new HttpError(409, 'SEAT_LIMIT_EXCEEDED', '가용 좌석 한도를 초과했습니다');
  }

  // 6. 신규 좌석 할당 삽입
  const insertRes = await client.query(
    `INSERT INTO app.seat_assignment (id, company_id, subscription_id, member_id, assigned_at)
     VALUES (app.uuidv7(), $1, $2, $3, clock_timestamp())
     RETURNING id, subscription_id, member_id, assigned_at::text, released_at::text`,
    [companyId, input.subscriptionId, input.memberId]
  );
  const row = insertRes.rows[0];

  return {
    id: row.id,
    subscriptionId: row.subscription_id,
    memberId: row.member_id,
    assignedAt: row.assigned_at,
    releasedAt: row.released_at,
    status: 'ACTIVE',
  };
}

export async function releaseSeat(
  client: PoolClient,
  companyId: string,
  rawInput: ReleaseSeatInput
): Promise<SeatAssignmentRecord> {
  const input = releaseSeatInputSchema.parse(rawInput);

  // 행 잠금
  const selectRes = await client.query(
    `SELECT id, subscription_id, member_id, assigned_at::text, released_at::text
     FROM app.seat_assignment
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL
     FOR UPDATE`,
    [companyId, input.seatAssignmentId]
  );
  const row = selectRes.rows[0];
  if (!row) {
    throw new HttpError(404, 'NOT_FOUND', '좌석 할당 정보를 찾을 수 없습니다');
  }

  // 이미 해제된 경우 멱등 수렴 (원래 결과 반환)
  if (row.released_at !== null) {
    return {
      id: row.id,
      subscriptionId: row.subscription_id,
      memberId: row.member_id,
      assignedAt: row.assigned_at,
      releasedAt: row.released_at,
      status: 'RELEASED',
    };
  }

  // 미해제 상태면 즉시 해제
  const updateRes = await client.query(
    `UPDATE app.seat_assignment
     SET released_at = clock_timestamp(), updated_at = clock_timestamp()
     WHERE company_id = $1 AND id = $2
     RETURNING id, subscription_id, member_id, assigned_at::text, released_at::text`,
    [companyId, input.seatAssignmentId]
  );
  const updated = updateRes.rows[0];

  return {
    id: updated.id,
    subscriptionId: updated.subscription_id,
    memberId: updated.member_id,
    assignedAt: updated.assigned_at,
    releasedAt: updated.released_at,
    status: 'RELEASED',
  };
}
