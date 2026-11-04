# REPORT: MERGE-ADMIN — 관리자 앱(COBIL-admin) 단일 저장소 통합

> 계약: `docs/plans/ROADMAP100/MERGE-ADMIN.md`  
> 실행 일시: 2026-11-04  
> 작업 브랜치: `claude/festive-meitner-sqhqa6` (in `C:\tmp\mydb-cloud`)  
> 관리자 소스 커밋: `A:\안티그래비티\코빌원\COBIL-admin` (`main` branch, commit `26af310`)

---

## 📌 사장님이 할 일 (D5·D6 액션 체크리스트)

- [ ] **Vercel 관리자 프로젝트 설정 변경**
  - Settings → Root Directory를 `apps/admin`으로 변경
  - Git 저장소 연결을 `COBIL-admin`에서 `MY-DB`로 변경
- [ ] **포트원(PortOne) 콘솔 웹훅 URL 단일화**
  - 웹훅 수신 URL을 **고객 앱 엔드포인트**(`https://<고객앱 도메인>/api/portone/webhook`)로 통일 설정
  - *(사유: `apps/admin/src/app/api/portone/webhook/route.ts`는 D6 결정에 따라 410 Gone / `WEBHOOK_MOVED`로 전환되어 웹훅을 처리하지 않습니다)*
- [ ] **COBIL-admin 저장소 보관(Archive)**
  - GitHub / 로컬의 `COBIL-admin` 저장소는 삭제하지 않고 Read-Only Archive 상태로 보관

---

## 1. Step 1 (가져오기): `COBIL-admin` → `apps/admin`

1. **소스 복사 및 이력 보존 사유**:
   - `COBIL-admin` `main` 브랜치의 최신 커밋 `26af310`(`chore(harness): ADM-H1 관리자 하네스에 lint·secret·error-leak 래칫 게이트 추가`) 기준으로 491개 파일 전체를 `apps/admin`으로 클린 복사(clean copy)했습니다.
   - *사유*: 현재 작업 트리(`C:\tmp\mydb-cloud`)에서 병렬 서브에이전트들이 활성 작업 중이므로, `git subtree add` 머지 커밋으로 인한 충돌 위험을 원천 차단하고 작업 트리를 깨끗하게 보존하기 위해 지정 커밋 기반 클린 복사 방식을 채택했습니다.
2. **단일 원본화(Single Source of Truth)**:
   - `apps/admin/firestore.rules` 및 `apps/admin/firestore.indexes.json`을 **삭제**했습니다.
   - 저장소 루트의 `firestore.rules`와 `firestore.indexes.json`이 단일 원본(Single Source of Truth)으로 작동합니다.
   - `apps/admin/scripts/deploy-rules.js`의 규칙 경로를 `path.join(__dirname, '../../firestore.rules')`로 수정했습니다.
3. **의존성 격리 및 설치**:
   - `apps/admin` 디렉토리 내에서 `npm ci`를 실행하여 657개 패키지를 로컬 `apps/admin/node_modules`에 독립 설치했습니다.
   - 루트 `.gitignore`에 `apps/*/node_modules`, `apps/*/.next`, `apps/*/coverage`를 추가했습니다.
4. **루트 도구 스캔 배제**:
   - `tsconfig.json`: `exclude`에 `"apps/**"` 추가.
   - `vitest.config.mts`: `exclude`에 `['apps/**', 'node_modules/**', '.next/**']` 추가.
   - `package.json`: `lint` 스크립트에 `--ignore-pattern "apps/**"` 추가.
   - `line-guard.mjs`, `check_i18n.js`: 이미 `src/` 디렉토리만 스캔하도록 닫혀 있음을 확인.

---

## 2. Step 2 (하네스 및 CI 통합)

