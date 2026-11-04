# 리스·렌탈 관리 — SPEC
## 데이터·동작
`RentalContracts/{id}` `{asset_id, client_id, start, end, monthly_fee, deposit, billing_day, status}`; 월 청구 크론(F4 헬퍼) → 기존 매출·전표(월 마감 검사); 회수 시 자산 상태 복귀; 리스(임차)는 `LeaseContracts` 동일 구조 + 지급 전표.
## API
`/api/<모듈>/*` CRUD + 상태 전이(허용 전이 표 순수 함수).
## 시험
상태 전이, 기한 계산(KST), 지점 격리, 회계 연동 금액(해당 시).
## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
