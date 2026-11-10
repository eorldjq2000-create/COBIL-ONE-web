# REPORT_PGR37-ZU5: 묶음 5: Z-U5 — 고객지원 1:1 문의 및 시스템 공지사항 v2 전환 보고서

## 1. 개요 및 계약 정보
- **Intent**: 1:1 고객지원 티켓 및 시스템 공지 화면에서 Firestore 직접 읽기/쓰기를 제거하고 `/api/v2/operations/support` 및 `/api/v2/operations/notices`로 100% 전환
- **Risk**: medium
- **Bundle**: W4 화면 연결 — 묶음 5: Z-U5 (고객지원 & 시스템 공지사항)
- **작업자**: Antigravity (Gemini 3.8 Flash High)
- **작업 일시**: 2026-11-10 (KST)
- **Git Commit / Push**: 사용자 및 PLAN.md 지침에 따라 커밋·푸시 미수행 (클로드 검수 및 통합 단계에 위임)

---

## 2. Git 형상 추적 및 Owns 범위 준수 검증

### 2.1 Owns 목록 대조
PLAN.md 에 정의된 `owns` 파일 목록:
- `src/app/[lang]/support/page.tsx` (기존 유지)
- `src/app/[lang]/support/components/SupportContent.tsx` (수정 완료)
- `src/components/support/SupportTicketModal.tsx` (기존 유지)
- `src/components/support/SupportTicketCard.tsx` (수정 완료)
- `src/app/[lang]/system-notices/page.tsx` (기존 유지)
- `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx` (수정 완료)
- `src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx` (신규 작성)
- `tests/pg/w4_z_support.test.ts` (검증 통과)
- `tests/pg/pgr8_r4_privacy_support.test.ts` (검증 통과)
- `src/lib/noticePermission.test.ts` (검증 통과)
- `REPORT_PGR37-ZU5.md` (본 보고서)

### 2.2 `git status --porcelain` 결과
```
 M src/app/[lang]/support/components/SupportContent.tsx
 M src/app/[lang]/system-notices/components/SystemNoticesContent.tsx
 M src/components/support/SupportTicketCard.tsx
?? REPORT_PGR37-ZU5.md
?? src/app/[lang]/support/__tests__/
```
*owns 목록 외의 소스코드 파일은 단 1개도 수정되지 않았음 (100% 격리 준수).*

---

## 3. 1단계: 실패하는 시험 선행 확인 (TDD)

신규 UI 테스트 `src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx` 작성 직후, 기존 Firestore 직접 호출 코드가 남아있는 상태에서 실행하여 실패를 선행 확인하였습니다.

### 실행 명령
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx
```

### 실패 로그 원문
```
 RUN  v4.1.12 A:/lanes/pgr37-zu5

 ❯ src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx (1 test | 1 failed) 23ms
     × should submit support ticket via /api/v2/operations/support and load system notices from /api/v2/operations/notices 22ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx > Z-U5: 고객지원 및 시스템 공지사항 v2 연동 (support_tickets.ui) > should submit support ticket via /api/v2/operations/support and load system notices from /api/v2/operations/notices
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  20:41:54
   Duration  1.61s (transform 86ms, setup 0ms, import 497ms, tests 23ms, environment 885ms)
