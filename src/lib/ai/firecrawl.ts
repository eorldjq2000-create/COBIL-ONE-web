export interface FirecrawlScrapeResult {
  success: boolean
  markdown?: string
  json?: Record<string, unknown>
  error?: string
}

/**
 * Firecrawl v2 AI 웹 스크래퍼 어댑터 (Onboarding SKILL.md 규격)
 * - V2 API (https://api.firecrawl.dev/v2/scrape) 호환
 * - FIRECRAWL_API_KEY 존재 시 Bearer 인증, 미존재 시 Keyless Free Tier 지원
 * - 10초 AbortSignal 타임아웃 & 안전 폴백 파이프라인 탑재
 */
export async function scrapeWebToMarkdown(url: string): Promise<FirecrawlScrapeResult> {
  const apiKey = process.env.FIRECRAWL_API_KEY
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`
  }

  try {
    const response = await fetch('https://api.firecrawl.dev/v2/scrape', {
      method: 'POST',
      headers,
      body: JSON.stringify({ url, formats: ['markdown'] }),
      signal: AbortSignal.timeout(10000), // 10초 타임아웃 방어
    })

    if (!response.ok) {
      // v2 실패 시 v1 레거시 엔드포인트 폴백 시도
      const v1Res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url, formats: ['markdown'] }),
        signal: AbortSignal.timeout(10000),
      })
      if (!v1Res.ok) {
        return { success: false, error: `HTTP_${response.status}` }
      }
      const v1Data = await v1Res.json()
      return { success: true, markdown: v1Data.data?.markdown }
    }

    const data = await response.json()
    return { success: true, markdown: data.data?.markdown || data.markdown }
  } catch (err) {
    console.error('[Firecrawl Scrape Failure]', err)
    return { success: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' }
  }
}

