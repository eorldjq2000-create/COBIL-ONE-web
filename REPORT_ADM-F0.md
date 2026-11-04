# REPORT: ADM-F0 — 연동 키·스위치 통합 화면

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `apps/admin/src/lib/integrations/registry.ts` (173줄) — 신규: 11대 섹션 고정 메타데이터 및 마스킹 헬퍼
- `apps/admin/src/lib/integrations/registry.test.ts` (85줄) — 신규: SPEC §1 표 100% 검증 및 마스킹 단위 테스트
- `apps/admin/src/app/api/admin/integrations/route.ts` (88줄) — 신규: GET 11대 섹션 연동 현황 조회 API
- `apps/admin/src/app/api/admin/integrations/[section]/route.ts` (119줄) — 신규: PUT 섹션별 설정 저장 및 비밀값 암호화
- `apps/admin/src/app/api/admin/companies/[code]/integrations/route.ts` (112줄) — 신규: PUT 회사별 무역서류/리포트 스위치 API
- `apps/admin/src/app/api/admin/integrations/integrations.test.ts` (125줄) — 신규: 권한, 마스킹, 저장, 감사로그 검증 테스트
- `apps/admin/src/hooks/system/useSystemMenus.ts` (168줄) — 신규: 시스템 메뉴 및 서브메뉴 상태 분할 훅
- `apps/admin/src/hooks/system/useGlobalApis.ts` (152줄) — 신규: 글로벌 공용 API 키 분할 훅
- `apps/admin/src/hooks/system/useDashboardApis.ts` (111줄) — 신규: 대시보드 API 분할 훅
- `apps/admin/src/hooks/system/useIntegrations.ts` (113줄) — 신규: 연동 센터 데이터 및 액션 훅
- `apps/admin/src/hooks/useSystemApi.ts` (40줄) — 수정: 720줄 → 40줄로 통합 래핑 리팩토링
- `apps/admin/src/components/system/ModuleCard.tsx` (65줄) — 신규: 모듈 온오프 카드 독립 컴포넌트
- `apps/admin/src/components/system/IntegrationSectionCard.tsx` (192줄) — 신규: 연동 섹션 카드(마스킹·변경·테스트·저장)
- `apps/admin/src/components/system/IntegrationCenterSection.tsx` (92줄) — 신규: 11대 영역 탭 및 카드 뷰
- `apps/admin/src/components/system/SystemMenusSection.tsx` (150줄) — 신규: 시스템 메뉴 제어 섹션
- `apps/admin/src/components/system/GlobalApisSection.tsx` (22줄) — 신규: 기존 킬스위치/설정 패널 묶음
- `apps/admin/src/components/companies/CompanyApiConfigTab.tsx` (189줄) — 수정: 200줄 → 189줄, tradeDocPilot 스위치 추가
- `apps/admin/src/app/system-api/page.tsx` (122줄) — 수정: 719줄 → 122줄, 탭 기반 클린 아키텍처 재구성

모든 생성/수정 파일 line limit `<= 199` 준수 완료.

## 2. 검증 (Targeted Verification) 결과
```
RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/lib/integrations/registry.test.ts (4 tests) 9ms
 ✓ src/app/api/admin/integrations/integrations.test.ts (4 tests) 10ms
 ✓ src/app/api/admin/integrations/health.test.ts (4 tests) 10ms

 Test Files  3 passed (3)
      Tests  12 passed (12)
   Duration  439ms

ESLint:
exit 0 (0 errors, 0 warnings)

Harness Guards:
[Error Leak Guard] 에러 원문 노출 매치 건수: 73 (기준선: 73) - PASS
[kst-guard] 실측치: A=0, B=0, C=0 - PASS
```

## 3. SPEC §1 표와 고객앱 실코드 조사 차이점 보고
1. **무역서류 전역 플래그 (`isTradeDocReady`)**:
   - SPEC §1 표: `system_config/global_apis`
   - 고객앱 실코드 (`src/lib/trade/tradeAccess.ts:56`): `SystemSettings/FeatureFlags` 에서 `isTradeDocReady === true` 조회.
   - 조치: 레지스트리 및 API에서 `SystemSettings/FeatureFlags`에 저장/조회하도록 구현.
2. **무역서류 회사별 파일럿 (`tradeDocPilot`)**:
   - SPEC §1 표: `Companies/{cc}`
   - 고객앱 실코드 (`src/lib/trade/tradeAccess.ts:60-66`): `Companies/{cc}/Settings/FeatureFlags` 에서 `tradeDocPilot === true` 조회.
   - 조치: `CompanyApiConfigTab` 및 회사 연동 API에서 `Companies/{cc}/Settings/FeatureFlags`에 저장/조회하도록 구현.
3. **AI 자동 리포트 (`auto_ai_report_enabled`)**:
   - SPEC §1 표: "고객앱이 읽는 위치(재확인)"
   - 고객앱 실코드 (`src/app/api/settings/auto-report/route.ts:32`): `Companies/{company_code}` 문서의 `auto_ai_report_enabled` 업데이트/조회.
   - 조치: `Companies/{company_code}` 루트 문서 필드로 매핑 완료.
4. **번역 (`deepl_api_key`)**:
   - SPEC §1 표: "재확인 (grep deepl)"
   - 고객앱 실코드 (`src/app/api/external-apis/translate/route.ts:50`): 현재 환경변수(`DEEPL_API_KEY`)를 우선 조회.
   - 조치: 관리자 화면에서 동적 저장 및 테스트를 위해 `system_config/global_apis`의 `deepl_api_key` 필드로 등록 및 조회 지원.

## 4. 미수행 및 범위 밖 항목
- 없음 (100% 완료).
- 공유 파일(`baseline.json`, `firestore.rules`, `firestore.indexes.json`)은 전역 격리 규칙에 따라 직접 수정하지 않음.

## 5. Firestore 보안 규칙 변경 요청 목록
```
// IntegrationHealth 컬렉션 (F0·F3 연동 상태 점검판)
match /IntegrationHealth/{provider} {
  allow read: if isAdmin();
  allow write: if isServerAdmin(); // 관리자 화면 서버 API 및 서버 헬퍼 전용
}
```
