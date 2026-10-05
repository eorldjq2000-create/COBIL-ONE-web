# PROGRESS_FIXHR — 부서·인사평가 무결성 결함 정정 완료 보고

## 1. 개요
- 작업 목적: FIX-HR — COVHR(2dbf632f) 동작 테스트가 도출한 인사 데이터 무결성 결함 7건 전면 정정.
- 대상 도메인: 부서 생성/수정/삭제/배정(`src/app/api/hr/departments/`) 및 MBO 평가 기간/제출(`src/app/api/hr/mbo/services/`).
- 200줄 원칙 준수: 4개 소스 파일 및 4개 동작 테스트 파일 모두 200줄 이하 유지.

---

## 2. 결함별 전후 비교 및 해결 내역

| 결함 번호 | 결함 항목 | 변경 전 (COVHR 결함) | 변경 후 (FIX-HR 정정) | 관련 파일 |
| :--- | :--- | :--- | :--- | :--- |
| **1** | 부서 이름 중복 | 동일 부서명으로 중복 생성 시 매번 새 문서 발급되어 중복 생성됨 | 같은 회사/지점 내 `dept_name.trim()` 중복 시 409 "같은 이름의 부서가 이미 있습니다." 반환, 수정 시에도 타 부서 중복 409 반환 | `createUpdateDept.ts:52-59, 120-128` |
| **2** | 부서 생성 원자성 | 부서 set 성공 후 부서장(`head_uid`) 유저 update 실패 시 부서 문서만 남는 비원자적 부분 쓰기 | `db.runTransaction`으로 중복 쿼리 및 부서장 유저 get 선행 후 부서 set + 유저 update 원자적 커밋. 부서장 유저 미존재 시 400 "부서장으로 지정한 직원을 찾을 수 없습니다." 반환 및 쓰기 0회 | `createUpdateDept.ts:52-80` |
| **3** | 멤버 배정 외래키 | 존재하지 않는 UID 배정 시 Users 업데이트만 스킵되고 부서 `member_uids`에는 유령 UID가 저장됨 | 배정 전 `member_uids` 전수 get 검증, 미존재 사용자 포함 시 400 "존재하지 않는 직원이 포함되어 있습니다." 반환 및 쓰기 0회 | `deleteAssignDept.ts:108-116` |
| **4** | 평가 기간 원자성 | `periodRef.set()` 후 평가 문서 `batch.commit()` 실패 시 고아 기간 문서 잔존 | 기간 문서 set을 평가 문서들과 같은 첫 번째 batch에 포함하여 원자적 commit. 커밋 실패 시 기간 문서 미생성 (쓰기 0회) | `mboPeriodActions.ts:85-94` |
| **5** | 평가 기간 중복 | 동일 회사에서 동일 name, start_date, end_date 중복 생성 허용 | 기간 생성 전 동일 name + start_date + end_date 쿼리 확인, 중복 존재 시 409 "같은 평가 기간이 이미 있습니다." 반환 및 쓰기 0회 | `mboPeriodActions.ts:13-22` |
| **6** | 없는 기간 종료 404 | 사전 get 없이 `doc(period_id).update()` 호출하여 Firestore NOT_FOUND 발생 | `periodDocRef.get()` 확인 후 미존재 시 404 "평가 기간을 찾을 수 없습니다." 반환 | `mboPeriodActions.ts:117-124` |
| **7** | 평가 제출 동시성 | 동시 다중 제출 시 `evalRef.update()` 단순 호출로 덮어쓰기 위험 | `db.runTransaction` 적용: 현재 status 읽기 후 허용 상태가 아닐 시 409 "이미 처리된 평가입니다." 반환, 동시/중복 호출 시 1회만 성공 보장 | `mboSubmissionActions.ts:17-34, 52-69, 87-133` |

### 평가 기간 batch 500건 한도 처리 방식 (결함 4)
- Firestore batch의 500건 제한을 준수하기 위해, 첫 번째 batch(`firstBatch`)에 기간 문서 set(`periodRef`)과 평가 문서 최대 499건을 포함하여 원자적으로 커밋합니다.
- 평가 대상 조합이 499건을 초과하는 경우, 후속 평가 문서들은 500건 단위 chunk로 분할하여 순차 커밋합니다.

---

## 3. 뒤집은 테스트 목록 (COVHR [결함 후보] -> FIX-HR 정상 방어)

1. `src/app/api/hr/departments/deptActions.behavior.test.ts`
   - 기존: `중복 재시도 [결함 후보]: 동일 부서명으로 2회 생성 시 중복 방지 없이 각각 신규 생성`
   - 뒤집음: `중복 재시도: 동일 부서명으로 2회 생성 시 409 반환 및 쓰기 0회`
   - 추가 검증: `원자적 방어: 부서장 유저 미존재 시 400 반환 및 쓰기 0회`, `수정 시 중복 방어: 타 부서와 이름 중복 시 409 반환`

2. `src/app/api/hr/departments/deptActions.behavior2.test.ts`
   - 기존: `[결함 후보]: 존재하지 않는 userUid 배정 시 Users 업데이트는 스킵되나 부서 문서에는 등록됨`
   - 뒤집음: `외래키 방어: 존재하지 않는 userUid 배정 시 400 반환 및 쓰기 0회`

3. `src/app/api/hr/mbo/services/mboActions.behavior2.test.ts`
   - 기존: `부분 실패 [결함 후보]: 배치 커밋 실패 시 period 문서는 이미 생성되어 남는 비원자적 결함 고정`
   - 뒤집음: `부분 실패 방어: 배치 커밋 실패 시 period 문서도 생성되지 않음 (원자적 보장)`
   - 기존: `중복 재시도 [결함 후보]: 동일 이름으로 2회 생성 시 중복 방지 없이 각각 신규 생성`
   - 뒤집음: `중복 방어: 동일 기간으로 2회 생성 시 409 반환 및 쓰기 0회`
   - 추가 검증: `미존재 기간 종료: 404 반환`

4. `src/app/api/hr/mbo/services/mboActions.behavior.test.ts`
   - 기존: `상태 거부: SELF_PENDING이 아닐 때 400 및 쓰기 0회`
   - 갱신: `상태 거부: SELF_PENDING이 아닐 때 409 및 쓰기 0회`
   - 추가 검증: `동시 제출 방어: 동일 평가 2회 순차 호출 시 두 번째는 409 반환`

---

## 4. 200줄 래칫 실측 결과

- `createUpdateDept.ts`: **199줄** (<= 200줄 PASS)
- `deleteAssignDept.ts`: **154줄** (<= 200줄 PASS)
- `deptActions.behavior.test.ts`: **180줄** (<= 200줄 PASS)
- `deptActions.behavior2.test.ts`: **176줄** (<= 200줄 PASS)
- `mboPeriodActions.ts`: **137줄** (<= 200줄 PASS)
- `mboSubmissionActions.ts`: **143줄** (<= 200줄 PASS)
- `mboActions.behavior.test.ts`: **185줄** (<= 200줄 PASS)
- `mboActions.behavior2.test.ts`: **169줄** (<= 200줄 PASS)

---

## 5. Verify 실제 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el1


 Test Files  41 passed (41)
      Tests  307 passed (307)
   Start at  07:42:25
   Duration  7.77s (transform 4.37s, setup 0ms, import 83.46s, tests 1.09s, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- `npx tsc --noEmit -p .`: exit code 0
- `npx vitest run src/app/api/hr`: exit code 0 (41 test files, 307 tests passed)
- `node scripts/harness/line-guard.mjs`: exit code 0 (28 <= 28)
- `npx eslint --max-warnings 0 ...`: exit code 0