1. **루트 하네스 패리티 게이트 갱신**:
   - `rules-parity.mjs`: 루트 `firestore.rules`가 존재하고 `apps/admin/firestore.rules`가 존재하지 않음을 확인하는 **단일 원본 검증 게이트**로 교체 (환경변수 `RULES_PARITY_TARGET` 지정 시 기존 diff 검사 호환 유지).
   - `indexes-parity.mjs`: 루트 `firestore.indexes.json`이 존재하고 `apps/admin/firestore.indexes.json`이 존재하지 않음을 확인하는 **단일 원본 검증 게이트**로 교체 (환경변수 `INDEXES_PARITY_TARGET` 지정 시 기존 diff 검사 호환 유지).
   - `usage-limits-parity.mjs`: 외부 형제 저장소 대신 동일 저장소 내 `apps/admin/src/lib/usage/usagePricingLimits.ts`와 정규화 요금 한도 테이블을 직접 대조하도록 갱신 (100% 일치 PASS).
2. **관리자 하네스 갱신**:
   - `apps/admin/scripts/harness/rules-parity.mjs`: 루트 `../../firestore.rules` 단일 원본 검증 수행 (PASS).
   - `apps/admin/scripts/harness/indexes-parity.mjs`: 루트 `../../firestore.indexes.json` 단일 원본 검증 수행 (PASS).
   - `apps/admin/next.config.ts`: `turbopack: { root: path.resolve(__dirname) }`를 추가하여 모노레포 루트 간섭 방지 및 독립 빌드 통과.
   - `apps/admin/src/app/api/admin/mfa/mfa.test.ts`: `../../firestore.rules` 단일 원본 참조로 수정.
3. **GitHub Actions 워크플로 신설**:
   - `.github/workflows/admin-harness.yml`: `apps/admin/**` 경로 변경 시 관리자 12-Gate 하네스를 자동 실행하도록 추가.

---

## 3. Step 3 (포트원 웹훅 단일화 — D6)

| 항목 | 루트 고객앱 (`src/app/api/portone/webhook`) | 관리자앱 (`apps/admin/src/app/api/portone/webhook`) |
|---|---|---|
| **처리 범위** | **전체** (구독 신규·갱신, 중도변경, 좌석계산, AI 토큰 충전) | **부분** (AI 토큰 충전만 처리, 구독은 "Handled by customer app"으로 스킵) |
| **테스트 스위트** | **11개 파일** (구독·충전·멱등·좌석·중도변경 전 범위) | 4개 파일 (구독 스킵, 토큰 충전 기초 검증) |
| **단일화 조치** | **단일 원본 유지 (유효)** | **410 Gone (`WEBHOOK_MOVED`) 응답으로 전환** |

- `apps/admin/src/app/api/portone/webhook/route.ts` 구현:
  ```json
  HTTP 410 Gone
  {
    "code": "WEBHOOK_MOVED",
    "message": "PortOne webhook has been unified into customer app (MY-DB /api/portone/webhook). Please update webhook URL in PortOne console."
  }
  ```
- 관리자 웹훅 단위 테스트 (`route.test.ts`, `route.subscriptionSkip.test.ts`, `tokenPurchaseGuard.test.ts`, `verify.test.ts`) 4개 파일 8개 테스트 100% 통과.

---

## 4. Step 4 (동일 경로 40개 파일 3분류 상세 표)

동일 경로 파일 40개 중 **7개 동일**, **33개 상이**.

### (가) 반드시 같아야 하는 파일 (12개) — 동일 DB·규칙·요금·보안 유틸
> *이번 계약에서는 내용 차이를 기록하고 보존하며, MERGE-ADMIN-2에서 packages/common으로 공통 패키지화 예정*

