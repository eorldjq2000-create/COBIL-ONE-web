# 공통 코드 통합(MERGE-ADMIN 2단계)·설정 위치 통일 — PRD (내부 구조)

## 왜
- MERGE-ADMIN 1단계로 관리자 앱이 `apps/admin/` 에 들어와도 **공통 코드는 여전히 두 벌**이다. 같은 경로 35개 중 28개가 이미 어긋났다(클로드 cmp 2026-11-03): `lib/{api-auth,rateLimit,kst,auditLogger,firebase-admin,billing/billingPolicy,usage/usagePricingLimits,exportCsv,webllm}`, `contexts/{AuthContext,FeatureFlagContext}`, `components/{MainLayout,Sidebar,CommandPalette,MessengerWidget,FAQChatbot,NoticeBanner,SecurityWrapper,…}`, `app/api/{health,auth/logout,portone/webhook}`, `app/layout.tsx` 등.
- 설정 문서가 **6가지 컬렉션 이름**에 흩어져 있다: `SystemConfig/{BillingPolicy,Pricing,UsagePricing}`, `system_config/{global_apis,maintenance,menus}`, `SystemSettings/FeatureFlags`, `System_Config/MasterAPIs`(kill switch), `config`(회사 설정 일부), 회사별 `Companies/{cc}/Settings/*`. 키를 찾다가 틀린 문서를 읽는 사고 위험.

## 범위
1. **공통 폴더 `packages/core/`**(npm workspaces): 두 앱이 반드시 같아야 하는 코드만 — 서버 공통(firebase-admin 초기화, kst, rateLimit, auditLogger, apiError, 인증 공통부), 요금표·사용량 한도, 설정 문서 경로 상수(아래 3), 세금계산서 공급자 추상화(F13 이 재사용), 크론 헬퍼(F4), 공통 타입(Company·Subscription·Payment).
2. 화면 컴포넌트는 앱별로 둔다(관리자·고객 화면은 다르게 진화해도 됨).
3. **설정 위치 지도 `packages/core/src/configPaths.ts`**: 모든 설정 문서 경로를 상수 하나로 — 코드 어디서도 문자열 경로를 직접 쓰지 않게(린트 규칙). 실제 데이터 이전(이름 통일)은 **2차**로 — 먼저 상수로 묶어 위험을 없애고, 이름 변경은 이중 읽기 기간을 두고 한다.

## 범위 밖
화면 디자인 통일, 두 Vercel 프로젝트 합치기.

## 성공 기준
"반드시 같아야 함" 분류 파일이 저장소에 **한 벌만** 존재, 설정 경로 문자열 직접 사용 0(린트), 두 앱 하네스 통과, 운영 데이터 변경 0(1차).
