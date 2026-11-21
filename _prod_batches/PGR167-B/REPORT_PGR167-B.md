# PGR167-B 보고서

## §1 실패하는 시험 먼저 (`src/components/hr/__tests__/leaveSummary.ui.test.tsx`)
실패 확인 (`8 failed`):
1. `직원을 고르기 전에는 잔여를 부르지 않고 안내, 고르면 관리자 카드와 원장 목록`
2. `기준일을 바꾸면 그 날로 다시 조회한다`
3. `targetUid 가 오면 그 member 의 직원을 먼저 고른다`
4. `연차 자동 계산이 꺼져(OFF) 있으면 연차 조정 버튼은 비활성`
5. `조정 창: 종류 라디오·고지, 조정 후 예상, 저장은 숫자 hours 로 한 번 보내고 토스트·재조회`
6. `월차를 고르면 월차 잔여로 예상, 음수가 되면 경고와 확인 체크를 해야 저장`
7. `시간 0·소수·사유 공백이면 저장 비활성`
8. `저장이 거부되면 창 안에 code 문구, 창 유지, 다시 누르면 같은 멱등 키`

## §2 `src/components/hr/LeaveSummaryCards.tsx`
- `{ targetUid?: string }` props 만 유지, `default export`.
- 직원 선택(`select`), 기준일(`input type="date"`), `useLeaveBalance` (`enabled: Boolean(employeeId)`), `LeaveBalanceCards` (`admin`), `leave-ledgers` 원장 목록(발생/사용/사용 되돌림/조정, 사유) 및 `연차 조정` 버튼 구현.

## §3 `src/components/hr/leave/LeaveAdjustModal.tsx`
- `ModalPortal` 기반 조정 모달(`LeaveAdjustModal`, named export) 구현.
- 종류 라디오(`연차`/`월차`), 날짜, 정수 시간(`-2000~2000`, `≠0`), 조정 후 예상 잔여, 음수 경고 및 확인 체크박스, 사유(`1~500`), `Idempotency-Key` 유지 재시도 및 `v2Mutate('/api/v2/hr/leave-adjustments')` 연동.

## §4 검증 (`verify` 마지막 20줄, exit code 0)
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1471 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 77개 (기준선: 129개)
[Direct-Fetch Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 77 < 기준선 129
[kst-guard] 실측치: A(toLocale)=70, B(+9h)=1, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)
[Test Collection] PASS: 미수집 4개(기준선 4개)

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
