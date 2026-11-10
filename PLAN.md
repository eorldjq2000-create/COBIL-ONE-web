---
intent: "PGR36-FIX6 — 합류 레인 PG 실패 4건 중 시험이 틀린 3건을 새 동작에 맞게 고친다(서버는 고치지 않는다): ① 채용 확정은 좌석·신원 기능 합류 전까지 서버가 일부러 503 으로 막는데 시험 하나가 200 을 기대, ② 설비 가동률은 다른 레인이 실제로 구현했는데 시험이 옛 503 을 기대, ③ A/S 배정 전이 시험이 존재하지 않는 입력 형식과 허용되지 않는 전이를 보냄."
risk: medium
bundle: "PG 시험 오기 3건 — 모두 클로드가 원인 확정(조사 에이전트 실행 재현), 서버 변경 없음."
owns:
  - "tests/pg/w4_h_recruiting.test.ts"
  - "tests/pg/w4_n_shift_equipment.test.ts"
  - "tests/pg/w4_service_tickets.test.ts"
  - "REPORT_PGR36-FIX6.md"
owns_source: "클로드 확인(11-10 20:55) — 합류 레인 pgr35-all 에서 4건 재현. ① src/server/hr/w4/recruitingActions.ts:27-28 이 좌석(B)·신원(C) 합류 전까지 dependencyUnavailable('RECRUITING_HIRE_SEATS') 로 의도적으로 막음(PGR18-HSB 부터). 같은 시험 파일 :147-156 은 503 W4_RECRUITING_HIRE_SEATS_UNAVAILABLE 을 기대하고 통과, :182-190 은 aal2 로 200 을 기대(PGR34-HU5 커밋 a6a56a75). ② src/app/api/v2/production/equipment/route.ts:31-42 가 kpi 모드를 실제 계산(PGR33-NS 4c86d272), tests/pg/w4_n_shift_equipment.test.ts:105-106 은 옛 503 EQUIPMENT_KPI_BASIS_NOT_INTEGRATED 를 기대. 계산식 src/server/production/w4/equipment.ts:130-140 calculateEquipmentOee, 계획 시간 route.ts:34 days 계산. ③ tests/pg/w4_service_tickets.test.ts:54-60 이 본문 target_status 를 보내지만 src/app/api/v2/r/[resource]/[id]/transition/route.ts:19-24 는 from·to 엄격 스키마, 전이표 src/server/resources/domains/groupware_service_service.ts:87-93 은 RECEIVED 에서 TRIAGED 를 거쳐 ASSIGNED."
verify: "npx tsc --noEmit && npx vitest run -c vitest.pg.config.mts tests/pg/w4_h_recruiting.test.ts tests/pg/w4_n_shift_equipment.test.ts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**서버 코드 수정 금지. 시험 삭제·skip·todo 금지, 단언 수 줄이기 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **채용 확정(tests/pg/w4_h_recruiting.test.ts:182-190).** aal2 토큰으로 hire 를 부르는 단언을 `expect(hireRes.status).toBe(503)` 과 `error.code === 'W4_RECRUITING_HIRE_SEATS_UNAVAILABLE'` 로 바꾸고, 부수 효과 0 단언을 더한다: 지원서(application) 행의 단계·row_version 이 호출 전과 같다, 사번 'EMP_HIRED_01' 직원 행이 생기지 않았다. 시험 제목은 '채용 확정은 좌석·신원 합류 전까지 막혀 있고 아무것도 바뀌지 않는다(…), 평가·교육 등록은 v2 로 동작한다' 꼴로 바꾼다. 그 뒤 평가(MBO)·교육 등록 단계는 그대로 두되, 그 단계가 채용 결과(직원 행 등)에 기대는 단언이 있으면 그 줄을 REPORT 에 적고 멈춘다.
2. **설비 가동률(tests/pg/w4_n_shift_equipment.test.ts:105-106).** `expect(kpi.status).toBe(200)`, 본문 equipment_id 가 입력과 같음, events_count 1, availability_rate 0.9972(11월 1~30일 30일 = 2,592,000초 계획, 정지 7,200초 — route.ts:34 와 equipment.ts:130-135 그대로 계산), oee 0.9972, basis.starts_on '2026-11-01', basis.ends_on '2026-11-30'. 기대값은 시험 안에서 같은 식으로 계산하지 말고 숫자로 고정한다.
3. **A/S 배정 전이(tests/pg/w4_service_tickets.test.ts:54-60).** 본문을 `{ from: 'RECEIVED', to: 'TRIAGED' }` 로 보내 200, 이어서 `{ from: 'TRIAGED', to: 'ASSIGNED' }` 로 200, 각 뒤에 DB 의 상태가 그 값인지 단언. 잘못된 전이 `{ from: 'RECEIVED', to: 'ASSIGNED' }`(다른 새 접수 건) → 400 이고 상태 불변 단언 1개 추가. :62 이후 부품·완료 단계는 v2 서버 경로가 아직 없어 이번에 고치지 않는다 — 그 이후 줄은 건드리지 말고, 이 파일 전체 실행 결과에서 :62 이후 실패가 남는다는 사실과 첫 실패 줄을 REPORT 에 적는다(서버 신설은 다른 계약).
4. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 두 파일 통과 원문, w4_service_tickets.test.ts 실행 원문(:62 이후 실패 위치 확인용). 바꾼 파일별 expect 줄 수 전후를 REPORT 에.

## 금지
- src/server/hr/w4/recruitingActions.ts:27-28 의 막음 제거, src/server/resources/domains/groupware_service_service.ts:87-93 전이표 변경, src/app/api/v2/production/equipment/route.ts 수정.
- 단언을 toBeDefined·toBeGreaterThan 같은 느슨한 꼴로 바꾸는 것, 기대값을 서버 계산식 호출로 대체하는 것.
- owns 밖 파일 수정.
