import type { VendorItemPriceContract } from '@/types/priceMaster';

// PGR135: price-rules 목록 행 → 발주 계약단가 비교 입력. 거래처 지정 규칙(party_id 있음)만 계약으로 보고,
// 통화는 소속 단가표(ACTIVE 만)의 currency_code 를 쓴다. 소속 단가표를 모르면 통화를 알 수 없어 뺀다.
// pg 는 date 열을 ISO 시각 문자열로 내보내므로 앞 10자(YYYY-MM-DD)만 쓴다.
// ponytail: 서버 시간대가 UTC 라는 전제(Vercel·Cloudflare). 서버를 KST 로 돌리면 pool 에 DATE 타입 파서를 둔다.
const day = (v: unknown): string => (v ? String(v).slice(0, 10) : '');

export function toVendorContracts(rules: any[], lists: any[]): VendorItemPriceContract[] {
  const currencyByList = new Map<string, string>();
  for (const l of lists || []) if (l && l.status === 'ACTIVE' && l.id) currencyByList.set(l.id, l.currency_code);
  return (rules || [])
    .filter((r) => r && r.party_id && currencyByList.has(r.price_list_id))
    .map((r) => ({
      id: r.id,
      item_id: r.item_id,
      item_name: '',
      vendor_id: r.party_id,
      vendor_name: '',
      contract_unit_price: Number(r.unit_price) || 0,
      currency: currencyByList.get(r.price_list_id) as VendorItemPriceContract['currency'],
      moq: Number(r.min_quantity) || 0,
      lead_time_days: 0,
      valid_from: day(r.valid_from),
      valid_to: day(r.valid_to),
      is_active: true,
    }));
}
