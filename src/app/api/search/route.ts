import { NextRequest, NextResponse } from "next/server"
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(`pub_search_${getClientIp(req)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url)
    const q = searchParams.get("q")
    if (!q || !q.trim()) {
      return NextResponse.json({ success: true, results: [] })
    }

    // DuckDuckGo HTML Lite 검색 채널 fetch (안정적이고 빠른 RAG 전용)
    const res = await fetchWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q.trim())}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    }, 10000)

    if (!res.ok) {
      console.warn("DuckDuckGo fetch failed, status:", res.status)
      return NextResponse.json({ success: false, results: [] })
    }

    const html = await res.text()
    
    // result__snippet 클래스 안의 요약 내용 파싱 및 HTML 태그 디코딩 정화
    const snippets: string[] = []
    const regex = /<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g
    let match
    let count = 0

    while ((match = regex.exec(html)) !== null && count < 4) {
      const text = match[1]
        .replace(/<[^>]*>/g, "") // HTML 태그 완전 정화
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#x27;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim()
      
      if (text) {
        snippets.push(text)
        count++
      }
    }

    return NextResponse.json({ success: true, results: snippets })
  } catch (e: any) {
    console.error("Search API Error:", e);
    return NextResponse.json({ success: false, error: "Failed to search" }, { status: 500 });
  }
}
