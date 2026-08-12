"use client"

import { useRouter as useNextRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import { getRouteLocale } from "@/utils/locale"

const SUPPORTED_LANGS = ['ko', 'en', 'ja', 'zh']

export function useLocalizedRouter() {
  const router = useNextRouter()
  const { lang } = useLanguage()

  const isAlreadyLocalized = (path: string) => {
    return SUPPORTED_LANGS.some((l) => path.startsWith(`/${l}/`) || path === `/${l}`)
  }

  const push = (href: string, options?: any) => {
    if (isAlreadyLocalized(href)) {
      router.push(href, options)
    } else {
      // Ensure href starts with /
      const cleanHref = href.startsWith('/') ? href : `/${href}`
      router.push(`/${getRouteLocale(lang)}${cleanHref}`, options)
    }
  }

  const replace = (href: string, options?: any) => {
    if (isAlreadyLocalized(href)) {
      router.replace(href, options)
    } else {
      const cleanHref = href.startsWith('/') ? href : `/${href}`
      router.replace(`/${getRouteLocale(lang)}${cleanHref}`, options)
    }
  }

  return {
    ...router,
    push,
    replace
  }
}
