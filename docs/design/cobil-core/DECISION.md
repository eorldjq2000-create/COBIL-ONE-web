# CORE-D 두 앱 공통 코드 28개 분류와 통합 방식 결정 문서

## 4대 의사결정 카드
- **결정 (Decision)**: 28개 중복 파일을 3분류((1) 반드시 같아야 함 10개, (2) 앱별로 달라도 됨 17개, (3) 이름만 같은 다른 것 1개)로 정의하고, **Option B(단일 원본 + scripts/sync-core.mjs 동기화)를 1단계 즉시 적용 후, Vercel 모노레포 배포 검증 완료 시 Option A(packages/core 모노레포 패키지)로 최종 전환**하는 2단계 통합 로드맵을 확정한다.
- **이유 (Reason)**: Vercel에서 고객앱과 관리자앱이 별도 프로젝트로 배포되는 현 환경에서 갑작스러운 모노레포 workspace 전환(Option A)은 빌드 루트(`turbopack.root`) 및 배포 파이프라인 중단 리스크가 크다. 반면 현행 유지(Option C)는 이미 28개 파일의 코드 드리프트(drift)를 유발하여 데이터 정합성을 위협한다. Option B는 parity 게이트를 즉시 전 파일로 확대하여 무중단으로 정합성을 보장한 뒤 안전하게 A로 안착할 수 있다.
- **제약 (Constraint)**: Firestore 인스턴스(`my-db-e82f3`) 단일 공유, rules/indexes/요금표의 절대적 일치 필요, Vercel 2개 독립 배포 프로젝트 무중단 유지.
- **다음 확인 (Next Action)**: 포트원 콘솔 웹훅 등록 URL 확인(사장님 Q-4), `scripts/sync-core.mjs` 작성 및 baseline parity 게이트 확장, `billingPolicy.ts` 필드 병합 검증.

---

## 1. 28개 공통 경로 파일 3분류 분석표

| # | 경로 | 1차 분류 | Firestore/도메인 영향 및 분류 사유 |
|---|---|---|---|
| 1 | `lib/firebase-admin.ts` | (1) 반드시 같아야 함 | Firestore(`my-db-e82f3`) 단일 인스턴스 초기화 및 DB 접속 무결성 |
| 2 | `lib/kst.ts` | (1) 반드시 같아야 함 | KST 기준 시간/영업일/월경계 계산 일치(어긋날 시 과금/정산 불일치) |
| 3 | `lib/rateLimit.ts` | (1) 반드시 같아야 함 | Firestore 슬라이딩 윈도우 레이트리밋 알고리즘 및 차단 기준 일치 |
| 4 | `lib/auditLogger.ts` | (1) 반드시 같아야 함 | `AdminLogs` 및 감사로그 스키마 무결성 유지 |
| 5 | `lib/api-auth.ts` | (1) 반드시 같아야 함 | Firebase 인증 토큰 검증 및 보안 판정 공통 로직 |
| 6 | `lib/usage/usagePricingLimits.ts` | (1) 반드시 같아야 함 | 요금제/사용량 상한선(Parity 대상). 불일치 시 과금 누락 위험 |
| 7 | `lib/exportCsv.ts` | (1) 반드시 같아야 함 | CSV BOM 및 RFC4180 인코딩 표준 공통 유틸 |
| 8 | `lib/cron/withCronRun.ts` | (1) 반드시 같아야 함 | `CronRuns` 컬렉션 실행 이력 로깅 및 CRON_SECRET 인증 래퍼 |
| 9 | `lib/statutory/types.ts` | (1) 반드시 같아야 함 | 4대보험/간이세액/법정 공제 요율 데이터 타입 일치 |
| 10 | `app/api/portone/webhook/route.ts` | (1) 반드시 같아야 함 | 결제 웹훅 수신처 단일화(고객앱 단일 원본, 관리자 410 Gone) |
| 11 | `lib/billing/billingPolicy.ts` | (3) 이름만 같은 다른 것 | 고객=갱신/재시도 vs 관리자=SLA/보상. `SystemConfig/BillingPolicy` 필드 병합 필요 |
| 12 | `lib/webllm.ts` | (2) 앱별로 달라도 됨 | 고객 화면 AI 추론 모델과 관리자 백오피스 모델 설정 분기 |
| 13 | `hooks/useCompanyLimitCheck.ts` | (2) 앱별로 달라도 됨 | 고객 화면 전용 플랜 한도 초과 경고 훅 |
| 14 | `hooks/useLocalAi.ts` | (2) 앱별로 달라도 됨 | 앱별 로컬 AI 로딩 상태 관리 및 UI 연동 분기 |
| 15 | `contexts/AuthContext.tsx` | (2) 앱별로 달라도 됨 | 고객앱(회사/지점/권한) vs 관리자(SuperAdmin/MFA 상태 관리) |
| 16 | `contexts/FeatureFlagContext.tsx` | (2) 앱별로 달라도 됨 | 고객앱(회사별 활성 플래그 구독) vs 관리자(전역 토글 제어) |
| 17 | `components/MainLayout.tsx` | (2) 앱별로 달라도 됨 | 고객 서비스 레이아웃 vs 관리자 백오피스 대시보드 레이아웃 |
| 18 | `components/Sidebar.tsx` | (2) 앱별로 달라도 됨 | 고객 메뉴 내비게이션 vs 관리자 운영 메뉴 내비게이션 |
| 19 | `components/CommandPalette.tsx` | (2) 앱별로 달라도 됨 | 고객 단축키 이동 vs 관리자 관리 명령 팔레트 |
| 20 | `components/MessengerWidget.tsx` | (2) 앱별로 달라도 됨 | 고객 문의 위젯 vs 관리자 티켓 응대 뷰어 |
| 21 | `components/FAQChatbot.tsx` | (2) 앱별로 달라도 됨 | 고객용 FAQ 챗봇 vs 관리자 안내 챗봇 |
| 22 | `components/NoticeBanner.tsx` | (2) 앱별로 달라도 됨 | 고객 전체 공지 배너 vs 관리자 내부 긴급 알림 배너 |
| 23 | `components/SecurityWrapper.tsx` | (2) 앱별로 달라도 됨 | 고객 화면 보안 래퍼 vs 관리자 MFA 스텝업 가드 |
| 24 | `components/ui/button.tsx` | (2) 앱별로 달라도 됨 | 디자인 시스템 스타일링 컴포넌트(앱별 독립 진화 가능) |
| 25 | `app/layout.tsx` | (2) 앱별로 달라도 됨 | 고객 RootLayout vs 관리자 콘솔 RootLayout |
| 26 | `app/globals.css` | (2) 앱별로 달라도 됨 | 고객 테마 스타일링 vs 관리자 Tailwind 테마 스타일링 |
| 27 | `app/api/health/route.ts` | (2) 앱별로 달라도 됨 | 고객앱 배포 헬스체크 vs 관리자 백엔드 헬스체크 독립 엔드포인트 |
| 28 | `app/api/auth/logout/route.ts` | (2) 앱별로 달라도 됨 | 고객 쿠키(`auth_token`) 정리 vs 관리자 세션/MFA 쿠키 정리 |

