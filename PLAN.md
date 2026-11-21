---
intent: "PGR163-LVSTART1: 연차 출근율 80% 판정 시행일을 전역 상수(leaveAttendanceRate.ts:7 '9999-12-31') 대신 회사별 시작일로 바꾼다. 회사가 연차 자동 계산을 처음 켠 날(KST)을 company_setting 'hr.leave_accrual' 값의 started_on 에 저장하고, 발생 크론·잔여 조회가 인자 없이 부를 때 그 값을 시행일로 쓴다. 켜기를 막던 409 ATTENDANCE_RULE_REQUIRED 는 없앤다(11-21 결정: 경쟁사 flex 부여 시작일·다우 연차 시작하기 방식, 교환 폴더 코빌원_연차화면_결정요청_20261121.md)"
risk: medium
owns:
  - src/server/hr/leave/settings.ts
  - src/server/hr/leave/saveSettings.ts
  - src/server/hr/leave/balance.ts
  - src/server/hr/leave/accrual.ts
  - tests/pg/pg_leave_settings_adjust.test.ts
  - tests/pg/pg_leave_accrual_cron.test.ts
  - tests/pg/pg_leave_read.test.ts
  - REPORT_PGR163-LVSTART1.md
owns_source: "클로드 확인(A:/lanes/pgr35-all dac45f92, 11-21). settings.ts: :19 modeValue 가 mode 하나만 받는 strict 객체, :27-33 LeaveSettings, :77-95 readLeaveSettings 가 company_setting 행을 effective_from 순으로 읽어 마지막 mode 를 쓴다. app.manage_company_setting(0002_hardening.sql:165-200)과 company_setting 표(0001_init.sql:141-149)는 값 JSON 을 검사하지 않으므로 마이그레이션이 필요 없다. saveSettings.ts: :3 상수 import, :31 주석, :32-33 saveLeaveSettings 다섯째 인자 effectiveFrom 기본값 상수, :34-36 상수면 409 ATTENDANCE_RULE_REQUIRED, :42 modeChanged 이면 setSetting(LEAVE_ACCRUAL_KEY, { mode }). balance.ts: :3 상수 import, :30 JudgeOptions, :51 settings = readLeaveSettings, :92 eff = opts.effectiveFrom ?? 상수. accrual.ts: :4 상수 import, :12 settings import, :16 ATTENDANCE_RULE_OFF, :69 주석, :71-76 writeCompanyAccruals 넷째 인자 effectiveFrom 기본값 상수, :78 readLeaveSettings, :80 SKIPPED_ATTENDANCE_OFF, :95·:100·:103 effectiveFrom 사용, :135-139 runLeaveAccrual 둘째 인자 기본값 상수, :148 그대로 전달. KST 오늘은 src/server/time/kstDate.ts:8 todayKst. 운영 호출부는 인자를 넘기지 않는다: cron/leave-accrual/route.ts:13 runLeaveAccrual(), hr/leave-accrual/settings/route.ts 의 saveLeaveSettings(다섯째 인자 없음), hr/leave-balance/route.ts:17·hr/me/leave-balance/route.ts:18·requestRules.ts:44 의 readLeaveBalance(opts 없음). adjust.ts 는 readLeaveSettings 의 mode 만 쓴다. 시험이 인자를 넘기는 곳(pg_leave_accrual_cron.test.ts:11 ON, pg_leave_attendance_input.test.ts:46, pg_leave_judgement_snapshot.test.ts:103, pg_leave_settings_adjust.test.ts:38-39)은 위치가 그대로라 고치지 않아도 된다. pg_leave_read.test.ts:66 은 readLeaveSettings 결과를 toEqual 로 통째 비교한다. 설정 PUT 성공은 200(pg_leave_settings_adjust.test.ts:62-63, 요청 키는 key 옵션)."
tests_checked:
  - "tests/pg/pg_leave_read.test.ts:66 — 새 칸 started_on 때문에 기대 객체에 started_on: null 을 더한다(§4)"
  - "tests/pg/pg_leave_accrual_cron.test.ts:38-41 — 준비물이 started_on 없는 { mode: 'HIRE_DATE' } 를 심으므로 SKIPPED_ATTENDANCE_OFF 그대로 통과해야 한다. :139 cron 라우트 시험(쓰기 0)도 같은 이유로 그대로"
  - "tests/pg/pg_leave_judgement_snapshot.test.ts·pg_leave_attendance_input.test.ts·pg_leave_balance.test.ts·pg_leave_request_rules.test.ts·pg_leave_self_requests.test.ts — 고치지 않는다(verify 에 넣음)"
  - "src/lib/hr/leaveAttendanceGrants.test.ts:176 — 상수 '9999-12-31' 단언. 상수는 '시작 안 함' 표시로 남기므로 고치지 않는다"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_judgement_snapshot.test.ts tests/pg/pg_leave_attendance_input.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts && npx vitest run src/lib/hr/leaveAttendanceGrants.test.ts src/lib/hr/leaveAttendanceGrants.judge.test.ts src/server/hr/leave/snapshot.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR163-LVSTART1 — 회사별 연차 판정 시작일

