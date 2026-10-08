export type CarrierCode =
  | 'CJ'
  | 'HANJIN'
  | 'LOTTE'
  | 'EPOST'
  | 'LOGEN'
  | 'DHL'
  | 'FEDEX'
  | 'ETC';

export interface CarrierInfo {
  code: CarrierCode;
  name: string;
  aliases: readonly string[];
}

export const CARRIERS: readonly CarrierInfo[] = [
  {
    code: 'CJ',
    name: 'CJ대한통운',
    aliases: ['CJ대한통운', 'CJ', '대한통운', 'CJ택배', 'CJ GLS', 'cjdehan', 'cj'],
  },
  {
    code: 'HANJIN',
    name: '한진택배',
    aliases: ['한진택배', '한진', 'HANJIN', 'hanjin'],
  },
  {
    code: 'LOTTE',
    name: '롯데택배',
    aliases: ['롯데택배', '롯데', '현대택배', 'LOTTE', 'lotte'],
  },
  {
    code: 'EPOST',
    name: '우체국택배',
    aliases: ['우체국택배', '우체국', 'EPOST', 'epost'],
  },
  {
    code: 'LOGEN',
    name: '로젠택배',
    aliases: ['로젠택배', '로젠', 'LOGEN', 'logen'],
  },
  {
    code: 'DHL',
    name: 'DHL',
    aliases: ['DHL', 'dhl'],
  },
  {
    code: 'FEDEX',
    name: 'FedEx',
    aliases: ['FedEx', 'FEDEX', 'fedex', '페덱스'],
  },
  {
    code: 'ETC',
    name: '기타',
    aliases: ['기타', '기타택배', '직접배송', '화물', 'ETC', 'etc'],
  },
] as const;

export function getCarrierInfo(code: string | undefined | null): CarrierInfo {
  if (!code) {
    return CARRIERS[CARRIERS.length - 1];
  }
  const match = CARRIERS.find(c => c.code === code);
  return match ?? CARRIERS[CARRIERS.length - 1];
}

export function getCarrierName(code: string | undefined | null): string {
  return getCarrierInfo(code).name;
}

export function resolveCarrier(freeText: string | undefined | null): CarrierCode {
  if (!freeText || typeof freeText !== 'string') {
    return 'ETC';
  }
  const cleaned = freeText.trim();
  if (cleaned.length === 0) {
    return 'ETC';
  }

  const normalized = cleaned.replace(/\s+/g, '').toLowerCase();

  for (const carrier of CARRIERS) {
    if (carrier.code.toLowerCase() === normalized) {
      return carrier.code;
    }
    if (carrier.name.replace(/\s+/g, '').toLowerCase() === normalized) {
      return carrier.code;
    }
    for (const alias of carrier.aliases) {
      if (alias.replace(/\s+/g, '').toLowerCase() === normalized) {
        return carrier.code;
      }
    }
  }

  if (normalized.includes('cj') || normalized.includes('대한통운')) {
    return 'CJ';
  }
  if (normalized.includes('한진') || normalized.includes('hanjin')) {
    return 'HANJIN';
  }
  if (normalized.includes('롯데') || normalized.includes('lotte') || normalized.includes('현대택배')) {
    return 'LOTTE';
  }
  if (normalized.includes('우체국') || normalized.includes('epost')) {
    return 'EPOST';
  }
  if (normalized.includes('로젠') || normalized.includes('logen')) {
    return 'LOGEN';
  }
  if (normalized.includes('dhl')) {
    return 'DHL';
  }
  if (normalized.includes('fedex') || normalized.includes('페덱스')) {
    return 'FEDEX';
  }

  return 'ETC';
}
