---
intent: "PGR34-NU4 — 조사 보고서(ag-inv-nu/REPORT_AG-INV-NU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/production/mrp/page.tsx"
  - "src/app/[lang]/production/mrp/components/MrpContent.tsx"
  - "src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx"
  - "src/app/[lang]/production/mrp/components/MrpRunsHistory.tsx"
  - "src/app/[lang]/production/crp/page.tsx"
  - "src/components/production/crp/CrpContainer.tsx"
  - "src/components/production/crp/__tests__/mrp_crp.ui.test.tsx"
  - "tests/pg/w4_production_mrp_crp.test.ts"
  - "REPORT_PGR34-NU4.md"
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

### [N-U4] MRP 자재소요계획 및 CRP 능력계획 화면 연결 계약 (6개 파일)
- **intent**: `[lang]/production/mrp` 화면의 옛 `/api/mrp/explode`, `/api/mrp/runs` 호출을 `POST /api/v2/engines/mrp/run`, `GET /api/v2/engines/mrp`로 100% 전환하고 CRP 연동 검증
- **owns**:
  - `src/app/[lang]/production/mrp/page.tsx`
  - `src/app/[lang]/production/mrp/components/MrpContent.tsx`
  - `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx`
  - `src/app/[lang]/production/mrp/components/MrpRunsHistory.tsx`
  - `src/app/[lang]/production/crp/page.tsx`
  - `src/components/production/crp/CrpContainer.tsx`
  - `src/components/production/crp/__tests__/mrp_crp.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_production_mrp_crp.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should execute MRP run via /api/v2/engines/mrp/run and load runs history from v2`
  - 단언:
    - `expect(mrpRunRes.status).toBe(200)` (`POST /api/v2/engines/mrp/run`)
    - `expect(mrpRunRes.body.mrp_run_id).toBeDefined()`
    - `expect(mrpHistoryRes.status).toBe(200)` (`GET /api/v2/engines/mrp`)
- **서버가 "없음"이라 막히는 항목**:
  - N-S의 부족자재 발주서 일괄 자동 생성 엔드포인트 신설 전까지는 `handleGeneratePurchaseOrders` 기능 보류 필요.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/crp` | `src/components/production/crp/CrpContainer.tsx` | v2 훅 · `useV2List('crp-loads')` (`CrpContainer.tsx:31`)<br>v2 훅 · `useV2List('mrp-runs')` (`:32`) | CRP 부하: `/api/v2/r/crp-loads`<br>MRP 실행: `/api/v2/r/mrp-runs`<br>CRP 상세: `/api/v2/engines/crp/[id]` | 능력소요계획 계산 실행: `POST /api/v2/engines/crp/run` (`src/app/api/v2/engines/crp/run/route.ts:5`) | **완료 (v2 단독)** |
  | `[lang]/production/mrp` | `src/app/[lang]/production/mrp/components/MrpContent.tsx` | 옛 API · `POST /api/mrp/explode` (`MrpContent.tsx:64`)<br>옛 API · `POST /api/mrp/generate-po` (`:110`) | MRP 전개/실행: `POST /api/v2/engines/mrp/run` (`src/app/api/v2/engines/mrp/run/route.ts:11`)<br>발주 생성: 대응 v2 **없음** (부족자재 PO 일괄 자동 생성 엔드포인트 미구현) | ① MRP 전개 연산(`handleRunMRP`): 옛 `POST /api/mrp/explode` → `POST /api/v2/engines/mrp/run`<br>② 부족자재 PO 일괄 생성(`handleGeneratePurchaseOrders`): 옛 `POST /api/mrp/generate-po` → 대응 v2 **없음** (PO 직접 생성 브릿지 필요) | 레거시의존 |
  | `[lang]/production/mrp` | `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx` | **Firestore 직접** · `Companies/{cc}/BOM/{bomId}` getDoc (`MrpCreateProductionOrderButton.tsx:76, 85`)<br>옛 API · `POST /api/trade/production-orders` (`:128`) | BOM: `/api/v2/r/boms`<br>생산지시: `/api/v2/r/production-orders`<br>권고적용: `POST /api/v2/production/recommendations` (`src/app/api/v2/production/recommendations/route.ts:4`) | 생산지시 등록(`handleCreateOrder`): 옛 `POST /api/trade/production-orders` → 대응 v2: `POST /api/v2/r/production-orders` | 레거시의존 |
  | `[lang]/production/mrp` | `src/app/[lang]/production/mrp/components/MrpRunsHistory.tsx` | 옛 API · `GET /api/mrp/runs` (`MrpRunsHistory.tsx:52`) | MRP 이력: `GET /api/v2/engines/mrp` (`src/app/api/v2/engines/mrp/route.ts:5`)<br>상세: `GET /api/v2/engines/mrp/[id]` (`src/app/api/v2/engines/mrp/[id]/route.ts:5`)<br>자원: `GET /api/v2/r/mrp-runs` | 실행 이력 선택 로드 | 레거시의존 |
  | `mrp/` | `explode/route.ts` | `MrpContent.tsx:64` 호출; 목표 수량/납기 기준 리드타임 역산 및 소요량 전개 | `POST /api/v2/engines/mrp/run` (`src/app/api/v2/engines/mrp/run/route.ts:11`) | v2 mrp 엔진 라우트로 대체 가능. 클라이언트 호출 전환 필요. |
  | `mrp/` | `generate-po/route.ts` | `MrpContent.tsx:110` 호출; 부족 자재 목록 기반 협력사별 구매발주서(PO) 자동 발행 | 대응 v2: **없음** (구매발주서 일괄 변환 엔드포인트 부재) | `POST /api/v2/purchasing/orders` 또는 `/api/v2/d/purchase-orders` 연계 브릿지 필요. |
  | `mrp/` | `runs/route.ts` | `MrpRunsHistory.tsx:52` 호출; 과거 MRP 전개 이력 목록 조회 | `GET /api/v2/engines/mrp` (`src/app/api/v2/engines/mrp/route.ts:5`) | v2 mrp 엔진 라우트로 대체 가능. |
  | `production/` | `crp/run/route.ts` | 능력소요계획(CRP) 연산 실행 | `POST /api/v2/engines/crp/run` (`src/app/api/v2/engines/crp/run/route.ts:5`) | `CrpContainer.tsx`에서 이미 v2 엔드포인트를 직접 소비 중. 레거시 미사용. |
  | `trade/` | `production-orders/route.ts` | `useProductionOrderActions.ts:39`, `MrpCreateProductionOrderButton.tsx:128` 호출; 생산지시 생성 | `POST /api/v2/r/production-orders` (`src/app/api/v2/r/[resource]/route.ts:101`) | **v2 범용 자원 등록 완료**. 클라이언트 호출 전환 필요. |
