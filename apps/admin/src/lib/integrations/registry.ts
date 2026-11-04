export type IntegrationSectionKey =
  | 'tax_invoice'
  | 'codef'
  | 'edi_relay'
  | 'trade_doc'
  | 'ai'
  | 'auto_report'
  | 'translation'
  | 'weather'
  | 'logistics'
  | 'kill_switches'
  | 'feature_flags';

export interface IntegrationKeyMeta {
  key: string;
  label: string;
  secret: boolean;
  storage: {
    collection: string;
    doc: string;
    field: string;
    scope?: 'global' | 'company';
  };
  customerReadPath: string;
  specDiffNote?: string;
}

export interface IntegrationSectionMeta {
  section: IntegrationSectionKey;
  title: string;
  description: string;
  keys: IntegrationKeyMeta[];
}

export function maskSecret(value: unknown): { set: boolean; last4?: string } {
  if (value === undefined || value === null || value === '') {
    return { set: false };
  }
  if (typeof value === 'object' && (value as any).__masked) {
    return { set: Boolean((value as any).hasValue), last4: (value as any).last4 };
  }
  const str = String(value).trim();
  if (str.length === 0) return { set: false };
  return { set: true, last4: str.slice(-4) };
}

export const INTEGRATION_SECTIONS: Record<IntegrationSectionKey, IntegrationSectionMeta> = {
  tax_invoice: {
    section: 'tax_invoice',
    title: '세금계산서 (팝빌)',
    description: '홈택스 전자세금계산서 및 현금영수증 발행/조회',
    keys: [
      { key: 'popbill_id', label: '링크아이디', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'popbill_id' }, customerReadPath: 'src/lib/finance/taxInvoice/providerFactory.server.ts:51' },
      { key: 'popbill_auth_key_enc', label: '시크릿키', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'popbill_auth_key_enc' }, customerReadPath: 'src/lib/finance/taxInvoice/providerFactory.server.ts:53' },
      { key: 'popbill_mode', label: '연동 모드 (test/live)', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'popbill_mode' }, customerReadPath: 'src/lib/finance/taxInvoice/providerFactory.server.ts:57' },
      { key: 'popbill_webhook_enabled', label: '웹훅 켜기', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'popbill_webhook_enabled' }, customerReadPath: 'apps/admin/src/app/api/admin/popbill/webhook-enabled/route.ts' },
      { key: 'popbill_webhook_token_hash', label: '웹훅 토큰', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'popbill_webhook_token_hash' }, customerReadPath: 'apps/admin/src/app/api/admin/popbill/webhook-token/rotate/route.ts' },
    ],
  },
  codef: {
    section: 'codef',
    title: '카드·은행 (CODEF)',
    description: '법인카드 승인내역 및 은행 계좌 거래내역 스크래핑',
    keys: [
      { key: 'codef_card_client_id', label: '카드 Client ID', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_card_client_id' }, customerReadPath: 'src/lib/codef/codefConfig.ts:31' },
      { key: 'codef_card_client_secret', label: '카드 Client Secret', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_card_client_secret' }, customerReadPath: 'src/lib/codef/codefConfig.ts:32' },
      { key: 'codef_public_key', label: '공개키 (RSA)', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_public_key' }, customerReadPath: 'src/lib/codef/codefConfig.ts:38' },
      { key: 'codef_env', label: '환경 (sandbox/demo/production)', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_env' }, customerReadPath: 'src/lib/codef/codefConfig.ts:22' },
      { key: 'codef_card_daily_sync_limit', label: '일일 수집 한도', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_card_daily_sync_limit' }, customerReadPath: 'src/lib/codef/codefConfig.ts:47' },
      { key: 'codef_bank_client_id', label: '은행 Client ID', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_bank_client_id' }, customerReadPath: 'apps/admin/src/hooks/useSystemApi.ts:179' },
      { key: 'codef_bank_client_secret', label: '은행 Client Secret', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'codef_bank_client_secret' }, customerReadPath: 'apps/admin/src/hooks/useSystemApi.ts:180' },
      { key: 'card_enabled', label: '카드 수집 활성화', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'card_enabled' }, customerReadPath: 'apps/admin/src/hooks/useSystemApi.ts:175' },
      { key: 'bank_enabled', label: '은행 수집 활성화', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'bank_enabled' }, customerReadPath: 'apps/admin/src/hooks/useSystemApi.ts:178' },
    ],
  },
  edi_relay: {
    section: 'edi_relay',
    title: 'EDI 중계',
    description: '협력사/유통사 간 SFTP 전문 중계 통신',
    keys: [
      { key: 'edi_relay_enabled', label: 'EDI 중계 켜기', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'edi_relay_enabled' }, customerReadPath: 'src/services/scm/edi/outboundSend.ts:81' },
      { key: 'edi_relay_url', label: '중계 서버 URL', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'edi_relay_url' }, customerReadPath: 'src/services/scm/edi/outboundSend.ts:96' },
      { key: 'edi_relay_hmac_secret', label: 'HMAC 서명 시크릿', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'edi_relay_hmac_secret' }, customerReadPath: 'src/services/scm/edi/outboundSend.ts:97' },
      { key: 'edi_relay_allowed_hosts', label: '허용 호스트 목록', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'edi_relay_allowed_hosts' }, customerReadPath: 'src/services/scm/edi/outboundSend.ts:98' },
    ],
  },
  trade_doc: {
    section: 'trade_doc',
    title: '무역서류',
    description: '무역 서류(BL, Invoice 등) 자동 처리 및 파일럿 제어',
    keys: [
      { key: 'isTradeDocReady', label: '무역서류 전역 준비 (isTradeDocReady)', secret: false, storage: { collection: 'SystemSettings', doc: 'FeatureFlags', field: 'isTradeDocReady', scope: 'global' }, customerReadPath: 'src/lib/trade/tradeAccess.ts:57', specDiffNote: 'SPEC §1 표는 system_config/global_apis로 적혀 있으나 고객앱 실코드는 SystemSettings/FeatureFlags를 조회함' },
      { key: 'tradeDocPilot', label: '무역서류 회사별 파일럿 (tradeDocPilot)', secret: false, storage: { collection: 'Companies', doc: '{cc}/Settings/FeatureFlags', field: 'tradeDocPilot', scope: 'company' }, customerReadPath: 'src/lib/trade/tradeAccess.ts:66', specDiffNote: 'SPEC §1 표는 Companies/{cc}로 적혀 있으나 고객앱 실코드는 Companies/{cc}/Settings/FeatureFlags를 조회함' },
    ],
  },
  ai: {
    section: 'ai',
    title: 'AI 및 OCR',
    description: 'Gemini, OpenAI, Upstage 다중 LLM 및 문서/명함 OCR',
    keys: [
      { key: 'gemini_enabled', label: 'Gemini 활성화', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'gemini_enabled' }, customerReadPath: 'src/lib/geminiKeys.ts:22' },
      { key: 'gemini_key', label: 'Gemini API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'gemini_key' }, customerReadPath: 'src/lib/geminiKeys.ts:29' },
      { key: 'openai_key', label: 'OpenAI API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'openai_key' }, customerReadPath: 'src/app/api/crm/ocr/business-card/cardOcrEngine.ts:25' },
      { key: 'upstage_key', label: 'Upstage API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'upstage_key' }, customerReadPath: 'src/app/api/crm/ocr/business-card/cardOcrEngine.ts:84' },
      { key: 'ocr_enabled', label: 'OCR 엔진 켜기', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'ocr_enabled' }, customerReadPath: 'apps/admin/src/hooks/useSystemApi.ts:181' },
      { key: 'active_ocr_provider', label: '기본 OCR 공급자', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'active_ocr_provider' }, customerReadPath: 'src/app/api/crm/ocr/business-card/route.ts:61' },
    ],
  },
  auto_report: {
    section: 'auto_report',
    title: 'AI 자동 리포트',
    description: '기업별 주간/월간 경영 분석 리포트 자동 생성',
    keys: [
      { key: 'auto_ai_report_enabled', label: '자동 AI 리포트 켜기', secret: false, storage: { collection: 'Companies', doc: '{cc}', field: 'auto_ai_report_enabled', scope: 'company' }, customerReadPath: 'src/app/api/settings/auto-report/route.ts:32', specDiffNote: 'SPEC §1 표의 재확인 항목: Companies/{cc} 문서에 저장/조회됨' },
    ],
  },
  translation: {
    section: 'translation',
    title: '번역 (DeepL)',
    description: '공지사항 및 다국어 게시판 자동 번역',
    keys: [
      { key: 'deepl_api_key', label: 'DeepL API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'deepl_api_key' }, customerReadPath: 'src/app/api/external-apis/translate/route.ts:50', specDiffNote: 'SPEC §1 표의 재확인 항목: 고객앱은 env 우선이나 관리자 동적 저장을 위해 global_apis.deepl_api_key 지원' },
    ],
  },
  weather: {
    section: 'weather',
    title: '날씨 (기상청)',
    description: '실시간 날씨 및 단기예보 위젯 데이터',
    keys: [
      { key: 'weather_enabled', label: '날씨 API 켜기', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'weather_enabled' }, customerReadPath: 'src/app/api/finance/weather/route.ts:72' },
      { key: 'weather_key', label: '기상청 API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'weather_key' }, customerReadPath: 'src/app/api/finance/weather/route.ts:71' },
    ],
  },
  logistics: {
    section: 'logistics',
    title: '택배·국제특송',
    description: '국내 택배 및 DHL/FedEx 운송장 배송 조회',
    keys: [
      { key: 'tracking_enabled', label: '택배 배송조회 켜기', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'tracking_enabled' }, customerReadPath: 'apps/admin/src/components/system/parcelProviderForm.logic.ts:36' },
      { key: 'tracking_provider', label: '배송조회 공급자 (taekbae/sweettracker)', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'tracking_provider' }, customerReadPath: 'src/app/api/external-apis/tracking/route.ts:137' },
      { key: 'parcel_mode', label: '택배 연동 모드 (test/live)', secret: false, storage: { collection: 'system_config', doc: 'global_apis', field: 'parcel_mode' }, customerReadPath: 'apps/admin/src/components/system/parcelProviderForm.logic.ts:29' },
      { key: 'sweettracker_api_key', label: '스마트택배 API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'sweettracker_api_key' }, customerReadPath: 'src/app/api/external-apis/tracking/route.ts:133' },
      { key: 'goodsflow_api_key', label: '굿스플로 API Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'goodsflow_api_key' }, customerReadPath: 'apps/admin/src/components/system/parcelProviderForm.logic.ts:51' },
      { key: 'epost_service_key', label: '우체국택배 Service Key', secret: true, storage: { collection: 'system_config', doc: 'global_apis', field: 'epost_service_key' }, customerReadPath: 'apps/admin/src/components/system/parcelProviderForm.logic.ts:54' },
      { key: 'dhl', label: 'DHL 해외물류 (회사별)', secret: true, storage: { collection: 'Companies', doc: '{cc}/Settings/APIs', field: 'carrier_apis.dhl', scope: 'company' }, customerReadPath: 'apps/admin/src/components/companies/CompanyApiConfigTab.tsx:44' },
    ],
  },
  kill_switches: {
    section: 'kill_switches',
    title: '비상 차단 스위치 (Kill Switches)',
    description: '장애 시 특정 외부 연동 기능을 즉시 긴급 차단',
    keys: [
      { key: 'codef_finance', label: 'CODEF 금융 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.codef_finance' }, customerReadPath: 'src/lib/codef/codefConfig.ts:97' },
      { key: 'popbill_tax', label: '팝빌 세금계산서 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.popbill_tax' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:4' },
      { key: 'ml_demand_sensing', label: 'ML 수요 예측 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.ml_demand_sensing' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:2' },
      { key: 'dhl_tracking', label: 'DHL 배송추적 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.dhl_tracking' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:3' },
      { key: 'document_ai_ocr', label: 'Doc AI 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.document_ai_ocr' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:6' },
      { key: 'public_api', label: '공개 API 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.public_api' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:7' },
      { key: 'customer_webhook', label: '고객 웹훅 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.customer_webhook' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:8' },
      { key: 'parcel_issue', label: '택배 송장발행 차단 스위치', secret: false, storage: { collection: 'System_Config', doc: 'MasterAPIs', field: 'kill_switches.parcel_issue' }, customerReadPath: 'apps/admin/src/lib/killSwitches.ts:9' },
    ],
  },
  feature_flags: {
    section: 'feature_flags',
    title: '기능 플래그 (Feature Flags)',
    description: '자동결제, 스크래핑 등 전사/기업별 점진 배포 플래그',
    keys: [
      { key: 'isAutoPayReady', label: '자동결제 기능 플래그', secret: false, storage: { collection: 'SystemSettings', doc: 'FeatureFlags', field: 'isAutoPayReady', scope: 'global' }, customerReadPath: 'src/contexts/FeatureFlagContext.tsx:30' },
      { key: 'isAutoScrapingReady', label: '자동스크래핑 플래그', secret: false, storage: { collection: 'SystemSettings', doc: 'FeatureFlags', field: 'isAutoScrapingReady', scope: 'global' }, customerReadPath: 'src/contexts/FeatureFlagContext.tsx:27' },
      { key: 'isDemoMode', label: '회사별 데모 모드', secret: false, storage: { collection: 'Companies', doc: '{cc}', field: 'isDemoMode', scope: 'company' }, customerReadPath: 'src/contexts/FeatureFlagContext.tsx:29' },
    ],
  },
};
