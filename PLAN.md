---
intent: "PGR34-RT — 실시간 알림 비공개 채널 권한 규칙(0041). Supabase realtime.messages 에 SELECT 정책 1개: 회사 활성 구성원만 company:<회사id> 채널을 받는다. 클라이언트 송신(INSERT) 정책은 만들지 않는다."
risk: high
bundle: "출시 전 보안 필수 항목(회사 간 실시간 알림 격리) — 다른 계약과 파일이 겹치지 않고 운영 Supabase 정책 0개 상태를 해소하는 단독 마이그레이션이라 묶지 않는다."
owns:
  - "db/migrations/0041_realtime_channel_policy.sql"
  - "tests/pg/w4_realtime_channel_policy.test.ts"
  - "REPORT_PGR34-RT.md"
owns_source: "클로드 확인(11-10 13:50) — 통합 1223566d. 클라이언트 구독 src/lib/v2/realtime.ts:40(company:회사id, private: true, broadcast). 회원 판정 선례 db/migrations/0001_init.sql:3484-3496(app.member + app.membership, ACTIVE, valid_from/valid_to), 회사 상태 0001_init.sql:66(app.company.status). Supabase 운영 프로젝트는 Realtime 공개 접근을 껐고 realtime.messages 정책이 0개라 지금은 아무도 못 받는다(사장님 화면 캡처). 의논 종합 A:/lanes/_debate_supabase/SYNTHESIS.md: 정책 1개, INSERT 정책 없음, ALTER TABLE 없이 CREATE POLICY 만(소유자 supabase_realtime_admin), auth.uid()·realtime.topic() 은 (select …) 로 감싼다. 번호: 0037 pgr26-wl4b, 0038 pgr27-export, 0039 통합, 0040 pgr32-adu1 이 이미 씀."
verify: "npx tsc --noEmit && npx vitest run -c vitest.pg.config.mts tests/pg/w4_realtime_channel_policy.test.ts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**검사를 느슨하게 하거나 시험을 지워 통과시키는 것 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 사실 (클로드가 확정)
- 로컬 Postgres(127.0.0.1:5432, WSL)에는 Supabase 의 `realtime`·`auth` 스키마가 없다. 운영 Supabase 에는 있다. 그래서 마이그레이션은 두 곳 모두에서 실패 없이 돌아야 한다.

## 할 일
1. **실패하는 시험 먼저** tests/pg/w4_realtime_channel_policy.test.ts(200줄 이하). 환경은 tests/pg 의 기존 준비 코드(fixtures/seed 등)를 쓴다. 시험 시작 때 관리자 연결로 가짜 Supabase 객체를 만든다(이미 있으면 건너뜀): `create schema if not exists realtime; create table if not exists realtime.messages(id bigserial primary key, topic text not null, extension text not null, payload jsonb); alter table realtime.messages enable row level security; create schema if not exists auth; create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$; create or replace function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;` 그리고 `authenticated` 역할이 없으면 만든다(nologin). 그다음 0041 을 다시 적용한다(정책이 생기도록).
   - (a) 함수 직접: `app.realtime_can_read_company_topic('company:'||A회사id, A회원 auth_user_id)` = true.
   - (b) 다른 회사 B 의 토픽 → false. 형식이 틀린 토픽('company:'·'company:abc'·'other:'||A회사id·NULL) → false(오류 아님).
   - (c) A 회원의 membership.status 를 'INACTIVE' 로, 또는 valid_to 를 어제로 → false. 회사 status 'SUSPENDED' → false. member.status 'INACTIVE' → false. 각 변형 뒤 원래대로 되돌린다.
   - (d) 정책 동작: `set local role authenticated; set local request.jwt.claim.sub = <A auth_user_id>; set local realtime.topic = 'company:'||A회사id` 상태에서 realtime.messages 에 미리 넣은 A 토픽 행 1개·B 토픽 행 1개(extension 'broadcast')를 SELECT → A 행만 1개. extension 이 'presence' 인 A 토픽 행은 보이지 않는다.
   - (e) 같은 상태에서 realtime.messages INSERT → 권한 오류(INSERT 정책 없음).
2. db/migrations/0041_realtime_channel_policy.sql:
   - `app.realtime_can_read_company_topic(p_topic text, p_auth_user_id uuid) returns boolean` — LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp. 토픽이 정규식 `^company:[0-9a-f-]{36}$` 일 때만 uuid 로 바꾸고, 0001_init.sql:3486-3494 와 같은 회원 판정(member.auth_user_id = p_auth_user_id, member·membership ACTIVE, valid_from <= current_date, valid_to 비었거나 오늘 이후) + app.company.status = 'ACTIVE'. 그 밖은 false. `revoke all on function … from public; grant execute … to authenticated, cobil_app;`(authenticated 역할이 없으면 grant 를 건너뛰는 DO 블록).
   - 정책은 `DO $$ BEGIN IF to_regclass('realtime.messages') IS NOT NULL THEN … END IF; END $$;` 안에서만: 같은 이름 정책이 있으면 drop 후 `create policy company_members_read_broadcast on realtime.messages for select to authenticated using ( realtime.messages.extension = 'broadcast' and app.realtime_can_read_company_topic((select realtime.topic()), (select auth.uid())) );`. ALTER TABLE 금지(운영에서 42501).
3. 검증(포그라운드, Postgres 확인 후): npx tsc --noEmit, `npx vitest run -c vitest.pg.config.mts tests/pg/w4_realtime_channel_policy.test.ts`, 그다음 PG 전체 `npx vitest run -c vitest.pg.config.mts` — 다른 시험에 영향이 없는지. 요약 줄 원문을 REPORT 에. 시험이 만든 가짜 realtime·auth 스키마는 시험 끝에 지우지 않는다(다른 시험과 겹치지 않음 — 이름이 Supabase 전용).

## 금지
- realtime.messages 에 INSERT·UPDATE·DELETE 정책, 'public' 대상 정책, ALTER TABLE realtime.messages.
- 함수가 토픽 형식 오류에서 예외를 던지는 것(정책 평가 중 오류는 구독 전체 실패).
- 기존 마이그레이션 수정, 0041 이외 번호.
- 회원 판정 조건을 0001_init.sql:3486-3494 보다 느슨하게(예: membership 상태 생략).
