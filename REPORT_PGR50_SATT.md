# PGR50-SATT 본인 출퇴근 상태 검사 구현 완료 보고

## 1. 수정한 파일 및 라인 정보
- `src/server/hr/w4/selfAttendance.ts:29-69`
  - `assertSelfPunchAllowed`: 직원별 advisory xact lock(`hashtextextended('self_attendance:' + employeeId, 0)`) 획득 후 직전 취소되지 않은 이벤트의 KST 당일 여부(`is_today`) 및 최근 24시간 이내 여부(`within_24h`) 조회.
  - CLOCK_IN 요청 시 오늘 이미 출근한 경우 409 `ALREADY_CLOCKED_IN` ('이미 출근 처리되었습니다') 반환.
  - CLOCK_OUT 요청 시 최근 24시간 이내 CLOCK_IN 기록이 없거나 직전 이벤트가 CLOCK_IN이 아니면 409 `NOT_CLOCKED_IN` ('출근 기록이 없어 퇴근할 수 없습니다') 반환.
  - `recordSelfAttendance`에서 INSERT 직전 `assertSelfPunchAllowed` 호출.
  - 파일 총 라인 수: 114줄 (200줄 기준선 준수)
- `src/components/mobile/MobileAttendanceWidget.tsx:106`
  - `handlePunch` 내 catch 블록에서 `toast.error` 이후 `void fetchTodayAttendance();`를 호출하여 409 상태 발생 시 서버의 최신 출퇴근 기록을 다시 읽어 버튼 상태를 '퇴근하기'로 자동 동기화.
  - 파일 총 라인 수: 176줄 (200줄 기준선 준수)
- `tests/pg/pgr50_self_attendance_state.test.ts` (새 파일)
  - 9개 상태 검사 시나리오 통합 시험 구현.
  - 파일 총 라인 수: 160줄 (200줄 기준선 준수)
- `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard_punch409.ui.test.tsx` (새 파일)
  - 출근 409 응답 후 당일 기록을 재조회하여 버튼이 퇴근하기로 바뀌는지 검증하는 UI 시험 구현.
  - 파일 총 라인 수: 155줄 (200줄 기준선 준수)

## 2. 시험 처음 실패 → 통과 기록
### 처음 시험 실패 기록 (TDD §0)
```text
 ❯ tests/pg/pgr50_self_attendance_state.test.ts (9 tests | 5 failed)
     × 출근 뒤 다시 출근하면 409 ALREADY_CLOCKED_IN 이고 이벤트는 1줄
     × 출근 없이 퇴근하면 409 NOT_CLOCKED_IN 이고 이벤트 0줄
     × 퇴근 뒤 다시 퇴근하면 409 NOT_CLOCKED_IN
     × 24시간 넘은 출근뿐이면 퇴근 409 NOT_CLOCKED_IN
     × 동시에 두 번 출근해도 한 줄만 들어간다
```
- 상태 검사 로직 부재로 인해 1, 2, 4, 7, 9번 시험이 201을 반환하며 실패함 확인.

### 구현 후 시험 통과 기록
- PG 통합 시험 (`vitest.pg.config.mts`):
```text
 Test Files  2 passed (2)
      Tests  15 passed (15)
   Start at  16:08:59
   Duration  6.07s
```
- UI 대시보드 시험 (`vitest.ui.config.mts`):
```text
 Test Files  2 passed (2)
      Tests  5 passed (5)
   Start at  16:09:15
   Duration  4.31s
```

## 3. verify 출력 마지막 20줄
```text
 RUN  v4.1.12 A:/lanes/pgr50-satt

 Test Files  2 passed (2)
      Tests  15 passed (15)
   Duration  6.07s

 RUN  v4.1.12 A:/lanes/pgr50-satt

 Test Files  2 passed (2)
      Tests  5 passed (5)
   Duration  4.31s

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1431 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[lint-flat] errors=0 warnings=220 max=220
```