| 파일 경로 | 루트 행수 | 관리자 행수 | 차이점 요약 및 통합 방향 |
|---|---|---|---|
| `lib/api-auth.ts` | 63L | 99L | 관리자앱은 관리자 전용 세션/MFA 헤더 검증 로직이 추가되어 있음. 통합 시 RBAC 역할 분기 포함 필요. |
| `lib/api-auth.test.ts` | 89L | 114L | 위 `api-auth.ts` 차이에 따른 단위 테스트 확장 차이. |
| `lib/rateLimit.ts` | 271L | 293L | 관리자앱은 관리자 API 레이트리밋 키(`admin:{uid}:{route}`) 프리픽스가 정의되어 있음. |
| `lib/rateLimit.test.ts` | 237L | 277L | 관리자 전용 레이트리밋(규칙 배포, 환불 승인 등) 한도 테스트 포함. |
| `lib/kst.ts` | 280L | 240L | 루트 앱에 최근 비즈니스 로직(월 마감, 분기 마감)용 KST 헬퍼가 추가됨. |
| `lib/kst.test.ts` | 272L | 239L | 위 `kst.ts` 확장 함수 테스트 차이. |
| `lib/auditLogger.ts` | 134L | 187L | 관리자앱은 관리자 감사 로그 세부 카테고리(`ADMIN_AUDIT`)와 심각도 레벨링이 보강됨. |
| `lib/firebase-admin.ts` | 69L | 66L | 환경변수 진단 에러 메시지 형식 및 초기화 싱글톤 가드 미세 차이. |
| `lib/usage/usagePricingLimits.ts` | 179L | 196L | 정규화된 요금 한도 테이블은 100% 일치하나, 타입 정의 및 인터페이스 익스포트 형식 미세 차이. |
| `lib/usage/usagePricingLimits.test.ts` | 76L | 104L | 관리자앱에 슬라이더 범위 검증 테스트가 추가되어 있음. |
| `lib/webllm.ts` | 112L | 98L | 브라우저 내 WebLLM 모델 캐싱 및 시스템 프롬프트 주입 인터페이스 차이. |
| `lib/exportCsv.ts` | 88L | 74L | CSV BOM 처리 및 한국어 인코딩 헬퍼(동일 알고리즘, 파라미터 옵션 차이). |

### (나) UI/앱별 화면이라 달라도 되는 파일 (16개) — 역할 분리

| 파일 경로 | 역할 및 차이 사유 |
|---|---|
| `components/Sidebar.tsx` | 고객앱(ERP/SCM 16개 업무 모듈 네비게이션) vs 관리자앱(고객사 관리, 환불, 시스템 설정 사이드바) |
| `components/MainLayout.tsx` | 고객 포털 레이아웃 vs 관리자 콘솔 전용 헤더/사이드바 래퍼 |
| `components/CommandPalette.tsx` | 고객용 문서/메뉴 검색 팔레트 vs 관리사용 시스템 관리 명령어 팔레트 |
| `components/FAQChatbot.tsx` | 고객용 AI 지원 챗봇 vs 관리자용 내부 지원 위젯 |
| `components/MessengerWidget.tsx` | 사내 메신저 연동 UI (고객용/관리자용 대상 분리) |
| `components/NoticeBanner.tsx` | 고객 공지 배너 vs 시스템 긴급 점검 공지 배너 |
| `components/SecurityWrapper.tsx` | 고객 권한 래퍼 vs 최고관리자 Step-Up MFA 인증 래퍼 |
| `components/ui/button.tsx` | 기본 디자인 시스템 스타일링 파라미터 (미세 스타일 차이) |
| `app/globals.css` | 테마 색상 변수 및 레이아웃 CSS |
| `app/layout.tsx` | 고객 루트 레이아웃(i18n, 다국어 공급자) vs 관리자 레이아웃(관리자 인증 상태 감시) |
| `contexts/AuthContext.tsx` | 고객 Firebase 세션 + 권한(Role/Module) vs 관리자 Firebase 토큰 + MFA 상태 + SuperAdmin 클레임 |
| `contexts/FeatureFlagContext.tsx` | 고객사별 활성화 플래그 캐싱 vs 시스템 전역 킬스위치 감시 컨텍스트 |
| `hooks/useCompanyLimitCheck.ts` | 고객용 사용량 초과 모달 트리거 vs 관리자용 한도 감시 훅 |
| `hooks/useLocalAi.ts` | 온디바이스 AI 어시스턴트 연동 파라미터 |
| `app/api/health/route.ts` | 각 배포 인스턴스 독립 헬스체크 (Vercel 배포 독립성 유지) |
| `app/api/auth/logout/route.ts` | 고객 세션 쿠키 삭제 vs 관리자 전용 세션 쿠키 및 MFA 상태 클리어 |

### (다) 이름만 같은 다른 목적의 파일 (5개)

