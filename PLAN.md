---
intent: "PGR34-NU6 — 조사 보고서(ag-inv-nu/REPORT_AG-INV-NU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/production/equipment/page.tsx"
  - "src/app/[lang]/production/equipment/components/EquipmentContent.tsx"
  - "src/hooks/useEquipments.parts.ts"
  - "src/app/[lang]/production/equipment/components/MicroStopModal.tsx"
  - "src/app/[lang]/production/shifts/page.tsx"
  - "src/app/[lang]/production/shifts/components/ShiftsContent.tsx"
  - "src/components/production/__tests__/equipment_shifts.ui.test.tsx"
  - "tests/pg/w4_production_equipment_shifts.test.ts"
  - "REPORT_PGR34-NU6.md"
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

### [N-U6] 설비 예지보전(PM/샷수) 및 교대근무 스케줄(Shifts) 화면 연결 계약 (6개 파일)
- **intent**: 설비 샷수 플러시를 `/api/v2/production/equipment`로 전환하고, `ShiftsContent`의 Firestore 실시간 구독을 `/api/v2/r/employees` 및 `/api/v2/r/shift-assignments`로 전환
- **owns**:
  - `src/app/[lang]/production/equipment/page.tsx`
  - `src/app/[lang]/production/equipment/components/EquipmentContent.tsx`
  - `src/hooks/useEquipments.parts.ts`
  - `src/app/[lang]/production/equipment/components/MicroStopModal.tsx`
  - `src/app/[lang]/production/shifts/page.tsx`
  - `src/app/[lang]/production/shifts/components/ShiftsContent.tsx`
  - `src/components/production/__tests__/equipment_shifts.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_production_equipment_shifts.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should flush edge shots buffer via /api/v2/production/equipment and record downtime event`
  - 단언:
    - `expect(flushRes.status).toBe(200)` (`POST /api/v2/production/equipment`, `{ action: 'flush_shots' }`)
    - `expect(downtimeRes.status).toBe(201)` (`POST /api/v2/r/downtime-events`)
- **서버가 "없음"이라 막히는 항목**:
  - 설비 OEE 종합 KPI 집계 기능(N-S 배포 전까지 OeeRecordPanel 준비 중 안내 유지).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/equipment` | `src/app/[lang]/production/equipment/components/EquipmentContent.tsx` | v2 훅 · `useV2Mutation('maintenance-work-orders')` (`EquipmentContent.tsx:22`)<br>훅 호출 · `useEquipments` (`:23`) | 보전지시: `/api/v2/r/maintenance-plans`<br>설비: `/api/v2/r/equipment` | 정비 작업지시서 발행(`handleCreateWorkOrder`): `POST /api/v2/r/maintenance-work-orders` (또는 `/api/v2/r/maintenance-plans`) | 부분 |
  | `[lang]/production/equipment` | `src/hooks/useEquipments.parts.ts` | 옛 API · `POST /api/production/flush-shots` (`useEquipments.parts.ts:50`) | 설비처리 전용: `POST /api/v2/production/equipment` (`src/app/api/v2/production/equipment/route.ts:5`) | 샷수 플러시(`flushShots`): 옛 `POST /api/production/flush-shots` → `POST /api/v2/production/equipment` (`action: flush_shots`) | 레거시의존 |
  | `[lang]/production/equipment` | `src/app/[lang]/production/equipment/components/MicroStopModal.tsx` | 옛 API · `POST /api/production/micro-stop` (`MicroStopModal.tsx:32`) | 정지이력: `/api/v2/r/downtime-events` (`src/app/api/v2/r/[resource]/route.ts:11`) | 미세 정지 등록: 옛 `POST /api/production/micro-stop` → `POST /api/v2/r/downtime-events` | 레거시의존 |
  | `[lang]/production/shifts` | `src/app/[lang]/production/shifts/components/ShiftsContent.tsx` | **Firestore 직접** · `Users` onSnapshot (`ShiftsContent.tsx:47`)<br>**Firestore 직접** · `Companies/{cc}/ShiftSchedules/{week}` onSnapshot (`:58`)<br>옛 API · `POST /api/production/shifts-sync` (`:92`) | 직원: `/api/v2/r/employees` 또는 `/api/v2/hr/employees`<br>근무패턴: `/api/v2/r/shift-patterns`<br>근무배정: `/api/v2/r/shift-assignments`<br>근태엔진: `/api/v2/engines/attendance/run` | 교대근무 스케줄 저장 & 근태 동기화(`handleSaveSchedule`): 옛 `POST /api/production/shifts-sync` → 대응 v2: `POST /api/v2/r/shift-assignments` + 근태 배치 | 레거시의존 |
  | `production/` | `flush-shots/route.ts` | `useEquipments.parts.ts:50` 호출; 엣지 DB에 누적된 설비 샷수 일괄 서버 반영 | `POST /api/v2/production/equipment` (`action: flush_shots`, `route.ts:5`) | **v2 엔드포인트 구현 완료**. 클라이언트 훅 호출 전환 필요. |
  | `production/` | `micro-stop/route.ts` | `MicroStopModal.tsx:32` 호출; 설비 미세 정지 이벤트 수동 등록 | `POST /api/v2/r/downtime-events` (`src/app/api/v2/r/[resource]/route.ts:101`) | **v2 범용 자원 등록 완료**. 클라이언트 모달 호출 전환 필요. |
  | `production/` | `shifts-sync/route.ts` | `ShiftsContent.tsx:92` 호출; 주차별 교대근무 스케줄 저장 및 근태 자동 연동 | 대응 v2: **없음** (교대근무 저장과 근태 원자적 동기화 엔드포인트 미구현) | `shift-assignments` 배치 저장 및 근태 연동 엔드포인트 신설 필요. |
