# PRD — 품질 검사 (검사 기준서 · 측정값 · 입고 연결 · LOT · 특채)

> 설계 폴더: `docs/design/quality-inspection/` (PRD · SPEC · FLOW · WIREFRAME). 코드 근거는 `파일:행`(경로는 `src/` 기준, 2026-10-03 조사, 읽기 전용).
> 판정 기준(사장님 취지): 품질(qms)은 별도 모듈이다. **품질 모듈 하나만 사도 입고·공정·출하 검사를 단독으로 끝낼 수 있어야 한다.** 영업·SCM·회계를 같이 산 회사에는 연결이 더해질 뿐, 없다고 품질이 못 쓰이면 안 된다. 외부 API 연동 없음.
> 대상 산출물: 품질 대시보드의 "검사 대기"·"검사 기준서" 탭과 검사 입력 화면, 신규 API(`/api/qms/specs`·`inspections/[id]/execute`·`inspections/[id]/concession`·`lots`), 입고 검수 연결, 성적서(CoA) 시험 항목 자동 채움.

## 1. 문제

- 검사 기록이 `defect_count`·`sample_size` 두 숫자뿐이다(`app/api/qms/inspections/route.ts:140-156`). **무엇을 어떤 기준으로 쟀는지(치수·무게·외관) 남는 곳이 없다.** 기준서도 측정값도 없어 "검사했다"는 증명이 안 되고, 성적서 시험 항목은 늘 빈 배열이다(`components/qms/tabs/QmsInspectionsTab.tsx:35-39` 가 `insp.test_items` 를 읽지만 검사 문서에 그 필드가 없다).
- 입고 검수(`INBOUND_CHECK`)는 재고를 올리고 불량을 `Returns` 로 보낼 뿐 품질 문서와 LOT 에 이어지지 않는다(`services/scm/scm-actions/shipments.ts:106-123`). LOT 은 데모 시드에서만 생기고(`app/api/companies/seed-demo/route.ts:91-100`), 보류 모달은 `lot_id` 를 사람이 직접 타이핑한다(`components/qms/QmsDashboardView.tsx:93-97`).
- 불합격(FAIL)은 `status:'NCR_TRIGGERED'` 라벨만 붙고(`inspections/route.ts:148`) 예외적으로 쓰겠다는 "특채"를 기록할 곳이 없다. 상태머신엔 `CONDITIONAL_PASS` 가 있으나 검사 라우트는 쓰지 않는다(`lib/state-machines/assertTransition.ts:28-35`, 같은 파일의 `QMS_CAPA` 만 `capas/route.ts:177` 이 호출).
- 입고 검수를 쓰는 SCM 구독사는 품질을 같이 사도 두 모듈이 따로 논다. 반대로 품질만 산 회사는 입고 검수 API 를 부를 수도 없다(`lib/subscription/apiModuleGate.ts:85` `INBOUND_CHECK: ['sales','scm']`).

## 2. 사용자

| 사용자 | 하는 일 |
|---|---|
| 품질 쓰기 권한자(master/admin 또는 `canWriteProduction`, `lib/qms/qmsPermission.ts`) | 기준서 등록·새 버전, 검사 대기 등록, 측정값 입력·판정 |
| 품질 승인자(master/admin 또는 직급 팀장 이상 + 쓰기 권한) | 불합격 건 특채 승인 |
| 품질 보기 권한자(`canViewProduction`) | 대기 목록·기준서·측정 결과 열람 |
| 창고 담당(SCM 구독사) | 평소처럼 입고 검수. 품질 구독사면 "검사 대기"가 자동으로 생긴다 |

## 3. 모듈 조합별 동작 (핵심)

| 구독 | 입고 검사 | 공정·출하 검사 | LOT |
|---|---|---|---|
| 품질만 | 품질 화면에서 "검사 대기 등록"(LOT·품목·수량 직접 입력) → 측정 | 같은 화면 | 검사 등록 때 없으면 `MANUAL` LOT 생성 |
| 품질 + SCM(또는 영업) | 입고 검수 확정 시 LOT 자동 생성 + 기준서 있으면 검사 대기 자동 생성. 수동 등록도 가능 | 품질 화면 | 입고 시 `INBOUND` LOT |
| SCM 만(품질 미구독) | **지금과 완전히 같다**(LOT·대기 생성 0건, 응답 변화 없음) | 해당 없음 | 없음 |

## 4. 목표

1. **검사 기준서**: 품목+검사 유형별로 측정 항목(이름·방법·단위·하한·상한·목표·수치/합부)과 AQL 수준을 등록. 고치면 새 버전이 되고 이전 버전은 보관된다.
2. **측정값 기반 판정**: 시료×항목 표를 입력하면 항목별 합부 → 불량 시료 수 → AQL 합격 판정 수까지 서버가 계산. 클라이언트가 보낸 판정·불량 수는 무시.
3. **특채**: 불합격을 사유·승인자와 함께 조건부 합격으로 바꾸되, 원 판정(FAIL)은 지워지지 않는다. LOT 보류가 풀리고 "특채" 표시가 남는다.
4. **입고 연결**: 품질 구독사의 입고 검수가 LOT 과 검사 대기를 만든다. 검사 결과가 불합격이면 그 LOT 이 자동 보류된다.
5. **LOT 스키마 통일**: 실제로 읽히고 있는 쪽(데모 시드·보류 API)으로 한 벌만 둔다.
6. **성적서**: 시험 항목을 기준서·측정값에서 서버가 채운다(클라이언트 값 위조 불가).

