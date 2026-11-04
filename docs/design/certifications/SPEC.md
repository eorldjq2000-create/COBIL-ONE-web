# 인증관리(ISO 등) — SPEC
## 데이터·동작
`Certifications/{id}` `{type, body, cert_no, issued, expires, surveillance_dates[], doc_ids[], status}`; 알림 크론(F4 헬퍼, 기존 알림 서비스).
## API
`/api/<모듈>/*` CRUD + 상태 전이(허용 전이 표 순수 함수).
## 시험
상태 전이, 기한 계산(KST), 지점 격리, 회계 연동 금액(해당 시).
## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
