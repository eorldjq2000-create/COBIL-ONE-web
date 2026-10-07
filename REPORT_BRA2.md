# REPORT_BRA2 — 인사이동 요청 서버화 (BR-A2)

## 1. 작업 1~3 계획 대비 구현 결과

| 항목 | 계획 요구사항 | 구현 내용 및 검증 | 결과 |
|---|---|---|---|
| **작업 1** | `immediateTransfer`, `acceptTransfer`, `rejectTransfer` 본문을 `transferHandlers.ts`로 그대로 이동 (동작 동일, 기존 테스트 무수정 통과, route.ts 줄 수 감소) | 세 핸들러를 `transferHandlers.ts`로 추출하여 `StaffTransferContext`를 통해 호출하도록 리팩토링. `route.test.ts` 10개 테스트 100% 무수정 통과. | **PASS** |
| **작업 2** | `requestTransfer` 액션 신설 (`transferHandlers.ts`):<br>- 대상 Users 회사 불일치 403, 미존재 404<br>- toBranch가 HR.branches에 없거나 `isHqBranch` 아니면 400<br>- 대상 현재 지점(미지정시 본사)과 같으면 400<br>- 동일 staff_uid의 PENDING 요청 존재 시 409 (단일 필드 쿼리 + 메모리 필터링)<br>- 정확히 8개 키만 저장 (staff_uid, staff_name, from_branch, to_branch, status, requested_at, requested_by_name, requested_by_uid)<br>- 권한 검사는 기존 immediateTransfer와 동일 | `handleRequestTransfer` 구현:<br>- `targetDoc` 사전 검증으로 404/403 보장<br>- `isDirectorOrAbove`, `targetUid === myUid`, 직급 가중치 검증<br>- `HR.branches` 조회 및 `isHqBranch`/`sameBranch` 검증<br>- 단일 필드 `where('staff_uid', '==', targetUid)` 조회 후 메모리 `PENDING` 체크<br>- payload 변조 무시하고 서버 데이터 기반 정확한 8개 키로 doc set 저장 | **PASS** |
| **작업 3** | `requestTransferAction`(transferActions.ts)의 addDoc 경로 → `callApi('requestTransfer', ...)` 전환, firebase/firestore import 제거 | `addDoc`, `collection`, `serverTimestamp` 및 `db` import 제거 완료. `callApi("/api/companies/staff-update", { action: "requestTransfer", ... })`로 전환. | **PASS** |

---

## 2. route.ts 줄 수 전후 비교

- **수정 전**: 188줄
- **수정 후**: 136줄 (-52줄, 27.6% 감소)
- **신규 분리 파일 줄 수**:
  - `src/app/api/companies/staff-update/transferHandlers.ts`: 180줄 (200줄 래칫 준수)
  - `src/hooks/staff-management/transferActions.ts`: 95줄 (200줄 래칫 준수)
  - `src/app/api/companies/staff-update/transfer.request.test.ts`: 196줄 (200줄 래칫 준수)

---

## 3. 테스트 목록 (`transfer.request.test.ts`)

1. `다른 회사 대상 403·쓰기 0회`
2. `대상 없음 404·쓰기 0회`
3. `'없는지점' 400·쓰기 0회`
4. `현재 지점과 같음 400·쓰기 0회`
5. `PENDING 중복 409·쓰기 0회`
6. `권한 없는 사용자(부장 이하) 403·쓰기 0회`
7. `본인 대상 400 및 동급/상급자 대상 403·쓰기 0회`
8. `정상 요청: set 1회, 저장 키 집합 8개 일치, payload 변조값 무시(서버값 적용)`

---

## 4. verify 검증 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-bra2

 Test Files  2 passed (2)
      Tests  18 passed (18)
   Start at  04:49:02
   Duration  1.51s (transform 126ms, setup 0ms, import 2.10s, tests 40ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. attempt 2

- `transferHandlers.ts`: `handleRequestTransfer` 권한 검사를 `isDirectorOrAbove`에서 `isManagerOrAbove`로 변경 (부장급 이상 허용 및 에러 메시지 갱신)
- `transfer.request.test.ts`: 부장 요청자 정상 set 1회 테스트 추가 및 대리 요청자 403 검증 픽스처 반영 (총 19개 테스트 패스)

### verify 검증 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-bra2

 Test Files  2 passed (2)
      Tests  19 passed (19)
   Start at  04:57:01
   Duration  1.51s (transform 132ms, setup 0ms, import 2.12s, tests 50ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