## 5. 범위 밖 (v1)

- 출하·생산 쪽에서 보류 LOT 을 **막는** 것. 현재 `hold_qty`·`quality_status` 를 읽는 코드는 품질 API 밖에 0건이다(전수 grep) → 표시·추적만 한다. 차단은 다음 확인.
- 입고 재고(`Lists/{wh}/Items`) 되돌림·공급사 반품 자동 생성. 불합격이어도 이미 올라간 재고는 그대로 둔다.
- 계량형(Xbar-R)·SPC 관리도, 감사 이력 외부 제출, 시료 500개 초과(AQL 문자 P 이상, 로트 15만 개 초과 수준).
- 사진·파일 첨부(`attachments/extend` 별개), 계측기 교정 연동(측정 장비 선택), 다단계 승인 결재선.
- FIFO LOT 선점(`lib/scm/lotTracker.ts` 의 `getFifoLotCandidateTransaction`): 호출 0건이라 옮기지 않는다.

## 6. 성공 기준

- 기준서(길이 10±0.5mm, 외관 합부) 등록 → 입고 검수 시 검사 대기 1건+LOT 1건 → 시료 8개 측정 입력 → 불량 2개(Ac=0)면 FAIL·`NCR_TRIGGERED`·LOT 자동 보류, 합격이면 LOT `RELEASED`.
- 경계값(정확히 10.5)은 합격, 10.51 은 불합격. 소수(10.499)·음수·문자열 입력은 정해진 규칙대로 처리되고 잘못된 입력은 400 으로 막히며 **어떤 문서도 쓰이지 않는다.**
- 품질 미구독 회사의 입고 검수는 응답·쓰기가 변경 전과 동일. 품질만 산 회사는 SCM 없이 입고·공정·출하 검사를 끝낸다.
- 기준서 v2 를 올린 뒤 v1 로 검사하려 하면 409 로 막히고 최신 버전 id 를 돌려준다.
- 특채 승인 후에도 원 판정 FAIL 과 승인자·사유가 문서에 남고, 성적서엔 "특채"가 표시된다.

## 7. 결정 카드

- **결정**: (1) 기준서 `Companies/{cc}/qms_specs` 신설, 수정은 항상 새 버전(옛 버전 `active:false`). (2) 검사 대기는 별도 큐 컬렉션이 아니라 기존 `qms_inspection_results` 에 `status:'PENDING_INSPECTION'` 으로 만든다. (3) LOT 은 데모 시드·보류 API 스키마(`quantity`·`lot_number`·`quality_status`)로 통일하고 `lotTracker.ts` 는 제거한다. (4) 특채는 원 `judgment` 를 건드리지 않고 `effective_judgment:'CONDITIONAL_PASS'`+`concession` 을 추가한다.
- **이유**: (1) 측정 기록은 "그때 기준"으로 남아야 해서 기준을 덮어쓰면 과거 검사가 거짓이 된다 → 검사 문서에 기준 스냅샷도 함께 저장. (2) 큐 컬렉션을 따로 두면 규칙·목록·성적서·공급사 통계가 둘로 갈라진다. 대신 통계 두 곳이 대기 건을 불량으로 세지 않게 고친다(`lib/qms/supplierQualityEngine.ts:64-68` 은 `judgment!=='PASS'` 를 전부 불합격으로 셈). (3) 실제 소비처가 이쪽을 읽고(`holds/route.ts:58-59,94-95`, `listHeldLots.ts:20-48`), `lotTracker.ts` 는 클라이언트 SDK 로 쓰는데 `Companies/**` 클라이언트 쓰기는 규칙이 전면 거부해(`firestore.rules:5-9`) 한 번도 동작할 수 없었다. (4) 결과 필드는 한 번 쓰고 안 고치는 WORM 패턴(`inspections/route.ts:180-243` 정정 이력)과 맞춘다.
- **제약**: Firestore 규칙 배포는 사장님 몫 → 규칙·인덱스 변경 없이 동작(신규 컬렉션은 서버 GET 으로만 읽고, 쿼리는 단일 필드 동등·`array-contains` 만 쓰며 정렬은 메모리). 외부 API 없음. 날짜·월은 KST. 파일 200줄 이내(`shipments.ts` 는 이미 198줄, `QmsDashboardView.tsx` 472줄 → 새 파일로 분리). 품질 전용 권한 키 없음(`utils/permissions/types.ts:7-13`) → 승인자는 직급으로.
- **다음 확인**: (1) 특채 승인 전용 권한 키·결재선 필요 여부 (2) 보류 LOT 을 출하·생산이 막을지 (3) 재검사 합격 시 보류를 자동 해제할지(v1 은 사람이 해제) (4) 정정 PATCH 가 `judgment` 를 바꿀 때 LOT 상태 재계산 여부 (5) 시료 500 초과 대응(요약 입력 모드) (6) 성적서에 특채 표기를 고객에 공개해도 되는지 (7) 기준서 변경 권한을 쓰기 권한과 분리할지.
