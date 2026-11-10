---
intent: "PGR33-TU5 — 조사 보고서(ag-inv-tu/REPORT_AG-INV-TU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/trade/imports/ImportCreateModal.tsx"
  - "src/components/trade/imports/ImportShipmentTab.tsx"
  - "src/components/trade/imports/ImportCustomsTab.tsx"
  - "src/components/trade/imports/ImportCostsAndLandedTab.tsx"
  - "src/components/trade/imports/ImportSettlementTab.tsx"
  - "src/app/[lang]/orders/imports/__tests__/imports.ui.test.tsx"
  - "src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx"
  - "REPORT_PGR33-TU5.md"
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

### 묶음 5: T-U5 — 수입 관리 화면 및 선적·통관·부대비용 배부·외화정산 연결 계약
- **intent**: 수입 화면의 준비 중 표시를 해소하고 기구현된 v2 전용 통관, 부대비용 배부, 외화 정산 엔드포인트와 100% 결합
- **owns**:
  - `src/components/trade/imports/ImportCreateModal.tsx`
  - `src/components/trade/imports/ImportShipmentTab.tsx`
  - `src/components/trade/imports/ImportCustomsTab.tsx`
  - `src/components/trade/imports/ImportCostsAndLandedTab.tsx`
  - `src/components/trade/imports/ImportSettlementTab.tsx`
  - `src/app/[lang]/orders/imports/__tests__/imports.ui.test.tsx`
  - `src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx`
- **실패하는 시험 후보**:
  - 이름: `should clear customs and allocate landed costs via /api/v2/trade/imports/[id]/customs and allocate`
  - 단언:
    - `expect(customsRes.status).toBe(200)` (POST `/api/v2/trade/imports/${id}/customs`)
    - `expect(customsRes.body.status).toBe('CUSTOMS_CLEARED')`
    - `expect(allocateRes.status).toBe(200)` (POST `/api/v2/trade/imports/${id}/allocate`)
    - `expect(allocateRes.body.status).toBe('RECEIVED')`
- **서버가 "없음"이라 막히는 항목**:
  - **없음** (서버 측 `src/app/api/v2/trade/imports/[id]/**` 엔드포인트가 이미 준비되어 있어 UI 결합 즉시 진행 가능).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/imports` | `src/components/trade/imports/ImportCreateModal.tsx` | v2 훅 · `useTradeParties()` (`:21`)<br>v2 뮤테이션 · `useTradeWrite('import-shipments')` (`:22`)<br>준비중 알림 · `src/components/trade/TradePending.tsx:53` | 범용 생성: `POST /api/v2/r/import-shipments` (`src/app/api/v2/r/[resource]/route.ts:101`)<br>전용 생성: `POST /api/v2/trade/imports` (`src/app/api/v2/trade/imports/route.ts:6`) | 수입 선적 신규 등록 (`write`) | 부분 (입력폼 준비중 잔존) |
  | `[lang]/orders/imports` | `src/components/trade/imports/ImportShipmentTab.tsx` | v2 뮤테이션 · `useTradeWrite('import-shipments')` (`:25`)<br>준비중 알림 · `TradePending:49` | 범용 수정: `PATCH /api/v2/r/import-shipments/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`) | 선적 기본정보(인코텀즈, 운송편, 일자) 수정 | 부분 (연계기능 준비중 잔존) |
  | `[lang]/orders/imports` | `src/components/trade/imports/ImportCustomsTab.tsx` | v2 훅 · `useV2List('customs-declarations')` (`:23`)<br>v2 뮤테이션 · `useTradeWrite('customs-declarations')` (`:25`)<br>준비중 알림 · `TradePending:67` | 범용 조회: `GET /api/v2/r/customs-declarations` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>전용 통관: `POST /api/v2/trade/imports/[id]/customs` (`src/app/api/v2/trade/imports/[id]/customs/route.ts:6`) | 수입신고서 등록 및 통관 상태 전이 (`CUSTOMS_CLEARED`) | 부분 (현재 범용 자원 등록만 수행, 전용 라우트 미연결) |
  | `[lang]/orders/imports` | `src/components/trade/imports/ImportCostsAndLandedTab.tsx` | v2 훅 · `useV2List('landed-costs')` (`:26`)<br>v2 뮤테이션 · `useTradeWrite('landed-costs')` (`:28`)<br>준비중 알림 · `TradePending:124` | 범용 조회: `GET /api/v2/r/landed-costs`<br>전용 배부: `POST /api/v2/trade/imports/[id]/allocate` (`src/app/api/v2/trade/imports/[id]/allocate/route.ts:6`, requireMfa: true) | 부대비용 등록 및 입고원가 배부 계산 트리거 | 부분 (비용 등록만 v2 동작, 배부 트리거 미연결) |
  | `[lang]/orders/imports` | `src/components/trade/imports/ImportSettlementTab.tsx` | 순수 stub · `TradePending:8` ("외화 결제·외환차손익 전표 발행은 준비 중입니다.") | 전용 정산: `POST /api/v2/trade/imports/[id]/settle` (`src/app/api/v2/trade/imports/[id]/settle/route.ts:6`, requireMfa: true) | 외화 결제 실행 및 상태 전이 (`SETTLED`) | 준비중(미연결) |
  | `trade/imports/[id]/costs/route.ts` | `ImportCostsAndLandedTab.tsx:28` 호출; 부대비용 등록/배부 | 등록: `POST /api/v2/r/landed-costs`<br>배부실행: `POST /api/v2/trade/imports/[id]/allocate` (`src/app/api/v2/trade/imports/[id]/allocate/route.ts:6`) | **v2 엔드포인트 구현 완료**. |
  | `trade/imports/[id]/customs/route.ts` | `ImportCustomsTab.tsx:25` 호출; 통관 신고 및 확정 | `POST /api/v2/trade/imports/[id]/customs` (`src/app/api/v2/trade/imports/[id]/customs/route.ts:6`) | **v2 엔드포인트 구현 완료**. |
