# 공통 코드 통합·설정 위치 통일 — SPEC

## 1. 작업공간 구조
```
/ (MY-DB 고객앱 — 위치 그대로, Vercel 고객 프로젝트 영향 없음)
apps/admin/          (MERGE-ADMIN 1단계 결과)
packages/core/       { "name": "@cobil/core", "private": true, "main": "src/index.ts" }
package.json         "workspaces": ["apps/*", "packages/*"]
```
- TS 경로 별칭 `@cobil/core/*` → `packages/core/src/*` (두 앱 tsconfig), Next `transpilePackages: ['@cobil/core']`(Next 16 문서 확인).
- Vercel: 두 프로젝트 모두 설치 명령이 루트 workspaces 를 인식하는지 미리보기 배포로 확인(사장님 확인 단계 — SEC-5 교훈: `turbopack.root` 는 각 앱 폴더 안).

## 2. 이동 대상 분류 (CORE-D 결과 표를 입력으로 — 아래는 클로드 1차 판단)
| 분류 | 파일 | 처리 |
|---|---|---|
| 반드시 같아야 함 | `firebase-admin`, `kst`, `rateLimit`, `auditLogger`, `usage/usagePricingLimits`, `apiErrorResponse`, 인증 공통(토큰 검증·MFA 판정), `exportCsv` | `packages/core` 로 이동, 두 앱은 import 만. 차이가 있으면 **고객앱 쪽을 원본**으로 하되 관리자 쪽에만 있는 기능은 합쳐서(시험으로 두 앱 동작 보존) |
| 이름만 같은 다른 것 | `billing/billingPolicy`(고객=갱신·재시도 / 관리자=SLA) | 이름 분리: `billingRenewalPolicy`·`billingSlaPolicy` — **같은 Firestore 문서(`SystemConfig/BillingPolicy`)를 읽는지 확인**해 필드 충돌 표 |
| 앱별로 달라도 됨 | `AuthContext`, `FeatureFlagContext`, `MainLayout`, `Sidebar`, `CommandPalette`, `MessengerWidget`, `FAQChatbot`, `NoticeBanner`, `SecurityWrapper`, `app/layout.tsx`, `health`, `auth/logout` | 그대로(단, 안에서 쓰는 공통 lib 는 core import 로) |
| 하나만 남김 | `portone/webhook` | MERGE-ADMIN 3단계 결과대로 |
- parity 게이트 3개(rules·indexes·usage-limits)는 이 단계 후 삭제(원본 1개).

## 3. 설정 위치 지도 (`configPaths.ts`)
```ts
export const CONFIG = {
  globalApis: 'system_config/global_apis', maintenance: 'system_config/maintenance', menus: 'system_config/menus',
  pricing: 'SystemConfig/Pricing', usagePricing: 'SystemConfig/UsagePricing', billingPolicy: 'SystemConfig/BillingPolicy',
  featureFlags: 'SystemSettings/FeatureFlags', killSwitches: 'System_Config/MasterAPIs',
  companySetting: (cc: string, name: string) => `Companies/${cc}/Settings/${name}`,
} as const;
```
- 린트: `no-restricted-syntax` 로 문자열 리터럴 `'system_config'|'SystemConfig'|'SystemSettings'|'System_Config'` 직접 사용 금지(core 안 제외). 위반 수 래칫으로 시작해 0까지.
- `config` 컬렉션(관리자 `company-config` 라우트)은 실제 경로·용도 조사 후 표에 추가.

## 4. 이름 통일 2차 (CFG-UNIFY-2 — 데이터 이전)
목표 이름 `SystemConfig/*` 하나로. 절차: ① 쓰기 = 새 위치+옛 위치 동시(이중 쓰기) ② 읽기 = 새 위치 우선, 없으면 옛 위치 ③ 일회성 복사 스크립트(드라이런·검증) ④ 2주 관찰 ⑤ 옛 위치 읽기 제거 ⑥ 옛 문서 보관(삭제 안 함). 규칙 파일도 새 경로 추가 → 옛 경로 제거 순.

## 5. 시험
두 앱 하네스 통과, core 단위시험(이동한 함수 기존 시험을 core 로 옮겨 그대로), 설정 경로 린트 위반 0, 2차: 이중 읽기 우선순위·복사 스크립트 드라이런 결과 = 실제.
