import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

export const revalidate = 3600; // 1시간 캐싱

export interface AddressItem {
  zipNo: string;
  roadAddr: string;
  jibunAddr: string;
  bdNm?: string;
}

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(`pub_address_${getClientIp(req)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url);
    const keyword = searchParams.get('keyword');

    if (!keyword || keyword.trim().length < 2) {
      return NextResponse.json({ success: false, message: '검색어를 2자 이상 입력해주세요.' }, { status: 400 });
    }

    const cleanKeyword = keyword.trim();

    const result = await executeResilientApiCall<AddressItem[]>({
      key: `juso-address-${cleanKeyword}`,
      ttlMs: 1000 * 60 * 60 * 24 * 7, // 7일 캐싱
      fetchFn: async () => {
        const apiKey = process.env.JUSO_API_KEY || process.env.DATA_GO_KR_API_KEY;
        if (!apiKey) {
          throw new Error('API Key for Address search is missing.');
        }

        const res = await fetchWithTimeout(
          `https://business.juso.go.kr/addrlink/addrLinkApi.do?confmKey=${encodeURIComponent(
            apiKey
          )}&currentPage=1&countPerPage=10&keyword=${encodeURIComponent(cleanKeyword)}&resultType=json`,
          {},
          10000
        );

        if (!res.ok) {
          throw new Error(`Juso HTTP ${res.status}`);
        }

        const json = await res.json();
        const jusoList = json?.results?.juso;

        if (!jusoList || !Array.isArray(jusoList)) {
          return [];
        }

        return jusoList.map((item: { zipNo: string; roadAddr: string; jibunAddr: string; bdNm?: string }) => ({
          zipNo: item.zipNo,
          roadAddr: item.roadAddr,
          jibunAddr: item.jibunAddr,
          bdNm: item.bdNm || '',
        }));
      },
      fallbackFn: () => {
        // Safe Mock Address Fallback
        return [
          {
            zipNo: '06164',
            roadAddr: `서울특별시 강남구 테헤란로 123 (${cleanKeyword} 관련 mock 주소)`,
            jibunAddr: '서울특별시 강남구 삼성동 157-3',
            bdNm: '코빌원 타워',
          },
        ];
      },
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return apiError(err);
  }
}
