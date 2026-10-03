import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { SupportedCurrency, CurrencyRateSnapshot } from '@/types/multiCurrency';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(`pub_currency_snapshot_${getClientIp(req)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url);
    const currency = (searchParams.get('currency')?.toUpperCase() || 'USD') as SupportedCurrency;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);

    if (currency === 'KRW') {
      const krwSnapshot: CurrencyRateSnapshot = {
        currency: 'KRW',
        rate: 1,
        captured_at: now.toISOString(),
        source: '기준통화 (KRW)',
        base_currency: 'KRW',
      };
      return NextResponse.json({ success: true, snapshot: krwSnapshot });
    }

    const result = await executeResilientApiCall<Record<string, number>>({
      key: `live-exchange-snapshot-${dateStr}`,
      ttlMs: 1000 * 60 * 60 * 2, // 2시간 인메모리 캐싱
      fetchFn: async () => {
        const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', {}, 10000);
        if (!res.ok) throw new Error(`Exchange API HTTP ${res.status}`);
        const json = await res.json();
        const rates = json.rates || {};
        const krwPerUsd = rates.KRW || 1385.5;

        return {
          USD: Math.round(krwPerUsd * 10) / 10,
          EUR: Math.round((krwPerUsd / (rates.EUR || 0.92)) * 10) / 10,
          JPY: Math.round((krwPerUsd / (rates.JPY || 150.5)) * 100 * 10) / 10,
          CNY: Math.round((krwPerUsd / (rates.CNY || 7.22)) * 10) / 10,
          GBP: Math.round((krwPerUsd / (rates.GBP || 0.78)) * 10) / 10,
        };
      },
      fallbackFn: () => ({
        USD: 1385.5,
        EUR: 1502.1,
        JPY: 915.2,
        CNY: 191.4,
        GBP: 1780.0,
      }),
    });

    const ratesData = result.data || {};
    const rate = ratesData[currency] || 1385.5;

    const snapshot: CurrencyRateSnapshot = {
      currency,
      rate,
      captured_at: now.toISOString(),
      source: result.isFallback ? 'open.er-api.com (fallback)' : 'open.er-api.com (live)',
      base_currency: 'KRW',
    };

    return NextResponse.json({
      success: true,
      snapshot,
    });
  } catch (err: any) {
    return apiError(err, '환율 스냅샷 획득 실패', 500);
  }
}
