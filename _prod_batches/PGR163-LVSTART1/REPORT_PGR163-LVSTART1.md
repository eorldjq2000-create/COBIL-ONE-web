# PGR163-LVSTART1 보고서

## 1. §1 실패 확인 (구현 전)
- `tests/pg/pg_leave_accrual_cron.test.ts` > `설정에 started_on 이 있으면 인자 없이도 그 날부터 판정한다(SKIPPED_ATTENDANCE_OFF 아님)`:
  `HttpError: 연차 설정을 확인할 수 없습니다` (`readLeaveSettings src/server/hr/leave/settings.ts:81:34`)
- `tests/pg/pg_leave_settings_adjust.test.ts` > `회사 B 처음 켜기: started_on 은 켠 날(KST), 껐다 다시 켜도 첫 날 그대로, 켤 때마다 설정 1행`:
  `AssertionError: expected 409 to be 200 // Object.is equality` (`tests/pg/pg_leave_settings_adjust.test.ts:152:23`)

## 2. 바꾼 줄 (파일:줄 전·후)
- `src/server/hr/leave/settings.ts`
  - `:5` 전: (없음) → 후: `import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';`
  - `:20` 전: `const modeValue = z.object({ mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']) }).strict();` → 후: `const modeValue = z.object({ mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']), started_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict();`
  - `:32-33` 전: `locked: boolean;` → 후: `/** 연차 자동 계산을 처음 켠 날(KST). 없으면 판정 꺼짐 */` + `started_on: string | null;`
  - `:78-96` 전: `readLeaveSettings` 에서 `mode` 만 파싱 → 후: `startedOn` 을 처음 나온 `started_on` 값으로 고정하고 반환에 `started_on: startedOn` 추가
  - `:99-102` 전: (없음) → 후: `judgementStart(s: Pick<LeaveSettings, 'started_on'>): string` 추가
- `src/server/hr/leave/saveSettings.ts`
  - `:3` 전: `import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';` → 후: `import { todayKst } from '@/server/time/kstDate';`
  - `:31-36` 전: `effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM` + `409 ATTENDANCE_RULE_REQUIRED` 가드 → 후: `startedOn: string = todayKst()`, 409 가드 제거
  - `:40` 전: `if (modeChanged) await setSetting(client, companyId, LEAVE_ACCRUAL_KEY, { mode: input.mode });` → 후: `if (modeChanged) await setSetting(client, companyId, LEAVE_ACCRUAL_KEY, input.mode === 'OFF' ? { mode: 'OFF' } : { mode: input.mode, started_on: current.started_on ?? startedOn });`
- `src/server/hr/leave/balance.ts`
  - `:3` 전: `import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';` → 후: 제거
  - `:9` 전: `import { readLeaveSettings } from './settings';` → 후: `import { judgementStart, readLeaveSettings } from './settings';`
  - `:28` 주석: `기본 = 회사 started_on, settings.ts judgementStart` 반영
  - `:91` 전: `const eff = opts.effectiveFrom ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;` → 후: `const eff = opts.effectiveFrom ?? judgementStart(settings);`
- `src/server/hr/leave/accrual.ts`
  - `:4` 전: `import { LEAVE_ATTENDANCE_EFFECTIVE_FROM, type AttendanceInput } from '@/lib/hr/leaveAttendanceRate';` → 후: `import type { AttendanceInput } from '@/lib/hr/leaveAttendanceRate';`
  - `:12` 전: `import { readLeaveSettings } from './settings';` → 후: `import { judgementStart, readLeaveSettings } from './settings';`
  - `:69-80` 전: `effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM`, `if (effectiveFrom === ATTENDANCE_RULE_OFF)` → 후: `effectiveFrom?: string`, `const eff = effectiveFrom ?? judgementStart(settings);`, `if (eff === ATTENDANCE_RULE_OFF)`
  - `:95,100,103` 전: `effectiveFrom` → 후: `eff` (`effectiveFrom: eff`)
  - `:137` 전: `effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,` → 후: `effectiveFrom?: string,`
- `tests/pg/pg_leave_read.test.ts`
  - `:66` 기대 객체에 `started_on: null` 추가
- `tests/pg/pg_leave_settings_adjust.test.ts`
  - `:7` `import { todayKst } from '../../src/server/time/kstDate';` 추가
  - `:44-50` §5 단언 제거 및 it 이름 변경
  - `:74` 기대 객체에 `started_on: ON` 추가
  - `:142-153` §1 신규 it 추가
- `tests/pg/pg_leave_accrual_cron.test.ts`
  - `:158-161` §1 신규 it 추가

## 3. §5 에서 지운 단언 2곳과 이유
1. `for (const mode of ['HIRE_DATE', 'FISCAL_JAN1']) { const res = await put({ mode, attendance_basis: 'PUNCH' }); expect([res.status, await code(res)]).toEqual([409, 'ATTENDANCE_RULE_REQUIRED']); }`
2. `await expect(save({ mode: 'HIRE_DATE' })).rejects.toMatchObject({ status: 409, code: 'ATTENDANCE_RULE_REQUIRED' });`
- 이유: 11-21 결정으로 연차 자동 계산 켜기 시 409 `ATTENDANCE_RULE_REQUIRED` 막음을 제거하고 켠 날(KST)을 `started_on` 으로 저장하도록 동작이 변경됨.

## 4. `wc -l` 바꾼 파일
- `102 src/server/hr/leave/settings.ts`
- `59 src/server/hr/leave/saveSettings.ts`
- `185 src/server/hr/leave/balance.ts`
- `161 src/server/hr/leave/accrual.ts`
- `155 tests/pg/pg_leave_settings_adjust.test.ts`
- `162 tests/pg/pg_leave_accrual_cron.test.ts`
- `110 tests/pg/pg_leave_read.test.ts`

## 5. `verify` 출력 끝 15줄 및 exit code
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
- Exit code: `0` (PG 테스트 8파일 55개, 단위 테스트 3파일 30개, `tsc --noEmit`, `line-guard`, `error-leak-guard`, `lint` 모두 통과)
