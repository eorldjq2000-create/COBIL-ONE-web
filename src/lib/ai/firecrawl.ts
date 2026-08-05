export interface FirecrawlScrapeResult {
  success: boolean
  markdown?: string
  json?: Record<string, unknown>
  error?: string
}

/**
 * Firecrawl AI 웹 스크래퍼 어댑터
 * - Vercel 서버리스 번들 무겁게 만드는 Puppeteer 바이너리 전면 대체
 * - 10초 AbortSignal 타임아웃 & Try-Catch 예외 폴백 탑재
 */
export async function scrapeWebToMarkdown(url: string): Promise<FirecrawlScrapeResult> {
  const apiKey = process.env.FIRECRAWL_API_KEY
  if (!apiKey) {
    console.warn('[Firecrawl Bypass] FIRECRAWL_API_KEY 미설정. 기본 텍스트 폴백 모드로 동작합니다.')
    return { success: false, error: 'FIRECRAWL_API_KEY_MISSING' }
  }

  try {
    const response = await fetch('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ url, formats: ['markdown'] }),
      signal: AbortSignal.timeout(10000), // 10초 타임아웃 방어
    })

    if (!response.ok) {
      return { success: false, error: `HTTP_${response.status}` }
    }

    const data = await response.json()
    return { success: true, markdown: data.data?.markdown }
  } catch (err) {
    console.error('[Firecrawl Scrape Failure]', err)
    return { success: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' }
  }
}
