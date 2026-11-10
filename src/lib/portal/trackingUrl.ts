import { OFFICIAL_TRACKING_URLS } from '@/components/common/parcel-tracking/types';

const CARRIER_MAP: Record<string, keyof typeof OFFICIAL_TRACKING_URLS> = {
  cj: 'cjlogistics',
  cj대한통운: 'cjlogistics',
  cj대한통운택배: 'cjlogistics',
  cj택배: 'cjlogistics',
  대한통운: 'cjlogistics',
  cjlogistics: 'cjlogistics',
  우체국: 'epost',
  우체국택배: 'epost',
  epost: 'epost',
  koreapost: 'epost',
  롯데: 'lotte',
  롯데택배: 'lotte',
  lotte: 'lotte',
  lotteglogis: 'lotte',
  lotteglobal: 'lotte',
  한진: 'hanjin',
  한진택배: 'hanjin',
  hanjin: 'hanjin',
  hanjinexpress: 'hanjin',
  로젠: 'logen',
  로젠택배: 'logen',
  logen: 'logen',
  logenexpress: 'logen',
  ilogen: 'logen',
  dhl: 'dhl',
  dhlexpress: 'dhl',
  fedex: 'fedex',
  fedexexpress: 'fedex',
  페덱스: 'fedex',
  // 표준 택배사 코드 (스윗트래커/국내 표준 연동 코드)
  '01': 'epost',
  '04': 'cjlogistics',
  '05': 'hanjin',
  '06': 'logen',
  '08': 'lotte',
};

const TRACKING_NUMBER_REGEX = /^[0-9A-Za-z-]{6,30}$/;

export function portalTrackingUrl(
  carrierName?: string | null,
  trackingNumber?: string | null
): string | undefined {
  if (!carrierName || !trackingNumber) {
    return undefined;
  }

  if (!TRACKING_NUMBER_REGEX.test(trackingNumber)) {
    return undefined;
  }

  const normalized = carrierName.trim().toLowerCase().replace(/[\s\-_]/g, '');
  const key = CARRIER_MAP[normalized];
  if (!key) {
    return undefined;
  }

  const generator = OFFICIAL_TRACKING_URLS[key];
  if (!generator) {
    return undefined;
  }

  return generator(trackingNumber);
}
