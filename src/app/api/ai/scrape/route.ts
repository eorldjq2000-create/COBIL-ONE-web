import { NextRequest, NextResponse } from 'next/server'
import { scrapeWebToMarkdown } from '@/lib/ai/firecrawl'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { url } = body

    if (!url) {
      return NextResponse.json({ error: 'URL 파라미터가 누락되었습니다.' }, { status: 400 })
    }

    const result = await scrapeWebToMarkdown(url)

    if (!result.success) {
      return NextResponse.json({
        success: false,
        error: result.error,
        fallbackMessage: 'Firecrawl 스크래핑 실패로 내장 기본 텍스트 파서 모드로 디스패치합니다.',
      }, { status: 422 })
    }

    return NextResponse.json({
      success: true,
      markdown: result.markdown,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || '서버 오류' }, { status: 500 })
  }
}
