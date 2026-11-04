# F4 크론·배치 모니터 — SPEC

## 1. 공통 헬퍼 (고객앱·관리자앱 공용 — MERGE-ADMIN 후 한 곳)
`withCronRun(name, handler)`: 시작 시 `CronRuns/{name}/runs/{runId}` 에 `{started_at}` → 끝나면 `{ended_at, ms, ok, processed?, code?}` 갱신, `CronRuns/{name}` 요약(`last_run_at, last_ok, consecutive_failures, last_ok_at`). 기록 쓰기는 try/catch 로 감싸 본 작업에 영향 없음. 보존: runs 90일(기존 purge 크론 패턴으로 정리).
- 적용: `src/app/api/cron/*/route.ts` 23개 + `minutely-dispatcher` 의 하위 호출 단위 + 관리자 `expire-subscriptions`. 처리 건수는 각 작업이 이미 반환하는 숫자 사용.
- rules: `CronRuns` 관리자 읽기·서버 쓰기 — 변경 목록.

## 2. 알림
`consecutive_failures` 가 3 이 되는 순간 1회 `sendSecurityAlert`(채널 기존 설정), 성공 시 0으로.

## 3. API·화면
GET `/api/admin/crons`(요약 목록 — 이름·주기(vercel.json 파싱)·마지막 실행·결과·연속 실패), GET `/api/admin/crons/{name}/runs?limit=50`. 화면 `/crons`: 표(빨강=실패, 회색=24시간 이상 미실행), 상세 서랍(최근 50회).

## 4. 시험
헬퍼: 성공·실패·기록 실패 시 본 작업 결과 그대로, 연속 실패 카운트·알림 1회, 23개 라우트 모두 헬퍼로 감쌌는지 정적 시험(grep 기반).

## 공통
- 경로는 MERGE-ADMIN 이후 기준 `apps/admin/src/...`. 인증 `verifyAdmin`(슈퍼관리자/관리자 역할 — 기존 `apps/admin/src/lib/api-auth.ts`), MFA 확인된 세션만.
- 모든 쓰기 API: zod 검증, `AdminLogs` 감사 기록(누가·무엇을·전/후 — 비밀값은 마지막 4자리만), 레이트리밋 `checkRateLimit`, 오류는 공통 오류 응답(원문 노출 금지).
- 화면: 관리자 앱은 i18n 없음(한국어 고정). 파일 ≤199줄, 훅/컴포넌트 분리.
