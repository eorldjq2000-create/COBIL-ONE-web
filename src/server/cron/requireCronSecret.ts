import crypto from 'node:crypto';
import { HttpError } from '../http/errors';

/**
 * Cron API 요청에 대한 x-cron-secret 헤더 인증 가드
 * CRON_SECRET 환경변수가 없으면 500 CRON_NOT_CONFIGURED 에러를 발생시킵니다.
 * 헤더가 누락되었거나 일치하지 않으면 401 UNAUTHORIZED 에러를 발생시킵니다.
 */
export function requireCronSecret(req: Request): void {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    throw new HttpError(
      500,
      'CRON_NOT_CONFIGURED',
      'CRON_SECRET 환경변수가 설정되지 않았습니다'
    );
  }

  const headerSecret = req.headers.get('x-cron-secret');
  if (!headerSecret) {
    throw new HttpError(
      401,
      'UNAUTHORIZED',
      'x-cron-secret 헤더가 누락되었습니다'
    );
  }

  const expectedBuf = Buffer.from(expectedSecret);
  const headerBuf = Buffer.from(headerSecret);

  if (expectedBuf.length !== headerBuf.length) {
    throw new HttpError(
      401,
      'UNAUTHORIZED',
      '유효하지 않은 cron 시크릿입니다'
    );
  }

  const matched = crypto.timingSafeEqual(expectedBuf, headerBuf);
  if (!matched) {
    throw new HttpError(
      401,
      'UNAUTHORIZED',
      '유효하지 않은 cron 시크릿입니다'
    );
  }
}