## 할 일

### §1 실패하는 시험 먼저
아래 두 it 을 먼저 넣고 한 번 돌려 실패를 확인한다. REPORT 에 실패 줄을 적는다.

(1) tests/pg/pg_leave_settings_adjust.test.ts — 파일 맨 끝 `});`(describe 닫기) 바로 앞, `it('원장 행이 생긴 회사: mode 변경(OFF 포함)은 409 LEAVE_MODE_LOCKED·쓰기 0, basis 만 바꾸면 된다'` 블록 다음에 넣는다. 파일 맨 위 import 에 `import { todayKst } from '../../src/server/time/kstDate';` 를 더한다.

```ts
  it('회사 B 처음 켜기: started_on 은 켠 날(KST), 껐다 다시 켜도 첫 날 그대로, 켤 때마다 설정 1행', async () => {
    const b = { token: env.tokenB, company: env.seed.companyBId };
    const before = await counts();
    const on = await put({ mode: 'HIRE_DATE' }, { ...b, key: crypto.randomUUID() });
    expect(on.status).toBe(200);
    expect(await on.json()).toMatchObject({ mode: 'HIRE_DATE', started_on: todayKst() });
    expect((await put({ mode: 'OFF' }, { ...b, key: crypto.randomUUID() })).status).toBe(200);
    const again = await put({ mode: 'FISCAL_JAN1' }, { ...b, key: crypto.randomUUID() });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ mode: 'FISCAL_JAN1', started_on: todayKst() });
    expect((await counts()).settings).toBe(before.settings + 3);
  });
```

(2) tests/pg/pg_leave_accrual_cron.test.ts — 파일 맨 끝 `});`(describe 닫기) 바로 앞, `it('cron 라우트: 비밀이 없거나 틀리면 401·쓰기 0, 맞으면 200 요약(운영 상수로는 쓰기 0)'` 블록 다음에 넣는다.

```ts
  it('설정에 started_on 이 있으면 인자 없이도 그 날부터 판정한다(SKIPPED_ATTENDANCE_OFF 아님)', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE', started_on: ON }, '2024-01-01T00:00:00Z');
    expect((await runA('2025-06-20')).kind).toBe('DONE');
  });
```

### §2 settings.ts
- :19 modeValue 를 `z.object({ mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']), started_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict()` 로 바꾼다.
- :27-33 LeaveSettings 에 `started_on: string | null;` 를 `locked` 앞에 더한다. 주석: `/** 연차 자동 계산을 처음 켠 날(KST). 없으면 판정 꺼짐 */`
- :77-95 readLeaveSettings: `let startedOn: string | null = null;` 를 두고, LEAVE_ACCRUAL_KEY 행을 읽을 때 `if (startedOn === null && parsed.data.started_on !== undefined) startedOn = parsed.data.started_on;` 로 **처음 나온 값만** 잡는다. 반환 객체에 `started_on: startedOn` 을 더한다.
- 파일 끝에 아래 함수를 더한다. :4 의 type import 줄 다음에 `import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';` 를 더한다.

```ts
/** 출근율 판정 시행일 = 회사 시작일. 시작일이 없으면 상수(판정 꺼짐) */
export function judgementStart(s: Pick<LeaveSettings, 'started_on'>): string {
  return s.started_on ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;
}
```

### §3 saveSettings.ts
- :3 상수 import 를 지우고 `import { todayKst } from '@/server/time/kstDate';` 를 더한다.
- :31 주석을 `/** SPEC §3 PUT 0~5. startedOn 은 처음 켤 때 저장할 시작일(기본 = KST 오늘, 시험만 바꾼다). 이미 시작일이 있으면 그 값을 유지한다 */` 로 바꾼다.
- :33 다섯째 인자를 `startedOn: string = todayKst()` 로 바꾼다(이름과 기본값만).
- :34-36 의 409 ATTENDANCE_RULE_REQUIRED 블록을 지운다(11-21 결정으로 막을 이유가 없어짐).
- :42 를 `if (modeChanged) await setSetting(client, companyId, LEAVE_ACCRUAL_KEY, input.mode === 'OFF' ? { mode: 'OFF' } : { mode: input.mode, started_on: current.started_on ?? startedOn });` 로 바꾼다.

