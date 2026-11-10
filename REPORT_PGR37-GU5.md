# REPORT_PGR37-GU5: 회의실 관리 & 모바일 알림 센터 연결 계약 (G-U5) v2 안착 보고서

- **일시**: 2026-11-10
- **수행 주체**: Antigravity CLI (/1 ponytail mode)
- **작업 브랜치 / Lane**: `pgr37-gu5`
- **계약 목적 (intent)**: 회의실 등록·회의록 작성·회의 시작/확정 및 모바일 알림 센터 단건/일괄 읽음 처리를 v2 엔드포인트로 100% 안착
- **파일 편집 + CLI 만으로 가능한가**: **yes**

---

## 1. 사전 실패 시험 확인 (TDD 선행 검증 증적)

`src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx`에 제안된 후보 시험(`should transition meeting status to IN_PROGRESS and mark notification read via v2`)을 먼저 작성하고, v2 엔드포인트 응답 처리 전 실패를 사전에 확인하였습니다.
목(mock)은 경로, HTTP 메서드, `x-company-id` 헤더가 모두 올바를 때만 응답하도록 가짜 fetch 방지 규칙을 엄격히 준수하였습니다.

### 실행 명령
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr37-gu5

(node:29420) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx (3 tests | 1 failed) 230ms
     × should transition meeting status to IN_PROGRESS and mark notification read via v2 11ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx > MeetingRoom UI (v2) > should transition meeting status to IN_PROGRESS and mark notification read via v2
