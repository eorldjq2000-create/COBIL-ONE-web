import { usePathname } from 'next/navigation';

/**
 * Next.js 다국어(i18n) 시스템에서 반환하는 /ko, /en, /zh-CN 등의
 * 언어 코드 접두사를 정규식으로 안전하게 제거하고 순수 라우팅 경로만 반환합니다.
 */
export function useNormalizedPathname() {
  const pathname = usePathname();
  if (!pathname) return '/';
  
  // 2자 언어 코드뿐만 아니라 zh-CN 등 하이픈 포함 다국어 파라미터까지 방어
  return pathname.replace(/^\/[a-zA-Z]{2}(?:-[a-zA-Z]{2,4})?(?:\/|$)/, '/').replace(/\/$/, '') || '/';
}
