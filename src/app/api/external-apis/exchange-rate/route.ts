import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

export const revalidate = 3600; // 1시간 캐싱

export interface ExchangeRateItem {
  currency: string;
  rate: number;
  name: string;
  updated_at: string;
}

export interface ExchangeRatesData {
  baseCurrency: string;
  rates: Record<string, ExchangeRateItem>;
  date: string;
}

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(`pub_exchange_rate_${getClientIp(req)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url);
    const dateStr = searchParams.get('date') || new Date().toISOString().slice(0, 10);

    const result = await executeResilientApiCall<ExchangeRatesData>({
      key: `live-exchange-${dateStr}`,
      ttlMs: 1000 * 60 * 60 * 2, // 2시간 캐싱
      fetchFn: async () => {
        // 1. 키 필요 없는 실시간 오픈 글로벌 환율 API 호출
        const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', {}, 10000);
        
        if (!res.ok) {
          throw new Error(`Open Exchange Rates HTTP ${res.status}`);
        }

        const json = await res.json();
        const usdRates = json.rates || {};
        const krwPerUsd = usdRates.KRW || 1385.5;

        // KRW 기준 역산 및 주요 통화 파싱
        const eurPerUsd = usdRates.EUR || 0.92;
        const jpyPerUsd = usdRates.JPY || 150.5;
        const cnyPerUsd = usdRates.CNY || 7.22;

        const eurRate = Math.round((krwPerUsd / eurPerUsd) * 10) / 10;
        const jpyRate = Math.round((krwPerUsd / jpyPerUsd) * 100 * 10) / 10; // 100엔 기준
        const cnyRate = Math.round((krwPerUsd / cnyPerUsd) * 10) / 10;

        return {
          baseCurrency: 'KRW',
          rates: {
            USD: { currency: 'USD', rate: Math.round(krwPerUsd * 10) / 10, name: '미국 달러 (실시간)', updated_at: dateStr },
            EUR: { currency: 'EUR', rate: eurRate, name: '유로 (실시간)', updated_at: dateStr },
            JPY: { currency: 'JPY', rate: jpyRate, name: '일본 100엔 (실시간)', updated_at: dateStr },
            CNY: { currency: 'CNY', rate: cnyRate, name: '중국 위안화 (실시간)', updated_at: dateStr },
          },
          date: dateStr,
        };
      },
      fallbackFn: () => {
        return {
          baseCurrency: 'KRW',
          rates: {
            USD: { currency: 'USD', rate: 1385.5, name: '미국 달러 (기준)', updated_at: dateStr },
            EUR: { currency: 'EUR', rate: 1502.1, name: '유로 (기준)', updated_at: dateStr },
            JPY: { currency: 'JPY', rate: 915.2, name: '일본 100엔 (기준)', updated_at: searchParams.get('date') || '' },
            CNY: { currency: 'CNY', rate: 191.4, name: '중국 위안화 (기준)', updated_at: searchParams.get('date') || '' },
          },
          date: dateStr,
        };
      },
    });

    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
      },
    });
  } catch (err: any) {
    return apiError(err);
  }
}
