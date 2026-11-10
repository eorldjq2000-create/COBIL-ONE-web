# PGR34-RT 작업 완료 보고서 (REPORT_PGR34-RT.md)

- **작업명**: PGR34-RT — 실시간 알림 비공개 채널 권한 규칙(0041)
- **일시**: 2026-11-10 KST
- **상태**: 완료 (All Passed)

---

## 1. owns 범위 및 수정한 파일 목록

계약된 `owns` 범위 내에서만 파일 생성을 수행하였으며, 계획 외 파일은 일체 수정하지 않았습니다.

| 파일 경로 | 작업 내용 | owns 부합 여부 |
|---|---|---|
| `db/migrations/0041_realtime_channel_policy.sql` | `app.realtime_can_read_company_topic` 함수 정의 및 `realtime.messages` SELECT RLS 정책(`company_members_read_broadcast`) 단독 추가 | 부합 (owns) |
| `tests/pg/w4_realtime_channel_policy.test.ts` | TDD 기반 함수 직접 호출, 형식 오류/타사 토픽 차단, 상태 변경/복원, 정책 동작(broadcast 단독 조회 및 INSERT 권한 오류) 검증 테스트 (173줄) | 부합 (owns) |
| `REPORT_PGR34-RT.md` | 작업 결과 보고서 작성 | 부합 (owns) |

---

## 2. 검증 결과 (`verify`)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
- **실행 명령**: `npx tsc --noEmit`
- **종료 코드 (Exit Code)**: `0`
- **결과**: 오류 0건 (성공)

### 2) Vitest 단위/통합 테스트
- **실행 명령**: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_realtime_channel_policy.test.ts`
- **종료 코드 (Exit Code)**: `0`
- **요약 줄 원문**:
```text
Test Files  1 passed (1)
     Tests  5 passed (5)
  Start at  13:53:26
  Duration  1.88s (transform 43ms, setup 0ms, import 152ms, tests 1.56s, environment 0ms)
```

**세부 테스트 케이스 항목**:
- `(a) 함수 직접 호출: 회사 활성 구성원은 true`: 통과 (PASS)
- `(b) 다른 회사 및 잘못된 형식의 토픽은 false 반환 (에러 없음)`: 통과 (PASS)
- `(c) 회원/멤버십/회사 상태 변경 시 false, 원복 시 true`: 통과 (PASS)
- `(d) 정책 동작: authenticated 역할로 본인 회사 broadcast만 1건 조회`: 통과 (PASS)
- `(e) 정책 동작: authenticated 역할로 INSERT 시 권한 오류 발생`: 통과 (PASS)

---

## 3. 구현 세부사항 및 보안 고려사항

1. **`app.realtime_can_read_company_topic` 함수**:
   - `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp` 적용.
   - `p_topic` 정규식 검증: `^company:[0-9a-f-]{36}$` 및 UUID 포맷 검증을 통해 형식 오류 또는 잘못된 입력 시 예외를 던지지 않고 안전하게 `false` 반환.
   - 0001_init.sql 기준의 엄격한 회원 판정 적용 (`m.auth_user_id = p_auth_user_id`, `m.status = 'ACTIVE'`, `ms.status = 'ACTIVE'`, `ms.valid_from <= current_date`, `ms.valid_to is null or >= current_date`, `c.status = 'ACTIVE'`).
   - `public` 권한 회수 및 `authenticated`, `cobil_app` 역할에 대해서만 실행 권한 부여 (`DO` 블록으로 역할 부재 시 에러 없이 통과).

2. **`realtime.messages` SELECT 정책**:
   - `ALTER TABLE` 명령 없이 `to_regclass('realtime.messages') IS NOT NULL` 조건문 내부에서 `CREATE POLICY company_members_read_broadcast` 생성.
   - `realtime.messages.extension = 'broadcast'` 및 `realtime.messages.topic = (select realtime.topic())` 대조를 통해 본인 회사의 broadcast 알림만 격리 수신.
   - 클라이언트 측 임의 쓰기 방지를 위해 `INSERT/UPDATE/DELETE` 정책 미생성.

---

## 4. 미해결 항목 및 특이사항

- **처리하지 못한 항목**: 없음 (PLAN.md의 모든 지시 단계 100% 완료).
- **작업 중 발견했으나 고치지 않은 것**: 없음.
