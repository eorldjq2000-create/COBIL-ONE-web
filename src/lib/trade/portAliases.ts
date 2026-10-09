/**
 * UN/LOCODE Port Aliases & Normalization
 * Pure functions: No I/O, no DB, no Date/ENV access.
 */

export type PortStatus = 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';

export interface PortNormalizationResult {
  status: PortStatus;
  code?: string;
  original: string;
  reason?: string;
}

// Canonical UN/LOCODE format: 2 country letters + 3 location letters/digits (2-9)
const UN_LOCODE_REGEX = /^[A-Z]{2}[A-Z2-9]{3}$/;

export const PORT_ALIASES: Record<string, string> = {
  // Korea
  'BUSAN': 'KRPUS',
  'PUSAN': 'KRPUS',
  'BUSAN, KOREA': 'KRPUS',
  'PUSAN, KOREA': 'KRPUS',
  'BUSAN PORT': 'KRPUS',
  'INCHEON': 'KRINC',
  'INCHON': 'KRINC',
  'JINCHON': 'KRINC',
  'INCHEON, KOREA': 'KRINC',
  'GWANGYANG': 'KRKAN',
  'KWANGYANG': 'KRKAN',
  'PYEONGTAEK': 'KRPTK',
  'PYONGTAEK': 'KRPTK',
  'ULSAN': 'KRUSN',
  'POHANG': 'KRKPO',
  // China
  'SHANGHAI': 'CNSHA',
  'SHANGHAI, CHINA': 'CNSHA',
  'SHANGHAI PORT': 'CNSHA',
  'NINGBO': 'CNNGB',
  'NINGBO, CHINA': 'CNNGB',
  'QINGDAO': 'CNTAO',
  'TSINGTAO': 'CNTAO',
  'SHENZHEN': 'CNSZX',
  'SHEKOU': 'CNSZX',
  'YANTIAN': 'CNSZX',
  'GUANGZHOU': 'CNCAN',
  'CANTON': 'CNCAN',
  'TIANJIN': 'CNTXG',
  'XINGANG': 'CNTXG',
  'XIAMEN': 'CNXMN',
  'DALIAN': 'CNDLC',
  'HONG KONG': 'HKHKG',
  'HONGKONG': 'HKHKG',
  // Japan & Asia
  'SINGAPORE': 'SGSIN',
  'SINGAPORE PORT': 'SGSIN',
  'TOKYO': 'JPTYO',
  'TOKYO, JAPAN': 'JPTYO',
  'YOKOHAMA': 'JPYOK',
  'OSAKA': 'JPOSA',
  'KOBE': 'JPUKB',
  'NAGOYA': 'JPNGO',
  'KAOHSIUNG': 'TWKHH',
  'KEELUNG': 'TWKEL',
  'TAICHUNG': 'TWTXG',
  'HO CHI MINH': 'VNSGN',
  'HOCHIMINH': 'VNSGN',
  'SAIGON': 'VNSGN',
  'HAIPHONG': 'VNHPH',
  'BANGKOK': 'THBKK',
  'LAEM CHABANG': 'THLCH',
  'PORT KLANG': 'MYPKG',
  'MANILA': 'PHMNL',
  'JAKARTA': 'IDJKT',
  // Americas & Europe
  'LOS ANGELES': 'USLAX',
  'LA': 'USLAX',
  'PORT OF LOS ANGELES': 'USLAX',
  'LONG BEACH': 'USLGB',
  'NEW YORK': 'USNYC',
  'NEW YORK, NY': 'USNYC',
  'SEATTLE': 'USSEA',
  'ROTTERDAM': 'NLRTM',
  'ROTTERDAM, NETHERLANDS': 'NLRTM',
  'HAMBURG': 'DEHAM',
  'HAMBURG, GERMANY': 'DEHAM',
  'ANTWERP': 'BEANR',
  'DUBAI': 'AEJEA',
  'JEBEL ALI': 'AEJEA',
};

export function normalizePort(raw: unknown): PortNormalizationResult {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { status: 'FAILED_CHECK', original: String(raw ?? ''), reason: 'EMPTY_PORT' };
  }

  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();

  // 1. Check alias map with normalized uppercase string FIRST
  const cleanKey = upper.replace(/\s+/g, ' ').replace(/[;.]/g, '');
  if (PORT_ALIASES[cleanKey]) {
    return { status: 'OK', code: PORT_ALIASES[cleanKey], original: trimmed };
  }

  // Check alias map before comma if contains country/state (e.g., "Busan, Korea" -> "BUSAN")
  const commaIdx = cleanKey.indexOf(',');
  if (commaIdx > 0) {
    const cityPart = cleanKey.slice(0, commaIdx).trim();
    if (PORT_ALIASES[cityPart]) {
      return { status: 'OK', code: PORT_ALIASES[cityPart], original: trimmed };
    }
  }

  // 2. Direct match with UN/LOCODE standard format (e.g. KRPUS, USLAX)
  if (UN_LOCODE_REGEX.test(upper)) {
    return { status: 'OK', code: upper, original: trimmed };
  }

  // 3. If it looks like a code attempt (single token, alphanumeric) but fails 5-char UN/LOCODE rule
  // E.g. "KRP", "KRPUS1", "12345", "KR-PUS" -> FAILED_CHECK
  const isCodeAttempt = /^[A-Za-z0-9_-]+$/.test(trimmed) && trimmed.length <= 8 && !trimmed.includes(' ');
  if (isCodeAttempt && !UN_LOCODE_REGEX.test(upper)) {
    return { status: 'FAILED_CHECK', original: trimmed, reason: 'INVALID_UN_LOCODE_FORMAT' };
  }

  // 4. Name is not in alias table -> UNCERTAIN
  return { status: 'UNCERTAIN', original: trimmed, reason: 'PORT_NOT_IN_ALIAS_MAP' };
}
