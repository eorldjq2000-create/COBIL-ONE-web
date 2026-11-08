import { maskPersonalInfo } from './mask';

/**
 * Sentry 이벤트 정화 함수 (서버 / 엣지 / 클라이언트 공용)
 * 요청 본문, 쿠키, Authorization, 이메일, IP, 주민번호 등 PII 원천 제거 및 마스킹
 */
export function sanitizeSentryEvent<T>(event: T): T {
  if (!event || typeof event !== 'object') return event;

  const cloned: any = { ...event };

  // 1. 요청(request) 정화: 본문, 쿠키, 인증 헤더 제거
  if (cloned.request && typeof cloned.request === 'object') {
    const req = { ...cloned.request };
    delete req.data;
    delete req.cookies;

    if (req.headers && typeof req.headers === 'object') {
      const headers = { ...req.headers };
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (
          lower === 'authorization' ||
          lower === 'cookie' ||
          lower === 'proxy-authorization' ||
          lower === 'x-api-key' ||
          lower === 'apikey' ||
          lower === 'service-key'
        ) {
          delete headers[key];
        }
      }
      req.headers = headers;
    }
    cloned.request = req;
  }

  // 2. 사용자(user) 정화: IP 및 이메일 제거
  if (cloned.user && typeof cloned.user === 'object') {
    const user = { ...cloned.user };
    delete user.ip_address;
    delete user.email;
    cloned.user = user;
  }

  // 3. 메시지 및 추가 정보(extra, breadcrumbs) PII 마스킹
  if (typeof cloned.message === 'string') {
    cloned.message = maskPersonalInfo(cloned.message).masked;
  }

  if (cloned.extra && typeof cloned.extra === 'object') {
    cloned.extra = maskPersonalInfo(cloned.extra).masked;
  }

  if (Array.isArray(cloned.breadcrumbs)) {
    cloned.breadcrumbs = cloned.breadcrumbs.map((b: any) => sanitizeSentryBreadcrumb(b));
  }

  return cloned as T;
}

/**
 * Sentry Breadcrumb 정화 함수
 */
export function sanitizeSentryBreadcrumb<T>(breadcrumb: T): T {
  if (!breadcrumb || typeof breadcrumb !== 'object') return breadcrumb;

  const cloned: any = { ...breadcrumb };

  if (typeof cloned.message === 'string') {
    cloned.message = maskPersonalInfo(cloned.message).masked;
  }

  if (cloned.data && typeof cloned.data === 'object') {
    const data = { ...cloned.data };
    if (data.headers && typeof data.headers === 'object') {
      const headers = { ...data.headers };
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (lower === 'authorization' || lower === 'cookie' || lower === 'apikey') {
          delete headers[key];
        }
      }
      data.headers = headers;
    }
    delete data.cookies;
    cloned.data = maskPersonalInfo(data).masked;
  }

  return cloned as T;
}

/**
 * Sentry 트랜잭션 이벤트 정화 함수
 */
export function sanitizeSentryTransaction<T>(transaction: T): T {
  return sanitizeSentryEvent(transaction);
}
