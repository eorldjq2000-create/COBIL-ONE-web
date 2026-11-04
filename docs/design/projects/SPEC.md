# 프로젝트(PMS) — SPEC
## 데이터·동작
`Projects/{id}` `{client_id, start, end, budget, order_ids[], milestones[]}`; 전표·경비에 `project_id` 태그(선택 필드 추가), 손익 집계 순수 함수.
## API
`/api/<모듈>/*` CRUD + 상태 전이(허용 전이 표 순수 함수).
## 시험
상태 전이, 기한 계산(KST), 지점 격리, 회계 연동 금액(해당 시).
## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