| 파일 경로 | 고객앱 (`src/`) | 관리자앱 (`apps/admin/src/`) | 판정 및 관계 |
|---|---|---|---|
| `lib/billing/billingPolicy.ts` | `renewal_lead_days`, `renewal_max_attempts`, `pre_notice_days` 읽기 전용 clamp 및 조회 | 위 항목 외에 `sla_tiers`(장애 보상 등급) 정의, 관리자 유효성 검증 함수(`validateBillingPolicy`) 포함 | **동일 문서(`SystemConfig/BillingPolicy`)를 다루나, 관리자앱이 스키마 슈퍼셋과 검증기를 소유.** |
| `lib/billing/billingPolicy.test.ts` | 고객앱 clamp 로직 검증 | 관리자앱 유효성 검증 및 SLA 등급 검증 | 서로 다른 검증 대상 |
| `app/api/portone/webhook/route.ts` | 포트원 결제 전담 웹훅 처리기 (실제 결제 승인/구독 처리) | 410 Gone (`WEBHOOK_MOVED`) 리디렉터 | **D6 단일 원본화 완료** |
| `app/api/portone/webhook/route.test.ts` | 웹훅 결제 처리 전 범위 통합 테스트 | 410 응답 코드 검증 테스트 | 단일화에 따른 테스트 분리 |
| `app/api/portone/webhook/verify.ts` | Svix HMAC 서명 검증 유틸 (동일 알고리즘) | Svix HMAC 서명 검증 유틸 | 공통 유틸 |

### 동일한 파일 (7개)
- `app/favicon.ico`
- `components/ThemeProvider.tsx`
- `components/ui/card.tsx`
- `components/ui/input.tsx`
- `lib/firebase.ts`
- `lib/utils.ts`
- `lib/verify-firebase-token.ts`

---

## 5. Step 5 (Firestore 설정 컬렉션 이름 지도)

두 앱이 공통 데이터베이스(`my-db-e82f3`)를 조회하며 사용하는 설정 문서 컬렉션 현황:

| 컬렉션 명칭 | 주요 문서 / 경로 | 관리자앱 사용 용도 | 고객앱 사용 용도 | 불일치 및 분석 |
|---|---|---|---|---|
| `SystemConfig` | `BillingPolicy` | 결제/갱신 정책 및 SLA 등급 수정·저장 | 구독 자동 결제 시 갱신 리드/재시도 정책 읽기 | **일치** (동일 문서 공유) |
| `SystemConfig` | `Pricing` | 모듈별 플랜 및 좌석 요금표 수정·저장 | 구독 결제 및 업그레이드 금액 계산 시 읽기 | **일치** (동일 문서 공유) |
| `SystemConfig` | `UsagePricing` | 사용량 기반 과금(API, 택배 등) 단가표 수정 | 사용량 차감 및 추가 충전 시 읽기 | **일치** (동일 문서 공유) |
| `system_config` | `global_apis` | 택배사/외부 API 마스터 키 등록 | 택배 송장 발급 및 배송 추적 시 읽기 | **일치** (동일 문서 공유) |
| `system_config` | `doc_ai_key` | Document AI OCR 키 관리 | 세금계산서/명함 OCR 호출 시 읽기 | **일치** (동일 문서 공유) |
| `system_config` | `maintenance` | 시스템 긴급 점검 공지 및 진입 차단 관리 | 서비스 점검 중 화면 표시 | **일치** (동일 문서 공유) |
| `system_config` | `menus` | 모듈별 메뉴 노출 활성화 제어 | 메뉴 렌더링 시 노출 여부 판단 | **일치** (동일 문서 공유) |
| `SystemSettings` | `FeatureFlags` | 전역 기능 플래그 켜기/끄기 설정 | 기능 활성화 여부 읽기 | **일치** (동일 문서 공유) |
| `System_Config` | `parcel_kill_switches` | 특정 택배사 발급 긴급 차단 스위치 | 송장 발급 전 킬스위치 확인 | **일치** (동일 문서 공유) |
| `System_Config` | `MasterAPIs` | 마스터 API 설정 | 백엔드 통신 시 참조 | **일치** (동일 문서 공유) |
| `Settings` | `companies/{code}/Settings/api_keys` | 고객사별 외부 연동 API 키 관리 | 고객사 API 호출 인증 | 서브컬렉션 경로 일치 |
| `config` | `companies/{code}/config` | 회사별 세부 설정 문서 | 회사별 환경설정 로드 | 서브컬렉션 경로 일치 |