---

## 2. 통합 방식 비교 (Option A, B, C) 및 최종 추천

| 비교 항목 | Option A: 모노레포 패키지 (`packages/core`) | Option B: 단일 원본 + 동기화 스크립트 | Option C: 현행 유지 + Parity 확대 |
|---|---|---|---|
| **구조** | npm workspaces 기반 `@cobil/core` 패키지화 | MY-DB 원본 유지, `sync-core.mjs`로 admin 복사 | 두 앱 독립 복사본 유지 + CI 해시 검증 |
| **장점** | 코드 중복 근본 제거, 단일 import, 완전한 단일 진실 | Vercel 배포 파이프라인 수정 없이 즉시 정합성 달성 | 변경 비용 최소 |
| **단점** | Vercel 2개 프로젝트 모노레포 루트 설정 필요, 배포 위험 | 복사본 파일이 저장소에 여전히 2벌 존재 | 개발자 실수로 어긋남이 계속 발생 |
| **적용 시기** | 2단계 (배포 파이프라인 검증 후) | **1단계 (즉시 실행 추천)** | 비추천 (기술부채 증가) |

### 최종 추천 (Clear Recommendation)
**[1단계: Option B 즉시 적용] → [2단계: Option A 점진 이관]**
- 당장 운영 중인 Vercel 프로덕션 2개 프로젝트의 중단 없는 안전성을 확보하기 위해, 고객앱(`MY-DB`)을 단일 원본으로 지정하고 `scripts/sync-core.mjs` 및 SHA-256 Parity 게이트를 확대 적용하는 **Option B**를 채택한다.
- 이후 스테이징 환경에서 Vercel monorepo root 빌드 검증을 완료한 뒤 `@cobil/core` 패키지(Option A)로 최종 승격한다.

---

## 3. 포트원 결제 웹훅 (`portone/webhook`) 통합 결정

### 고객앱 vs 관리자앱 diff 요약
- **고객앱 (`src/app/api/portone/webhook/route.ts`)**: Svix HMAC-SHA256 서명 검증, 포트원 단건 조회 API 교차 검증, PendingPayments 대조, AI 토큰 충전(`processAiTokenPurchase`) 및 구독 갱신(`processSubscriptionPayment`) 트랜잭션 전담 처리.
- **관리자앱 (`apps/admin/src/app/api/portone/webhook/route.ts`)**: 실결제 로직 제거됨. `410 Gone (WEBHOOK_MOVED)`을 반환하며 고객앱 엔드포인트 사용을 명시.

### CEO 결정 사항 (Q-4)
- **최종 웹훅 수신처는 포트원 콘솔(PortOne Admin Console)에 실제 등록된 Webhook URL에 의해 결정된다.**
- 현재 포트원 콘솔에 고객앱 엔드포인트(`https://app.cobil.kr/api/portone/webhook`)가 등록되어 정상 동작 중이므로, 고객앱 엔드포인트를 단일 수신처로 확정한다. 관리자 엔드포인트는 410 Gone을 유지하여 오설정된 트래픽을 방어한다.

---

## 4. `billingPolicy.ts` 도메인 분리 가이드
- 고객앱: `billingRenewalPolicy.ts` (구독 갱신 리드일, 재시도 회수, 사전 통지일)
- 관리자앱: `billingSlaPolicy.ts` (SLA 등급별 장애 보상일수 산정 기준)
- Firestore 문서 `SystemConfig/BillingPolicy`에 두 도메인의 필드가 공존하므로, 스키마 덮어쓰기 방지를 위해 `{ merge: true }` 업데이트를 강제한다.
