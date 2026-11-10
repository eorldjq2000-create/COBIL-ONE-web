import { LEGAL_CONFIG } from '@/config/legal';

const configured = LEGAL_CONFIG.textOverrides;
// 기존 한국어·번역 사전의 표시 토큰이다. 판매자 값의 원본은 legal.ts에만 둔다.
const replacements = new Map<string, string | undefined>([
  ['코빌(COBIL)', configured.companyName],
  ['COBIL', configured.companyName],
  ['코빌원(COBIL-ONE)', configured.serviceName],
  ['COBIL-ONE', configured.serviceName],
  ['코빌원', configured.serviceShortName],
  ['Coville One', configured.serviceShortName],
  ['コビルワン', configured.serviceShortName],
  ['010-9275-9991', configured.phone],
  ['eorldjq2000@gmail.com', configured.email],
  ['평일 10시~17시', configured.operatingHours],
  ['Weekdays 10:00 - 17:00', configured.operatingHours],
  ['平日10時～17時', configured.operatingHours],
  ['平日 10:00 - 17:00', configured.operatingHours],
]);
const pattern = new RegExp([...replacements.keys()]
  .sort((left, right) => right.length - left.length)
  .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');

/** 한 번의 콜백 치환으로 설정값 안의 $, HTML, 기존 브랜드를 재해석하지 않는다. */
export function withLegalSeller(translated: string): string {
  return translated.replace(pattern, (matched) => replacements.get(matched) ?? matched);
}