### §4 balance.ts · accrual.ts · pg_leave_read.test.ts
- balance.ts :3 상수 import 를 지우고, :10 의 `import { readLeaveSettings } from './settings';` 를 `import { judgementStart, readLeaveSettings } from './settings';` 로. :92 를 `const eff = opts.effectiveFrom ?? judgementStart(settings);` 로. :29 주석을 `/** 시험만 바꾼다: 시행일(기본 = 회사 started_on, settings.ts judgementStart)과 공휴일 조회 */` 로.
- accrual.ts :4 를 `import type { AttendanceInput } from '@/lib/hr/leaveAttendanceRate';` 로, :12 를 `import { judgementStart, readLeaveSettings } from './settings';` 로. :74 를 `effectiveFrom?: string,` 로, :78 readLeaveSettings 줄 바로 다음에 `const eff = effectiveFrom ?? judgementStart(settings);` 를 넣고 :80·:95·:100·:103 의 `effectiveFrom` 을 `eff` 로 바꾼다(:100 은 `effectiveFrom: eff`). :137 을 `effectiveFrom?: string,` 로. :148 은 그대로. :69 주석의 "effectiveFrom·holidays 는 시험만 바꾼다" 를 "effectiveFrom(기본 = 회사 started_on)·holidays 는 시험만 바꾼다" 로.
- tests/pg/pg_leave_read.test.ts:66 기대 객체의 `locked: false` 앞에 `started_on: null, ` 를 더한다(다른 칸은 그대로).

### §5 바꾸는 기존 단언(결정에 따른 동작 변경 — 이것 말고는 없다)
tests/pg/pg_leave_settings_adjust.test.ts:43 it:
- 이름을 `'설정 PUT 거부: manage 없으면 403, 본문 틀리면 400 — 쓰기 0'` 로 바꾼다.
- :49-52 `for (const mode of ['HIRE_DATE', 'FISCAL_JAN1']) { ... 409 ATTENDANCE_RULE_REQUIRED ... }` 블록과 :54 `await expect(save({ mode: 'HIRE_DATE' })).rejects.toMatchObject({ status: 409, code: 'ATTENDANCE_RULE_REQUIRED' });` 줄을 지운다. 켜기가 이제 성공한다는 것은 §1 (1) 이 단언한다. 403·400·`expect(await counts()).toEqual(before)` 단언은 그대로 둔다.
- :74 it 의 `expect(view).toMatchObject({ mode: 'HIRE_DATE', ...` 기대 객체에 `started_on: ON` 을 더한다(ON 은 이 파일 위쪽 상수).

### §6 확인·보고·커밋
- verify 를 포그라운드로 한 번 돌린다.
- REPORT_PGR163-LVSTART1.md: §1 실패 확인 줄, 바꾼 줄(파일:줄 전·후), §5 에서 지운 단언 2곳(줄 원문)과 이유 한 줄, `wc -l` 바꾼 파일, verify 끝 15줄과 exit code.

## 허용
- owns 의 파일만 고친다. verify exit 0 이면 아래 한 줄로 커밋한다.
git commit -m "feat(hr): PGR163 연차 판정 시행일을 회사별 시작일(처음 켠 날 started_on)로, 켜기 409 막음 제거"

## 보고
1. 수정한 파일과 `wc -l`
2. verify 출력 끝 15줄과 exit code
3. `git log -1 --stat`

## 금지
- 상수 LEAVE_ATTENDANCE_EFFECTIVE_FROM(leaveAttendanceRate.ts:7)과 leaveAttendanceGrants.ts:151 기본값을 바꾸거나 지우는 것 금지. accrual.ts:16 ATTENDANCE_RULE_OFF·:80 SKIPPED_ATTENDANCE_OFF 분기를 지우는 것 금지.
- started_on 을 요청 본문으로 받는 것 금지(leaveSettingsInput 은 그대로 strict). 과거 날짜 선택 기능을 만드는 것 금지. 마이그레이션 추가·수정 금지.
- §5 말고 기존 it 이름·expect 를 바꾸거나 지우거나 skip 하는 것 금지. 시험 시간 제한 변경 금지. owns 밖 시험 수정 금지.
- requestRules.ts·attendanceInput.ts·koreanHolidays.ts·라우트 파일 수정 금지(공휴일 조회 분리는 다음 계약 PGR164).
- `as any` 금지. 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63). eslint-disable 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. BOM 금지.
