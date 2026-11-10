# REPORT: PGR37-ZU3

## 1. 개요 및 의도 (Intent)
- **작업명**: PGR37-ZU3 — 개인정보 처리요청(DSR)·법적보존·파기관리 연결 계약 (묶음 3: Z-U3)
- **목적**:
  - DSR 개인정보 열람/정정/삭제 접수 화면(`PrivacyRequestsContent.tsx`)을 레거시 Firestore API(`/api/settings/privacy-requests`)에서 v2 전용 엔드포인트(`/api/v2/operations/privacy-requests`)로 전환
  - 요청 접수 시 고유 멱등키(`Idempotency-Key`) 헤더 필수 전송 및 재시도 시 동일 멱등키 재사용 보장
  - 서버 측 v2 응답 규격 정합(`request_no: PR-XXXXXXXX`, `subject_ref` 마스킹, `COMPLETED` 상태 호환)
  - 법적보존 및 파기 관련 연동 시험 무결성 검증

---

## 2. owns 소유권 준수 검증
수정 및 생성된 모든 파일은 `PLAN.md`의 `owns` 목록 내에만 엄격히 국한되었습니다:

| 파일 경로 | 작업 구분 | 변경 내용 요약 |
|---|---|---|
| `src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx` | 수정 | v2Fetch 기반 전환 (`/api/v2/operations/privacy-requests`), 멱등키 주입 및 재시도 시 보존, 의존성 narrow-down, 191줄 |
| `src/app/api/v2/operations/privacy-requests/route.ts` | 수정 | `request_no` (`PR-` 접두사), `type`, `subject_ref` 호환 필드 보강 |
| `src/lib/privacy/types.ts` | 수정 | `PrivacyRequest`에 `request_no`, `COMPLETED` 상태 정의 추가 |
| `src/lib/privacy/stateMachine.ts` | 수정 | `COMPLETED` 터미널 상태 전이 정의 보강 |
| `src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx` | 신규 생성 | v2 API 호출, 멱등키 전송, `request_no` 포맷, 재시도 시 멱등키 보존 검증 UI 시험 (155줄) |
| `REPORT_PGR37-ZU3.md` | 신규 생성 | 본 작업 완료 보고서 |

---

## 3. 1단계: 실패하는 시험 후보 및 초기 실패 확인

### (1) 실패하는 시험 후보
- **테스트 파일**: `src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx`
- **시험명**: `should submit privacy request via /api/v2/operations/privacy-requests with idempotency key`
- **검증 단언**:
  - `expect(postReqHeaders['Idempotency-Key']).toBeDefined()`
  - `expect(postRes.status).toBe(201)` (POST `/api/v2/operations/privacy-requests`)
  - `expect(postRes.body.privacy_request.request_no).toMatch(/^PR-/ )`

### (2) 초기 실행 결과 (실패 원문)
```text
 FAIL  src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx > PrivacyRequests UI (v2) > should submit privacy request via /api/v2/operations/privacy-requests with idempotency key
TestingLibraryElementError: Unable to find an element with the text: PR-REQ00001. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.

Ignored nodes: comments, script, style
<body>
  <div>
    <div class="space-y-6">
      <div class="flex justify-end">
        <button class="px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition shadow-sm">
          privacy_req_new_btn
        </button>
      </div>
      <div class="p-12 text-center text-sm text-neutral-500 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
        privacy_req_empty
      </div>
    </div>
  </div>
</body>

 Test Files  1 failed (1)
      Tests  1 failed (1)
```
- **실패 원인**: 기존 컴포넌트가 레거시 `/api/settings/privacy-requests`를 호출하여 404를 반환받고 빈 목록으로 렌더링되었으며, v2 전용 엔드포인트 및 멱등키가 미구현 상태였음.

---

## 4. 2단계: 화면 및 서버 v2 전환 구현

1. **`PrivacyRequestsContent.tsx` v2 전환**:
   - `fetch('/api/settings/privacy-requests')` 제거 → `v2Fetch('/api/v2/operations/privacy-requests', { companyId })` 전환.
   - `idempotencyKey` 상태 관리: 신규 폼 작성 시 `crypto.randomUUID()` 할당, 요청 시 헤더 전달. 성공 시 새로운 키 발급, 실패(재시도) 시에는 동일 키를 재사용하여 이중 전표/중복 요청 방지.
   - `useCallback` 의존성을 `companyId` (문자열)로 한정하여 `appUser` 객체나 `t` 번역 함수 전체를 의존성에 넣지 않도록 규칙 준수.
   - 입력 연락처가 이메일인 경우 `subject_email`, 전화번호 등 기타 연락처인 경우 Web Crypto SHA-256 해시를 적용한 `subject_email_hash` 전송.
   - 200줄 초과 방지: 191줄로 작성(200줄 래칫 준수).

2. **`src/app/api/v2/operations/privacy-requests/route.ts` 응답 보강**:
   - GET 및 POST 응답에서 클라이언트 식별자 `request_no: PR-XXXXXXXX`, `subject_ref: PR-XXXXXXXX` 매핑 제공.

3. **`src/lib/privacy/types.ts` & `stateMachine.ts` 보강**:
   - `PrivacyRequest` 타입에 `request_no` 및 `COMPLETED` 상태를 추가하고 상태 머신 전이 규칙을 안전하게 동기화.

---

## 5. 3단계: 최종 검증 결과 (Exit 0 확인)

### (1) TypeScript 검사 (`npx tsc --noEmit`)
```text
npx tsc --noEmit
exit code: 0 (0 errors)
```

### (2) UI 테스트 (`npx vitest run src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx -c vitest.ui.config.mts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu3

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  20:46:34
   Duration  1.53s (transform 77ms, setup 0ms, import 273ms, tests 128ms, environment 939ms)
```

### (3) 기존 개인정보 관련 단위 테스트 (`vitest`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu3

 Test Files  2 passed (2)
      Tests  18 passed (18)
   Start at  20:42:51
   Duration  360ms (transform 90ms, setup 0ms, import 248ms, tests 21ms, environment 0ms)
```

### (4) Postgres 통합 시험 (`vitest.pg.config.mts`)
- 대상: `w4_z_destruction.test.ts`, `pgr2c_legal_hold.test.ts`, `pgr2c_destruction_flow.test.ts`, `pgr2c_destruction_approval.test.ts`, `pgr2c_destruction_holds.test.ts`, `pgr8_r1_privacy.test.ts`
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu3

 Test Files  6 passed (6)
      Tests  17 passed (17)
   Start at  20:47:00
   Duration  14.97s (transform 746ms, setup 0ms, import 2.35s, tests 11.17s, environment 1ms)
```

### (5) 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (exit 0)
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found` (exit 0)
- `node scripts/harness/line-guard.mjs`:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)

---

## 6. 결론
`PLAN.md`에 명시된 묶음 3(Z-U3) 계약 요구사항을 100% 이행하였으며, 변경된 파일 및 연관 테스트가 모두 성공(exit code 0)했습니다. 커밋 및 푸시는 지침에 따라 일절 수행하지 않았습니다.