> **분석 요약**: `SystemConfig`(PascalCase), `system_config`(snake_case), `System_Config`(MixedCase), `SystemSettings`의 네 가지 네이밍 컨벤션이 혼재되어 있으나, 관리자앱과 고객앱이 **각 도메인별로 완전히 동일한 컬렉션 경로를 정확히 일치시켜 조회**하고 있습니다. 데이터 읽기/쓰기 불일치 오류는 없으며, 네이밍 통일 마이그레이션은 별도 계약에서 데이터 이관과 함께 수행하는 것을 권고합니다.

---

## 6. 하네스 검증 결과 (Verification Results)

### 1) 관리자 앱 하네스 (`apps/admin`: 12/12 PASS)
실행 명령: `cd apps/admin && NODE_OPTIONS="--max-old-space-size=8192" npm run harness`

```
========================================
             Harness Results            
========================================
최종 결과: 12/12 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | lint | `node scripts/harness/lint-guard.mjs` | 0 | 0.62s | PASS |
| 2 | typecheck | `npm run typecheck` | 0 | 11.83s | PASS |
| 3 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.13s | PASS |
| 4 | audit | `node scripts/harness/audit-guard.mjs` | 0 | 2.70s | PASS |
| 5 | test | `npm run test` (124 files, 927 tests) | 0 | 11.63s | PASS |
| 6 | coverage | `npx vitest run --coverage` | 0 | 16.61s | PASS |
| 7 | build | `npm run build` (Turbopack, 51 static pages) | 0 | 18.79s | PASS |
| 8 | secret | `node scripts/harness/secret-guard.mjs` | 0 | 0.53s | PASS |
| 9 | rules-parity | `node scripts/harness/rules-parity.mjs` | 0 | 0.07s | PASS |
| 10 | indexes-parity | `node scripts/harness/indexes-parity.mjs` | 0 | 0.08s | PASS |
| 11 | kst-guard | `node scripts/harness/kst-guard.mjs` | 0 | 0.19s | PASS |
| 12 | error-leak | `node scripts/harness/error-leak-guard.mjs` | 0 | 0.11s | PASS |

모든 게이트 통과 (exit code 0)
```

### 2) 루트 패리티 게이트 (3/3 PASS)
- `node scripts/harness/rules-parity.mjs`:
  `[Rules Parity] PASS: firestore.rules 가 루트에 단일 원본으로 존재하며 apps/admin 사본이 없습니다.` (exit code 0)
- `node scripts/harness/indexes-parity.mjs`:
  `[Indexes Parity] PASS: firestore.indexes.json 이 루트에 단일 원본으로 존재하며 apps/admin 사본이 없습니다.` (exit code 0)
- `node scripts/harness/usage-limits-parity.mjs`:
  `[Usage Limits Parity] PASS: MY-DB와 apps/admin 요금 한도 표가 완벽히 일치합니다.` (exit code 0)
- `node --test scripts/harness/parity-ci-skip.test.mjs`: 8/8 tests pass (exit code 0)

---

## 7. 수정 파일 목록 (`owns` 대조)

- [x] `apps/admin/**` (신규 편입 및 설정, 12개 게이트 통과)
- [x] `.gitignore` (`apps/*/node_modules`, `apps/*/.next`, `apps/*/coverage` 무시)
- [x] `package.json` (`lint` 스크립트에 `--ignore-pattern "apps/**"` 적용)
- [x] `scripts/harness/rules-parity.mjs` (루트 단일 원본 검증으로 교체)
- [x] `scripts/harness/indexes-parity.mjs` (루트 단일 원본 검증으로 교체)
- [x] `scripts/harness/usage-limits-parity.mjs` (`apps/admin` 내부 비교로 갱신)
- [x] `tsconfig.json` (`exclude`에 `"apps/**"` 추가)
- [x] `vitest.config.mts` (`exclude`에 `"apps/**"` 추가)
- [x] `.github/workflows/admin-harness.yml` (신규 관리자 CI 하네스 추가)
- [x] `REPORT_MERGE-ADMIN.md` (완료 보고서)
