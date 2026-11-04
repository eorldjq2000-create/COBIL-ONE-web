import { RAW_CATEGORIES } from '../erpModules/categories';

export interface ClaimEntry {
  id: string;
  claimKey: string;
  evidencePaths: string[];
  description: string;
}

export const MODULE_COUNT = RAW_CATEGORIES.length;

export const CLAIMS: ClaimEntry[] = [
  {
    id: 'modules',
    claimKey: 'landing2.trust.modules',
    evidencePaths: ['src/data/erpModules/categories.ts'],
    description: 'ERP 모듈 및 카테고리 정의',
  },
  {
    id: 'mfa',
    claimKey: 'landing2.trust.mfa',
    evidencePaths: ['src/lib/api-auth.ts'],
    description: '2단계 인증(MFA) 서버 강제 검증',
  },
  {
    id: 'audit',
    claimKey: 'landing2.trust.audit',
    evidencePaths: ['src/utils/auditLogger.ts'],
    description: '해시체인 기반 변조 불가 감사 기록',
  },
  {
    id: 'isolation',
    claimKey: 'landing2.trust.isolation',
    evidencePaths: ['firestore.rules'],
    description: '본사 및 지점 간 데이터 격리 보안 규칙',
  },
  {
    id: 'backup',
    claimKey: 'landing2.trust.backup',
    evidencePaths: ['src/app/api/settings/backups/route.ts'],
    description: '매일 자동 백업 및 7일간 안전 보관',
  },
  {
    id: 'pwa',
    claimKey: 'landing2.trust.pwa',
    evidencePaths: ['public/sw.js', 'src/hooks/useOfflineSyncQueue.ts'],
    description: '오프라인 환경 지원 서비스 워커 및 동기화 큐',
  },
  {
    id: 'flow-quotation',
    claimKey: 'landing2.flow.step1_title',
    evidencePaths: ['src/app/[lang]/orders/quotations/components/QuotationForm.tsx'],
    description: '견적서 작성 및 관리 화면',
  },
  {
    id: 'flow-order',
    claimKey: 'landing2.flow.step2_title',
    evidencePaths: ['src/app/[lang]/orders/sales-orders/page.tsx'],
    description: '수주 등록 및 조회 화면',
  },
  {
    id: 'flow-shipment',
    claimKey: 'landing2.flow.step3_title',
    evidencePaths: ['src/app/[lang]/orders/shipments/page.tsx'],
    description: '출하 및 거래명세서 처리 화면',
  },
  {
    id: 'flow-tax-invoice',
    claimKey: 'landing2.flow.step4_title',
    evidencePaths: ['src/app/[lang]/finance/tax-finance/page.tsx'],
    description: '세금계산서 발행 및 대장 관리 화면',
  },
  {
    id: 'flow-journal',
    claimKey: 'landing2.flow.step5_title',
    evidencePaths: ['src/app/[lang]/finance/journal-entries/page.tsx'],
    description: '수금 전표 및 분개장 자동 반영 화면',
  },
  {
    id: 'tax-invoice-flag',
    claimKey: 'landing2.flow.step4_desc',
    evidencePaths: ['src/app/api/system/feature-toggles/route.ts'],
    description: '팝빌 및 국세청 연동 기능 토글 서버 라우트',
  },
];

export function getClaim(id: string): ClaimEntry | undefined {
  return CLAIMS.find((c) => c.id === id);
}
