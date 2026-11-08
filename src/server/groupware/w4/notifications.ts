import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { NotificationReadInput } from './types';

export async function readNotification(
  client: PoolClient,
  companyId: string,
  memberId: string,
  notificationId: string,
  input?: NotificationReadInput
) {
  const notiRes = await client.query(
    `SELECT id, recipient_member_id, action_url, is_read
     FROM app.notification_inbox
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [notificationId, companyId]
  );

  if (notiRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '알림을 찾을 수 없습니다');
  }

  const noti = notiRes.rows[0];

  // 1. 본인 수신 알림 검증 (타인 알림 읽음 차단)
  if (noti.recipient_member_id !== memberId) {
    throw new HttpError(403, 'FORBIDDEN', '본인에게 전달된 알림만 읽음 처리할 수 있습니다');
  }

  // 2. action_url 검증 (javascript: 및 외부 URL 우회 차단)
  const urlToCheck = input?.action_url ?? noti.action_url;
  if (urlToCheck) {
    const trimmed = urlToCheck.trim().toLowerCase();
    if (
      trimmed.startsWith('javascript:') ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('//') ||
      trimmed.includes('<script')
    ) {
      throw new HttpError(
        400,
        'BAD_REQUEST',
        '허용되지 않는 외부 또는 위험한 링크 경로입니다'
      );
    }
  }

  const updateRes = await client.query(
    `UPDATE app.notification_inbox
     SET is_read = true, read_at = clock_timestamp(), updated_at = clock_timestamp()
     WHERE id = $1::uuid AND company_id = $2::uuid
     RETURNING *`,
    [notificationId, companyId]
  );

  return updateRes.rows[0];
}
