# 계획 작성 공통 지침 (클로드 작업자용, 2026-11-03)

> 이 문서를 읽은 작업자는 **설계 문서와 안티(agy) 실행 계약만 쓴다. 코드(src/·apps/)는 읽기만, 수정 금지. git commit·push 금지**(조율자가 모아서 커밋).

## 1. 반드시 먼저 읽을 것
- `AGENTS.md`, `.agents/rules/handoff.md`(계약 형식·design 규칙 — 새 화면/컬렉션이 생기면 M, 고객이 보는 화면은 4문서 PRD·SPEC·FLOW·WIREFRAME, 관리자 전용 화면은 PRD·SPEC 2문서), `.agents/rules/{ui,feature-flag,integrity}.md`
- `docs/plans/ROADMAP100/DECISIONS_20261103.md`(사장님 결정 D1~D7), `docs/plans/ROADMAP100/README.md`, `docs/plans/STATUS.md`
- 계약 본보기: `docs/plans/ROADMAP100/UX-1.md`, `MERGE-ADMIN.md` / 설계 본보기: `docs/design/card-scraping/` 4문서

## 2. 사장님 결정 (요약)
- D1 외부 API 키는 나중에 관리자 화면에서 입력 → **코드는 키만 넣으면 바로 동작**. 키 없으면 가짜 성공 금지, `PROVIDER_NOT_CONFIGURED` 류 코드 + 수동 대체 안내(feature-flag 규칙).
- D2 계획은 클로드, 실행은 안티. → 계약은 **안티가 헤드리스로 그대로 실행 가능할 만큼 구체적**으로(파일 경로, 순서, 시험 항목, verify 명령).
- D3 번역은 맨 마지막(I18N-FINAL). 새 문구 키는 **`ko.json` 에만**.
- D5 관리자 앱(COBIL-admin)은 MY-DB 저장소 `apps/admin/` 으로 통합 예정(MERGE-ADMIN). 관리자 기능 계약의 경로는 **`apps/admin/src/...`** 로 쓰고, 착수 조건에 "MERGE-ADMIN 완료"를 적는다.

## 3. 코드 사실 (클로드 조사 — 재확인 후 인용)
- 스택: Next.js 16.4(App Router, `src/app/[lang]/...`), React 19, Firebase(클라이언트 SDK + firebase-admin), Firestore 프로젝트 `my-db-e82f3`(두 앱 공유), Tailwind 3, zod 4, sonner 토스트, Vitest, Playwright(설치됨, E2E 사실상 0개 — `tests/e2e/inventory.spec.ts` 는 `test.skip`), Vercel 배포.
- 상태 변경은 `/api/*` + firebase-admin 트랜잭션만. 인증 `verifyUser`(`src/lib/api-auth.ts`), 오류 `apiError`(`src/lib/apiErrorResponse.ts`), 레이트리밋 `checkRateLimit`(`src/lib/rateLimit.ts`), 크론 인증 `isAuthorizedCron`(`src/lib/cronAuth.ts`), KST `src/lib/kst.ts`, 감사 `src/utils/auditLogger.ts`.
- 하네스 18게이트(`scripts/harness.mjs`), 파일 199줄 이하(`wc -l`), 래칫 기준선은 낮추기만, `₩` 금지(`원`), 모달은 `ModalPortal`, 화면 문구 `t()`(`useLanguage`).
- 관리자 앱(현재 `/home/user/cobil-admin`, 읽기 전용 사본): 화면 21·API 53·시험 123. 인증 `verifyAdmin`. 설정 문서: `SystemConfig/{BillingPolicy,Pricing,UsagePricing}`, `system_config/{global_apis,maintenance,menus}`, `SystemSettings/FeatureFlags`, `System_Config/MasterAPIs`(kill switch), `config`. 주요 컬렉션: Companies, Users, payments, Admins, CoinTransactions, TokenLots, AdminLogs, Incidents, SubscriptionRefundRequests, PendingPayments, EdiPartners, TokenRefundRequests, System_DLQ, SystemNotices, SystemLogs, SupportTickets, AdminMetrics.
- 금고(옵시디언) 사본: `/home/user/second-brain` (GitHub `second-brain`). 코빌원 기록 `1. Projects/COBIL/01_COBIL-ONE/`(다음작업일정·전체검수_20261022·보완12건 플랜 등), 랜딩 기법 코퍼스 `1. Projects/COBIL/05_COBIL-Web/코빌웹_프롬프트_기법색인_20260910.md` + `참고_프롬프트_원문/` 165건.

## 4. 산출물 규칙
- 설계: `docs/design/<기능>/` 에 PRD.md·SPEC.md(+고객 화면이면 FLOW.md·WIREFRAME.md). 각 문서 200줄 이내 권장, 표 위주, **근거 파일 경로를 적는다**(추측 금지 — 모르면 "확인 필요"로 적고 open 에).
- SPEC 필수 절: 데이터 모델(컬렉션·필드·인덱스, `firestore.rules` 변경 필요 목록 — 규칙은 두 앱 단일 원본이라 변경은 목록만), API 계약(메서드·경로·요청 zod·응답·오류 코드·권한·레이트리밋·멱등), 화면 상태(빈/로딩/오류/권한 없음/키 없음), 감사로그, 시험 목록.
- 계약: `docs/plans/<트랙>/<ID>.md`, handoff 형식(intent·risk·owns·verify·attempt·prior_failure·open·design). 한 계약 = 안티 1배치(약 1~3시간, 새 파일 5~12개). 큰 기능은 여러 계약으로 쪼갠다(서버 → 화면 → 시험·E2E).
- verify 기본: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 <dirs> && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && npx vitest run <dirs>` (관리자는 `cd apps/admin && ...`).
- 마지막에 트랙 `README.md`(실행 순서표: 계약·내용·위험·선행 조건·동시 실행 가능 여부) + 사장님 결정 필요 목록.
- 문서는 한국어. 결과 보고는 짧게: 만든 파일 목록, 결정 필요 사항, 확인 못 한 것.
