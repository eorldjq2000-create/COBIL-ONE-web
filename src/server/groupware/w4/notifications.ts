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

  // 2. action_url 검증 (자기 origin 동일 + 업무 경로 접두사만 허용, /\host 및 탭 낀 javascript: 거부)
  const urlToCheck = input?.action_url ?? noti.action_url;
  if (urlToCheck) {
    const raw = urlToCheck.trim();

    // 탭, 개행, 널바이트 등 제어문자 및 공백 제거 후 위험 스키마 검사 (탭 낀 java\tscript: 등)
    const sanitized = raw.replace(/[\u0000-\u001f\s]/g, '').toLowerCase();
    if (
      sanitized.includes('javascript:') ||
      sanitized.includes('data:') ||
      sanitized.includes('vbscript:') ||
      sanitized.includes('<script')
    ) {
      throw new HttpError(400, 'BAD_REQUEST', '위험한 스크립트 스키마는 허용되지 않습니다');
    }

    // /\host, //host, \ 등 비정상/우회 경로 검사
    if (raw.startsWith('/\\') || raw.startsWith('\\\\') || raw.startsWith('//') || raw.includes('\\')) {
      throw new HttpError(400, 'BAD_REQUEST', '비정상적인 URL 형식입니다');
    }

    // new URL(raw, 자기 origin)으로 풀어 origin 동일 및 업무 경로 접두사 검증
    const baseOrigin = 'http://localhost';
    let parsed: URL;
    try {
      parsed = new URL(raw, baseOrigin);
    } catch {
      throw new HttpError(400, 'BAD_REQUEST', '올바른 URL 형식이 아닙니다');
    }

    if (parsed.origin !== baseOrigin) {
      throw new HttpError(400, 'BAD_REQUEST', '외부 도메인 링크는 허용되지 않습니다');
    }

    // 허용 업무 경로 접두사 검증
    const ALLOWED_PREFIXES = [
      '/api/',
      '/groupware',
      '/projects',
      '/documents',
      '/rental',
      '/calendar',
      '/messages',
      '/tasks',
      '/helpdesk',
      '/dashboard',
      '/billing',
    ];
    const isAllowed = ALLOWED_PREFIXES.some((p) => parsed.pathname.startsWith(p));
    if (!isAllowed) {
      throw new HttpError(400, 'BAD_REQUEST', '허용되지 않는 업무 경로입니다');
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
