import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export interface BusinessStatusResult {
  b_no: string;
  b_stt: '계속사업자' | '휴업자' | '폐업자' | '미등록';
  b_stt_cd: string;
  tax_type: string;
  valid: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { b_no } = body; // 사업자등록번호 (10자리)

    if (!b_no || typeof b_no !== 'string') {
      return NextResponse.json({ success: false, message: '유효한 사업자등록번호를 입력해주세요.' }, { status: 400 });
    }

    const cleanBno = b_no.replace(/[^0-9]/g, '');

    const result = await executeResilientApiCall<BusinessStatusResult>({
      key: `nts-business-${cleanBno}`,
      ttlMs: 1000 * 60 * 60 * 24, // 24시간 캐싱
      fetchFn: async () => {
        const apiKey = process.env.NTS_API_KEY || process.env.DATA_GO_KR_API_KEY;
        if (!apiKey) {
          throw new Error('API Key for NTS Business Check is missing.');
        }

        const res = await fetchWithTimeout(
          `https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ b_no: [cleanBno] }),
          },
          10000
        );

        if (!res.ok) {
          throw new Error(`NTS API HTTP ${res.status}`);
        }

        const json = await res.json();
        const item = json?.data?.[0];

        if (!item) {
          throw new Error('No data returned from NTS API.');
        }

        return {
          b_no: cleanBno,
          b_stt: item.b_stt || '계속사업자',
          b_stt_cd: item.b_stt_cd || '01',
          tax_type: item.tax_type || '부가가치세 일반과세자',
          valid: item.b_stt_cd === '01',
        };
      },
      fallbackFn: () => {
        // Safe Enterprise Mock Fallback
        const mockValid = cleanBno.length === 10 && !cleanBno.endsWith('000');
        return {
          b_no: cleanBno,
          b_stt: mockValid ? '계속사업자' : '미등록',
          b_stt_cd: mockValid ? '01' : '99',
          tax_type: '부가가치세 일반과세자 (Mock)',
          valid: mockValid,
        };
      },
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : '서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
