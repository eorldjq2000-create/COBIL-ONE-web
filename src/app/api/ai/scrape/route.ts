import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { scrapeWebToMarkdown } from '@/lib/ai/firecrawl';

function isBlockedUrl(urlString: string): { blocked: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return { blocked: true, reason: '유효하지 않은 URL 형식입니다.' };
  }

  // http: 또는 https: 가 아닌 스킴 거부 (file:, ftp:, gopher:, data: 등)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { blocked: true, reason: 'HTTP 및 HTTPS 프로토콜만 허용됩니다.' };
  }

  const hostname = parsed.hostname.toLowerCase();

  // localhost, 0.0.0.0, ::1, .local, .internal 거부
  if (
    hostname === 'localhost' ||
    hostname === '0.0.0.0' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { blocked: true, reason: '로컬 또는 내부 리소스 접근이 차단되었습니다.' };
  }

  // IPv4 파싱 및 사설/루프백/메타데이터 대역 검사
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1, 5).map(Number);
    if (octets.some(o => o > 255)) {
      return { blocked: true, reason: '유효하지 않은 IP 주소입니다.' };
    }
    const [o1, o2] = octets;

    // 127.0.0.0/8 (루프백)
    if (o1 === 127) {
      return { blocked: true, reason: '루프백 IP 접근이 차단되었습니다.' };
    }
    // 0.0.0.0/8
    if (o1 === 0) {
      return { blocked: true, reason: '유효하지 않은 대상 IP입니다.' };
    }
    // 10.0.0.0/8 (사설 대역)
    if (o1 === 10) {
      return { blocked: true, reason: '사설 IP 대역(10.0.0.0/8) 접근이 차단되었습니다.' };
    }
    // 172.16.0.0/12 (사설 대역: 172.16.0.0 ~ 172.31.255.255)
    if (o1 === 172 && o2 >= 16 && o2 <= 31) {
      return { blocked: true, reason: '사설 IP 대역(172.16.0.0/12) 접근이 차단되었습니다.' };
    }
    // 192.168.0.0/16 (사설 대역)
    if (o1 === 192 && o2 === 168) {
      return { blocked: true, reason: '사설 IP 대역(192.168.0.0/16) 접근이 차단되었습니다.' };
    }
    // 169.254.0.0/16 (링크 로컬 / 클라우드 메타데이터 169.254.169.254 등)
    if (o1 === 169 && o2 === 254) {
      return { blocked: true, reason: '메타데이터 및 링크 로컬 IP 접근이 차단되었습니다.' };
    }
  }

  // IPv6 루프백 및 사설/링크로컬 검사
  const cleanIpv6 = hostname.replace(/^\[|\]$/g, '');
  if (
    cleanIpv6 === '::1' ||
    cleanIpv6 === '::' ||
    cleanIpv6.startsWith('fe80:') ||
    cleanIpv6.startsWith('fc00:') ||
    cleanIpv6.startsWith('fd00:')
  ) {
    return { blocked: true, reason: '루프백 또는 사설 IPv6 접근이 차단되었습니다.' };
  }

  return { blocked: false };
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const body = await req.json();
    const { url } = body;

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'URL 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    const ssrfCheck = isBlockedUrl(url);
    if (ssrfCheck.blocked) {
      return NextResponse.json({ error: `비허용 URL 또는 사설 네트워크 접근이 차단되었습니다: ${ssrfCheck.reason}` }, { status: 400 });
    }

    const result = await scrapeWebToMarkdown(url);

    if (!result.success) {
      return NextResponse.json({
        success: false,
        error: result.error,
        fallbackMessage: 'Firecrawl 스크래핑 실패로 내장 기본 텍스트 파서 모드로 디스패치합니다.',
      }, { status: 422 });
    }

    return NextResponse.json({
      success: true,
      markdown: result.markdown,
    });
  } catch (err: any) {
    return apiError(err);
  }
}
