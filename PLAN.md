---
intent: "PGR37-UU2 — 조사 보고서(ag-inv-uu/REPORT_AG-INV-UU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/portal/page.tsx"
  - "src/components/portal/PortalSummaryCards.tsx"
  - "src/components/portal/DeliveryNoteModal.tsx"
  - "src/components/portal/ShipmentStatusBadge.tsx"
  - "src/components/portal/OrderStatusBadge.tsx"
  - "src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx"
  - "src/components/portal/portalComponents.test.ts"
  - "src/lib/portal/client/portalApi.test.ts"
  - "tests/pg/w4_u_http.test.ts"
  - "REPORT_PGR37-UU2.md"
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

### 묶음 2: U-U2 — 포털 대시보드 요약 화면 연결 계약 (5개 파일)
- **intent**: 포털 메인 요약 화면 및 요약 지표 카드, 명세서 모달을 v2 엔드포인트로 전환
- **owns**:
  - `src/app/[lang]/portal/page.tsx`
  - `src/components/portal/PortalSummaryCards.tsx`
  - `src/components/portal/DeliveryNoteModal.tsx`
  - `src/components/portal/ShipmentStatusBadge.tsx`
  - `src/components/portal/OrderStatusBadge.tsx`
  - `src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load summary cards and recent shipments from /api/v2/portal/summary and /api/v2/portal/shipments`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/summary', expect.anything())`
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments', expect.anything())`
    - `expect(screen.getByText('미결 주문')).toBeInTheDocument()`
- **서버가 "없음"이라 막히는 항목**:
  - `GET /api/v2/portal/summary` 및 `GET /api/v2/portal/shipments/[id]/delivery-note` 엔드포인트가 U-S에서 배포되기 전까지는 단일 호출로 요약 지표 및 명세서 모달 렌더링 불가.
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 없음 (대시보드 요약 및 최근 출하 목록 조회 전용 읽기 화면). 모달 내 "인쇄 및 PDF" 버튼(`DeliveryNoteModal.tsx:37`)은 `window.print()` 브라우저 로컬 동작으로 멱등키 비대상임.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/components/portal/portalComponents.test.ts`
  - `src/lib/portal/client/portalApi.test.ts`
  - `tests/pg/w4_u_http.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/portal` | `src/components/portal/DeliveryNoteModal.tsx` | Props 전달 (`note`: `PortalDeliveryNoteView`) · `src/components/portal/DeliveryNoteModal.tsx:10` | 대응 v2: **없음** (거래명세서 출력용 공급자·공급받는자·단가·규격·품목 조인 전용 DTO 엔드포인트 부재) | 쓰기 없음 (브라우저 `window.print()` 로컬 인쇄 동작, `:22`) | 레거시의존 |
  | `[lang]/portal` | `src/components/portal/ShipmentStatusBadge.tsx` | Props 전달 (`status`) · `src/components/portal/ShipmentStatusBadge.tsx:8` | 순수 프레젠테이션 (서버 불필요) | 쓰기 없음 (상태 뱃지 표시) | **완료 (순수 UI)** |
  | `[lang]/portal` | `src/components/portal/OrderStatusBadge.tsx` | Props 전달 (`stage`) · `src/components/portal/OrderStatusBadge.tsx:8` | 순수 프레젠테이션 (서버 불필요) | 쓰기 없음 (단계 뱃지 표시) | **완료 (순수 UI)** |
