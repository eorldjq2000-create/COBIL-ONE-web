import { NextRequest, NextResponse } from "next/server";
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';
import { verifyUser } from '@/lib/api-auth';
import { maskSensitiveText } from '@/lib/security/maskSensitiveText';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.uid) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    // 레이트리밋: IP 키 (pub_search_{ip}) 및 UID 키 (pub_search_uid_{uid}) 병행 (각 60회/분)
    const ipRateLimit = await checkRateLimit(`pub_search_${getClientIp(req)}`, 60, 60);
    if (!ipRateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const uidRateLimit = await checkRateLimit(`pub_search_uid_${authResult.uid}`, 60, 60);
    if (!uidRateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q");
    if (!q || !q.trim()) {
      return NextResponse.json({ success: true, results: [] });
    }

    // 민감정보 마스킹 (주민등록번호, 카드번호, 계좌번호 차단).
    // 주의: maskSensitiveText는 주민/카드/계좌만 가리며, 이메일 주소 마스킹은 지원하지 않음.
    const maskedQuery = maskSensitiveText(q.trim());

    // DuckDuckGo HTML Lite 검색 채널 fetch (안정적이고 빠른 RAG 전용)
    const res = await fetchWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(maskedQuery)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    }, 10000);

    if (!res.ok) {
      console.warn("DuckDuckGo fetch failed, status:", res.status);
      return NextResponse.json({ success: false, results: [] });
    }

    const html = await res.text();
    
    // result__snippet 클래스 안의 요약 내용 파싱 및 HTML 태그 디코딩 정화
    const snippets: string[] = [];
    const regex = /<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    let match;
    let count = 0;

    while ((match = regex.exec(html)) !== null && count < 4) {
      const text = match[1]
        .replace(/<[^>]*>/g, "") // HTML 태그 완전 정화
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#x27;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
      
      if (text) {
        snippets.push(text);
        count++;
      }
    }

    return NextResponse.json({ success: true, results: snippets });
  } catch (e: any) {
    console.error("Search API Error:", e);
    return NextResponse.json({ success: false, error: "Failed to search" }, { status: 500 });
  }
}
