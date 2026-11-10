---
intent: "PGR34-NU5 — 조사 보고서(ag-inv-nu/REPORT_AG-INV-NU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/production/routing/page.tsx"
  - "src/app/[lang]/production/routing/components/RoutingContent.tsx"
  - "src/hooks/useProductionRouting.ts"
  - "src/hooks/useBypassRouting.ts"
  - "src/app/[lang]/production/shadow-tracker/page.tsx"
  - "src/hooks/useShadowTracker.ts"
  - "src/components/production/__tests__/routing_tracker.ui.test.tsx"
  - "tests/pg/w4_production_routing.test.ts"
  - "REPORT_PGR34-NU5.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [N-U5] 공정 라우팅 수율 트래킹 및 섀도우 데이터 매칭 화면 연결 계약 (6개 파일)
- **intent**: `useProductionRouting` 및 `useShadowTracker`에서 Firestore onSnapshot 구독을 제거하고 `/api/v2/r/routings`, `/api/v2/r/routing-operations`, `/api/v2/production/outputs`, `/api/v2/r/production-orders`로 전환
- **owns**:
  - `src/app/[lang]/production/routing/page.tsx`
  - `src/app/[lang]/production/routing/components/RoutingContent.tsx`
  - `src/hooks/useProductionRouting.ts`
  - `src/hooks/useBypassRouting.ts`
  - `src/app/[lang]/production/shadow-tracker/page.tsx`
  - `src/hooks/useShadowTracker.ts`
  - `src/components/production/__tests__/routing_tracker.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_production_routing.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should record work results via /api/v2/production/outputs and update routing progress`
  - 단언:
    - `expect(outputRes.status).toBe(201)` (`POST /api/v2/production/outputs`)
    - `expect(outputRes.body.good_quantity).toBe('100')`
- **서버가 "없음"이라 막히는 항목**:
  - 작업자/관리자 2중 PIN 우회 승인 API의 v2 전용 엔드포인트 미비 시, 상태 전이(`/api/v2/r/routings/[id]/transition`)로 대체 필요.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/routing` | `src/app/[lang]/production/routing/components/RoutingContent.tsx` | 훅 호출 · `useProductionRouting` (`RoutingContent.tsx:21`) | 라우팅 자원: `/api/v2/r/routings`<br>라우팅 공정: `/api/v2/r/routing-operations` | 모달 오픈 및 실적 반영 | 레거시의존 |
  | `[lang]/production/routing` | `src/hooks/useProductionRouting.ts` | **Firestore 직접** · `Companies/{cc}/Production_Routings` onSnapshot (`useProductionRouting.ts:39`)<br>옛 API · `POST /api/production/routing` (`:85`) | 라우팅 자원: `/api/v2/r/routings`, `/api/v2/r/routing-operations`<br>BOM-라우팅 전용: `POST /api/v2/production/bom-routing` (`src/app/api/v2/production/bom-routing/route.ts:4`)<br>산출/실적: `POST /api/v2/production/outputs` | 공정 실적 등록(`recordWorkResult`): 옛 `POST /api/production/routing` → 대응 v2: `POST /api/v2/production/outputs` 또는 `POST /api/v2/production/bom-routing` | 레거시의존 |
  | `[lang]/production/routing` | `src/hooks/useBypassRouting.ts` | 옛 API · `POST /api/scm` (`action: BYPASS_ROUTE`, `useBypassRouting.ts:37`) | 라우팅 상태 전이: `POST /api/v2/r/routings/[id]/transition`<br>결재엔진: `/api/v2/engines/approval/act` | 우회공정 상신/승인(`handleBypassRequest`): 옛 `POST /api/scm` → 대응 v2: `POST /api/v2/r/routings/[id]/transition` | 레거시의존 |
  | `[lang]/production/shadow-tracker` | `src/hooks/useShadowTracker.ts` | **Firestore 직접** · `Companies/{cc}/ProductionOrders` onSnapshot (`useShadowTracker.ts:38`) | 범용: `/api/v2/r/production-orders` (`src/app/api/v2/r/[resource]/route.ts:11`) | 엑셀 파싱 및 인메모리 비교 (서버 쓰기 없음) | 레거시의존 |
  | `production/` | `routing/route.ts` | `useProductionRouting.ts:85` 호출; 공정별 작업 실적(양품/불량) 등록 | `POST /api/v2/production/outputs` (`route.ts:4`) 또는 `POST /api/v2/production/bom-routing` | **v2 엔드포인트 구현 완료**. 클라이언트 훅 호출 전환 필요. |
