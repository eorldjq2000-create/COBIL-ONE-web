---
intent: MERGE-ADMIN — 관리자 앱(COBIL-admin)을 MY-DB 저장소의 apps/admin 으로 가져와 한 저장소 두 배포로 통합(사장님 결정 D5)
risk: high
owns:
  - "apps/admin/**"
  - package.json
  - package-lock.json
  - scripts/harness.mjs
  - "scripts/harness/**"
  - tsconfig.json
  - vitest.config.mts
  - .github/workflows/**
  - docs/plans/ROADMAP100/MERGE-ADMIN.md
  - REPORT_MERGE-ADMIN.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "SEC-5 는 next.config 의 turbopack.root 를 저장소 바깥('..')으로 잡아 Vercel 전 함수 500 — 앱별 next.config 의 root 는 반드시 그 앱 폴더 안"
open:
  - none
---

# MERGE-ADMIN — 관리자 앱을 MY-DB 로 가져오기

## 왜 (사장님 결정 D5·D6, 2026-11-03)
두 앱이 Firestore `my-db-e82f3` 를 같이 쓰며 공통 코드를 **복사**해 왔다. 같은 경로 파일 35개 중 28개가 이미 어긋남(`lib/{api-auth,rateLimit,kst,auditLogger,firebase-admin,billing/billingPolicy,usage/usagePricingLimits,exportCsv,webllm}`, `contexts/{AuthContext,FeatureFlagContext}`, `app/api/{health,auth/logout,portone/webhook}` 등). 그래서 rules·indexes·usage-limits parity 게이트가 필요했다.

## 원칙
- **한 저장소, 두 배포.** 관리자는 지금처럼 별도 도메인·별도 Vercel 프로젝트(Root Directory = `apps/admin`). 관리자 화면을 고객 도메인에 올리지 않는다(공격면 확대 방지).
- 고객앱(MY-DB 루트)은 **이 계약에서 위치를 옮기지 않는다** — Vercel 고객 프로젝트 설정이 그대로 유효해야 한다.
- 이 계약은 **가져오기 + 하네스 + 공통 원본 1차 통일**까지. 공통 패키지화(workspace)는 MERGE-ADMIN-2.

## 단계 (한 단계 끝날 때마다 커밋)
1. **가져오기(이력 보존):** `git subtree add --prefix=apps/admin <COBIL-admin 원격> master` (이력 보존이 안 되면 단순 복사 + REPORT 에 사유). `apps/admin/firestore.rules`·`firestore.indexes.json` 는 **삭제**하고 루트 것을 단일 원본으로(배포 스크립트 `deploy-rules` 가 경로를 읽으면 루트로 수정).
   - `apps/admin/node_modules` 는 각자 설치(`cd apps/admin && npm ci`). 루트 `.gitignore` 에 `apps/*/node_modules`, `apps/*/.next`.
   - 루트 `tsconfig.json`·`vitest.config.mts`·`eslint`·`line-guard`·`check_i18n` 이 `apps/admin` 을 **스캔하지 않게** exclude(관리자는 자기 설정으로 검사).
2. **하네스:** 루트 `npm run harness` 에서 rules-parity·indexes-parity·usage-limits-parity 를 "같은 저장소 안 단일 원본"이므로 **삭제 또는 항상 PASS 가 아닌 '파일 1개만 존재' 검사**로 교체. 관리자 하네스(`apps/admin/scripts/harness.mjs`)는 그대로 돌게.
   - `.github/workflows/*` 에 관리자 하네스 잡 추가(경로 필터 `apps/admin/**`).
3. **결제 웹훅 하나로(D6):** 두 `portone/webhook/route.ts` 를 비교해 **처리 범위가 넓고 시험이 많은 쪽**을 남긴다(관리자 쪽 시험 393줄 — 먼저 비교). 남기지 않는 쪽은 `410 {code:'WEBHOOK_MOVED'}` 로 바꾸고 REPORT 에 "포트원 콘솔 웹훅 URL 을 ○○ 로 바꿔야 함" 을 **맨 위에** 적는다.
4. **공통 원본 1차 통일(복사 제거는 아님):** 28개를 3분류 표로 REPORT 에 — (가) 같은 Firestore 문서·규칙·요금을 다뤄 **반드시 같아야 함**, (나) 화면이라 앱별로 달라도 됨, (다) 이름만 같은 다른 것. (가)는 이번에 내용 차이만 표로 남기고 고치지 않는다(MERGE-ADMIN-2 에서 공통 폴더로).
   - `lib/billing/billingPolicy.ts` 는 (다) 후보: 고객앱=갱신 리드·재시도·사전통지, 관리자=SLA 등급. 두 앱이 같은 `SystemConfig/BillingPolicy` 문서를 읽는지 확인해 표에.
5. **설정 컬렉션 이름 지도:** 관리자 코드가 쓰는 설정 문서를 표로(클로드 조사) — `SystemConfig/{BillingPolicy,Pricing,UsagePricing}`, `system_config/{global_apis,maintenance,menus}`, `SystemSettings/FeatureFlags`, `System_Config/MasterAPIs`, `config`. 고객앱이 읽는 위치와 대조해 불일치만 REPORT. (이름 통일 마이그레이션은 별도 — 데이터 이전 필요.)

## 사장님이 할 일 (REPORT 맨 위에 체크리스트로)
- [ ] Vercel 관리자 프로젝트 → Settings → Root Directory 를 `apps/admin` 으로, Git 저장소를 MY-DB 로 변경
- [ ] 포트원 콘솔 웹훅 URL(3단계 결과대로)
- [ ] COBIL-admin 저장소는 보관(archive) — 삭제하지 않는다

## 금지
고객앱 파일 위치 이동, Firestore 데이터 변경, 운영 배포, push.
