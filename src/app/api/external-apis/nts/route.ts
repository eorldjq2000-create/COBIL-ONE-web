import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { verifyUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rateLimit';

const NTS_BASE_URL = "https://api.odcloud.kr/api/nts-businessman/v1";

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const rateLimit = await checkRateLimit(`extapi_nts_${authResult.uid}`, 60, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
        { status: 429 }
      );
    }

    const SERVICE_KEY = process.env.NTS_API_KEY || process.env.DATA_GO_KR_API_KEY;
    if (!SERVICE_KEY) {
      return NextResponse.json({ error: "Missing NTS_API_KEY or DATA_GO_KR_API_KEY configuration." }, { status: 500 });
    }
    const body = await request.json();
    const { action = 'status', b_no, businesses } = body;

    if (action === 'status') {
      // 1. 사업자등록 상태조회 API
      const bizNumbers = Array.isArray(b_no) ? b_no : [b_no];
      const cleanNumbers = bizNumbers.map((num: string) => (num || '').replace(/[^0-9]/g, '')).filter(Boolean);

      if (cleanNumbers.length === 0) {
        return NextResponse.json({ error: '유효한 사업자등록번호가 필요합니다.' }, { status: 400 });
      }

      // data.go.kr URL 파라미터로 serviceKey 전송
      const url = `${NTS_BASE_URL}/status?serviceKey=${SERVICE_KEY}`;
      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ b_no: cleanNumbers })
      }, 10000);

      if (!response.ok) {
        const errText = await response.text();
        console.error('NTS Status API HTTP Error:', response.status, errText);
        return NextResponse.json({ error: `NTS API 오류 (${response.status})`, details: errText }, { status: response.status });
      }

      const data = await response.json();
      return NextResponse.json(data);
    } 
    
    if (action === 'validate') {
      // 2. 사업자등록정보 진위확인 API
      if (!businesses || !Array.isArray(businesses) || businesses.length === 0) {
        return NextResponse.json({ error: '진위확인을 위한 businesses 배열이 필요합니다.' }, { status: 400 });
      }

      const formattedBusinesses = businesses.map((b: any) => ({
        b_no: (b.b_no || '').replace(/[^0-9]/g, ''),
        start_dt: (b.start_dt || '').replace(/[^0-9]/g, ''),
        p_nm: b.p_nm || '',
        p_nm2: b.p_nm2 || '',
        b_nm: b.b_nm || '',
        corp_no: (b.corp_no || '').replace(/[^0-9]/g, ''),
        b_sector: b.b_sector || '',
        b_type: b.b_type || '',
        b_adr: b.b_adr || ''
      }));

      const url = `${NTS_BASE_URL}/validate?serviceKey=${SERVICE_KEY}`;
      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ businesses: formattedBusinesses })
      }, 10000);

      if (!response.ok) {
        const errText = await response.text();
        console.error('NTS Validate API HTTP Error:', response.status, errText);
        return NextResponse.json({ error: `NTS Validate API 오류 (${response.status})`, details: errText }, { status: response.status });
      }

      const data = await response.json();
      return NextResponse.json(data);
    }

    return NextResponse.json({ error: '유효하지 않은 action입니다. (status 또는 validate)' }, { status: 400 });

  } catch (error: any) {
    return apiError(error);
  }
}
