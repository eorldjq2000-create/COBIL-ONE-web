import { useRouter, useParams, usePathname } from 'next/navigation';
import { useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

/**
 * A custom router hook that automatically prepends the current locale 
 * to navigation paths to prevent hard reloads caused by middleware redirects.
 */
export function useLocalizedRouter() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  
  // Try to get lang from URL params first, fallback to context or 'ko'
  const urlLang = params?.lang as string;
  const contextLang = useLanguage?.()?.lang;
  const currentLang = urlLang || contextLang || 'ko';

  const localizedPush = useCallback((url: string, options?: any) => {
    if (url.startsWith('/') && !url.startsWith(`/${currentLang}`)) {
      return router.push(`/${currentLang}${url}`, options);
    }
    return router.push(url, options);
  }, [router, currentLang]);

  const localizedReplace = useCallback((url: string, options?: any) => {
    if (url.startsWith('/') && !url.startsWith(`/${currentLang}`)) {
      return router.replace(`/${currentLang}${url}`, options);
    }
    return router.replace(url, options);
  }, [router, currentLang]);

  return {
    ...router,
    push: localizedPush,
    replace: localizedReplace,
  };
}
