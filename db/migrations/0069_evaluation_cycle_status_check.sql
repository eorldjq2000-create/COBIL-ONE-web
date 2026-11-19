-- PGR108: 평가기간 상태 전이(PGR99, ACTIVE→CLOSED)에 맞춰 status 검사 제약을 둔다. DRAFT 는 열 기본값이라 허용한다. 운영 DB 의 기존 행은 검사하지 않는다(NOT VALID) — 새 쓰기부터 막는다.
alter table app.evaluation_cycle add constraint evaluation_cycle_status_check check (status in ('DRAFT', 'ACTIVE', 'CLOSED')) not valid;
