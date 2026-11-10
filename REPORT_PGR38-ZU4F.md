# REPORT PGR38-ZU4F

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/[lang]/settings/support-access/page.tsx` (196줄, 199줄 래칫 준수)
- `src/app/[lang]/settings/__tests__/support_access.ui.test.tsx` (기존 3개 시험 유지 + 신규 4개 시험 추가)
- `REPORT_PGR38-ZU4F.md` (본 보고서)

모든 수정 파일은 `PLAN.md`의 `owns` 범위 내에 있습니다.

---

## 2. 작업 내용 및 수정 내역
1. **targetMembershipId 대체 사슬 정리**:
   - `page.tsx`에서 마지막 `?? appUser?.uid` 대체값 제거.
   - 구성원 정보(`targetMembershipId`)가 없는 경우 발급 버튼을 `disabled` 처리하고, 안내 문구 `t("이 회사의 구성원 정보를 찾지 못해 열람 코드를 발급할 수 없습니다.")` 표시.
   - `handleIssue` 상단에 `if (!targetMembershipId) return;` 방어 가드 추가.
2. **옛 경로 대체 블록 제거 및 오류 표시**:
   - `fetchStatus`에서 v2 `/api/v2/r/support-access` 실패 시 옛 `/api/settings/support-access`로 폴백하던 블록 완전 삭제.
   - v2 조회 실패 시 `setActionError(t("지원 접속 상태를 불러오지 못했습니다."))`로 에러 상태를 사용자에게 명시적으로 표시.
3. **취소(Revoke) 옛 DELETE 경로 제거 및 멱등키 보장**:
   - `handleRevoke`에서 `activeGrant?.id`가 없을 때 호출되던 `fetch('/api/settings/support-access', { method: 'DELETE' })` 분기 완전 삭제.
   - `activeGrant?.id`가 없으면 아무 요청도 하지 않고 즉시 리턴.
   - `revokeIdempKey` ref를 신설하여 취소 POST 요청 시 `headers: { "Idempotency-Key": revokeIdempKey.current }` 전달.
   - 취소 실패 시 동일 멱등키를 유지하여 안전한 재시도를 보장하고, 취소 성공 시에만 새 멱등키(`crypto.randomUUID()`)로 갱신.

---

## 3. 실패했던 시험 원문 (TDD 사전 검증 로그)

```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/settings/__tests__/support_access.ui.test.tsx > SupportAccessPage v2 UI tests > 상태 조회 v2 실패 시 옛 경로를 부르지 않고 오류를 보여 준다
TestingLibraryElementError: Unable to find an element with the text: 지원 접속 상태를 불러오지 못했습니다.. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.

 FAIL  src/app/[lang]/settings/__tests__/support_access.ui.test.tsx > SupportAccessPage v2 UI tests > 취소할 허가가 없으면 옛 DELETE 를 부르지 않는다
- Expected
+ Received

- 0
+ 1

 ❯ src/app/[lang]/settings/__tests__/support_access.ui.test.tsx:178:34
    178|       expect(deleteCalls.length).toBe(0);

 FAIL  src/app/[lang]/settings/__tests__/support_access.ui.test.tsx > SupportAccessPage v2 UI tests > 취소 실패 뒤 재시도는 같은 Idempotency-Key
AssertionError: expected '28fb1f49-c53c-4a93-806d-568d02a66d04' to be 'b574b235-533e-4c19-93b4-88c969a522ad' // Object.is equality

Expected: "b574b235-533e-4c19-93b4-88c969a522ad"
Received: "28fb1f49-c53c-4a93-806d-568d02a66d04"

 FAIL  src/app/[lang]/settings/__tests__/support_access.ui.test.tsx > SupportAccessPage v2 UI tests > 멤버십 id 를 모르면 발급하지 않는다
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ src/app/[lang]/settings/__tests__/support_access.ui.test.tsx:245:57
    245|     expect((issueButton as HTMLButtonElement).disabled).toBe(true);

 Test Files  1 failed (1)
      Tests  4 failed | 3 passed (7)
```

---

## 4. `verify` 명령 실행 결과 (Exit Code: 0)

실행 명령:
```bash
cmd /c "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/support_access.ui.test.tsx && npx vitest run src/app/api/settings/support-access src/lib/impersonation && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
```

출력 요약:
```
 RUN  v4.1.12 A:/lanes/pgr38-zu4f

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  21:39:30
   Duration  3.17s

 RUN  v4.1.12 A:/lanes/pgr38-zu4f

 Test Files  4 passed (4)
      Tests  24 passed (24)
   Start at  21:39:36
   Duration  1.59s

[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found

Exit Code: 0
```

### 시험 파일 expect 수 전후 비교
- 대상 파일: `src/app/[lang]/settings/__tests__/support_access.ui.test.tsx`
- 변경 전: 3개 시험, 총 **9개 expect**
- 변경 후: 7개 시험, 총 **22개 expect** (+13개 추가)

---

## 5. 남은 일
- 고객 쪽 진행 중 대리 접속 세션을 조회하는 v2 경로 없음(src/app/api/v2/impersonation 에 GET 없음) — 세션 종료 버튼이 v2 에서는 나타나지 않음. 서버 경로 설계 필요.

## 6. 작업 중 발견했으나 고치지 않은 것
- 없음 (owns 범위 외 파일 변경 없음).
