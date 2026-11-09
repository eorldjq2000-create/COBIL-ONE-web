---
intent: "W4-PS — 조사 보고서(A:/lanes/ag-inv-pu/REPORT_AG-INV-PU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/server/documents/domains/purchase-requisition.ts"
  - "src/server/documents/index.ts"
  - "src/app/api/v2/purchasing/orders/[id]/close/route.ts"
  - "src/server/purchasing/order.ts"
  - "tests/pg/w4_purchasing_server_pr.test.ts"
  - "REPORT_W4-PS.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일이 필요하면 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [P-S] 서버 선행 계약: 구매요청 문서 엔진 및 잔량 마감 라우트 신설
- **intent**: 구매요청서 머리글+행 원자 저장 문서 엔진(`POST /api/v2/d/purchase-requisitions`) 및 발주 잔량 마감(`POST /api/v2/purchasing/orders/[id]/close`) 신설
- **owns**:
  - `src/server/documents/domains/purchase-requisition.ts` (신설)
  - `src/server/documents/index.ts`
  - `src/app/api/v2/purchasing/orders/[id]/close/route.ts` (신설)
  - `src/server/purchasing/order.ts`
  - `tests/pg/w4_purchasing_server_pr.test.ts` (신설)
- **실패하는 시험 후보**:
  - 이름: `should create purchase requisition with lines atomically via /api/v2/d/purchase-requisitions`
  - 단언:
    - `expect(res.status).toBe(201)`
    - `expect(res.body.header.id).toBeDefined()`
    - `expect(res.body.lines.length).toBe(2)`
    - `expect(res.body.header.status).toBe('DRAFT')`