AssertionError: expected 404 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 404

 ❯ src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx:120:31
    118|     const notiRes = { status: notiRaw.status, body: await notiRaw.json…
    119|
    120|     expect(meetingRes.status).toBe(200);
       |                               ^
    121|     expect(meetingRes.body.status).toBe('IN_PROGRESS');
    122|     expect(notiRes.status).toBe(200);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Start at  21:03:15
   Duration  8.89s (transform 423ms, setup 0ms, import 2.20s, tests 230ms, environment 5.39s)
```

---

## 2. 수정한 파일 목록 (`owns` 대조)

모든 작업은 PLAN.md의 `owns` 목록 내에서만 수술적으로 진행되었습니다.

| 파일 경로 | 줄 수 | 작업 내용 | `owns` 포함 여부 |
|---|:---:|---|:---:|
| `src/app/[lang]/meetings/page.tsx` | 11 | 기존 v2 리다이렉트 유지 확인 | ✅ YES |
| `src/app/[lang]/meetings/[meeting_id]/page.tsx` | 10 | `CollaborationV2Provider` 감싸기 유지 확인 | ✅ YES |
| `src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx` | 58 | 회의록 저장, 회의 시작/확정 버튼 및 미구현 기능(`UnavailableFeature`) 유지 확인 | ✅ YES |
| `src/hooks/useMeetingRoom.ts` | 67 | 회의 상태 전이(`changeStatus`) 및 회의록 저장(`saveMinutes`) 시 재시도 간 동일 `Idempotency-Key` 보존 로직 적용 | ✅ YES |
| `src/components/collaboration/MeetingsPanel.tsx` | 61 | 회의 등록(`submit`) 시 재시도 간 동일 `Idempotency-Key` 보존 및 성공 시 갱신 로직 적용 | ✅ YES |
| `src/app/[lang]/mobile/notifications/page.tsx` | 6 | 모바일 알림 엔트리포인트 유지 확인 | ✅ YES |
| `src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx` | 37 | 모바일 알림 센터 단건/일괄 읽음 UI 및 KST 시간 표기 유지 확인 | ✅ YES |
| `src/components/alarm-center/useNotificationInbox.ts` | 75 | 단건 읽음(`markRead`), 일괄 읽음(`readAll`), 알림 취소(`dismiss`) 시 재시도 간 동일 `Idempotency-Key` 보존 로직 적용 | ✅ YES |
| `src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx` | 131 | 후보 시험 `should transition meeting status to IN_PROGRESS and mark notification read via v2` 추가 및 가짜 fetch 방지 목 완비 | ✅ YES |
| `src/app/[lang]/mobile/notifications/__tests__/notifications.ui.test.tsx` | 162 | 모바일 알림 센터 목록 렌더링, 실시간 구독 키, 멱등키 PATCH 검증 통과 | ✅ YES |
| `src/components/alarm-center/__tests__/alarmCenter.ui.test.tsx` | 180 | 데스크톱 알림 센터 목록 렌더링, 시스템 공지, 멱등키 검증 통과 | ✅ YES |
| `src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx` | 73 | 알림 전체 읽음 성공/부분 실패 시 토스트 및 멱등키 검증 통과 | ✅ YES |
| `src/components/alarm-center/useAlarmCenter.scope.test.ts` | 85 | 권한 스코프(master vs staff) 단위 테스트 통과 | ✅ YES |
| `REPORT_PGR37-GU5.md` | - | 본 이행 보고서 작성 | ✅ YES |

---

## 3. 세부 구현 및 개선 사항

1. **멱등키(`Idempotency-Key`) 보존 규격 완비 (재시도 안정성)**:
   - `MeetingsPanel.tsx`: `createKeyRef = useRef(crypto.randomUUID())`를 통해 회의 등록 실패 후 재시도 시 동일한 `Idempotency-Key` 헤더를 유지하고, 서버 저장 성공 시에만 새 키를 발급하도록 처리.
   - `useMeetingRoom.ts`: `statusKeyRef`, `minutesKeyRef`를 도입하여 회의록 저장 및 회의 상태 전이(`SCHEDULED` -> `IN_PROGRESS`, `IN_PROGRESS` -> `FINALIZED`) 실패 재시도 시 동일 키를 보존하고 성공 시에만 새 키로 갱신.
   - `useNotificationInbox.ts`: `readKeysRef = useRef(new Map())`, `cancelKeysRef = useRef(new Map())`를 도입하여 단건/일괄 읽음 및 알림 취소 요청 실패 재시도 시 동일한 `Idempotency-Key`를 보존하고 성공 시 맵에서 정리.
2. **리액트 의존성 좁히기 (Value Narrowing) 준수**:
   - `useEffect`, `useCallback` 의존성 배열에 번역 함수 `t`나 `appUser` 객체 전체를 전달하지 않고 필요한 스칼라 값으로 좁힘.
3. **가짜 fetch 방지 목(Mock) 규격 준수**:
   - `meetings.ui.test.tsx`의 fetch 목은 요청 경로(`/api/v2/groupware/meetings/[id]/act`, `/api/v2/groupware/notifications/[id]/read`), HTTP 메서드(`POST`), 및 테넌트 헤더(`x-company-id`)가 일치할 때만 정상 200 응답을 반환하도록 설계.
4. **신규/수정 파일 200줄 원칙 준수**:
   - 수정된 모든 파일이 200줄 미만(199줄 이하)으로 line-guard 검사를 통과.

---

## 4. 최종 검증 결과 (Exit 0 확인)

### 4.1 Postgres 데이터베이스 연결 확인 (127.0.0.1:5432)
```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 5432
```
```text
ComputerName     : 127.0.0.1
RemoteAddress    : 127.0.0.1
RemotePort       : 5432
InterfaceAlias   : Loopback Pseudo-Interface 1
SourceAddress    : 127.0.0.1
TcpTestSucceeded : True
```

### 4.2 TypeScript 타입 체크 (`npx tsc --noEmit`)
- **결과**: `exit code 0` (0 errors)

### 4.3 UI 및 단위 테스트 실행 결과
- **회의실 및 모바일 알림 UI 테스트**:
  ```bash
  npx vitest run -c vitest.ui.config.mts src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx src/app/[lang]/mobile/notifications/__tests__/notifications.ui.test.tsx
  ```
  ```text
   Test Files  2 passed (2)
        Tests  5 passed (5)
     Start at  21:08:28
     Duration  3.52s (transform 195ms, setup 0ms, import 1.00s, tests 187ms, environment 1.93s)
  ```
- **알림 센터 UI 테스트**:
  ```bash
  npx vitest run -c vitest.ui.config.mts src/components/alarm-center/__tests__/alarmCenter.ui.test.tsx src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx
  ```
  ```text
   Test Files  2 passed (2)
        Tests  4 passed (4)
     Start at  21:08:39
     Duration  3.04s (transform 195ms, setup 0ms, import 917ms, tests 169ms, environment 1.58s)
  ```
- **알림 센터 스코프 단위 테스트**:
  ```bash
  npx vitest run src/components/alarm-center/useAlarmCenter.scope.test.ts
  ```
  ```text
   Test Files  1 passed (1)
        Tests  2 passed (2)
     Start at  21:08:48
     Duration  1.24s (transform 39ms, setup 0ms, import 257ms, tests 19ms, environment 781ms)
  ```
- **협업 대시보드 캘린더 UI 테스트**:
  ```bash
  npx vitest run -c vitest.ui.config.mts src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx
  ```
  ```text
   Test Files  1 passed (1)
        Tests  4 passed (4)
     Start at  21:08:55
     Duration  1.73s (transform 212ms, setup 0ms, import 608ms, tests 206ms, environment 727ms)
  ```
- **협업 및 헬프데스크 PG 백엔드 회귀 테스트**:
  ```bash
  npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_collaboration.test.ts tests/pg/w4_g_helpdesk.test.ts
  ```
  ```text
   Test Files  2 passed (2)
        Tests  8 passed (8)
     Start at  21:09:03
     Duration  7.29s (transform 662ms, setup 0ms, import 1.21s, tests 5.64s, environment 0ms)
  ```

### 4.4 하네스 가드 검증
1. **`node scripts/harness/modal-portal-guard.mjs`**:
   ```text
   [Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
   ```
2. **`node scripts/harness/view-inline-guard.mjs`**:
   ```text
   PASS view-inline guard: 0 violations found
   ```
3. **`node scripts/harness/line-guard.mjs`**:
   ```text
   [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
   [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
   ```

---

## 5. 서버 "없음"으로 막히는 항목 및 `owns` 밖 미수정 항목
1. **회의실 실시간 음성/화상 스트리밍 및 AI 회의 요약 API 부재**:
   - `MeetingRoomContent.tsx:54-56`:
     - `<UnavailableFeature title={t("회의 채팅·이미지 스트리밍")} />`
     - `<UnavailableFeature title={t("AI 회의 요약")} />`
     - `<UnavailableFeature title={t("접속자 표시")} />`
   - 이유: 음성/화상 WebRTC 스트리밍 및 AI 요약 백엔드 서비스가 아직 구축되지 않음 (준비 중 안내 컴포넌트 유지).
2. **미처리 및 범위 밖 항목**: 없음 (계약된 모든 작업 완수).
3. **커밋 및 Push**: 지시사항(커밋·push 금지)에 따라 일체 커밋 및 푸시하지 않음.