```

---

## 4. 2단계: 화면 및 컴포넌트 v2 전환 내역

### 4.1 `src/app/[lang]/support/components/SupportContent.tsx`
1. **Firestore 의존성 완전 제거**:
   - `firebase/firestore`의 `collection`, `query`, `where`, `onSnapshot`, `addDoc`, `deleteDoc`, `doc`, `serverTimestamp` 및 `@/lib/firebase` `db` 임포트 제거.
2. **티켓 조회 (GET `/api/v2/operations/support`)**:
   - `useCallback`과 `useEffect`를 통해 `company_code`를 `x-company-id` 헤더로 전달하여 티켓 목록 조회.
   - 의존성 배열에 객체 전체 대신 `companyId` (문자열)만 주입하여 불필요한 리렌더 방지.
3. **티켓 접수 (POST `/api/v2/operations/support`)**:
   - `subject`, `content`, `priority: 'MEDIUM'` 페이로드 구성.
   - `Idempotency-Key` 헤더 필수 첨부 (`crypto.randomUUID()` 세션 유지 키 적용: 재시도 시 동일 키 보존).
   - `x-company-id` 헤더 첨부.
4. **티켓 삭제 (DELETE `/api/v2/operations/support/[id]`)**:
   - 기존 클라이언트 Firestore 직접 삭제(`deleteDoc`) 완전 제거.
   - v2 DELETE 호출 및 미구현(404/405/501/503) 시 안내 토스트 분기 구현.

### 4.2 `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx`
1. **Firestore 의존성 완전 제거**:
   - `firebase/firestore`의 `collection`, `query`, `orderBy`, `onSnapshot` 제거.
2. **공지사항 조회 (GET `/api/v2/operations/notices`)**:
   - `companyId`를 `x-company-id` 헤더에 실어 호출.
   - 응답 스키마(`notices: [{ id, title, body, severity, starts_at, ends_at }]`)에 맞추어 UI 모델로 매핑.
   - `severity === 'CRITICAL' || severity === 'WARN'`를 `is_urgent`로 자동 판정.

### 4.3 `src/components/support/SupportTicketCard.tsx`
- Postgres `app.helpdesk_ticket`의 상태 문자열 대소문자(`'open'` 및 `'OPEN'`) 모두 지원하도록 `ticket.status?.toLowerCase() === 'open'` 적용.
- `title`과 `subject` 폴백 안전 처리.

---

## 5. 남은 막음 (Waiting Features / Blockers)

| 파일:줄 | 기다리는 기능 | 설명 |
|---|---|---|
| `src/app/[lang]/support/components/SupportContent.tsx:112` | Z-S 티켓 삭제/취소 API (`DELETE /api/v2/operations/support/[id]`) | 현재 서버 라우트(`src/app/api/v2/operations/support/route.ts`)에 DELETE 메소드가 정의되어 있지 않음. UI에서는 Firestore 직접 삭제를 완전히 제거하고 DELETE 호출 후 404/405/503 수신 시 "문의 삭제 기능은 서버 지원 준비 중입니다."로 방어 안내함. |

---

## 6. 3단계: 기계적 검증 결과 (0 에러 확인)

### 6.1 TypeScript 컴파일 검사 (`npx tsc --noEmit`)
- **결과**: exit 0 (0 error)

### 6.2 신규 UI 연동 테스트 (`support_tickets.ui.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr37-zu5

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:45:47
   Duration  1.41s (transform 63ms, setup 0ms, import 268ms, tests 99ms, environment 834ms)
```

### 6.3 기존 권한 및 비즈니스 로직 테스트
- **`src/lib/noticePermission.test.ts`**:
```
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  259ms
```
- **`tests/pg/w4_z_support.test.ts`**:
```
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  2.40s
```
- **`tests/pg/pgr8_r4_privacy_support.test.ts`**:
```
 Test Files  1 passed (1)
      Tests  7 passed (7)
   Duration  2.91s
```

### 6.4 코드 품질 및 하네스 가드 검증
1. **`node scripts/harness/line-guard.mjs`**:
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
2. **`node scripts/harness/modal-portal-guard.mjs`**:
```
[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
3. **`node scripts/harness/view-inline-guard.mjs`**:
```
PASS view-inline guard: 0 violations found
```
4. **BOM 검사**:
- `SupportContent.tsx`: No BOM
- `SystemNoticesContent.tsx`: No BOM
- `SupportTicketCard.tsx`: No BOM
- `support_tickets.ui.test.tsx`: No BOM

---

## 7. 종합 결론
- 묶음 5(Z-U5) 고객지원 및 시스템 공지사항의 Firestore 직접 접근 코드를 모두 제거하고 v2 전용 엔드포인트(`/api/v2/operations/support`, `/api/v2/operations/notices`)로 100% 전환 완료하였습니다.
- 쓰기 작업 시 필수 요건인 `Idempotency-Key` 및 `x-company-id` 헤더가 정상 주입되며, TDD 방식으로 작성된 UI 테스트 및 단위/PG 연동 테스트 전체가 정상 통과(exit 0)함을 확인하였습니다.
