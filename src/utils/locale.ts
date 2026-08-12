export function getRouteLocale(lang: string): string {
  if (!lang) return 'ko'
  const upper = lang.toUpperCase()
  const map: Record<string, string> = { KO: 'ko', EN: 'en', JP: 'ja', ZH: 'zh', JA: 'ja' }
  return map[upper] || map[lang] || lang.toLowerCase() || 'ko'
}
