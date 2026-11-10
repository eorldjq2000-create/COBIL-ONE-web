---
intent: "PGR34-NU7 — 조사 보고서(ag-inv-nu/REPORT_AG-INV-NU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/production/costing/page.tsx"
  - "src/components/costing/MonthlyActualTab.tsx"
  - "src/components/costing/CostSettingsTab.tsx"
  - "src/app/[lang]/production/subcontract/page.tsx"
  - "src/components/production/subcontract/SubcontractDashboard.tsx"
  - "src/components/production/subcontract/SubcontractIssueModal.tsx"
  - "src/components/production/subcontract/SubcontractReceiveModal.tsx"
  - "src/components/production/subcontract/SubcontractSettleModal.tsx"
  - "src/components/production/__tests__/costing_subcontract.ui.test.tsx"
  - "tests/pg/w4_production_costing_subcontract.test.ts"
  - "REPORT_PGR34-NU7.md"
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

### [N-U7] 월 실제/표준원가(Costing) 및 외주관리(Subcontract) 화면 연결 계약 (6개 파일)
- **intent**: 외주관리 화면의 사급자재 출고/가공품 입고/정산 모달을 `/api/v2/production/subcontract`에 연결하고 원가 엑셀 내보내기 파일 API 연동
- **owns**:
  - `src/app/[lang]/production/costing/page.tsx`
  - `src/components/costing/MonthlyActualTab.tsx`
  - `src/components/costing/CostSettingsTab.tsx`
  - `src/app/[lang]/production/subcontract/page.tsx`
  - `src/components/production/subcontract/SubcontractDashboard.tsx`
  - `src/components/production/subcontract/SubcontractIssueModal.tsx`
  - `src/components/production/subcontract/SubcontractReceiveModal.tsx`
  - `src/components/production/subcontract/SubcontractSettleModal.tsx`
  - `src/components/production/__tests__/costing_subcontract.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_production_costing_subcontract.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should process subcontract issue, receive, and settlement via /api/v2/production/subcontract`
  - 단언:
    - `expect(issueRes.status).toBe(200)` (`POST /api/v2/production/subcontract`, `{ action: 'issue' }`)
    - `expect(receiveRes.status).toBe(200)` (`POST /api/v2/production/subcontract`, `{ action: 'receive' }`)
    - `expect(settleRes.status).toBe(200)` (`POST /api/v2/production/subcontract`, `{ action: 'settle' }`)
- **서버가 "없음"이라 막히는 항목**:
  - N-S의 원가 설정 엔드포인트 배포 전까지 `CostSettingsTab` 준비 중 유지.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/costing` | `src/components/costing/CostSettingsTab.tsx` | 로컬 폼 상태 (`CostSettingsTab.tsx:10-13`) | 대응 v2: **없음** (원가 설정 전용 `cost_settings` 엔드포인트 부재; `system_settings` 자원 또는 `src/server/costing/settings.ts` 필요) | 저장 클릭 시 준비 중 안내 토스트 (`:18`) | 부분(준비중) |
  | `[lang]/production/costing` | `src/components/costing/MonthlyActualTab.tsx` | v2 훅 · `useV2List('items')` (`MonthlyActualTab.tsx:40`)<br>v2 엔드포인트 · `GET /api/v2/engines/costing?month=...` (`:55`)<br>v2 엔드포인트 · `GET /api/v2/engines/costing/[id]` (`:62`) | 원가엔진: `/api/v2/engines/costing`<br>원가상세: `/api/v2/engines/costing/[id]`<br>원가자원: `/api/v2/r/cost-runs` | ① 실제원가 계산 실행: `POST /api/v2/engines/costing/run` (`src/app/api/v2/engines/costing/run/route.ts:21`)<br>② 엑셀 내보내기: **준비 중 안내** (`:96`) | **완료 (v2 단독)** |
  | `[lang]/production/subcontract` | `src/components/production/subcontract/SubcontractDashboard.tsx` | v2 훅 · `useV2List('subcontract-orders')` (`SubcontractDashboard.tsx:49`)<br>v2 훅 · `useV2List('parties')` (`:50`)<br>v2 실시간 · `useV2Realtime` (`:52`) | 외주발주: `/api/v2/r/subcontract-orders`<br>외주처: `/api/v2/r/parties`<br>외주통합: `/api/v2/production/subcontract` (`src/app/api/v2/production/subcontract/route.ts:4`) | 탭 필터링 및 모달 오픈 | 부분 |
  | `[lang]/production/subcontract` | `src/components/production/subcontract/SubcontractIssueModal.tsx` | Props 전달 (`order`) | 외주자재출고: `/api/v2/production/subcontract` (`action: issue`) | 사급 자재 출고: **준비 중 안내** (`SubcontractIssueModal.tsx:35`) | 부분(준비중) |
  | `[lang]/production/subcontract` | `src/components/production/subcontract/SubcontractReceiveModal.tsx` | Props 전달 (`order`) | 외주입고: `/api/v2/production/subcontract` (`action: receive`) | 가공품 입고: **준비 중 안내** (`SubcontractReceiveModal.tsx:36`) | 부분(준비중) |
  | `[lang]/production/subcontract` | `src/components/production/subcontract/SubcontractSettleModal.tsx` | Props 전달 (`order`) | 외주정산: `/api/v2/production/subcontract` (`action: settle`) | 외주 가공비 정산: **준비 중 안내** (`SubcontractSettleModal.tsx:35`) | 부분(준비중) |
  | `costing/` | `runs/[month]/export/route.ts` | 월별 실제원가 계산 결과 엑셀 추출 (`MonthlyActualTab.tsx:96`) | 대응 v2: **없음** (원가 엑셀 내보내기 전용 v2 엔드포인트 미구현) | 파일 다운로드 공용 v2 서비스 연계 필요. |
  | `costing/` | `settings/route.ts` | 시간당 표준임률 및 제조간접비 배부기준 설정 조회/저장 | 대응 v2: **없음** (`CostSettingsTab.tsx:18` 준비 중 안내) | 원가 설정 전용 v2 자원 신설 필요. |
